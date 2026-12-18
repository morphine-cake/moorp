import { createApp, h, reactive, type App, type Component } from 'vue'
import { MEASURE_SIZE, PROTOCOL, isProtocolMessage, snapshotScaleFor, type Frame, type Presentation, type PreviewToShell, type Prototype } from '@moorp/core'
import { imagesInView, otherSite } from './snapshot-images.js'
import { hashOf, onlyStylesSince } from './hot-update.js'
import { resting } from './rest.js'
import { isProjectPath } from './source-file.js'
import { formFields } from './snapshot-forms.js'
import { exactSizes } from './snapshot-sizes.js'
import { pictureProperties } from './snapshot-style.js'
import { EMPTY_MS, showsNothing, stillSettling } from './settle.js'
import { viewFilter } from './snapshot-view.js'

export type ComponentLoader = (file: string, exportName?: string) => Promise<Component>

/** What a frame tells `setup`, so one preview can be configured per frame (locale, store seed, theme provider). */
export type PreviewContext = {
  frameId: string
  /** The frame's `scenario` name, if any. */
  scenario?: string
  /** The frame's `props`. */
  props: Record<string, unknown>
  /** A prototype gets its own router from Moorp (its routes): skip installing yours for it. */
  frameType: 'design' | 'prototype'
  /** True when it runs on its own (a prototype, or a frame opened in a tab) rather than as a frame on the canvas. */
  standalone: boolean
  /** The prototype's name, when running one. */
  prototype?: string
  /**
   * The frame's theme. Moorp already puts `class="dark"` on `<html>` for dark frames; use this for a theme switch of your
   * own (a Vuetify or Quasar theme, a store). The frame reloads when it changes, so `setup` sees the new value.
   */
  theme: 'light' | 'dark'
}

/** The parts of `vue-router` a prototype uses (kept structural so the adapter does not depend on it). */
export type RouterModule = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createRouter: (options: { history: any; routes: any[] }) => any
  createWebHashHistory: () => unknown
  RouterView: Component
}

export type PreviewOptions = {
  /** Resolves a manifest source ref to a component. Supplied by the dev-server integration (a dev-server URL import). */
  load: ComponentLoader
  /** Called with the app before mount: install router, pinia, i18n etc. (the `preview.ts` context), and the frame's context. */
  setup?: (app: App, context: PreviewContext) => void
  root: HTMLElement
  /** Loads `vue-router` from the project, for prototypes. Absent when the project does not have it. */
  loadRouter?: () => Promise<RouterModule>
  /** Calls back after each hot update the dev server applies (the frame takes a new snapshot). */
  onHotUpdate?: (callback: () => void) => void
  /** Calls back when a hot update arrives, before its files are fetched and applied (no snapshot is taken meanwhile). */
  onHotUpdateStart?: (callback: () => void) => void
}

/** Boots a preview iframe: waits for `init`, mounts the component, reports size and errors to the shell. */
export function startPreview({ load: loadFile, setup, root, loadRouter, onHotUpdate, onHotUpdateStart }: PreviewOptions): () => void {
  // The file a canvas names becomes an address that code is imported from: only a plain path of the project is loaded,
  // whoever wrote the canvas (source-file.ts).
  const load: ComponentLoader = (file, exportName) =>
    isProjectPath(file, location.origin) ? loadFile(file, exportName) : Promise.reject(new Error(`Not a file of this project: ${JSON.stringify(file)}`))
  let app: App | null = null
  let frameId = ''
  // Running on its own, like a real website: `?prototype=<name>` runs a prototype (in the Prototype tab, a page frame
  // or a browser tab); `?canvas=<path>&frame=<id>` shows one design frame in a tab.
  const query = new URLSearchParams(location.search)
  const prototypeName = query.get('prototype')
  const standalone = !!prototypeName || (!!query.get('canvas') && !!query.get('frame'))
  const embedded = window.parent !== window
  // Who a preview talks to: only the canvas of its own dev server. That is the page this one came from or, in a lane
  // (`lane-N.localhost`: the same server under another name, see the shell's lanes.ts), the server under one of its
  // plain local names. A snapshot is a picture of the project's component, and it comes with the paths of the files it
  // was made from: another page that frames this one gets no answer, and is not listened to.
  const canvasOrigins =
    location.protocol === 'http:' && /^lane-\d+\.localhost$/.test(location.hostname)
      ? ['localhost', '127.0.0.1', '[::1]'].map((host) => `http://${host}${location.port ? ':' + location.port : ''}`)
      : [location.origin]
  /** The page around this one, where the browser tells (not every browser does). */
  const around: string | null = ((location as { ancestorOrigins?: ArrayLike<string> }).ancestorOrigins ?? [])[0] ?? null
  /** Framed by some other page than the canvas. */
  const stranger = around !== null && !canvasOrigins.includes(around)
  /** The canvas's origin, once it is known: from the browser, from where this page was opened, or from its first message. */
  let canvasOrigin: string | null = around
  if (!canvasOrigin) {
    try {
      const from = document.referrer ? new URL(document.referrer).origin : ''
      if (canvasOrigins.includes(from)) canvasOrigin = from
    } catch {
      /* no referrer to go by */
    }
  }
  const post = (msg: Omit<PreviewToShell, 'protocol' | 'frameId'> & { type: PreviewToShell['type'] }) => {
    if (standalone && msg.type === 'error') showError((msg as { message?: string }).message ?? '')
    if (!embedded || stranger) return
    const message = { protocol: PROTOCOL, frameId, ...msg }
    // Not known yet: to each origin the canvas can have. The browser delivers a message only where the origin is right.
    for (const origin of canvasOrigin ? [canvasOrigin] : canvasOrigins) window.parent.postMessage(message, origin)
  }
  function showError(message: string) {
    root.innerHTML = ''
    const pre = document.createElement('pre')
    pre.style.cssText = 'margin:24px;padding:16px;border-radius:8px;background:#fef2f2;color:#991b1b;font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap'
    pre.textContent = message
    root.append(pre)
  }

  /** The size last reported, so the same one is not sent twice. */
  let sized = ''
  function reportSize(width: number, height: number) {
    // Nothing drawn yet (a component that renders a moment later) is not a size: a frame of 0 × 0 could not be seen
    // or selected, and its content would then lay out in no room at all.
    if (!width && !height) return
    // (To a hundredth: the resize observer and a direct read give the same box in slightly different numbers.)
    const size = `${Math.round(width * 100)}x${Math.round(height * 100)}`
    if (size === sized) return
    sized = size
    post({ type: 'size', width, height } as never)
  }
  // Border box, so frame padding counts towards the size a hug frame reports.
  const observer = new ResizeObserver(([entry]) => {
    const box = entry?.borderBoxSize?.[0]
    if (entry) reportSize(box?.inlineSize ?? entry.contentRect.width, box?.blockSize ?? entry.contentRect.height)
  })

  let hug = false
  /** The frame's width follows its content too (not only its height). */
  let hugWidth = false
  // A resize observer alone does not do for a hug frame. A browser does not run the rendering steps of a frame it
  // does not show (one off screen, or hidden), and resize observers are one of those steps: a frame measured out of
  // sight never reported its size, and stayed "Loading…" at a placeholder size. So a hug frame also reads its size
  // itself, whenever its content may have changed (reading it works in a frame that is not shown).
  let measureTimer: ReturnType<typeof setTimeout> | undefined
  function measure() {
    clearTimeout(measureTimer)
    measureTimer = undefined
    if (!hug || !app) return
    const r = root.getBoundingClientRect()
    reportSize(r.width, r.height)
  }
  /** Soon, and once for changes that come together. */
  function measureSoon() {
    if (hug && !measureTimer) measureTimer = setTimeout(measure, 30)
  }
  /** When the component was mounted (ms). */
  let mountedAt = 0
  /**
   * Still in the large viewport a hug frame is measured in: a picture taken now would be of that viewport, not of
   * the frame (and many times its size). Not for ever: content that is exactly that large is the frame.
   */
  const beingMeasured = () => hug && (window.innerWidth === MEASURE_SIZE || window.innerHeight === MEASURE_SIZE) && performance.now() - mountedAt < 4000
  /** When the last wheel event came (pan, scroll or zoom). */
  let lastWheel = -Infinity
  /**
   * When a hot update arrived that is not applied yet (0: none). The dev server applies an update once every file
   * of it has been fetched: until then the page shows the old code, though some of the new files are already here. A
   * snapshot taken now would be of the old code and count as one of the new. Not for ever: an update that fails is
   * never applied.
   */
  let updatingSince = 0
  const updating = () => updatingSince > 0 && performance.now() - updatingSince < 10_000
  /** Selected on the canvas: a wheel may scroll the component instead of panning. */
  let active = false
  /** Hidden under its picture and kept under the pointer while the canvas moves (see `gesture` in the protocol). */
  let standIn = false
  /** Nobody uses the frame (`true`), or somebody does again: at rest its animations are held where they are (rest.ts). */
  const rest = resting(document)
  /** A prototype lays out like a web page (full width, document scroll) instead of centring one component. */
  let page = false
  let scenario: string | undefined
  let theme: 'light' | 'dark' = 'light'
  let frameType: 'design' | 'prototype' = 'design'
  // Reactive so a props edit re-renders the mounted component instead of remounting it.
  const props = reactive<Record<string, unknown>>({})
  function setProps(next: Record<string, unknown> = {}) {
    for (const k of Object.keys(props)) if (!(k in next)) delete props[k]
    Object.assign(props, next)
  }
  /** `class` is additive (other classes on <html> stay); other attributes are set or removed. */
  function applyHtmlAttributes(html: HTMLElement, next: Record<string, string>) {
    const tokens = (v?: string) => (v ?? '').split(/\s+/).filter(Boolean)
    for (const [name, value] of Object.entries(appliedAttrs)) {
      if (name === 'class') tokens(value).filter((t) => !tokens(next.class).includes(t)).forEach((t) => html.classList.remove(t))
      else if (!(name in next)) html.removeAttribute(name)
    }
    for (const [name, value] of Object.entries(next)) {
      if (name === 'class') tokens(value).forEach((t) => html.classList.add(t))
      else html.setAttribute(name, value)
    }
    appliedAttrs = { ...next }
  }

  /** Frame presentation lives in the preview document, around the component, never in the component's own CSS. */
  let appliedAttrs: Record<string, string> = {}
  let addedDark = false
  function applyPresentation(p: Presentation = {}) {
    const html = document.documentElement
    applyHtmlAttributes(html, p.htmlAttributes ?? {})
    // The dark-theme convention: `dark` class and colour scheme on <html>. The class is only removed if Moorp added it.
    theme = p.theme === 'dark' ? 'dark' : 'light'
    if (theme === 'dark' && !html.classList.contains('dark')) {
      html.classList.add('dark')
      addedDark = true
    } else if (theme === 'light' && addedDark) {
      html.classList.remove('dark')
      addedDark = false
    }
    html.style.colorScheme = theme === 'dark' ? 'dark' : ''
    // The app's global CSS often paints the page (body { background: ... }), which would cover a background set on
    // <html> alone. The frame background replaces the page background, not the component's own.
    let bg = document.getElementById('moorp-background') as HTMLStyleElement | null
    if (p.background) {
      if (!bg) {
        bg = document.createElement('style')
        bg.id = 'moorp-background'
        document.head.appendChild(bg)
      }
      bg.textContent = `html, body { background: ${p.background.replace(/[;{}<]/g, '')} !important; }`
    } else bg?.remove()
    html.style.overflow = p.overflow === 'hidden' ? 'hidden' : p.overflow === 'scroll' ? 'scroll' : ''
    root.style.boxSizing = 'border-box'
    root.style.padding = p.padding ? `${p.padding}px` : ''
    // Only a frame that hugs its width sets these (below).
    root.style.width = ''
    root.style.minWidth = ''
    root.style.maxWidth = ''
    if (page) {
      root.style.display = 'block'
      root.style.height = ''
      root.style.minHeight = '100vh'
      root.style.justifyContent = ''
      root.style.alignItems = ''
    }
    // Hug: root shrinks to its content so the reported size is the content's, not the iframe's.
    else if (hug) {
      root.style.display = 'inline-block'
      // As wide as in the viewport it is measured in, whatever the frame's width is now: what the content wants, up
      // to that viewport's width, and never less than the content can shrink to. Left to the frame's width, content
      // that got wider after it was measured (its font arrived, a label got longer) wrapped inside the old width,
      // and the frame grew taller instead of wider.
      if (hugWidth) {
        root.style.width = 'max-content'
        root.style.minWidth = 'min-content'
        root.style.maxWidth = `${MEASURE_SIZE}px`
      }
      root.style.height = ''
      root.style.justifyContent = ''
      root.style.alignItems = ''
    }
    else {
      // Fixed-size frames centre the component by default, on both axes.
      const pos = (v: string = 'center') => (v === 'start' ? 'flex-start' : v === 'end' ? 'flex-end' : 'center')
      root.style.display = 'flex'
      root.style.height = '100vh'
      root.style.justifyContent = pos(p.alignment)
      root.style.alignItems = pos(p.verticalAlignment)
    }
  }

  const context = (): PreviewContext => ({ frameId, scenario, props: { ...props }, frameType, standalone, theme, ...(prototypeName ? { prototype: prototypeName } : {}) })
  const fail = (err: unknown) => post({ type: 'error', message: err instanceof Error ? err.message : String(err) } as never)

  // ---- what this page fetched ------------------------------------------------------------------
  // Sent with each snapshot. The canvas keeps it with the picture: as long as none of those files changes, the
  // picture is up to date and this frame does not have to run again to take a new one.

  /** URL path of each request to the dev server: when it was last fetched, and the time before that. */
  const fetched = new Map<string, [last: number, before: number]>()
  const noteFetched = (entries: PerformanceEntryList) => {
    // On the wall clock, as it is now. Not `performance.timeOrigin + startTime`: a page's own clock stands still while
    // the computer sleeps, so after a night that sum is hours behind, and every file saved since would count as
    // changed after it was fetched. (Entries are noted as they come in: no night lies between a fetch and this.)
    const wall = Date.now() - performance.now()
    for (const e of entries) {
      let url: URL
      try {
        url = new URL(e.name)
      } catch {
        continue
      }
      if (url.origin !== location.origin) continue
      const at = wall + e.startTime
      const old = fetched.get(url.pathname)
      if (!old) fetched.set(url.pathname, [at, at])
      else if (at > old[0]) fetched.set(url.pathname, [at, old[0]])
    }
  }
  // Only on a page that raised the browser's limit before anything loaded (the Moorp server's preview page does):
  // elsewhere the requests after the first 250 are missing, and a list with holes is worse than none.
  let resources: PerformanceObserver | null = null
  if (embedded && (window as { __moorpFetched?: boolean }).__moorpFetched && typeof PerformanceObserver === 'function') {
    try {
      resources = new PerformanceObserver((list) => noteFetched(list.getEntries()))
      resources.observe({ type: 'resource', buffered: true })
    } catch {
      resources = null
    }
  }
  /** The page's style sheets as one number, the same as long as none of them changes. */
  function stylesNow(): number {
    const sheets = [...document.querySelectorAll('style, link[rel~="stylesheet"]')]
    return hashOf(sheets.map((sheet) => (sheet instanceof HTMLLinkElement ? sheet.href : (sheet.textContent ?? ''))))
  }
  /**
   * Did the hot update that arrived at `then` (a time on the page's clock) leave this page as it was? True when the
   * page fetched nothing since, or only style sheets that say what they said before (Tailwind writes its sheet again
   * at every save of any file). False when it fetched code, or when what it fetched is not known.
   */
  function sameAsBefore(then: number): boolean {
    if (!resources) return false
    noteFetched(resources.takeRecords())
    return onlyStylesSince(fetched, Date.now() - (performance.now() - then) - 5) && stylesNow() === stylesBefore
  }
  function fetchedNow(): [string, number][] | undefined {
    if (!resources) return undefined
    noteFetched(resources.takeRecords())
    // A file fetched a moment ago (a hot update) may not be on screen yet: it counts as fetched when it was before.
    // So does everything fetched since a hot update arrived that is not applied yet.
    const shown = Math.min(Date.now() - 250, updatingSince ? Date.now() - (performance.now() - updatingSince) : Infinity)
    return [...fetched].map(([path, [last, before]]) => [path, last <= shown ? last : before])
  }

  // ---- snapshots: a picture the canvas shows while this frame does not run ----------------------

  // Images from other sites are read here, not by the snapshot library, to know which could not be: a site that sends
  // no CORS headers lets its images be shown, not read. Those are missing from the picture, and the canvas is told
  // where they are so it can show them over it (snapshot-images.ts).
  /** Image addresses that could not be read (asked once, not at every snapshot), and ones that could. */
  const unreadable = new Set<string>()
  const readable = new Set<string>()
  /** A transparent pixel: what the picture gets in place of an image that cannot be read, or is not in it. */
  const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  /** Of the snapshot being taken: is this image only in parts of the page that are left out of it? */
  let unseen: (url: string) => boolean = () => false
  async function readImage(url: string): Promise<string | false> {
    if (unseen(url)) return NOTHING
    // This site's own images: the library reads them its usual way.
    if (!otherSite(url)) return false
    if (unreadable.has(url)) return NOTHING
    const stop = new AbortController()
    const timer = setTimeout(() => stop.abort(), 8000)
    try {
      const r = await fetch(url, { cache: 'force-cache', signal: stop.signal })
      if (!r.ok) throw new Error(String(r.status))
      const blob = await r.blob()
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
      readable.add(url)
      return data
    } catch {
      unreadable.add(url)
      return NOTHING
    } finally {
      clearTimeout(timer)
    }
  }

  /** Set by the canvas when it wants snapshots; each one is labelled with the key it was taken for. */
  let snapshotKey: string | undefined
  /** How sharp the canvas wants them: picture pixels per frame pixel. Unset: the small picture older shells expect. */
  let snapshotScale: number | undefined
  let snapshotTimer: ReturnType<typeof setTimeout> | undefined
  let snapping = false
  let snapAgain = false
  /**
   * A picture is taken a while after the page last changed (700 ms after mounting, 800 ms after a change in the first
   * seconds), not the moment the page has settled. What a script draws on a `<canvas>` is no change to the page, and
   * a chart that grows in was caught on its way when pictures were taken at settling: in 2 of the 214 frames of a real
   * project, one of them with a line that ended at 26 where its data says 31. A picture is kept until the frame's files
   * change, so a wrong one stays. Taking both, an early one to show and this one to keep, cost 40 to 55% more CPU on a
   * first visit and filled the canvas no sooner: a frame on screen shows itself, not its picture, once it has settled.
   */
  function scheduleSnapshot(delay = 700) {
    if (!snapshotKey || !embedded) return
    clearTimeout(snapshotTimer)
    snapshotTimer = setTimeout(() => {
      // No component in the page yet: it is still being loaded, and what there is to take a picture of is an empty
      // page. Mounting it asks for the picture.
      if (!app) return
      // Not in the middle of a wheel gesture: taking a picture holds this frame's main thread for a moment, and a
      // gesture this frame forwards to the canvas would stop with it.
      if (standIn || performance.now() - lastWheel < 300) scheduleSnapshot(300)
      else if (beingMeasured() || updating()) scheduleSnapshot(150)
      // Nothing is drawn yet: what the component shows is still on its way, and a picture now would be a blank one
      // that the canvas keeps (settle.ts). Not for ever: a component may show nothing.
      else if (empty() && performance.now() - mountedAt < EMPTY_MS) scheduleSnapshot(250)
      else void takeSnapshot()
    }, delay)
  }
  async function takeSnapshot() {
    if (!app) return
    if (snapping) return void (snapAgain = true)
    snapping = true
    const key = snapshotKey!
    measure()
    const width = window.innerWidth
    const height = window.innerHeight
    // Before the picture, not after: what is fetched while it is taken is not in it.
    const deps = fetchedNow()
    try {
      await document.fonts?.ready
      const { createContext, domToBlob } = await import('modern-screenshot')
      // The part of the page in view, scrolled as it is.
      const { scrollX, scrollY } = window
      const scale = snapshotScaleFor(width, height, snapshotScale)
      // Where the other sites' images are now, as the picture is taken: which of them it lacks is known after.
      const others = imagesInView(width, height, (src) => !readable.has(src))
      // Laid out as the page itself is. A browser lays a page out in device pixels (to it the screen's density is a
      // zoom), but the copy a picture is made from is laid out at 1 and then enlarged: on a dense screen its text sat
      // up to half a pixel off, and could wrap differently. So the copy gets the page's zoom, and the picture is
      // scaled from that size.
      // (A browser without CSS `zoom`, Firefox before 126, takes it as before.)
      const density = CSS.supports?.('zoom', '2') ? window.devicePixelRatio || 1 : 1
      // Not what is below or right of the view: a long page or list would otherwise be copied whole. (What is above
      // or left stays: leaving it out would move up what is in view.)
      const view = viewFilter(width, height)
      unseen = view.unseen
      // Fields show what they hold (snapshot-forms.ts).
      const fields = formFields()
      /** The fonts the picture needs (the library's own list, once it has one). */
      let fonts = new Map<string, Set<string>>()
      const context = await createContext(document.documentElement, {
        autoDestruct: true,
        width: width * density,
        height: height * density,
        // (The library rounds the picture's size down: a hair over, so a whole number stays one.)
        scale: scale / density + 1e-9,
        type: 'image/webp',
        quality: 0.8,
        // Each element is copied with its computed style, one property at a time, and that is most of the work: only
        // the properties a still picture shows are copied (snapshot-style.ts).
        includeStyleProperties: pictureProperties(),
        fetchFn: readImage,
        style: { width: `${width}px`, height: `${height}px`, zoom: String(density), ...(scrollX || scrollY ? { transform: `translate(${-scrollX}px, ${-scrollY}px)` } : {}) },
        filter: (node) => {
          const keep = view.keep(node)
          if (keep) fields.seen(node)
          return keep
        },
        onCloneEachNode: (cloned) => {
          fields.copied(cloned, fonts)
          // Boxes as wide and tall as the page's own (snapshot-sizes.ts).
          exactSizes(cloned)
        },
        onCreateForeignObjectSvg: fields.finish,
      })
      fonts = context.fontFamilies
      const image = await domToBlob(context)
      const images = others.filter((o) => unreadable.has(o.src))
      post({ type: 'snapshot', key, image, width, height, scale, deps, ...(images.length ? { images } : {}) } as never)
    } catch (err) {
      post({ type: 'snapshot', key, width, height, error: err instanceof Error ? err.message : String(err) } as never)
    } finally {
      snapping = false
      if (snapAgain) {
        snapAgain = false
        scheduleSnapshot(100)
      }
    }
  }
  // Content that arrives just after mounting (data, lazy parts) is in the picture: changes in the first seconds
  // take it again. Later changes come from hot updates and the canvas; a clock ticking forever does not.
  // The same quiet tells the canvas the frame has settled (`settled`): it then swaps its snapshot for the live frame.
  let quiet: ReturnType<typeof setTimeout> | undefined
  let settledSent = false
  /** When the page first showed something since the component was mounted (0: not yet). */
  let shownAt = 0
  /** The snapshot library keeps a hidden frame of its own in the page while it works: that is not the page changing. */
  const ours = (node: Node) => node instanceof Element && node.id.startsWith('__SANDBOX__')
  /** Has a box of some size. */
  const hasBox = (el: Element) => {
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.height > 0
  }
  /** Nothing is drawn yet (settle.ts). */
  const empty = () => showsNothing(root, document.body.children, hasBox, ours)
  const sendSettled = (anyway?: unknown) => {
    if (settledSent) return
    // Nothing to show yet: the canvas keeps the frame covered until there is (a change to the page asks again), or
    // until the two seconds are over.
    if (anyway !== true && empty()) return
    settledSent = true
    clearTimeout(quiet)
    // After the next paint, so what the canvas uncovers is drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => post({ type: 'settled' } as never)))
  }
  const settle = new MutationObserver((records) => {
    if (records.every((r) => (r.type === 'childList' ? [...r.addedNodes, ...r.removedNodes].every(ours) : ours(r.target)))) return
    if (!shownAt && !empty()) shownAt = performance.now()
    measureSoon()
    scheduleSnapshot(800)
    if (!settledSent) {
      clearTimeout(quiet)
      quiet = setTimeout(sendSettled, 250)
    }
  })
  let settleUntil: ReturnType<typeof setTimeout> | undefined
  function watchSettle() {
    settle.disconnect()
    clearTimeout(settleUntil)
    clearTimeout(quiet)
    settledSent = false
    // The whole page, not the component's root alone: a dialog, a menu or a toast is usually drawn in <body>
    // (teleported), and a snapshot taken before it had opened showed the frame without it.
    settle.observe(document.body ?? root, { subtree: true, childList: true, characterData: true, attributes: true })
    shownAt = empty() ? 0 : performance.now()
    // For a while from when there is something to see, however late that is (settle.ts).
    const watch = () => {
      const now = performance.now()
      if (!shownAt && !empty()) shownAt = now
      if (stillSettling(now, mountedAt, shownAt)) settleUntil = setTimeout(watch, 500)
      else settle.disconnect()
    }
    settleUntil = setTimeout(watch, 500)
    // Quiet for 250 ms once fonts are in, and at most 2 s in all.
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      // Text takes its real width once its font is in.
      measureSoon()
      if (!settledSent) quiet = setTimeout(sendSettled, 250)
    })
    setTimeout(() => sendSettled(true), 2000)
  }
  /** The page's style sheets when the hot update arrived (see `sameAsBefore`). */
  let stylesBefore = 0
  /** Hot updates that arrived and are not applied yet: they can overlap. */
  let updates = 0
  onHotUpdateStart?.(() => {
    // The first of them (or the one before never ended): this is the page as it was.
    if (!updating()) {
      updates = 0
      updatingSince = performance.now()
      stylesBefore = stylesNow()
    }
    updates++
  })
  onHotUpdate?.(() => {
    // The page is itself again when the last of them is applied.
    if (--updates > 0) return
    updates = 0
    const since = updatingSince
    updatingSince = 0
    // The dev server sends an update to every page it has open, and every running frame used to take a new snapshot
    // at every save. One that changed nothing here does not need one. (Should this be wrong about a frame whose files
    // did change, the canvas asks that frame for a snapshot itself: see `codeChanged` in the shell.)
    if (since && sameAsBefore(since)) return
    // (A frame at rest runs for a while again, so that what changed is seen as it moves.)
    post({ type: 'hmr' } as never)
    measureSoon()
    scheduleSnapshot()
  })
  window.addEventListener('resize', () => scheduleSnapshot(500))
  // An image that arrives changes the size of what holds it. (`load` does not bubble: caught on the way down.)
  document.addEventListener('load', measureSoon, true)
  // Someone used the frame (opened a menu, typed, scrolled): the picture shows it as it is now. Soon: the picture
  // stands in for the frame as soon as the canvas moves.
  for (const type of ['pointerup', 'keyup', 'scroll'] as const) window.addEventListener(type, () => scheduleSnapshot(600), { capture: true, passive: true })

  async function mount(file: string, exportName?: string) {
    app?.unmount()
    app = null
    try {
      const component = await load(file, exportName)
      app = createApp({ render: () => h(component, props) })
      app.config.errorHandler = (err) => post({ type: 'error', message: String(err) } as never)
      setup?.(app, context())
      app.mount(root)
      observer.observe(root, { box: 'border-box' })
      mountedAt = performance.now()
      sized = ''
      measure()
      // A component that has just been mounted runs: the canvas says again when it is to rest.
      rest(false)
      post({ type: 'ready' } as never)
      watchSettle()
      scheduleSnapshot()
    } catch (err) {
      fail(err)
    }
  }

  // ---- prototypes: the routes run as a working app ---------------------------------------------

  let prototype: Prototype | null = null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let router: any = null

  async function mountPrototype(p: Prototype, start = p.start || '/') {
    prototype = p
    app?.unmount()
    app = null
    try {
      if (!loadRouter) throw new Error('Prototypes need vue-router. Install it in your project: npm i vue-router')
      if (!p.routes.length) throw new Error('This prototype has no screens yet. Add a route in the Prototype tab, or ask Claude Code / Codex to build it from your designs.')
      const vr = await loadRouter()
      const NotFound = { render: () => h('div', { style: 'padding:24px;font:14px/1.5 system-ui;color:#64748b' }, `No screen matches ${router?.currentRoute.value.fullPath ?? ''}`) }
      const routes = [
        ...p.routes.map((r) => ({ path: r.path, component: () => load(r.source.file, r.source.export) })),
        { path: '/:pathMatch(.*)*', component: NotFound },
      ]
      // Hash history: the address and the back button work as on a website. Set the start route first, without a
      // history entry: the hash history reads the address when it is created.
      if (!location.hash || location.hash === '#') window.history.replaceState(window.history.state, '', `${location.pathname}${location.search}#${start}`)
      router = vr.createRouter({ history: vr.createWebHashHistory(), routes })
      router.afterEach(() => {
        // vue-router keeps its own back/forward entries in history.state.
        const state = (window.history.state ?? {}) as { back?: unknown; forward?: unknown }
        post({ type: 'route', path: router.currentRoute.value.fullPath, canBack: state.back != null, canForward: state.forward != null } as never)
        window.scrollTo(0, 0)
      })
      const layout = p.layout ? await load(p.layout.file, p.layout.export) : vr.RouterView
      app = createApp({ render: () => h(layout, props) })
      app.config.errorHandler = (err) => post({ type: 'error', message: String(err) } as never)
      setup?.(app, context())
      // After `setup`, so this router wins even if the project's setup installs one of its own.
      app.use(router)
      await router.isReady()
      app.mount(root)
      post({ type: 'ready' } as never)
    } catch (err) {
      fail(err)
    }
  }

  function navigate(action: 'push' | 'back' | 'forward' | 'reload', path?: string) {
    if (!prototype || !router) return
    if (action === 'reload') return void mountPrototype(prototype, router.currentRoute.value.fullPath)
    if (action === 'back') router.back()
    else if (action === 'forward') router.forward()
    else if (path) router.push(path.startsWith('/') ? path : '/' + path).catch(fail)
  }

  // ---- running on its own -----------------------------------------------------------------------

  const getJson = async <T,>(url: string): Promise<T> => {
    const r = await fetch(url)
    const body = (await r.json()) as T & { error?: string }
    if (!r.ok) throw new Error(body.error ?? `request failed (${r.status})`)
    return body
  }

  /** The prototype file changed (the designer, or Claude Code / Codex, edited its screens): rebuild, staying put. */
  function watchPrototype(name: string) {
    const events = new EventSource('/__moorp/api/events')
    events.onmessage = async (e) => {
      try {
        const msg = JSON.parse(e.data) as { type?: string; path?: string }
        if (msg.type !== 'prototype' || msg.path !== name) return
        const body = await getJson<{ prototype: Prototype | null; errors: string[] }>('/__moorp/api/prototype?path=' + encodeURIComponent(name))
        if (!body.prototype) return fail(new Error(`Prototype "${name}" is invalid: ${body.errors.join('; ')}`))
        if (JSON.stringify(body.prototype) === JSON.stringify(prototype)) return
        await mountPrototype(body.prototype, router?.currentRoute.value.fullPath)
      } catch (err) {
        fail(err)
      }
    }
    window.addEventListener('pagehide', () => events.close())
  }

  async function startStandalone() {
    try {
      if (prototypeName) {
        const body = await getJson<{ prototype: Prototype | null; errors: string[] }>('/__moorp/api/prototype?path=' + encodeURIComponent(prototypeName))
        if (!body.prototype) throw new Error(`Prototype "${prototypeName}" is invalid: ${body.errors.join('; ')}`)
        frameId = prototypeName
        frameType = 'prototype'
        page = true
        document.title = prototypeName
        applyPresentation()
        watchPrototype(prototypeName)
        return await mountPrototype(body.prototype)
      }
      const canvasPath = query.get('canvas')!
      const body = await getJson<{ canvas: { frames: Frame[] } | null }>('/__moorp/api/canvas?path=' + encodeURIComponent(canvasPath))
      const frame = body.canvas?.frames.find((f) => f.id === query.get('frame'))
      if (!frame) throw new Error(`No frame "${query.get('frame')}" in canvas "${canvasPath}".`)
      if (!frame.source) throw new Error('Only frames that show a .vue file can be opened on their own.')
      frameId = frame.id
      page = frame.type === 'page'
      scenario = frame.scenario
      document.title = frame.name
      setProps(frame.props)
      applyPresentation(frame.presentation)
      await mount(frame.source.file, frame.source.export)
    } catch (err) {
      fail(err)
    }
  }

  const onMessage = (event: MessageEvent) => {
    if (event.source !== window.parent || !canvasOrigins.includes(event.origin) || !isProtocolMessage(event.data)) return
    canvasOrigin ??= event.origin
    const msg = event.data
    if (msg.type === 'init') {
      frameId = msg.frameId
      hug = msg.hug
      hugWidth = msg.hug && !!msg.hugWidth
      // A page frame lays out like a web page: full width, and the document scrolls.
      page = !!msg.page
      scenario = msg.scenario
      snapshotKey = msg.snapshotKey
      snapshotScale = msg.snapshotScale
      applyPresentation(msg.presentation)
      setProps(msg.props)
      void mount(msg.source.file, msg.source.export)
    } else if (msg.type === 'active') {
      active = msg.active
    } else if (msg.type === 'paint') {
      // Two frames on: this document has then been drawn where the canvas shows it now.
      const { token } = msg
      requestAnimationFrame(() => requestAnimationFrame(() => post({ type: 'painted', token } as never)))
    } else if (msg.type === 'gesture') {
      standIn = msg.active
    } else if (msg.type === 'rest') {
      rest(msg.resting)
    } else if (msg.type === 'navigate') {
      navigate(msg.action, msg.path)
    } else if (msg.type === 'update') {
      applyPresentation(msg.presentation)
      setProps(msg.props)
      if (msg.snapshotKey) snapshotKey = msg.snapshotKey
      // Once the new props have rendered.
      measureSoon()
      scheduleSnapshot()
    } else if (msg.type === 'take-snapshot') {
      if (msg.scale) snapshotScale = Math.max(msg.scale, snapshotScale ?? 0)
      scheduleSnapshot(200)
    } else if (msg.type === 'dispose') {
      app?.unmount()
      app = null
    }
  }
  if (standalone) {
    void startStandalone()
    if (embedded) window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      app?.unmount()
    }
  }
  // The canvas owns the wheel, as in Figma: pinch / ctrl+wheel zooms it and a plain wheel pans it. Only a selected
  // (`active`) frame scrolls its own content, and only where there is something to scroll in that direction.
  // The choice is made once per gesture, so a list scrolled to its end does not start panning mid-swipe.
  let gesture: 'scroll' | 'pan' | null = null
  let gestureEnd: ReturnType<typeof setTimeout> | undefined
  const onWheel = (e: WheelEvent) => {
    lastWheel = performance.now()
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      post({ type: 'zoom', deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY } as never)
      return
    }
    // While it stands in for the pointer (below) the wheel is always the canvas's.
    gesture ??= !standIn && active && canScroll(e.target, e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, e.shiftKey && !e.deltaX ? 0 : e.deltaY) ? 'scroll' : 'pan'
    clearTimeout(gestureEnd)
    gestureEnd = setTimeout(() => (gesture = null), 200)
    if (gesture === 'scroll') return
    e.preventDefault()
    const sideways = e.shiftKey && !e.deltaX
    post({ type: 'pan', deltaX: sideways ? e.deltaY : e.deltaX, deltaY: sideways ? 0 : e.deltaY, deltaMode: e.deltaMode } as never)
  }
  // While the canvas moves with a gesture this frame forwards, the frame is hidden under its picture and kept under
  // the pointer (the browser sends the rest of the gesture only there). What is under the pointer on screen is then
  // something else: a press is not for the component. It goes to the canvas, which knows what is there.
  const PRESSES = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu'] as const
  /**
   * A press that began while this frame stood in is the canvas's to its end. The canvas ends the stand-in as soon as
   * it hears of the press, before the button is let go: the release and the click would otherwise reach the component.
   */
  let pressTaken = false
  let pressOver: ReturnType<typeof setTimeout> | undefined
  const onStandInPress = (e: Event) => {
    if (e.type === 'pointerdown') {
      clearTimeout(pressOver)
      pressTaken = standIn
    }
    if (!standIn && !pressTaken) return
    e.stopImmediatePropagation()
    e.preventDefault()
    if (e.type === 'pointerdown') post({ type: 'press', clientX: (e as PointerEvent).clientX, clientY: (e as PointerEvent).clientY } as never)
    // The click that belongs to a release comes in the same turn as the release: over after that.
    else if (e.type === 'pointerup') pressOver = setTimeout(() => (pressTaken = false))
  }
  // A press inside the frame selects it on the canvas (the component still gets the click).
  const onPointerDown = () => post({ type: 'focus' } as never)
  // Canvas shortcuts must keep working after a click inside a component moves focus into this iframe.
  // Forward only keys a component is unlikely to need, and never while the user is typing.
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null
    if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return
    // Space is the canvas hand tool, unless a control of the component (button, link) has keyboard focus.
    if (e.code === 'Space' && !t?.closest?.('button, a, summary, [role="button"]')) {
      e.preventDefault()
      if (!e.repeat) post({ type: 'space', down: true } as never)
      return
    }
    const mod = e.metaKey || e.ctrlKey
    const idle = t === document.body || t === document.documentElement
    const forward =
      (mod && !e.altKey && ['z', 'y', 'd', 'r', '=', '+', '-', '\\'].includes(e.key.toLowerCase())) ||
      (e.shiftKey && !mod && ['Digit0', 'Digit1', 'Digit2'].includes(e.code)) ||
      (idle && ['Escape', 'Delete', 'Backspace'].includes(e.key)) ||
      // Single-key canvas tools: F adds a frame, C turns on notes.
      (idle && !mod && !e.altKey && !e.shiftKey && ['c', 'f'].includes(e.key.toLowerCase()))
    if (!forward) return
    e.preventDefault() // otherwise the browser reloads, bookmarks or zooms the page
    post({ type: 'key', key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey } as never)
  }
  window.addEventListener('message', onMessage)
  window.addEventListener('wheel', onWheel, { passive: false })
  // Before `onPointerDown`: a press it stops does not select the frame either.
  for (const type of PRESSES) window.addEventListener(type, onStandInPress, true)
  // A press the browser took over (a scroll, a drag out of the window) has no release.
  const onPressCancelled = () => (pressTaken = false)
  window.addEventListener('pointercancel', onPressCancelled, true)
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('keydown', onKey)
  const onKeyUp = (e: KeyboardEvent) => e.code === 'Space' && post({ type: 'space', down: false } as never)
  window.addEventListener('keyup', onKeyUp)
  // Focus leaving the frame mid-press: the canvas would otherwise stay in hand mode.
  const onBlur = () => post({ type: 'space', down: false } as never)
  window.addEventListener('blur', onBlur)
  return () => {
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('message', onMessage)
    window.removeEventListener('wheel', onWheel)
    for (const type of PRESSES) window.removeEventListener(type, onStandInPress, true)
    window.removeEventListener('pointercancel', onPressCancelled, true)
    window.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('keydown', onKey)
    document.removeEventListener('load', measureSoon, true)
    clearTimeout(measureTimer)
    rest(false)
    observer.disconnect()
    resources?.disconnect()
    app?.unmount()
  }
}

/** Whether something under `start` can scroll by (dx, dy): an overflow auto/scroll element, or the page, with room left. */
function canScroll(start: EventTarget | null, dx: number, dy: number): boolean {
  for (let el = start instanceof Element ? start : null; el; el = el.parentElement) {
    const style = getComputedStyle(el)
    const root = el === document.scrollingElement
    const can = (overflow: string) => (root ? overflow !== 'hidden' && overflow !== 'clip' : overflow === 'auto' || overflow === 'scroll')
    if (dy && el.scrollHeight > el.clientHeight + 1 && can(style.overflowY)) {
      if (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true
    }
    if (dx && el.scrollWidth > el.clientWidth + 1 && can(style.overflowX)) {
      if (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true
    }
  }
  return false
}

export { useTable, resetTables } from './table.js'
