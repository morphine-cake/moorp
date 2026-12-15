import { reactive } from 'vue'

/**
 * Frames run in "lanes": the same dev server, reached as `lane-N.localhost`. A browser counts a different host as a
 * different site, so Chrome and Firefox run those frames in processes of their own instead of on the canvas's main
 * thread. A heavy frame then no longer freezes panning, selecting or typing in the shell, and frames load in parallel.
 *
 * A few lanes rather than one per frame: each process costs memory, and frames in a lane still share one thread.
 * Falls back to the canvas's own origin when the lanes cannot be reached (HTTPS, a custom `server.host`, a browser
 * that does not resolve `*.localhost`).
 */
export const LANE_COUNT = 6

export const lanes = reactive({
  /** Undecided until the check below has answered; frames wait for it so they do not load twice. */
  ready: false,
  /** `http://lane-{n}.localhost:5173`, with `{n}` to fill in; empty when frames use the canvas's own origin. */
  template: '',
})

/** Stable lane for a frame, so its storage (localStorage, cookies) stays put across reloads. */
export function laneOf(frameId: string): number {
  let h = 0
  for (let i = 0; i < frameId.length; i++) h = (h * 31 + frameId.charCodeAt(i)) | 0
  return Math.abs(h) % LANE_COUNT
}

/** Origin a frame's preview loads from: a lane, or '' for the canvas's own origin. */
export function frameOrigin(frameId: string): string {
  return lanes.template ? lanes.template.replace('{n}', String(laneOf(frameId))) : ''
}

/** Whether `hostname` is the plain local name that `lane-N.localhost` can stand in for. */
export function canUseLanes(loc: { protocol: string; hostname: string }): boolean {
  return loc.protocol === 'http:' && (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1' || loc.hostname === '[::1]')
}

export async function detectLanes(loc: Location = location, timeoutMs = 1500): Promise<void> {
  try {
    if (new URLSearchParams(loc.search).has('no-lanes') || !canUseLanes(loc)) return
    const template = `${loc.protocol}//lane-{n}.localhost${loc.port ? ':' + loc.port : ''}`
    // One request answers both questions: does the name resolve, and is it this server (the API allows the request).
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    const r = await fetch(template.replace('{n}', '0') + '/__moorp/api/lane', { signal: ctrl.signal })
    clearTimeout(timer)
    const body = (await r.json()) as { lane?: boolean }
    if (r.ok && body.lane) lanes.template = template
  } catch {
    /* no lanes: frames load from the canvas's own origin, as before */
  } finally {
    lanes.ready = true
  }
}
