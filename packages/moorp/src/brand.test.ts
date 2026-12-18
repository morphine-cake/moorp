import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MAX_LOGO_BYTES, createBrand } from './brand.ts'

let root = ''
let outside = ''
const write = (base: string, file: string, body: string | Buffer = '<svg xmlns="http://www.w3.org/2000/svg"/>') => {
  const full = path.join(base, file)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, body)
  return full
}
const brandJson = (value: unknown) => write(root, '.visual-canvas/brand.json', typeof value === 'string' ? value : JSON.stringify(value))

beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), 'moorp-brand-')))
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), 'moorp-out-')))
  mkdirSync(path.join(root, '.visual-canvas'), { recursive: true })
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

describe('brand', () => {
  it('is empty without brand.json, so the sidebar shows Moorp', () => {
    const brand = createBrand(root)
    assert.deepEqual(brand.read(), { brand: {}, errors: [] })
    assert.deepEqual(brand.info('/b'), {})
    assert.equal(brand.image('light'), null)
  })

  it('gives the text and an address for each logo that changes with the file', () => {
    write(root, '.visual-canvas/brand/logo.svg')
    write(root, '.visual-canvas/brand/logo-white.png', Buffer.from([0x89, 0x50]))
    brandJson({ logo: 'brand/logo.svg', logoDark: 'brand/logo-white.png', text: '  Acme Design  ' })
    const info = createBrand(root).info('/__moorp/api/brand-logo')
    assert.equal(info.text, 'Acme Design')
    assert.match(info.logo!, /^\/__moorp\/api\/brand-logo\?v=\w+$/)
    assert.match(info.logoDark!, /^\/__moorp\/api\/brand-logo\?theme=dark&v=\w+$/)
  })

  it('sends the dark logo in the dark theme, and the light one when there is no dark one', () => {
    write(root, '.visual-canvas/logo.svg', '<svg id="light"/>')
    write(root, '.visual-canvas/logo-dark.svg', '<svg id="dark"/>')
    brandJson({ logo: 'logo.svg', logoDark: 'logo-dark.svg' })
    const brand = createBrand(root)
    assert.equal(brand.image('light')!.body.toString(), '<svg id="light"/>')
    assert.equal(brand.image('dark')!.body.toString(), '<svg id="dark"/>')
    assert.equal(brand.image('dark')!.type, 'image/svg+xml')
    brandJson({ logo: 'logo.svg' })
    assert.equal(brand.image('dark')!.body.toString(), '<svg id="light"/>')
  })

  it('sends the favicon, which is not a logo', () => {
    write(root, '.visual-canvas/brand/icon.svg', '<svg id="icon"/>')
    brandJson({ favicon: 'brand/icon.svg' })
    const brand = createBrand(root)
    assert.match(brand.info('/b').favicon!, /^\/b\?kind=favicon&v=\w+$/)
    assert.equal(brand.info('/b').logo, undefined)
    assert.equal(brand.image('favicon')!.body.toString(), '<svg id="icon"/>')
    assert.equal(brand.image('light'), null)
    assert.equal(brand.concerns(path.join(root, '.visual-canvas/brand/icon.svg')), true)
    assert.equal(brand.image('faviconDark')!.body.toString(), '<svg id="icon"/>', 'the dark icon falls back to the light one')
    write(root, '.visual-canvas/brand/icon-white.svg', '<svg id="white"/>')
    brandJson({ favicon: 'brand/icon.svg', faviconDark: 'brand/icon-white.svg' })
    assert.match(brand.info('/b').faviconDark!, /^\/b\?kind=favicon&theme=dark&v=\w+$/)
    assert.equal(brand.image('faviconDark')!.body.toString(), '<svg id="white"/>')
    assert.equal(brand.concerns(path.join(root, '.visual-canvas/brand/icon-white.svg')), true)
    brandJson({ favicon: '../src/icon.svg' })
    assert.equal(brand.image('favicon'), null)
  })

  it('takes text alone', () => {
    brandJson({ text: 'Acme' })
    const brand = createBrand(root)
    assert.deepEqual(brand.info('/b'), { text: 'Acme' })
    assert.equal(brand.image('light'), null)
  })

  it('only shows images inside .visual-canvas', () => {
    write(outside, 'secret.svg')
    write(root, 'src/logo.svg')
    symlinkSync(path.join(outside, 'secret.svg'), path.join(root, '.visual-canvas', 'linked.svg'))
    for (const logo of ['../src/logo.svg', path.join(outside, 'secret.svg'), 'linked.svg', 'https://example.com/logo.svg', 'brand\\..\\..\\src\\logo.svg']) {
      brandJson({ logo })
      const brand = createBrand(root)
      assert.equal(brand.read().brand.logo, undefined, logo)
      assert.equal(brand.read().errors.length, 1, logo)
      assert.equal(brand.image('light'), null, logo)
    }
  })

  it('only shows images, of at most 1 MB', () => {
    write(root, '.visual-canvas/data/customers.json', '[]')
    write(root, '.visual-canvas/huge.png', Buffer.alloc(MAX_LOGO_BYTES + 1))
    for (const logo of ['data/customers.json', 'preview.ts', 'huge.png', 'missing.svg']) {
      brandJson({ logo })
      const { brand, errors } = createBrand(root).read()
      assert.equal(brand.logo, undefined, logo)
      assert.equal(errors.length, 1, logo)
    }
  })

  it('reports a broken file and shows nothing of it', () => {
    for (const [body, error] of [
      ['{ "text": ', /not valid JSON/],
      ['["Acme"]', /must hold an object/],
      ['{ "text": 42 }', /"text" must be a string/],
      ['{ "logo": true }', /"logo" must be a path/],
    ] as const) {
      brandJson(body)
      const { brand, errors } = createBrand(root).read()
      assert.deepEqual(brand, {}, body)
      assert.match(errors.join(), error, body)
    }
  })

  it('cuts a long name', () => {
    brandJson({ text: 'x'.repeat(200) })
    assert.equal(createBrand(root).info('/b').text!.length, 60)
  })

  it('knows which changed files are its own', () => {
    write(root, '.visual-canvas/brand/logo.svg')
    brandJson({ logo: 'brand/logo.svg' })
    const brand = createBrand(root)
    assert.equal(brand.concerns(path.join(root, '.visual-canvas/brand.json')), true)
    assert.equal(brand.concerns(path.join(root, '.visual-canvas/brand/logo.svg')), true)
    assert.equal(brand.concerns(path.join(root, '.visual-canvas/other.svg')), false)
    assert.equal(brand.concerns(path.join(root, 'src/App.vue')), false)
    assert.equal(brand.concerns(path.join(root, '.visual-canvas/canvases/Home.canvas.json')), false)
  })
})
