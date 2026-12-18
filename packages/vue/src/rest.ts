/**
 * A frame at rest.
 *
 * A frame is a whole page, and a page that animates keeps the browser drawing for as long as it is on the canvas,
 * looked at or not. (Measured: one border that turns for ever took 40% of a processor core with the canvas standing
 * still.) So the canvas says when nobody uses a frame (it is not selected and not under the pointer), and the frame
 * then holds what would go on by itself: its animations are paused where they are. Nothing else changes. The frame
 * stays in the page and shows exactly what it showed, its scripts run, and content that arrives is drawn as always;
 * with nothing moving in it the browser has nothing to draw. Used again, the animations go on from where they stopped.
 *
 * (Showing the frame's picture instead, and taking the page out of the canvas, was built first. It saves the same,
 * but it shows: a picture the browser scales is softer than the page drawn at that size, so a frame went out of focus
 * a moment after the view came to rest.)
 */

/** An animation with no more than this left to run is let to finish: it comes to rest by itself. */
export const LEFT_TO_FINISH_MS = 10_000
/** How often a frame at rest looks for animations that have started since (one a script starts does not say so). */
const LOOK_MS = 3000

/** What is looked at of an animation: an `Animation`, or a stand-in for one in a test. */
export type Moving = {
  readonly playState: string
  readonly playbackRate: number
  readonly currentTime: unknown
  readonly effect: { getComputedTiming(): { endTime?: unknown } } | null
  pause(): void
  play(): void
}

/**
 * Does it go on by itself for ever, or for long yet? Only an animation that runs with the clock: not one that is
 * paused or over, and not one that follows the page's scrolling (it has no time to run out).
 */
export function unending(a: Moving, most = LEFT_TO_FINISH_MS): boolean {
  if (a.playState !== 'running' || !a.playbackRate) return false
  const end = a.effect?.getComputedTiming().endTime
  if (typeof end !== 'number') return false
  const now = typeof a.currentTime === 'number' ? a.currentTime : 0
  // (Played backwards it runs towards its beginning.)
  const left = a.playbackRate > 0 ? (end - now) / a.playbackRate : now / -a.playbackRate
  return left > most
}

/** Pause those of `animations` that would go on, and remember them in `held`. */
export function hold<A extends Moving>(animations: Iterable<A>, held: Set<A>): void {
  // (Those that are gone meanwhile, with what they animated, are not kept for ever.)
  for (const a of held) if (a.playState !== 'paused') held.delete(a)
  for (const a of animations) {
    if (held.has(a) || !unending(a)) continue
    try {
      a.pause()
      held.add(a)
    } catch {
      /* one that cannot be paused runs on */
    }
  }
}

/** Set going again what `hold` paused: not what has been set going, removed or ended since. */
export function release<A extends Moving>(held: Set<A>): void {
  for (const a of held) {
    try {
      if (a.playState === 'paused') a.play()
    } catch {
      /* stays as it is */
    }
  }
  held.clear()
}

/** The animations a drawing runs by itself (SMIL). Each drawing has a clock of its own for them. */
const SELF_ANIMATED = 'animate, animateTransform, animateMotion, set'

/** For the page `doc`: a function that puts it to rest (`true`) and sets it going again (`false`). */
export function resting(doc: Document): (rest: boolean) => void {
  const held = new Set<Animation>()
  const drawings = new Set<SVGSVGElement>()
  let on = false
  let timer: ReturnType<typeof setInterval> | undefined
  let looking = false

  function look() {
    looking = false
    if (!on) return
    hold(doc.getAnimations(), held)
    for (const svg of Array.from(doc.querySelectorAll('svg'))) {
      if (drawings.has(svg) || svg.ownerSVGElement || svg.animationsPaused() || !svg.querySelector(SELF_ANIMATED)) continue
      svg.pauseAnimations()
      drawings.add(svg)
    }
  }
  /** Once for animations that start together (a list of rows that all fade in). */
  function lookSoon() {
    if (looking) return
    looking = true
    queueMicrotask(look)
  }

  return (rest) => {
    if (rest === on) return
    on = rest
    clearInterval(timer)
    if (on) {
      look()
      // What starts while at rest: an animation of the page's styles says so, one a script starts does not.
      doc.addEventListener('animationstart', lookSoon, true)
      timer = setInterval(look, LOOK_MS)
      return
    }
    doc.removeEventListener('animationstart', lookSoon, true)
    release(held)
    for (const svg of drawings) if (svg.isConnected && svg.animationsPaused()) svg.unpauseAnimations()
    drawings.clear()
  }
}
