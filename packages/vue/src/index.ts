import { createApp, h, reactive, type App, type Component } from 'vue'
import { PROTOCOL, isProtocolMessage, type Frame, type Presentation, type PreviewToShell, type Prototype } from '@moorp/core'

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
}

/** Boots a preview iframe: waits for `init`, mounts the component, reports size and errors to the shell. */
export function startPreview({ load, setup, root, loadRouter, onHotUpdate }: PreviewOptions): () => void {
  let app: App | null = null
  let frameId = ''
  // Running on its own, like a real website: `?prototype=<name>` runs a prototype (in the Prototype tab, a page frame
  // or a browser tab); `?canvas=<path>&frame=<id>` shows one design frame in a tab.
  const query = new URLSearchParams(location.search)
  const prototypeName = query.get('prototype')
  const standalone = !!prototypeName || (!!query.get('canvas') && !!query.get('frame'))
  const embedded = window.parent !== window
  const post = (msg: Omit<PreviewToShell, 'protocol' | 'frameId'> & { type: PreviewToShell['type'] }) => {
    if (standalone && msg.type === 'error') showError((msg as { message?: string }).message ?? '')
    if (!embedded) return
    window.parent.postMessage({ protocol: PROTOCOL, frameId, ...msg }, '*')
  }
  function showError(message: string) {
    root.innerHTML = ''
    const pre = document.createElement('pre')
    pre.style.cssText = 'margin:24px;padding:16px;border-radius:8px;background:#fef2f2;color:#991b1b;font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap'
    pre.textContent = message
    root.append(pre)
  }

  // Border box, so frame padding counts towards the size a hug frame reports.
  const observer = new ResizeObserver(([entry]) => {
    const box = entry?.borderBoxSize?.[0]
    if (entry) post({ type: 'size', width: box?.inlineSize ?? entry.contentRect.width, height: box?.blockSize ?? entry.contentRect.height } as never)
  })

  let hug = false
  /** Selected on the canvas: a wheel may scroll the component instead of panning. */
  let active = false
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

  // ---- snapshots: a picture the canvas shows while this frame does not run ----------------------

  /** Set by the canvas when it wants snapshots; each one is labelled with the key it was taken for. */
  let snapshotKey: string | undefined
  let snapshotTimer: ReturnType<typeof setTimeout> | undefined
  let snapping = false
  let snapAgain = false
  function scheduleSnapshot(delay = 700) {
    if (!snapshotKey || !embedded) return
    clearTimeout(snapshotTimer)
    snapshotTimer = setTimeout(() => void takeSnapshot(), delay)
  }
  async function takeSnapshot() {
    if (snapping) return void (snapAgain = true)
    snapping = true
    const key = snapshotKey!
    const width = window.innerWidth
    const height = window.innerHeight
    try {
      await document.fonts?.ready
      const { domToBlob } = await import('modern-screenshot')
      // The part of the page in view, scrolled as it is.
      const { scrollX, scrollY } = window
      const image = await domToBlob(document.documentElement, {
        width,
        height,
        // Shown zoomed out or while zooming: about 960 device pixels wide is plenty, and keeps it quick.
        scale: Math.min(1, SNAPSHOT_WIDTH / Math.max(1, width)),
        type: 'image/webp',
        quality: 0.8,
        ...(scrollX || scrollY ? { style: { transform: `translate(${-scrollX}px, ${-scrollY}px)` } } : {}),
        // Not what is below or right of the view: a long page or list would otherwise be copied whole. (What is
        // above or left stays: leaving it out would move up what is in view.)
        filter: (node) => !(node instanceof Element) || !pastView(node, width, height),
      })
      post({ type: 'snapshot', key, image, width, height } as never)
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
  const sendSettled = () => {
    if (settledSent) return
    settledSent = true
    clearTimeout(quiet)
    // After the next paint, so what the canvas uncovers is drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => post({ type: 'settled' } as never)))
  }
  const settle = new MutationObserver(() => {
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
    settle.observe(root, { subtree: true, childList: true, characterData: true, attributes: true })
    settleUntil = setTimeout(() => settle.disconnect(), 5000)
    // Quiet for 250 ms once fonts are in, and at most 2 s in all.
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (!settledSent) quiet = setTimeout(sendSettled, 250)
    })
    setTimeout(sendSettled, 2000)
  }
  onHotUpdate?.(() => scheduleSnapshot())
  window.addEventListener('resize', () => scheduleSnapshot(500))
  // Someone used the frame (opened a menu, typed, scrolled): the picture shows it as it is now.
  for (const type of ['pointerup', 'keyup', 'scroll'] as const) window.addEventListener(type, () => scheduleSnapshot(1000), { capture: true, passive: true })

  async function mount(file: string, exportName?: string) {
    app?.unmount()
    try {
      const component = await load(file, exportName)
      app = createApp({ render: () => h(component, props) })
      app.config.errorHandler = (err) => post({ type: 'error', message: String(err) } as never)
      setup?.(app, context())
      app.mount(root)
      observer.observe(root, { box: 'border-box' })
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
    if (!isProtocolMessage(event.data)) return
    const msg = event.data
    if (msg.type === 'init') {
      frameId = msg.frameId
      hug = msg.hug
      // A page frame lays out like a web page: full width, and the document scrolls.
      page = !!msg.page
      scenario = msg.scenario
      snapshotKey = msg.snapshotKey
      applyPresentation(msg.presentation)
      setProps(msg.props)
      void mount(msg.source.file, msg.source.export)
    } else if (msg.type === 'active') {
      active = msg.active
    } else if (msg.type === 'navigate') {
      navigate(msg.action, msg.path)
    } else if (msg.type === 'update') {
      applyPresentation(msg.presentation)
      setProps(msg.props)
      if (msg.snapshotKey) snapshotKey = msg.snapshotKey
      scheduleSnapshot()
    } else if (msg.type === 'take-snapshot') {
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
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      post({ type: 'zoom', deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY } as never)
      return
    }
    gesture ??= active && canScroll(e.target, e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, e.shiftKey && !e.deltaX ? 0 : e.deltaY) ? 'scroll' : 'pan'
    clearTimeout(gestureEnd)
    gestureEnd = setTimeout(() => (gesture = null), 200)
    if (gesture === 'scroll') return
    e.preventDefault()
    const sideways = e.shiftKey && !e.deltaX
    post({ type: 'pan', deltaX: sideways ? e.deltaY : e.deltaX, deltaY: sideways ? 0 : e.deltaY, deltaMode: e.deltaMode } as never)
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
    window.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('keydown', onKey)
    observer.disconnect()
    app?.unmount()
  }
}

const SNAPSHOT_WIDTH = 960

/** Whether an element starts below or right of the viewport. Elements with no box (head, display: contents) do not. */
function pastView(el: Element, width: number, height: number): boolean {
  const r = el.getBoundingClientRect()
  if (!r.width && !r.height) return false
  return r.top > height || r.left > width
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
