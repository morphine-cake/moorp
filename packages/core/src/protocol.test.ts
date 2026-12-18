import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SNAPSHOT_PIXELS, snapshotImages, snapshotScaleFor } from './protocol.ts'

describe('snapshot images', () => {
  const image = { src: 'https://example.com/logo.png', x: 10, y: 20.5, width: 32, height: 32 }

  it('keeps an image with a place, and what styles it', () => {
    assert.deepEqual(snapshotImages([image]), [image])
    // `3.35544e+07px`: what a browser computes for Tailwind's `rounded-full`.
    assert.deepEqual(snapshotImages([{ ...image, radius: '3.35544e+07px' }]), [{ ...image, radius: '3.35544e+07px' }])
    const styled = { ...image, fit: 'cover', position: '50% 0%', radius: '9999px', opacity: 0.5, clips: [{ x: 0, y: 0, width: 100, height: 40, radius: '8px 8px 0px 0px' }, { x: 5, y: 5, width: 20, height: 20 }] }
    assert.deepEqual(snapshotImages([styled]), [styled])
  })

  it('is empty for anything that is not a list', () => {
    for (const v of [undefined, null, 'x', 3, { 0: image }]) assert.deepEqual(snapshotImages(v), [])
  })

  it('leaves out what is not an http(s) address with a place', () => {
    const bad = [
      null,
      'https://example.com/a.png',
      { ...image, src: 'javascript:alert(1)' },
      { ...image, src: 'data:image/png;base64,AAAA' },
      { ...image, src: '/relative.png' },
      { ...image, src: 'https://example.com/' + 'a'.repeat(5000) },
      { ...image, x: 'left' },
      { ...image, y: Number.NaN },
      { ...image, width: 0 },
      { ...image, height: -4 },
      { ...image, width: Number.POSITIVE_INFINITY },
    ]
    assert.deepEqual(snapshotImages(bad), [])
    assert.deepEqual(snapshotImages([...bad, image]), [image])
  })

  it('drops styles that are not plain values', () => {
    const odd = { ...image, fit: 'cover; background: url(x)', position: 'url(https://example.com)', radius: '4px; color: red', opacity: 3, clips: [{ x: 0, y: 0, width: 0, height: 10 }, 'x', { x: 1, y: 1, width: 5, height: 5, radius: 'calc(1px);' }] }
    assert.deepEqual(snapshotImages([odd]), [{ ...image, clips: [{ x: 1, y: 1, width: 5, height: 5 }] }])
  })

  it('keeps at most 200 images, and 8 clips of each', () => {
    assert.equal(snapshotImages(Array.from({ length: 500 }, () => image)).length, 200)
    const clips = Array.from({ length: 20 }, () => ({ x: 0, y: 0, width: 5, height: 5 }))
    assert.equal(snapshotImages([{ ...image, clips }])[0].clips?.length, 8)
  })
})

describe('how sharp a snapshot is', () => {
  it('is the small one when nothing sharper is asked for', () => {
    assert.equal(snapshotScaleFor(480, 300), 1)
    assert.equal(snapshotScaleFor(1440, 900), 960 / 1440)
    assert.equal(snapshotScaleFor(1440, 900, 0.5), 960 / 1440)
  })

  it('is what was asked for while the picture stays within the limit', () => {
    assert.equal(snapshotScaleFor(1440, 900, 1), 1)
    assert.equal(snapshotScaleFor(1440, 900, 2), 2)
    assert.equal(snapshotScaleFor(320, 200, 2), 2)
  })

  it('is less for a very large frame, and the same however much more is asked', () => {
    const tall = snapshotScaleFor(1440, 2400, 2)
    assert.ok(tall < 2 && tall > 1.5, String(tall))
    assert.ok(Math.abs(1440 * tall * 2400 * tall - SNAPSHOT_PIXELS) < 1)
    // What the canvas works out is what the preview takes: asking again would change nothing.
    assert.equal(snapshotScaleFor(1440, 2400, tall), tall)
    assert.equal(snapshotScaleFor(1440, 2400, 4), tall)
    // Never less than the small one (here the limit would give 0.47).
    assert.equal(snapshotScaleFor(900, 40000, 2), 1)
  })
})
