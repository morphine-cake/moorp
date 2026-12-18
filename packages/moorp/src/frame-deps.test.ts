import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createFrameDeps, denyMatcher, type Fetched } from './frame-deps.ts'

let dir = ''
let outside = ''
const write = (base: string, file: string, text = 'x', at = 1_000_000) => {
  const full = path.join(base, file)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, text)
  utimesSync(full, at / 1000, at / 1000)
  return full
}
const touch = (file: string, at: number) => utimesSync(path.join(dir, file), at / 1000, at / 1000)

beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'moorp-deps-')))
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), 'moorp-out-')))
  write(dir, 'src/Page.vue')
  write(dir, 'src/Button.vue')
  write(dir, 'src/main.css')
  write(dir, 'src/theme.css')
  write(dir, 'public/logo.svg')
  write(dir, 'package.json', '{}')
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

const deps = (over: Partial<Parameters<typeof createFrameDeps>[0]> = {}) => createFrameDeps({ root: dir, base: '/', publicDir: path.join(dir, 'public'), allow: [], styleDeps: () => [], ...over })
const at = (time: number, ...urls: string[]): Fetched[] => urls.map((u) => [u, time])

describe('frame dependencies', () => {
  it('maps what a preview fetched to files, and leaves out what is not a file', () => {
    const r = deps().resolve(at(2_000_000, '/src/Page.vue', '/src/Page.vue?vue&type=style&index=0&lang.css', '/src/Button.vue?t=123', '/logo.svg', '/@vite/client', '/@id/__x00__moorp:preview', '/__moorp/preview.html', '/api/users', '/src/missing.ts'))
    assert.deepEqual(r.files, ['public/logo.svg', 'src/Button.vue', 'src/Page.vue'])
    assert.equal(r.current, true)
  })

  it('gives the same fingerprint until one of the files changes', () => {
    const d = deps()
    const a = d.resolve(at(2_000_000, '/src/Page.vue', '/src/Button.vue'))
    assert.equal(d.resolve(at(3_000_000, '/src/Button.vue', '/src/Page.vue')).hash, a.hash)
    assert.deepEqual(d.hashes(a.files, { f1: [0, 1], f2: [1] }).f1, a.hash)
    touch('src/Button.vue', 1_500_000)
    const now = d.hashes(a.files, { f1: [0, 1], f2: [1], f3: [0] })
    assert.notEqual(now.f1, a.hash)
    // A frame that does not use the file keeps its fingerprint.
    assert.equal(now.f2, d.resolve(at(2_000_000, '/src/Page.vue')).hash)
    assert.notEqual(now.f3, now.f2)
  })

  it('changes every fingerprint when the project configuration or the installed packages change', () => {
    const d = deps()
    const a = d.resolve(at(2_000_000, '/src/Page.vue'))
    write(dir, 'vite.config.ts', 'export default {}', 1_200_000)
    assert.notEqual(d.resolve(at(2_000_000, '/src/Page.vue')).hash, a.hash)
    const b = d.resolve(at(2_000_000, '/src/Page.vue'))
    touch('package.json', 1_300_000)
    assert.notEqual(d.resolve(at(2_000_000, '/src/Page.vue')).hash, b.hash)
    // Other files in the root are not configuration.
    const c = d.resolve(at(2_000_000, '/src/Page.vue'))
    write(dir, 'README.md', 'hello', 1_400_000)
    assert.equal(d.resolve(at(2_000_000, '/src/Page.vue')).hash, c.hash)
  })

  it('says when the preview fetched a file before its last change', () => {
    const d = deps()
    touch('src/Button.vue', 2_500_000)
    assert.equal(d.resolve(at(2_000_000, '/src/Page.vue', '/src/Button.vue')).current, false)
    assert.equal(d.resolve([...at(2_000_000, '/src/Page.vue', '/src/Button.vue'), ['/src/Button.vue?t=2600000', 2_600_000]]).current, true)
    // The browser's clock is 10 minutes behind the server's: the fetch was after the change after all.
    assert.equal(d.resolve(at(2_000_000, '/src/Page.vue', '/src/Button.vue'), 600_000).current, true)
  })

  it('includes the style files a fetched file pulls in, as old as the fetch of that file', () => {
    const main = path.join(dir, 'src/main.css')
    const d = deps({ styleDeps: (file) => (file === main ? [path.join(dir, 'src/theme.css'), path.join(dir, 'src/gone.css')] : []) })
    const r = d.resolve(at(2_000_000, '/src/main.css'))
    assert.deepEqual(r.files, ['src/main.css', 'src/theme.css'])
    touch('src/theme.css', 2_100_000)
    const later = d.resolve(at(2_000_000, '/src/main.css'))
    assert.notEqual(later.hash, r.hash)
    assert.equal(later.current, false)
  })

  it('serves a base path, and files outside the root only where the dev server may', () => {
    const lib = write(outside, 'lib/index.js')
    const url = '/@fs' + lib.split(path.sep).join('/')
    // A file that is there, reached by climbing out of the root: only the check of where it is can leave it out.
    const climbed = '/src/../../' + path.basename(outside) + '/lib/index.js'
    assert.equal(path.join(dir, climbed), lib)
    assert.deepEqual(deps().resolve(at(2_000_000, url, climbed)).files, [])
    const r = deps({ allow: [outside], base: '/app/' }).resolve(at(2_000_000, '/app' + url, '/app/src/Page.vue'))
    assert.deepEqual(r.files, [lib.split(path.sep).join('/'), 'src/Page.vue'].sort())
    // The browser sends the names back: one outside what the server may serve counts as missing, whatever happens to it.
    const name = lib.split(path.sep).join('/')
    const closed = deps().hashes([name], { f: [0] }).f
    const open = deps({ allow: [outside] }).hashes([name], { f: [0] }).f
    utimesSync(lib, 3_000, 3_000)
    assert.equal(deps().hashes([name], { f: [0] }).f, closed)
    assert.notEqual(deps({ allow: [outside] }).hashes([name], { f: [0] }).f, open)
  })

  it('says nothing about a file the dev server does not serve', () => {
    write(dir, '.env', 'KEY=1')
    write(dir, 'certs/site.pem')
    write(dir, '.git/config')
    const deny = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**']
    // Not listed, so not even known to be there...
    assert.deepEqual(deps({ deny }).resolve(at(2_000_000, '/.env', '/certs/site.pem', '/.git/config', '/src/Page.vue')).files, ['src/Page.vue'])
    // ...and a name sent back counts as missing, whatever happens to the file.
    const before = deps({ deny }).hashes(['certs/site.pem'], { f: [0] }).f
    touch('certs/site.pem', 5_000_000)
    assert.equal(deps({ deny }).hashes(['certs/site.pem'], { f: [0] }).f, before)
    assert.notEqual(deps().hashes(['certs/site.pem'], { f: [0] }).f, before)
  })

  it('still counts a changed .env as a change to every frame', () => {
    write(dir, '.env', 'KEY=1')
    const deny = ['.env', '.env.*']
    const before = deps({ deny }).resolve(at(2_000_000, '/src/Page.vue')).hash
    write(dir, '.env', 'KEY=22', 3_000_000)
    assert.notEqual(deps({ deny }).resolve(at(2_000_000, '/src/Page.vue')).hash, before)
  })

  it('gives frames that share files the same answers as one by one', () => {
    const d = deps()
    const files = ['src/Page.vue', 'src/Button.vue', 'src/main.css', 'src/missing.vue']
    const together = d.hashes(files, { a: [0, 1, 2], b: [1, 2, 3], c: [0, 1, 2] })
    assert.equal(together.a, together.c)
    assert.notEqual(together.a, together.b)
    assert.equal(together.a, d.hashes(files, { a: [0, 1, 2] }).a)
    assert.equal(together.b, d.hashes(files, { b: [1, 2, 3] }).b)
  })
})

describe('what the dev server does not serve', () => {
  const denied = denyMatcher(['.env', '.env.*', '*.{crt,pem}', '**/.git/**'])

  it('matches a glob without a slash with the file name, wherever the file is', () => {
    for (const file of ['/p/.env', '/p/apps/web/.env.local', '/p/certs/site.pem', '/p/Site.CRT']) assert.equal(denied(file), true, file)
    for (const file of ['/p/src/env.ts', '/p/.envrc', '/p/src/pem.vue', '/p/.env/readme.md']) assert.equal(denied(file), false, file)
  })

  it('matches a glob with a slash with the whole path', () => {
    for (const file of ['/p/.git/config', '/p/packages/a/.git/objects/ab/cd']) assert.equal(denied(file), true, file)
    for (const file of ['/p/.github/workflows/ci.yml', '/p/src/.gitignore', '/p/git/.gitkeep']) assert.equal(denied(file), false, file)
  })

  it('denies nothing when there is no list', () => {
    assert.equal(denyMatcher([])('/p/.env'), false)
  })
})
