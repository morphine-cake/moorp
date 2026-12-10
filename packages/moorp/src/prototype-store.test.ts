import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createPrototypeStore } from './prototype-store.ts'
import { HttpError } from './http.ts'

const fresh = () => createPrototypeStore(mkdtempSync(path.join(tmpdir(), 'moorp-proto-')))
const status = (fn: () => unknown) => {
  try {
    fn()
    return 200
  } catch (e) {
    return e instanceof HttpError ? e.status : -1
  }
}

test('create, list, write, read, rename, remove', () => {
  const s = fresh()
  s.create('People app')
  assert.deepEqual(s.list(), ['People app'])
  assert.deepEqual(s.read('People app'), { prototype: { version: 1, start: '/', routes: [] }, errors: [] })
  const p = { version: 1, routes: [{ path: '/', source: { file: 'src/pages/Home.vue' } }] }
  s.write('People app', p)
  assert.deepEqual(s.read('People app').prototype, p)
  s.rename('People app', 'Shop')
  assert.deepEqual(s.list(), ['Shop'])
  assert.equal(status(() => s.create('Shop')), 409)
  s.remove('Shop')
  assert.deepEqual(s.list(), [])
})

test('refuses bad names and invalid prototypes', () => {
  const s = fresh()
  assert.equal(status(() => s.create('../x')), 400)
  assert.equal(status(() => s.write('a', { version: 1, routes: [{ path: 'nope', source: { file: 'a.vue' } }] })), 400)
  assert.equal(status(() => s.read('missing')), 404)
})
