/**
 * Which frames run a live preview. A canvas can hold dozens of frames, and each one runs the whole app; loading all
 * of them at once is what makes a big canvas wait. So, as tools like Figma do, only what is on screen (and a margin
 * around it) runs:
 *
 * - Frames load nearest-first, a few at a time, so the ones you look at are ready first.
 * - A frame far off screen is unloaded after a short linger, and at most `maxLive` run for the screen at once.
 *   A frame that does not run shows its picture, which looks the same: a frame is only used once it is selected,
 *   and the selected frame always runs. So few need to run, and each one that does not saves its memory.
 * - Zoomed far out, a frame shows a snapshot (a picture taken by its preview) instead of running, the way a map
 *   shows tiles. A frame without an up-to-date snapshot loads in the background, gets one, and unloads again.
 *   The switch has two thresholds, so zooming around one of them does not swap frames back and forth.
 * - The selected frame always runs.
 *
 * `plan` is the pure decision; the rest wires it to the canvas.
 */

export type Rect = { id: string; x: number; y: number; w: number; h: number }
export type Status = 'loading' | 'ready'

export const LIMITS = {
  /** Extra room around the viewport, as a fraction of its size, where frames load before they scroll into view. */
  margin: 0.5,
  /** Zooming out below this, frames that have a snapshot show it instead of running... */
  overviewIn: 0.25,
  /** ...and zooming back in above this, they run again. */
  overviewOut: 0.35,
  /** Live previews at once. */
  maxLive: 8,
  /** Frames loading at the same time for what is on screen... */
  concurrency: 4,
  /**
   * ...and in the background (snapshots, sizes), only when everything on screen is loaded: one for each lane
   * (`LANE_COUNT` in lanes.ts), since the frames of a lane share a thread; more at once was measured and is no faster.
   * (Three times as many may run there: one that has loaded waits a moment for its picture. So a canvas of up to 18
   * frames gets its pictures in one go, where a frame that had to wait its turn came some 2.5 s after the others.)
   */
  background: 6,
  /** A frame that leaves the screen keeps running this long, so panning back and forth does not reload it. */
  lingerMs: 5000,
}

export type PlanInput = {
  frames: Rect[]
  view: { tx: number; ty: number; s: number }
  viewport: { w: number; h: number }
  selected: string | null
  /** Frames that run now, and whether they have reported ready. */
  live: ReadonlyMap<string, Status>
  /** Frames whose snapshot shows what they show now. */
  fresh: ReadonlySet<string>
  /** Frames that have a snapshot at all, perhaps out of date (it is shown while a new one is taken). */
  pictured: ReadonlySet<string>
  /** Whether the previous step was zoomed out (see `overviewIn` / `overviewOut`). */
  wasOverview?: boolean
  /** Frames that can take a snapshot (they show a .vue file through Moorp's preview). */
  snapshots: ReadonlySet<string>
  /** When each frame was last wanted on screen (ms). */
  lastWanted: ReadonlyMap<string, number>
  now: number
  limits?: Partial<typeof LIMITS>
}

export type Plan = {
  /** Frames that should run after this step: the ones kept and the ones started. */
  live: Set<string>
  /** Frames wanted on screen now (the caller records the time). */
  wanted: Set<string>
  /** Whether a later step could change something with no other trigger (a lingering frame to unload). */
  lingering: boolean
  /** Zoomed out: frames show snapshots. Pass it back as `wasOverview`. */
  overview: boolean
}

export function plan(input: PlanInput): Plan {
  const L = { ...LIMITS, ...input.limits }
  const { view, viewport, live, fresh, now } = input
  const mx = viewport.w * L.margin
  const my = viewport.h * L.margin
  const cx = viewport.w / 2
  const cy = viewport.h / 2
  const overview = input.wasOverview ? view.s < L.overviewOut : view.s < L.overviewIn

  // Screen position: distance from the viewport centre (0 when the centre is inside the frame), and whether it is near.
  const dist = new Map<string, number>()
  const near = new Set<string>()
  for (const f of input.frames) {
    const x0 = view.tx + f.x * view.s
    const y0 = view.ty + f.y * view.s
    const x1 = x0 + f.w * view.s
    const y1 = y0 + f.h * view.s
    if (x1 > -mx && x0 < viewport.w + mx && y1 > -my && y0 < viewport.h + my) near.add(f.id)
    const dx = Math.max(x0 - cx, 0, cx - x1)
    const dy = Math.max(y0 - cy, 0, cy - y1)
    dist.set(f.id, Math.hypot(dx, dy))
  }
  const byDistance = (a: string, b: string) => dist.get(a)! - dist.get(b)!

  const wanted = new Set<string>()
  for (const f of input.frames) {
    if (f.id === input.selected) wanted.add(f.id)
    // Zoomed out, any picture will do on screen: an out-of-date one is replaced in the background.
    else if (near.has(f.id) && !(overview && input.pictured.has(f.id))) wanted.add(f.id)
  }

  // What runs now stays if it is wanted, still loading, or lingering (the foreground), or if it runs only to get a
  // snapshot it does not have yet (the background).
  const needsSnapshot = (id: string) => input.snapshots.has(id) && !fresh.has(id)
  const fg = new Set<string>()
  const bg = new Set<string>()
  let lingering = false
  for (const [id, status] of live) {
    if (!dist.has(id)) continue // removed from the canvas
    if (wanted.has(id)) fg.add(id)
    else if (needsSnapshot(id)) bg.add(id)
    else if (status === 'loading') fg.add(id)
    else if (now - (input.lastWanted.get(id) ?? -Infinity) < L.lingerMs && !(overview && input.pictured.has(id))) {
      fg.add(id)
      lingering = true
    }
  }
  const loading = (set: Set<string>) => [...set].filter((id) => live.get(id) !== 'ready').length

  // On screen first, nearest first.
  for (const id of [...wanted].filter((id) => !fg.has(id)).sort(byDistance)) {
    if (loading(fg) >= L.concurrency) break
    fg.add(id)
  }

  // Too many: drop the farthest that are not wanted, then the farthest wanted ones (they show a snapshot or wait).
  if (fg.size > L.maxLive) {
    const order = [...fg].sort((a, b) => {
      const pa = a === input.selected ? 0 : wanted.has(a) ? 1 : 2
      const pb = b === input.selected ? 0 : wanted.has(b) ? 1 : 2
      return pa - pb || byDistance(a, b)
    })
    for (const id of order.slice(L.maxLive)) fg.delete(id)
  }

  // Then, once nothing on screen loads or waits for a free place, the background: frames with no up-to-date
  // snapshot, nearest first (wanted ones that did not fit come first). They run beside the others, a few at a time,
  // and unload once they have one, so a frame that does not fit still shows a picture.
  const waiting = fg.size < L.maxLive && [...wanted].some((id) => !fg.has(id))
  if (!waiting && loading(fg) === 0) {
    const todo = input.frames.map((f) => f.id).filter((id) => !fg.has(id) && !bg.has(id) && needsSnapshot(id)).sort(byDistance)
    for (const id of todo) {
      if (loading(bg) >= L.background || bg.size >= L.background * 3) break
      bg.add(id)
    }
  }
  return { live: new Set([...fg, ...bg]), wanted, lingering, overview }
}
