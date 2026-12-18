import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { LEFT_TO_FINISH_MS, hold, release, unending, type Moving } from './rest.ts'

/** A stand-in for an animation: `end` is when it is over (ms; Infinity: never), `at` where it is now. */
function animation(over: { state?: string; rate?: number; at?: unknown; end?: unknown; effect?: null; stuck?: boolean } = {}) {
  const a = {
    playState: over.state ?? 'running',
    playbackRate: over.rate ?? 1,
    currentTime: 'at' in over ? over.at : 0,
    effect: over.effect === null ? null : { getComputedTiming: () => ({ endTime: 'end' in over ? over.end : Infinity }) },
    paused: 0,
    played: 0,
    pause() {
      if (over.stuck) throw new Error('cannot be paused')
      a.paused++
      a.playState = 'paused'
    },
    play() {
      a.played++
      a.playState = 'running'
    },
  }
  return a satisfies Moving
}

describe('a frame at rest: which animations are held', () => {
  it('holds one that runs for ever', () => {
    assert.equal(unending(animation()), true)
  })

  it('holds one that has long to run yet, and lets one finish that is over soon', () => {
    assert.equal(unending(animation({ end: 60_000 })), true)
    assert.equal(unending(animation({ end: 60_000, at: 60_000 - LEFT_TO_FINISH_MS })), false)
    // A dialog that fades in, a row that slides in.
    assert.equal(unending(animation({ end: 300 })), false)
  })

  it('counts what is left at the speed the animation runs', () => {
    // Twice as fast: 15 s of it are over in 7.5 s.
    assert.equal(unending(animation({ end: 15_000, rate: 2 })), false)
    // At half speed 6 s of it take 12 s.
    assert.equal(unending(animation({ end: 6000, rate: 0.5 })), true)
  })

  it('counts one that plays backwards towards its beginning', () => {
    assert.equal(unending(animation({ end: Infinity, rate: -1, at: 2000 })), false)
    assert.equal(unending(animation({ end: 60_000, rate: -1, at: 50_000 })), true)
  })

  it('leaves alone what does not run with the clock', () => {
    assert.equal(unending(animation({ state: 'paused' })), false)
    assert.equal(unending(animation({ state: 'finished' })), false)
    assert.equal(unending(animation({ state: 'idle' })), false)
    assert.equal(unending(animation({ rate: 0 })), false)
    assert.equal(unending(animation({ effect: null })), false)
    // One that follows the page's scrolling: its end is not a time.
    assert.equal(unending(animation({ end: { unit: 'percent', value: 100 } })), false)
    assert.equal(unending(animation({ end: undefined })), false)
  })

  it('takes one whose time is not known yet as at its beginning', () => {
    assert.equal(unending(animation({ end: 60_000, at: null })), true)
    assert.equal(unending(animation({ end: 300, at: null })), false)
  })
})

describe('a frame at rest: holding and setting going again', () => {
  it('pauses what would go on, and nothing else', () => {
    const spinner = animation()
    const fade = animation({ end: 300 })
    const stopped = animation({ state: 'paused' })
    const held = new Set<Moving>()
    hold([spinner, fade, stopped], held)
    assert.deepEqual([spinner.paused, fade.paused, stopped.paused], [1, 0, 0])
    assert.deepEqual([...held], [spinner])
  })

  it('sets going again exactly what it paused', () => {
    const spinner = animation()
    const stopped = animation({ state: 'paused' })
    const held = new Set<Moving>()
    hold([spinner, stopped], held)
    release(held)
    assert.equal(spinner.playState, 'running')
    assert.equal(spinner.played, 1)
    // The page had paused this one itself.
    assert.equal(stopped.played, 0)
    assert.equal(held.size, 0)
  })

  it('pauses each animation once, however often it looks', () => {
    const spinner = animation()
    const held = new Set<Moving>()
    hold([spinner], held)
    hold([spinner], held)
    hold([spinner], held)
    assert.equal(spinner.paused, 1)
  })

  it('holds what starts while the frame is at rest', () => {
    const spinner = animation()
    const held = new Set<Moving>()
    hold([spinner], held)
    const late = animation()
    hold([spinner, late], held)
    assert.equal(late.paused, 1)
    release(held)
    assert.deepEqual([spinner.played, late.played], [1, 1])
  })

  it('holds again one the page set going while at rest', () => {
    const spinner = animation()
    const held = new Set<Moving>()
    hold([spinner], held)
    spinner.play()
    hold([spinner], held)
    assert.equal(spinner.playState, 'paused')
    assert.equal(spinner.paused, 2)
  })

  it('does not start again what ended or was removed while at rest', () => {
    const removed = animation()
    const held = new Set<Moving>()
    hold([removed], held)
    // Its element is gone: the browser cancels it.
    removed.playState = 'idle'
    release(held)
    assert.equal(removed.played, 0)
    assert.equal(held.size, 0)
  })

  it('forgets those that are gone, so a page that keeps making new ones does not keep them all', () => {
    const held = new Set<Moving>()
    for (let i = 0; i < 50; i++) {
      const a = animation()
      hold([a], held)
      a.playState = 'idle'
    }
    hold([], held)
    assert.equal(held.size, 0)
  })

  it('goes on past one that cannot be paused', () => {
    const stuck = animation({ stuck: true })
    const spinner = animation()
    const held = new Set<Moving>()
    hold([stuck, spinner], held)
    assert.deepEqual([...held], [spinner])
    assert.equal(spinner.paused, 1)
  })
})
