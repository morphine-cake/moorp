import test from 'node:test'
import assert from 'node:assert/strict'
import { isProjectPath } from './source-file.ts'

const origin = 'http://lane-2.localhost:5173'
const ok = (file: unknown) => isProjectPath(file, origin)

test('a plain path from the project root is a source file', () => {
  for (const file of [
    'src/components/Button.vue',
    '.visual-canvas/scenarios/empty.vue',
    'src/My Component.vue',
    './src/Button.vue',
    'src/pages/[id].vue',
    'src/a:b.vue',
    'src/@scope/Ünïcode.vue',
    'Button.vue',
  ])
    assert.equal(ok(file), true, JSON.stringify(file))
})

test('what would be another site, or is no path at all, is not', () => {
  for (const file of [
    // The loader puts a slash before the path: these would begin with two, which names a host.
    '/evil.test/x.js',
    '//evil.test/x.js',
    '\\evil.test/x.js',
    '\\\\evil.test\\x.js',
    // A browser drops tabs and line breaks from an address before it reads it.
    '\t/evil.test/x.js',
    '\n/evil.test/x.js',
    '\r\n/evil.test/x.js',
    '\t\\evil.test/x.js',
    'src\t/x.vue',
    '\u0000/evil.test/x.js',
    // Out of the project, or not the file itself.
    '..',
    '../other/Button.vue',
    'src/../../Button.vue',
    'src/Button.vue?raw',
    'src/Button.vue#top',
    '',
  ])
    assert.equal(ok(file), false, JSON.stringify(file))
  for (const file of [undefined, null, 5, {}, ['src/Button.vue']]) assert.equal(ok(file), false, JSON.stringify(file))
})

test('no path that is let through leads away from the page’s own site', () => {
  // Every start of up to four of the characters an address treats specially, before a path that names a host.
  const parts = ['/', '\\', '\t', '\n', '\r', '.', ':', '@', '?', '#', ' ', '%2f', '%09', 'h']
  let starts = ['']
  const all = ['']
  for (let length = 1; length <= 4; length++) {
    starts = starts.flatMap((start) => parts.map((part) => start + part))
    all.push(...starts)
  }
  let let_through = 0
  for (const start of all) {
    for (const rest of ['evil.test/x.js', '/evil.test/x.js']) {
      const file = start + rest
      if (!ok(file)) continue
      let_through++
      // As the loader imports it, and as the dev server's own client rewrites that import (a query is added).
      for (const address of ['/' + file, ('/' + file).replace(/[?#].*$/, '') + '?import']) {
        assert.equal(new URL(address, origin + '/__moorp/preview.html').origin, origin, JSON.stringify(file))
      }
    }
  }
  // (The test would say nothing if the rule let nothing through.)
  assert.ok(let_through > 1000, String(let_through))
})

test('a page with no site of its own loads nothing', () => {
  assert.equal(isProjectPath('src/Button.vue', 'null'), false)
})
