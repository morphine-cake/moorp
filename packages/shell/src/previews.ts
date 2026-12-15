import { reactive, watch } from 'vue'
import type { Frame } from '@moorp/core'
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
  /** Bumped when project code changes: live frames take a new snapshot. */
  codeVersion: 0,
  /** Zoomed out: frames show snapshots (decided with two thresholds, see frame-loading.ts). */
  overview: false,
  /**
   * The zoom is changing, or just changed. A frame running in its own process (a lane) has to draw itself again at
   * the new scale, and the browser shows it blank until it has: meanwhile its snapshot covers it.
   */
  zooming: false,
})

export type Snapshot = { url: string; key: string; width: number; height: number; stale: boolean }

/** Everything that changes what a frame shows. A snapshot taken for another key is out of date. */
export function contentKey(f: Frame): string {
  return JSON.stringify([f.type, f.source, f.url, f.scenario, f.width, f.height, f.presentation ?? null, f.props ?? null])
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
export const MEASURE_SIZE = 2000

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

export function setSnapshot(f: Frame, blob: Blob, key: string, width: number, height: number) {
  const old = previews.snapshots[f.id]
  if (old) URL.revokeObjectURL(old.url)
  previews.snapshots[f.id] = { url: URL.createObjectURL(blob), key, width, height, stale: false }
  delete previews.noSnapshot[f.id]
  if (state.current) keepSnapshot(state.current, f.id, { blob, key, width, height })
  replan()
}
export function snapshotFailed(f: Frame) {
  previews.noSnapshot[f.id] = contentKey(f)
  replan()
}

/** Project code changed: pictures of frames that do not run may be out of date. Running ones take a new one. */
export function codeChanged() {
  for (const [id, s] of Object.entries(previews.snapshots)) if (!previews.live[id]) s.stale = true
  previews.codeVersion++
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
  const stop = watch(
    () => [state.view.tx, state.view.ty, state.view.s, state.viewport.w, state.viewport.h, state.selected, state.canvas?.frames, lanes.ready],
    replan,
    { deep: true, immediate: true },
  )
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
        for (const key of ['sizes', 'snapshots', 'noSnapshot'] as const) for (const id of Object.keys(previews[key])) delete previews[key][id]
        lastWanted.clear()
      }
      if (!path || !loaded || !state.canvas) return
      const visit = ++opened
      restoring = true
      const done = () => {
        if (visit !== opened) return
        restoring = false
        replan()
      }
      const timeout = setTimeout(done, 500) // a slow disk must not hold the canvas back
      try {
        const kept = await readCanvas(path, new Set(state.canvas.frames.map((f) => f.id)))
        if (visit !== opened || state.current !== path) return
        for (const r of kept.sizes) previews.sizes[r.frame] ??= r.value
        for (const r of kept.snapshots) {
          if (previews.snapshots[r.frame]) continue
          const { blob, key, width, height } = r.value
          previews.snapshots[r.frame] = { url: URL.createObjectURL(blob), key, width, height, stale: true }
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
  // Covered while the scale changes, and a moment after (the frames' processes draw at the new scale).
  let zoomTimer: ReturnType<typeof setTimeout> | undefined
  const stopZoom = watch(
    () => state.view.s,
    () => {
      previews.zooming = true
      clearTimeout(zoomTimer)
      zoomTimer = setTimeout(() => (previews.zooming = false), 300)
    },
  )
  window.addEventListener('moorp:source', codeChanged)
  return () => {
    stopZoom()
    clearTimeout(zoomTimer)
    window.removeEventListener('moorp:source', codeChanged)
    stop()
    stopCanvas()
    cancelAnimationFrame(raf)
    raf = 0
    clearTimeout(lingerTimer)
  }
}
