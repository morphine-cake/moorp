import { reactive, watch } from 'vue'
import { state } from './store.ts'
import { layoutUnit, matrix, steady } from './still.ts'

/**
 * The camera: how the view (pan and zoom) reaches the page, and what the canvas does while it moves.
 *
 * Panning and zooming must cost the same whatever the frames show. So while the view moves, nothing on screen waits
 * for a frame's own process, and almost nothing is laid out again:
 *
 * - The view goes straight to the world's transform, once per screen frame. No component renders again.
 * - Running frames show their picture instead (see FrameBox and canvas.css). A frame runs in a process of its own, and
 *   the browser draws the page only once every such frame on it has answered for its new scale or position: one busy
 *   frame holds the whole canvas back. A picture is a texture the browser moves and scales by itself.
 * - The previews under the pictures stand still meanwhile (below), so their processes have nothing to draw.
 * - What is sized for the zoom (hairlines, corners, handles, notes) is sized again when the view rests, or when the
 *   zoom has drifted far from the one it was sized for. Only the frame titles and the selected frame follow every
 *   step: sizing everything at each step is the most expensive part of a zoom.
 */

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 4
/** Frame titles keep their size down to this zoom, then shrink with the frames (so they do not overlap)... */
export const TITLES_FULL_ZOOM = 0.5
/** ...and below this zoom they are too small to read and are hidden. */
export const TITLES_MIN_ZOOM = 0.12
/** The view counts as moving until it has stood still this long. */
export const SETTLE_MS = 200
/** How far the zoom may drift from the one the frames were sized for before they are sized again in mid-gesture. */
const DRIFT = 1.5

export const motion = reactive({
  /** The view is changing, or changed a moment ago. Running frames show their picture, and nothing loads or unloads. */
  moving: false,
})

export const clampZoom = (s: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s))
const titleScale = (s: number) => Math.min(1, s / TITLES_FULL_ZOOM)

let host: HTMLElement | null = null
let world: HTMLElement | null = null
/** The zoom the world's `--s` was last written for (what everything but the titles is sized for). */
let sizedFor = 0
/** The view as last drawn: what the world's transform is now. */
const drawn = { x: 0, y: 0, s: 0 }
/** The selected frame's body while it is sized at every step. */
let stepped: HTMLElement | null = null
let settleTimer: ReturnType<typeof setTimeout> | undefined
/** True while `setView` writes the three values, so they are drawn once. */
let writing = false

/** The world's translation as drawn: in whole device pixels (see `draw`). */
function origin(): { x: number; y: number } {
  const dpr = window.devicePixelRatio || 1
  return { x: Math.round(state.view.tx * dpr) / dpr, y: Math.round(state.view.ty * dpr) / dpr }
}

// ---- previews that stand still while the view moves ----------------------------------------------------------------
// A running preview that the world moves or scales gets a new surface from the browser at every step, and its
// process draws the component again for it. That is up to eight processes drawing sixty times a second what nobody
// sees, since their pictures cover them (canvas.css). So for the length of the move the hidden previews stay where
// they were on screen, at the size they had: nothing reaches their processes. They go back to their frames when the
// view rests, and draw once.
//
// It only works when the box does not change at all, not even in the last digits of the arithmetic (the browser
// compares the frame's scale, and its box in whole pixels, with the last ones exactly). Two things see to that:
//
// - Both transforms (the world's, and the one that undoes it) are written as `matrix()`, which keeps every digit.
//   With `translate()` and `scale()`, measured, a zoom gave a held preview a new surface on one step in five.
// - The preview is put where rounding to whole pixels cannot tip either way (`steady`).

/** `x`, `y`: the preview's place in the world. `px`, `py`: where it stays, in the canvas area. `s`: at which zoom. */
type Hold = { id: string; el: HTMLElement; x: number; y: number; px: number; py: number; s: number }

/** The hidden running previews, held since the view began to move. */
let held: Hold[] = []

function holdAt(id: string, el: HTMLElement): Hold {
  const area = host!.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  const { s } = drawn
  const x = layoutUnit((r.left - area.left - drawn.x) / s)
  const y = layoutUnit((r.top - area.top - drawn.y) / s)
  return {
    id,
    el,
    x,
    y,
    // Where it is now, in the page, moved by less than half a pixel to where it can stay exactly.
    px: steady(area.left + drawn.x + s * x, r.width, s, window.innerWidth) - area.left,
    py: steady(area.top + drawn.y + s * y, r.height, s, window.innerHeight) - area.top,
    s,
  }
}

/** Undo what the world's transform does to it: on screen the preview does not move or scale. */
function place(h: Hold) {
  const { s } = state.view
  const o = origin()
  h.el.style.transformOrigin = '0 0'
  h.el.style.transform = matrix(h.s / s, (h.px - o.x) / s - h.x, (h.py - o.y) / s - h.y)
}

function letGo(h: Hold) {
  h.el.style.transform = ''
  h.el.style.transformOrigin = ''
}

/** The view begins to move: hold every preview that is hidden meanwhile. */
function holdHidden() {
  if (!world || !host || !drawn.s) return
  // The selected frame's preview takes the pointer, so it must stay where its frame is.
  for (const frame of world.querySelectorAll<HTMLElement>(':scope > .frame.live:not(.selected)')) {
    // The frames canvas.css hides while the view moves: all but one with neither a picture nor a cover.
    if (frame.classList.contains('revealed') && !frame.classList.contains('pictured')) continue
    const el = frame.querySelector<HTMLElement>(':scope > .body > iframe')
    if (el) held.push(holdAt(frame.dataset.id ?? '', el))
  }
}

/** Frame `id`'s preview goes back to its frame now (it was selected, and takes the pointer). */
function drop(id: string | null) {
  const at = held.findIndex((h) => h.id === id)
  if (at >= 0) letGo(held.splice(at, 1)[0]!)
}

function dropAll() {
  for (const h of held) letGo(h)
  held = []
}

// ---- the preview that forwards a gesture --------------------------------------------------------------------------
// The selected frame takes the wheel itself (it may scroll its content) and hands on what it does not use. The browser
// keeps sending a gesture to the frame it started on, but only while that frame is under the pointer: panned away, the
// rest of the swipe would be lost. So for the length of the gesture that preview is held too, and its picture moves
// with the world in its place.
//
// Unlike the others it is drawn meanwhile, though too faintly to see: the browser hands input late (about once a
// second) to a frame that is not drawn at all. Held exactly, it costs nothing to draw: the page only waits for a
// frame's process when that frame got a new surface.

/** Just enough to count as drawn (one step of 255). */
const PIN_OPACITY = '0.004'

let pin: (Hold & { release: () => void }) | null = null
/** Lets the pinned preview go after a gesture that did not move the view (see `forwarded`). */
let pinTimer: ReturnType<typeof setTimeout> | undefined

/**
 * A wheel reached the canvas through frame `id`'s preview (called for each one). Returns true when the preview now
 * stands in for the pointer (until `release` is called): presses that reach it meanwhile are not meant for the
 * component.
 */
export function forwarded(id: string, el: HTMLElement, release: () => void): boolean {
  const already = pin?.id === id && pin.el === el
  if (!already) {
    unpin()
    if (!host || !drawn.s) return false
    drop(id)
    pin = { ...holdAt(id, el), release }
  }
  // The preview is let go when the view comes to rest (`settle`). A gesture that does not move the view (a zoom at
  // its limit, a wheel step of nothing) never brings it to rest: then this lets it go, a moment after the last wheel.
  // Without it the preview stood in for good, and its component got no press until the view next moved.
  clearTimeout(pinTimer)
  pinTimer = setTimeout(() => !motion.moving && unpin(), SETTLE_MS + 50)
  return !already
}

function placePin() {
  if (!pin) return
  place(pin)
  // Set here, with the first step of the move, not when the gesture is noticed: the picture covers the frame from
  // this same step on (canvas.css hides the selected frame's preview while the view moves).
  pin.el.style.opacity = PIN_OPACITY
}

function unpin() {
  clearTimeout(pinTimer)
  if (!pin) return
  letGo(pin)
  pin.el.style.opacity = ''
  const { release } = pin
  pin = null
  release()
}

// ---- drawing the view ---------------------------------------------------------------------------------------------

function setScaleVars(el: HTMLElement, s: number) {
  el.style.setProperty('--s', String(s))
  el.style.setProperty('--k', String(titleScale(s)))
}

/** Size everything in the world for this zoom (one style pass over all frames). */
function sizeWorld(s: number) {
  if (!world) return
  sizedFor = s
  setScaleVars(world, s)
}

function unstep() {
  stepped?.style.removeProperty('--s')
  stepped?.style.removeProperty('--k')
  stepped = null
}

/** One zoom step: the titles and the selected frame follow it exactly; the rest only when it has drifted far. */
function zoomStep(s: number) {
  if (!world) return
  if (!sizedFor || Math.max(s / sizedFor, sizedFor / s) >= DRIFT) sizeWorld(s)
  if (s >= TITLES_MIN_ZOOM) for (const bar of world.querySelectorAll<HTMLElement>(':scope > .frame > .bar')) setScaleVars(bar, s)
  const body = world.querySelector<HTMLElement>(':scope > .frame.selected > .body')
  if (stepped && stepped !== body) unstep()
  if (body) {
    setScaleVars(body, s)
    stepped = body
  }
}

function draw() {
  if (!world) return
  const { s } = state.view
  // Whole device pixels, so text in frames and titles is not drawn between pixels. The view itself keeps the exact value.
  const o = origin()
  world.style.transform = matrix(s, o.x, o.y)
  drawn.x = o.x
  drawn.y = o.y
  if (s !== drawn.s) {
    drawn.s = s
    zoomStep(s)
  }
  for (const h of held) place(h)
  placePin()
}

function settle() {
  settleTimer = undefined
  // Sized for where it rests, and the previews back in place, before running frames show again.
  if (sizedFor !== state.view.s) sizeWorld(state.view.s)
  unstep()
  dropAll()
  unpin()
  motion.moving = false
}

function viewChanged() {
  if (writing) return
  // A view set before the canvas has loaded (opening one) is not a move.
  if (state.canvas) {
    if (!motion.moving) {
      motion.moving = true
      // Before the first step is drawn: the previews are still where the last view put them.
      holdHidden()
    }
    clearTimeout(settleTimer)
    settleTimer = setTimeout(settle, SETTLE_MS)
  }
  draw()
}

/** Move the view (a gesture: once per screen frame). */
export function setView(tx: number, ty: number, s: number) {
  const v = state.view
  if (tx === v.tx && ty === v.ty && s === v.s) return
  writing = true
  v.tx = tx
  v.ty = ty
  v.s = s
  writing = false
  viewChanged()
}

/** The gesture is over now (something else needs the canvas at rest), without waiting for it to stand still. */
export function rest() {
  // (A preview can stand in while the view rests: after a gesture that did not move it.)
  if (!motion.moving) return unpin()
  clearTimeout(settleTimer)
  settle()
}

/** Called once by the canvas with its two elements: from then on the view is drawn on them, whoever changes it. */
export function attachCamera(hostEl: HTMLElement, worldEl: HTMLElement): () => void {
  host = hostEl
  world = worldEl
  sizedFor = 0
  drawn.s = 0
  draw()
  // Synchronously: the transform is written in the same task as the view, and before the screen frame it belongs to.
  const stop = watch(() => [state.view.tx, state.view.ty, state.view.s], viewChanged, { flush: 'sync' })
  // The frame that is no longer selected goes back to the size the world has, and the one selected now gets its
  // preview back under the pointer.
  const stopSelected = watch(
    () => state.selected,
    (id) => {
      if (stepped) unstep()
      drop(id)
    },
    { flush: 'post' },
  )
  return () => {
    stop()
    stopSelected()
    clearTimeout(settleTimer)
    settleTimer = undefined
    unstep()
    dropAll()
    unpin()
    motion.moving = false
    host = null
    world = null
  }
}

/** Screen position (in the canvas area) of a point given in the viewport. */
export function toCanvas(clientX: number, clientY: number): { x: number; y: number } {
  const r = host?.getBoundingClientRect()
  return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) }
}
