import { computed, isReactive, reactive, watch, type ComputedRef } from 'vue'
import { MEASURE_SIZE, snapshotImages, snapshotScaleFor, type Frame, type SnapshotImage } from '@moorp/core'
import { api } from './api.ts'
import { motion } from './camera.ts'
import { plan, type Status } from './frame-loading.ts'
import { lanes } from './lanes.ts'
import { keepSize, keepSnapshot, readCanvas } from './preview-cache.ts'
import { state } from './store.ts'

/**
 * Live state of the frames' previews, shared by the canvas (which decides what runs, see `frame-loading.ts`) and each
 * FrameBox (which runs it and reports back).
 */
export const previews = reactive({
  /** Frames whose iframe exists: loading, or ready. */
  live: {} as Record<string, Status>,
  /** Size a hug frame's content reported, kept when the frame unloads so it keeps its place on the canvas. */
  sizes: {} as Record<string, { key: string; w: number; h: number }>,
  /** Last picture of each frame, shown while it does not run (zoomed out, or not loaded yet). */
  snapshots: {} as Record<string, Snapshot>,
  /** Frames whose preview could not take a snapshot of what it shows now (keyed like `contentKey`). */
  noSnapshot: {} as Record<string, string>,
  /** Bumped for a running frame whose code changed: it takes a new snapshot. */
  retake: {} as Record<string, number>,
  /** Zoomed out: frames show snapshots (decided with two thresholds, see frame-loading.ts). */
  overview: false,
})

/**
 * `scale`: picture pixels per frame pixel. `width` and `height`: the frame's size when it was taken. `images`: what
 * the picture could not hold (other sites' images that may be shown but not copied), drawn over it.
 */
export type Snapshot = { url: string; key: string; width: number; height: number; scale: number; stale: boolean; images: SnapshotImage[] }

const keyOf = (f: Frame) => JSON.stringify([f.type, f.source, f.url, f.scenario, f.width, f.height, f.presentation ?? null, f.props ?? null])
const keys = new WeakMap<Frame, ComputedRef<string>>()

/**
 * Everything that changes what a frame shows. A snapshot taken for another key is out of date.
 * Kept per frame until one of those values changes: it is asked for every frame at every step of the scheduler, and a
 * frame's props can be a large table of mock data.
 */
export function contentKey(f: Frame): string {
  if (!isReactive(f)) return keyOf(f)
  let key = keys.get(f)
  if (!key) keys.set(f, (key = computed(() => keyOf(f))))
  return key.value
}

/** Sharper pictures than this are not taken: twice the frame's size covers a high-density screen at 100%. */
const MAX_SCALE = 2

/**
 * How sharp a frame's picture should be, in picture pixels per frame pixel: enough for the zoom the frame is looked at
 * now. The picture stands in for the running frame whenever the view moves, so it must not look softer than it; a
 * frame only ever seen zoomed out keeps a small one, which is quicker to take, keep and draw.
 *
 * Never more than a preview gives for a frame of this size (`snapshotScaleFor`: a very large frame gets a softer
 * picture): asked for more, it would be asked again each time the view came to rest.
 */
export function pictureScale(frameWidth: number, frameHeight: number): number {
  const small = snapshotScaleFor(frameWidth, frameHeight)
  const need = state.view.s * Math.min(MAX_SCALE, window.devicePixelRatio || 1)
  if (need <= small * 1.05) return small
  // In a few steps, so a small change of zoom does not ask for a new picture.
  const step = [1, 1.5, MAX_SCALE].find((step) => need <= step * 1.05) ?? MAX_SCALE
  return snapshotScaleFor(frameWidth, frameHeight, step)
}

/** Frames that draw a .vue file through Moorp's preview, which can take snapshots (older URL frames cannot). */
export const canSnapshot = (f: Frame) => !!f.source

export function isFresh(f: Frame): boolean {
  const s = previews.snapshots[f.id]
  return !!s && !s.stale && s.key === contentKey(f)
}

/** Everything that needs a fresh preview document (the rest, presentation and props, is updated in place). */
export function reloadKeyOf(f: Frame): string {
  // The theme is applied live, but a project `preview.ts` reads it once in setup(app, context): then it needs a reload too.
  const theme = state.info?.hasPreviewSetup ? (f.presentation?.theme ?? 'light') : ''
  const shows = !!(f.source || f.url)
  return JSON.stringify([f.type, f.url, f.source, f.scenario, f.type === 'design' && shows && f.width === 'hug', f.type === 'design' && shows && f.height === 'hug', theme])
}

/** A hug frame measures its content in a large viewport, out of sight, before it shows at the measured size. */
export { MEASURE_SIZE }

/**
 * Size the canvas uses for a frame: its own, the last measured hug size, or a small placeholder until a hug frame has
 * been measured (`measuring`: its preview then runs out of sight, in a MEASURE_SIZE viewport).
 */
export function frameSize(f: Frame): { w: number; h: number; measuring: boolean } {
  const shows = !!(f.source || f.url)
  const m = previews.sizes[f.id]
  const known = m && m.key === reloadKeyOf(f) ? m : null
  const hug = f.type === 'design' && shows && (f.width === 'hug' || f.height === 'hug')
  const w = typeof f.width === 'number' ? f.width : !shows ? 240 : (known?.w ?? 240)
  const h = typeof f.height === 'number' ? f.height : !shows ? 120 : (known?.h ?? 160)
  return { w, h, measuring: hug && !known }
}

export function setMeasured(f: Frame, w: number, h: number) {
  const key = reloadKeyOf(f)
  const m = previews.sizes[f.id]
  if (m && m.key === key && m.w === w && m.h === h) return
  previews.sizes[f.id] = { key, w, h }
  if (state.current) keepSize(state.current, f.id, { key, w, h })
}

export function markLoading(id: string) {
  if (previews.live[id]) previews.live[id] = 'loading'
}
export function markReady(id: string) {
  if (previews.live[id]) previews.live[id] = 'ready'
  replan()
}

type Taken = { canvas: string; frame: string; source: string | undefined; blob: Blob; key: string; width: number; height: number; scale: number; images: SnapshotImage[]; stale: boolean }
/** Pictures that arrived while the view was moving: shown when it rests (the last one of each frame). */
const waiting = new Map<string, Taken>()
/** The newest picture of each frame being decoded: one that finishes after a newer one is dropped. */
const decoding = new Map<string, Taken>()
/** The newest picture taken of each frame, and the one each frame shows. */
const latest = new Map<string, Taken>()
const shown = new Map<string, Taken>()

// ---- what a picture was taken from ----------------------------------------------------------------------------------
// With each snapshot a preview says what it had fetched from the dev server. The server turns that into a list of
// files and a fingerprint of them (their modification times and sizes: frame-deps.ts in the moorp package), kept
// here and beside the picture in the cache. Asking for the fingerprints again later tells which pictures are out of
// date without running a single frame: when a canvas opens, and after every save.

type Print = { files: string[]; hash: string }
/** Per frame. Not reactive (the lists are long). A frame without one is not known to be up to date. */
const prints = new Map<string, Print>()
/** The fingerprint at which each frame was last found behind its files (see `learn`). */
const behind = new Map<string, string>()

/**
 * The frames among `ids` whose files changed since their picture was taken, or whose files are not known.
 * Null when the server cannot tell: then any picture may be out of date.
 */
async function outOfDate(ids: string[]): Promise<Set<string> | null> {
  const files: string[] = []
  const index = new Map<string, number>()
  const frames: Record<string, number[]> = {}
  const had = new Map<string, string>()
  for (const id of ids) {
    const print = prints.get(id)
    if (!print) continue
    had.set(id, print.hash)
    frames[id] = print.files.map((file) => {
      let i = index.get(file)
      if (i === undefined) index.set(file, (i = files.push(file) - 1))
      return i
    })
  }
  if (!had.size) return new Set(ids)
  try {
    const hashes = await api.frameHashes(files, frames)
    return new Set(ids.filter((id) => !had.has(id) || hashes[id] !== had.get(id)))
  } catch {
    return null
  }
}

const retake = (id: string) => (previews.retake[id] = (previews.retake[id] ?? 0) + 1)

/** Find out what `taken` was taken from, and keep the picture with it. */
async function learn(taken: Taken, deps: [string, number][]) {
  const id = taken.frame
  let print: Print | null = null
  let isBehind = false
  try {
    const r = await api.frameDeps(deps)
    // A list without the frame's own file is not the frame's: the files could not be placed.
    if (!taken.source || !r.files.includes(taken.source)) print = null
    else if (r.current) print = { files: r.files, hash: r.hash }
    else if (behind.get(id) !== r.hash) {
      behind.set(id, r.hash)
      isBehind = true
    }
  } catch {
    /* a server that cannot tell: the picture is kept without */
  }
  // A newer picture of this frame arrived meanwhile, or another canvas is open: this one is not kept.
  if (latest.get(id) !== taken || state.current !== taken.canvas) return
  if (print) {
    prints.set(id, print)
    behind.delete(id)
  } else prints.delete(id)
  keepSnapshot(taken.canvas, id, { ...kept(taken), ...print })
  if (!isBehind) return
  // A file changed after the frame fetched it, so the picture may show the file as it was. It counts as out of date,
  // and a frame that still runs takes another (it has usually updated itself by then). Once per change: a clock that
  // is off must not make this go round.
  taken.stale = true
  const s = previews.snapshots[id]
  if (s && shown.get(id) === taken) s.stale = true
  if (previews.live[id]) retake(id)
  replan()
}

/** A picture as it is kept in the browser between visits. */
const kept = (t: Taken) => ({ blob: t.blob, key: t.key, width: t.width, height: t.height, scale: t.scale, ...(t.images.length ? { images: t.images } : {}) })

/**
 * A frame's preview took a picture (its `snapshot` message). `scale` is missing from adapters older than this shell
 * (they take the small one), and so are `deps` (what the preview had fetched then) and `images` (what the picture
 * could not hold).
 */
export function setSnapshot(f: Frame, m: { image: Blob; key: string; width: number; height: number; scale?: number; deps?: [string, number][]; images?: unknown }) {
  if (!state.current) return
  const { image: blob, key, width, height } = m
  const taken: Taken = { canvas: state.current, frame: f.id, source: f.source?.file, blob, key, width, height, scale: m.scale ?? snapshotScaleFor(width, height), images: snapshotImages(m.images), stale: false }
  delete previews.noSnapshot[f.id]
  latest.set(f.id, taken)
  if (m.deps?.length) void learn(taken, m.deps)
  else {
    prints.delete(f.id)
    keepSnapshot(taken.canvas, f.id, kept(taken))
  }
  // Swapping a picture draws it again: not while the view moves.
  if (motion.moving) waiting.set(f.id, taken)
  else showSnapshot(f.id, taken)
}

function showSnapshot(id: string, taken: Taken) {
  const url = URL.createObjectURL(taken.blob)
  decoding.set(id, taken)
  const show = () => {
    if (decoding.get(id) !== taken) return URL.revokeObjectURL(url)
    decoding.delete(id)
    if (state.current !== taken.canvas) return URL.revokeObjectURL(url)
    // The view began to move while it was decoded: shown when it rests, like one that arrives now (unless a newer
    // one waits already).
    if (motion.moving) {
      URL.revokeObjectURL(url)
      if (latest.get(id) === taken) waiting.set(id, taken)
      return
    }
    const old = previews.snapshots[id]
    previews.snapshots[id] = { url, key: taken.key, width: taken.width, height: taken.height, scale: taken.scale, stale: taken.stale, images: taken.images }
    shown.set(id, taken)
    if (old) URL.revokeObjectURL(old.url)
    replan()
  }
  // Decoded before it replaces the one on screen, so the swap never shows a frame without its picture.
  const img = new Image()
  img.src = url
  img.decode().then(show, show)
}
export function snapshotFailed(f: Frame) {
  previews.noSnapshot[f.id] = contentKey(f)
  replan()
}

let checking = 0
/**
 * Project files changed. The pictures taken from them are out of date: a running frame takes a new one (it updates
 * itself), the others are taken again in the background. Pictures taken from other files stay as they are.
 */
export async function codeChanged() {
  const check = ++checking
  const ids = Object.keys(previews.snapshots)
  const changed = await outOfDate(ids)
  // Another change came meanwhile: that one asks again, about everything.
  if (check !== checking) return
  for (const id of ids) {
    const s = previews.snapshots[id]
    if (!s || (changed && !changed.has(id))) continue
    prints.delete(id)
    if (previews.live[id]) retake(id)
    else s.stale = true
  }
  replan()
}

// ---- the scheduler -----------------------------------------------------------------------------

const lastWanted = new Map<string, number>()
let raf = 0
let lingerTimer: ReturnType<typeof setTimeout> | undefined
/** While the kept snapshots of a canvas that just opened are read: deciding now would load frames that have one. */
let restoring = false

/** Decide again on the next animation frame (batched: panning changes the view every frame). */
export function replan() {
  if (!raf) raf = requestAnimationFrame(run)
}

function run() {
  raf = 0
  clearTimeout(lingerTimer)
  if (!lanes.ready || !state.canvas || restoring) return
  // While the view moves nothing starts and nothing stops: every frame shows its picture then, and loading one is
  // work for the whole machine. It is decided again as soon as the view rests (see `startScheduler`).
  if (motion.moving) return
  const frames = state.canvas.frames.filter((f) => f.source || f.url)
  const rects = frames.map((f) => {
    const { w, h } = frameSize(f)
    return { id: f.id, x: f.x, y: f.y, w, h }
  })
  const fresh = new Set(frames.filter(isFresh).map((f) => f.id))
  const pictured = new Set(frames.filter((f) => previews.snapshots[f.id]).map((f) => f.id))
  const snapshottable = new Set(frames.filter((f) => canSnapshot(f) && previews.noSnapshot[f.id] !== contentKey(f)).map((f) => f.id))
  const now = performance.now()
  const result = plan({
    frames: rects,
    view: state.view,
    viewport: state.viewport,
    selected: state.selected,
    live: new Map(Object.entries(previews.live)),
    fresh,
    pictured,
    wasOverview: previews.overview,
    snapshots: snapshottable,
    lastWanted,
    now,
    // Without lanes every preview runs on the canvas's own thread: load fewer at once, so it stays responsive.
    limits: lanes.template ? {} : { concurrency: 2, background: 1 },
  })
  previews.overview = result.overview
  for (const id of result.wanted) lastWanted.set(id, now)
  for (const id of Object.keys(previews.live)) if (!result.live.has(id)) delete previews.live[id]
  for (const id of result.live) if (!previews.live[id]) previews.live[id] = 'loading'
  if (result.lingering) lingerTimer = setTimeout(replan, 1000)
}

/** Called once by the canvas: decide again whenever the view, the frames or the selection change. */
export function startScheduler(): () => void {
  const stopView = watch(() => [state.view.tx, state.view.ty, state.view.s, state.viewport.w, state.viewport.h, state.selected, lanes.ready], replan, { immediate: true })
  // On its own: watched deeply (a frame's position, size, source or props), which must not be redone at every step
  // of a pan.
  const stopFrames = watch(() => state.canvas?.frames, replan, { deep: true })
  // The view came to rest: show the pictures that arrived meanwhile, and decide again.
  const stopMotion = watch(
    () => motion.moving,
    (moving) => {
      if (moving) return
      for (const [id, taken] of waiting) showSnapshot(id, taken)
      waiting.clear()
      replan()
    },
  )
  const stop = () => {
    stopView()
    stopFrames()
    stopMotion()
  }
  // Another canvas: nothing of the old one runs (frame ids repeat across canvases). Its own kept snapshots and sizes
  // show at once, marked out of date: they are replaced in the background.
  let opened = 0
  const stopCanvas = watch(
    () => [state.current, !!state.canvas] as const,
    async ([path, loaded], old) => {
      if (old && old[0] === path) {
        if (!loaded || old[1]) return
      } else {
        for (const id of Object.keys(previews.live)) delete previews.live[id]
        for (const s of Object.values(previews.snapshots)) URL.revokeObjectURL(s.url)
        for (const key of ['sizes', 'snapshots', 'noSnapshot', 'retake'] as const) for (const id of Object.keys(previews[key])) delete previews[key][id]
        for (const kept of [waiting, decoding, latest, shown, prints, behind, lastWanted]) kept.clear()
      }
      if (!path || !loaded || !state.canvas) return
      const visit = ++opened
      restoring = true
      const done = () => {
        if (visit !== opened) return
        restoring = false
        replan()
      }
      const timeout = setTimeout(done, 800) // a slow disk or server must not hold the canvas back
      try {
        const kept = await readCanvas(path, new Set(state.canvas.frames.map((f) => f.id)))
        if (visit !== opened || state.current !== path) return
        for (const r of kept.sizes) previews.sizes[r.frame] ??= r.value
        const restored = new Map<string, Print>()
        for (const r of kept.snapshots) {
          if (previews.snapshots[r.frame]) continue
          const { blob, key, width, height, scale, files, hash, images } = r.value
          previews.snapshots[r.frame] = { url: URL.createObjectURL(blob), key, width, height, scale: scale ?? snapshotScaleFor(width, height), stale: true, images: snapshotImages(images) }
          if (files && hash) {
            const print = { files, hash }
            restored.set(r.frame, print)
            prints.set(r.frame, print)
          }
        }
        // The kept pictures whose files are as they were are up to date. The others (and those kept without their
        // files) stay marked out of date, and are taken again in the background.
        if (restored.size) {
          const changed = await outOfDate([...restored.keys()])
          if (visit !== opened || state.current !== path) return
          for (const [id, print] of restored) {
            // A picture taken since then has its own answer.
            if (prints.get(id) !== print || shown.has(id)) continue
            const s = previews.snapshots[id]
            if (changed && !changed.has(id) && s) s.stale = false
            else prints.delete(id)
          }
        }
      } catch {
        /* nothing kept */
      } finally {
        clearTimeout(timeout)
        done()
      }
    },
    { immediate: true },
  )
  window.addEventListener('moorp:source', codeChanged)
  return () => {
    window.removeEventListener('moorp:source', codeChanged)
    stop()
    stopCanvas()
    cancelAnimationFrame(raf)
    raf = 0
    clearTimeout(lingerTimer)
  }
}
