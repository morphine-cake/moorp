import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createDataStore } from './data-store.ts'
import { HttpError } from './http.ts'

const fresh = () => createDataStore(mkdtempSync(path.join(tmpdir(), 'moorp-data-')))
const status = (fn: () => unknown) => {
  try {
    fn()
    return 200
  } catch (e) {
    return e instanceof HttpError ? e.status : -1
  }
}

test('create, list, read, write, remove a table', () => {
  const s = fresh()
  assert.deepEqual(s.list(), [])
  s.create('people')
  assert.deepEqual(s.list(), [{ name: 'people', rows: 1 }])
  s.write('people', [{ id: 'ada', name: 'Ada', active: true, age: 36, note: null }])
  assert.deepEqual(s.read('people'), { rows: [{ id: 'ada', name: 'Ada', active: true, age: 36, note: null }], errors: [] })
  assert.equal(status(() => s.create('people')), 409)
  s.remove('people')
  assert.deepEqual(s.list(), [])
})

test('refuses bad names and rows that are not a flat table', () => {
  const s = fresh()
  assert.equal(status(() => s.create('../escape')), 400)
  assert.equal(status(() => s.create('a/b')), 400)
  assert.equal(status(() => s.write('t', { not: 'an array' })), 400)
  assert.equal(status(() => s.write('t', [{ nested: { a: 1 } }])), 400)
  assert.equal(status(() => s.read('missing')), 404)
})
