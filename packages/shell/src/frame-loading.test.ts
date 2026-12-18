import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, plan, type PlanInput, type Status } from './frame-loading.ts'
import { LANE_COUNT } from './lanes.ts'

// A row of 1000 x 600 frames, 1100 apart, on a 1200 x 800 viewport at 100%.
const row = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, x: i * 1100, y: 0, w: 1000, h: 600 }))
const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  frames: row(10),
  view: { tx: 0, ty: 0, s: 1 },
  viewport: { w: 1200, h: 800 },
  selected: null,
  live: new Map(),
  fresh: new Set(),
  pictured: new Set(),
  snapshots: new Set(),
  lastWanted: new Map(),
  now: 10_000,
  ...over,
})
const live = (entries: [string, Status][]) => new Map(entries)

describe('frame loading plan', () => {
  it('loads frames on screen and in the margin around it, nearest first, a few at a time', () => {
    const p = plan(base({ limits: { concurrency: 2, margin: 0.5 } }))
    // Visible: f0 and f1 (0-2100 within 1200 + 600 margin). f0 contains the centre, so it goes first.
    assert.deepEqual([...p.wanted].sort(), ['f0', 'f1'])
    assert.deepEqual([...p.live], ['f0', 'f1'])
  })

  it('starts no more than the concurrency allows while others are still loading', () => {
    const p = plan(base({ frames: row(10), viewport: { w: 5000, h: 800 }, limits: { concurrency: 2, margin: 0 }, live: live([['f0', 'loading']]) }))
    assert.equal(p.live.size, 2)
    assert.equal(p.live.has('f0'), true)
  })

  it('keeps a frame that left the screen for a while, then unloads it', () => {
    const away = { tx: -20_000, ty: 0, s: 1 }
    const kept = plan(base({ view: away, live: live([['f0', 'ready']]), lastWanted: new Map([['f0', 9_000]]) }))
    assert.equal(kept.live.has('f0'), true)
    assert.equal(kept.lingering, true)
    const dropped = plan(base({ view: away, live: live([['f0', 'ready']]), lastWanted: new Map([['f0', 1_000]]) }))
    assert.equal(dropped.live.has('f0'), false)
  })

  it('zoomed out, shows snapshots instead of running frames that have an up-to-date one', () => {
    const all = row(10).map((f) => f.id)
    const p = plan(base({ view: { tx: 0, ty: 0, s: 0.1 }, fresh: new Set(all), pictured: new Set(all), snapshots: new Set(all), live: live([['f3', 'ready']]) }))
    assert.equal(p.wanted.size, 0)
    assert.equal(p.live.size, 0)
    assert.equal(p.overview, true)
  })

  it('switches between snapshots and live frames at two zoom levels, so it does not flip back and forth', () => {
    const all = row(10).map((f) => f.id)
    const at = (s: number, wasOverview: boolean) => plan(base({ view: { tx: 0, ty: 0, s }, fresh: new Set(all), pictured: new Set(all), snapshots: new Set(all), wasOverview })).overview
    assert.equal(at(0.3, false), false) // zooming out: still live at 30%
    assert.equal(at(0.24, false), true) // below 25%: snapshots
    assert.equal(at(0.3, true), true) // zooming back in: still snapshots at 30%
    assert.equal(at(0.36, true), false) // above 35%: live again
  })

  it('zoomed out, keeps showing an out-of-date snapshot and replaces it in the background', () => {
    const all = row(10).map((f) => f.id)
    const p = plan(base({ view: { tx: 0, ty: 0, s: 0.1 }, fresh: new Set(), pictured: new Set(all), snapshots: new Set(all), limits: { background: 1 } }))
    assert.equal(p.wanted.size, 0)
    assert.equal(p.live.size, 1)
  })

  it('zoomed out, loads frames without a snapshot to get one, and the selected frame always runs', () => {
    const all = row(10).map((f) => f.id)
    const others = new Set(all.filter((id) => id !== 'f2'))
    const p = plan(base({ view: { tx: 0, ty: 0, s: 0.1 }, fresh: others, pictured: others, snapshots: new Set(all), selected: 'f9' }))
    assert.deepEqual([...p.wanted].sort(), ['f2', 'f9'])
  })

  it('in the background, loads off-screen frames that have no snapshot, once the screen is done', () => {
    const all = row(10).map((f) => f.id)
    const busy = plan(base({ snapshots: new Set(all), limits: { concurrency: 4, background: 1, margin: 0.5 } }))
    // f0 and f1 are still loading: no background work yet.
    assert.deepEqual([...busy.live].sort(), ['f0', 'f1'])
    const idle = plan(base({ snapshots: new Set(all), fresh: new Set(['f0', 'f1']), live: live([['f0', 'ready'], ['f1', 'ready']]), limits: { background: 1, margin: 0.5 } }))
    assert.equal(idle.live.has('f2'), true)
    assert.equal(idle.live.size, 3)
  })

  it('never runs more than the limit, dropping the farthest first but never the selected frame', () => {
    const frames = row(30)
    const running = live(frames.map((f) => [f.id, 'ready'] as [string, Status]))
    const p = plan(base({ frames, viewport: { w: 40_000, h: 800 }, live: running, selected: 'f29', limits: { maxLive: 5 } }))
    assert.equal(p.live.size, 5)
    assert.equal(p.live.has('f29'), true)
    assert.equal(p.live.has('f0'), false)
  })

  it('takes snapshots beside a full screen, so frames that do not fit still get a picture', () => {
    const frames = row(30)
    const all = frames.map((f) => f.id)
    // 13 frames on screen (f0-f12, centred on f2); the 5 nearest run and are ready, the rest wait for a place that
    // will not come.
    const running = live(all.slice(0, 5).map((id) => [id, 'ready'] as [string, Status]))
    const p = plan(base({ frames, viewport: { w: 22_000, h: 800 }, view: { tx: 8300, ty: 0, s: 1 }, live: running, snapshots: new Set(all), fresh: new Set(all.slice(0, 5)), limits: { maxLive: 5, background: 2, margin: 0 } }))
    assert.equal(p.wanted.size, 13)
    // The running five stay; two more load only for their snapshots, nearest first among those that did not fit.
    assert.deepEqual([...p.live].sort(), ['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6'].sort())
  })

  it('a frame that runs only for its picture goes on while the one it has is out of date, and stops when one is not', () => {
    const all = row(10).map((f) => f.id)
    const running = live([['f0', 'ready'], ['f1', 'ready'], ['f9', 'ready']])
    // f9 is far off screen, and its picture is out of date: there is one to show, and a new one is on its way.
    const old = plan(base({ snapshots: new Set(all), fresh: new Set(['f0', 'f1']), pictured: new Set(['f0', 'f1', 'f9']), live: running, limits: { background: 1, margin: 0.5 } }))
    assert.equal(old.live.has('f9'), true)
    // Zoomed out it is the same: the old picture shows, and the frame goes on beside it.
    const out = plan(base({ view: { tx: 0, ty: 0, s: 0.1 }, snapshots: new Set(all), fresh: new Set(['f0', 'f1']), pictured: new Set(['f0', 'f1', 'f9']), live: running, limits: { background: 1 } }))
    assert.equal(out.live.has('f9'), true)
    // The new picture has come: nothing holds it any longer.
    const done = plan(base({ snapshots: new Set(all), fresh: new Set(['f0', 'f1', 'f9']), pictured: new Set(['f0', 'f1', 'f9']), live: running, limits: { background: 1, margin: 0.5 } }))
    assert.equal(done.live.has('f9'), false)
  })

  it('in the background, one frame loads for each lane at once, and three times as many run', () => {
    const frames = row(40)
    const all = frames.map((f) => f.id)
    // The frames of a lane share a thread, so one more than there are lanes only waits behind another.
    const n = LANE_COUNT
    assert.equal(LIMITS.background, n)
    // f0 and f1 are on screen, loaded and pictured. Nothing else has a picture.
    const screen: [string, Status][] = [['f0', 'ready'], ['f1', 'ready']]
    const next = (status: Status, count: number) => all.slice(2, 2 + count).map((id) => [id, status] as [string, Status])
    const at = (running: [string, Status][]) => plan(base({ frames, snapshots: new Set(all), fresh: new Set(['f0', 'f1']), live: live([...screen, ...running]) }))
    // The nearest start, one for each lane.
    assert.deepEqual([...at([]).live].sort(), all.slice(0, 2 + n).sort())
    // While those load, no more start.
    assert.equal(at(next('loading', n)).live.size, 2 + n)
    // Loaded and waiting for their pictures, they make room for as many more...
    assert.equal(at(next('ready', n)).live.size, 2 + 2 * n)
    // ...up to three times as many that run only for a picture.
    assert.equal(at(next('ready', 3 * n)).live.size, 2 + 3 * n)
  })

  it('forgets frames that were removed from the canvas', () => {
    const p = plan(base({ live: live([['gone', 'ready']]) }))
    assert.equal(p.live.has('gone'), false)
  })
})
