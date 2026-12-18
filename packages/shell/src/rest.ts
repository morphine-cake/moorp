import { reactive } from 'vue'

/**
 * Frames at rest.
 *
 * A running frame is a whole page in a process of its own, and a page that animates keeps the browser drawing for as
 * long as it is on the canvas, looked at or not: a border that turns, a spinner, a shimmer each keep that process and
 * the graphics process busy. (Measured: one page with an animated border took 40% of a processor core, with the canvas
 * standing still.) So a frame nobody uses comes to rest: its preview is told, and pauses its animations where they
 * are (`rest` in the protocol, rest.ts in @moorp/vue). The frame stays as it is, in the page and live: what it shows
 * does not change, and content that arrives is drawn as always. Only nothing moves by itself.
 *
 * - The selected frame and the one under the pointer always run.
 * - The others come to rest once they have been left alone for `REST_MS`, and go on where they stopped when they are
 *   pointed at or selected. A frame whose code changes runs for that long again.
 * - The user can keep every frame running (`keepRunning`): to watch animations side by side.
 *
 * This file holds what the frames share: where the pointer is, and that choice. Each frame decides for itself
 * (FrameBox.vue).
 */

/** A frame left alone this long comes to rest. */
export const REST_MS = 3000
/** The pointer has to stay on a frame this long before it counts: passing over a frame does not set it going. */
export const HOVER_MS = 120

const KEY = 'moorp:frames-keep-running'

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false // storage can be unavailable
  }
}

export const attention = reactive({
  /** The frame under the pointer (once it has stayed there a moment), or null. */
  over: null as string | null,
  /** Every frame keeps running, used or not: the user's choice, kept in the browser. */
  keepRunning: stored(),
})

export function setKeepRunning(on: boolean) {
  attention.keepRunning = on
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    /* not kept */
  }
}

// ---- where the pointer is ------------------------------------------------------------------------------------------

/** Where the pointer was last seen over the canvas (in the viewport), or null: outside it, or inside a preview. */
let at: { x: number; y: number } | null = null
/** The frame the pointer is on now; it becomes `attention.over` after `HOVER_MS`. */
let pending: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined

/**
 * The pointer is on this frame now (null: on none). Leaving is at once (the frame only starts counting towards its
 * rest); arriving takes a moment, and until then the frame the pointer came from still counts.
 */
export function pointAt(id: string | null) {
  if (id === pending) return
  pending = id
  clearTimeout(timer)
  if (id === null) attention.over = null
  else timer = setTimeout(() => (attention.over = id), HOVER_MS)
}

const frameOf = (target: EventTarget | null) => (target instanceof Element ? (target.closest<HTMLElement>('.frame')?.dataset.id ?? null) : null)

/** The pointer moved over the canvas, or came onto something in it. */
export function pointerMoved(e: PointerEvent) {
  // Inside a preview that takes the pointer (the selected frame's) the canvas does not hear where it is.
  at = e.target instanceof HTMLIFrameElement ? null : { x: e.clientX, y: e.clientY }
  pointAt(frameOf(e.target))
}

export function pointerLeft() {
  at = null
  pointAt(null)
}

/**
 * The view came to rest: what is under the pointer now is not what was there before, and a pointer that stands still
 * does not say so by itself.
 */
export function pointerRested() {
  if (at) pointAt(frameOf(document.elementFromPoint(at.x, at.y)))
}

/** The canvas is gone (another one opens, or another tab of the shell). */
export function pointerForgotten() {
  at = null
  pending = null
  clearTimeout(timer)
  attention.over = null
}
