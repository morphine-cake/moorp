import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'

// What the browser keeps for the canvas, before the module reads it.
const kept = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
})
kept.set('moorp:frames-keep-running', '1')
const { HOVER_MS, REST_MS, attention, pointAt, pointerForgotten, setKeepRunning } = await import('./rest.ts')

describe('frames at rest: the frame under the pointer', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
  afterEach(() => {
    pointerForgotten()
    mock.timers.reset()
  })

  it('counts once the pointer has stayed on it a moment', () => {
    pointAt('a')
    assert.equal(attention.over, null)
    mock.timers.tick(HOVER_MS - 1)
    assert.equal(attention.over, null)
    mock.timers.tick(1)
    assert.equal(attention.over, 'a')
  })

  it('does not count a frame the pointer only passes over', () => {
    for (const id of ['a', 'b', 'c']) {
      pointAt(id)
      mock.timers.tick(HOVER_MS / 3)
    }
    pointAt(null)
    mock.timers.tick(HOVER_MS * 4)
    assert.equal(attention.over, null)
  })

  it('stops counting at once when the pointer leaves', () => {
    pointAt('a')
    mock.timers.tick(HOVER_MS)
    pointAt(null)
    assert.equal(attention.over, null)
  })

  it('keeps the frame the pointer came from until the next one counts', () => {
    pointAt('a')
    mock.timers.tick(HOVER_MS)
    pointAt('b')
    assert.equal(attention.over, 'a')
    mock.timers.tick(HOVER_MS)
    assert.equal(attention.over, 'b')
  })

  it('does not start over while the pointer moves within one frame', () => {
    pointAt('a')
    mock.timers.tick(HOVER_MS - 10)
    pointAt('a')
    mock.timers.tick(10)
    assert.equal(attention.over, 'a')
  })

  it('forgets the pointer with the canvas, also one that was about to count', () => {
    pointAt('a')
    pointerForgotten()
    mock.timers.tick(HOVER_MS * 2)
    assert.equal(attention.over, null)
  })

  it('lets a frame rest much later than a pointer takes to count', () => {
    assert.ok(REST_MS > HOVER_MS * 10)
  })
})

describe('frames at rest: keeping every frame running', () => {
  it('starts as the user left it', () => {
    assert.equal(attention.keepRunning, true)
  })

  it('is kept in the browser, and only while it is on', () => {
    setKeepRunning(false)
    assert.equal(attention.keepRunning, false)
    assert.equal(kept.has('moorp:frames-keep-running'), false)
    setKeepRunning(true)
    assert.equal(attention.keepRunning, true)
    assert.equal(kept.get('moorp:frames-keep-running'), '1')
    setKeepRunning(false)
  })

  it('still works where the browser keeps nothing', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('no storage')
      },
    })
    setKeepRunning(true)
    assert.equal(attention.keepRunning, true)
    setKeepRunning(false)
  })
})
