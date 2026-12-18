import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { layoutUnit, matrix, steady } from './still.ts'

const part = (v: number) => v - Math.floor(v)

describe('keeping a preview still', () => {
  it('writes a transform with every digit of its numbers', () => {
    assert.equal(matrix(0.3396039603960396, 370.5, -12), 'matrix(0.3396039603960396, 0, 0, 0.3396039603960396, 370.5, -12)')
  })

  it('takes the measuring error out of a place laid out in 64ths of a pixel', () => {
    assert.equal(layoutUnit(120.25 + 0.0002), 120.25)
    assert.equal(layoutUnit(-33.015625 - 0.0003), -33.015625)
  })

  it('leaves a position alone that no rounding can tip', () => {
    assert.equal(steady(300.2, 1440, 1, 1600), 300.2)
  })

  it('moves an edge off the half pixel, where rounding to whole pixels could go either way', () => {
    for (const p of [300.5, 40.5, -700.5]) {
      const q = steady(p, 1440, 1, 1600)
      assert.ok(Math.abs(q - p) < 0.5)
      assert.ok(Math.abs(part(q) - 0.5) >= 0.05, `near edge of ${p}`)
      assert.ok(Math.abs(part(q + 1440) - 0.5) >= 0.05, `far edge of ${p}`)
    }
  })

  it('moves it off the places where the screen edge, seen from inside the frame, is a whole pixel', () => {
    // At 100% a whole position puts both screen edges on whole pixels of the frame.
    for (const [p, size, s, screen] of [[300, 1440, 1, 1600], [128, 489.6, 0.34, 1600], [-64, 2880, 2, 950]] as const) {
      const q = steady(p, size, s, screen)
      assert.ok(Math.abs(q - p) < 0.5)
      for (const v of [q / s, (screen - q) / s]) assert.ok(part(v) >= 0.02 && part(v) <= 0.98, `${p} at ${s}: ${v}`)
      for (const v of [q, q + size]) assert.ok(Math.abs(part(v) - 0.5) >= 0.05, `${p} at ${s}: edge ${v}`)
    }
  })
})
