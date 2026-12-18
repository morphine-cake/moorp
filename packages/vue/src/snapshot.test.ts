import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { alphaOf } from './snapshot-images.ts'
import { exactSizes } from './snapshot-sizes.ts'
import { inPicture } from './snapshot-style.ts'

/** A copied element with these inline lengths. */
function copy(lengths: Record<string, string>) {
  const values = new Map(Object.entries(lengths))
  const node = { style: { getPropertyValue: (name: string) => values.get(name) ?? '', setProperty: (name: string, value: string) => void values.set(name, value) } }
  return { node: node as unknown as Node, values }
}
/** What a browser lays the length out as: cut off at a 64th of a device pixel. */
const laidOut = (css: string, density: number) => Math.trunc(parseFloat(css) * density * 64) / (density * 64)

describe('sizes in a snapshot', () => {
  it('gives a length back what writing it with six digits lost', () => {
    // 322.3125 px in the page: written as 322.312px, which is laid out one step narrower.
    assert.ok(laidOut('322.312px', 2) < 322.3125)
    const { node, values } = copy({ width: '322.312px', 'inline-size': '322.312px' })
    exactSizes(node)
    for (const density of [1, 2, 3]) {
      assert.equal(laidOut(values.get('width')!, density), 322.3125)
      assert.equal(laidOut(values.get('inline-size')!, density), 322.3125)
    }
  })

  it('lands on the step the page has for every 128th of a pixel', () => {
    for (let i = 0; i < 128; i++) {
      const real = 186 + i / 128
      // What a browser writes: six significant digits.
      const written = `${Number(real.toPrecision(6))}px`
      const { node, values } = copy({ width: written })
      exactSizes(node)
      assert.equal(laidOut(values.get('width') ?? written, 2), real, written)
    }
  })

  it('leaves whole numbers, other units and elements without a style alone', () => {
    const { node, values } = copy({ width: '320px', height: 'auto', 'block-size': '50%' })
    exactSizes(node)
    assert.deepEqual(Object.fromEntries(values), { width: '320px', height: 'auto', 'block-size': '50%' })
    exactSizes({} as Node)
  })

  it('is never narrower than the page from 1,000 px, where a length is written with two decimals', () => {
    for (const real of [1387.3125, 1387.0078125, 4000.9921875]) {
      const { node, values } = copy({ width: `${Number(real.toPrecision(6))}px` })
      exactSizes(node)
      const got = laidOut(values.get('width')!, 2)
      assert.ok(got >= real && got - real <= 1 / 64, `${real} -> ${got}`)
    }
  })
})

describe('how solid a colour is', () => {
  it('reads the alpha of the forms a browser writes', () => {
    assert.equal(alphaOf('rgba(0, 0, 0, 0)'), 0)
    assert.equal(alphaOf('transparent'), 0)
    assert.equal(alphaOf('rgb(15, 32, 47)'), 1)
    assert.equal(alphaOf('rgba(15, 32, 47, 0.61)'), 0.61)
    assert.equal(alphaOf('color(srgb 0.1 0.2 0.3 / 0.5)'), 0.5)
    assert.equal(alphaOf('oklch(0.7 0.1 200 / 40%)'), 0.4)
    assert.equal(alphaOf('oklch(0.7 0.1 200)'), 1)
  })
})

describe('the properties a picture is made with', () => {
  const kept = (names: string[]) => names.filter(inPicture)

  it('leaves out what a still picture does not show', () => {
    const left = [
      // Custom properties: a computed style has every var() resolved.
      '--color-primary',
      '--p-button-padding-x',
      // What moves, and when.
      'animation-name',
      'animation-play-state',
      'transition-duration',
      'timeline-scope',
      'scroll-timeline-name',
      'view-timeline-inset',
      'view-transition-class',
      'interpolate-size',
      // How the page answers a pointer, a touch, a key or a scroll.
      'cursor',
      'pointer-events',
      'touch-action',
      'user-select',
      'overscroll-behavior-x',
      'scroll-behavior',
      'scroll-snap-type',
      'scroll-margin-top',
      'scroll-padding-inline-start',
      '-webkit-tap-highlight-color',
      // Reading order and speech.
      'reading-flow',
      'speak',
      // Older names.
      '-webkit-writing-mode',
      '-webkit-border-image',
    ]
    assert.deepEqual(kept(left), [])
  })

  it('leaves out the logical twin and keeps the physical property', () => {
    const twins: [logical: string, physical: string][] = [
      ['inline-size', 'width'],
      ['block-size', 'height'],
      ['min-inline-size', 'min-width'],
      ['max-block-size', 'max-height'],
      ['margin-block-start', 'margin-top'],
      ['padding-inline-end', 'padding-right'],
      ['inset-block-end', 'bottom'],
      ['border-inline-start-width', 'border-left-width'],
      ['border-block-end-color', 'border-bottom-color'],
      ['border-start-start-radius', 'border-top-left-radius'],
      ['corner-end-end-shape', 'corner-bottom-right-shape'],
      ['overflow-inline', 'overflow-x'],
      ['contain-intrinsic-block-size', 'contain-intrinsic-height'],
    ]
    for (const [logical, physical] of twins) {
      assert.equal(inPicture(logical), false, logical)
      assert.equal(inPicture(physical), true, physical)
    }
  })

  it('keeps what changes where or how something is drawn, whatever its name suggests', () => {
    const drawn = [
      // A layer of its own, and the box that what is fixed inside it is placed against.
      'will-change',
      'view-transition-name',
      // Where columns break.
      'break-inside',
      'break-before',
      'orphans',
      'widows',
      // A scrollbar's room and look.
      'scrollbar-gutter',
      'scrollbar-width',
      'scrollbar-color',
      'scroll-marker-group',
      // What is placed against an anchor.
      'anchor-name',
      'anchor-scope',
      'position-anchor',
      'position-area',
      'position-try-fallbacks',
      // Names that hold "inline" or "block" and are no logical twin.
      'display',
      'text-box-trim',
      'initial-letter',
      'line-break',
      '-webkit-line-clamp',
      '-webkit-box-orient',
      // The rest of what a page looks like.
      'color',
      'background-image',
      'transform',
      'opacity',
      'font-family',
      'grid-template-columns',
      'mask-image',
      'offset-path',
      'resize',
      '-webkit-text-fill-color',
      '-webkit-font-smoothing',
    ]
    assert.deepEqual(kept(drawn), drawn)
  })
})
