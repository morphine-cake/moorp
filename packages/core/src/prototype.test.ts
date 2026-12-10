import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmptyPrototype, isValidPrototypeName, validatePrototype } from './prototype.ts'

test('an empty prototype and a full one are valid', () => {
  assert.deepEqual(validatePrototype(createEmptyPrototype()), [])
  assert.deepEqual(
    validatePrototype({
      version: 1,
      layout: { file: 'src/App.vue' },
      start: '/people',
      routes: [
        { path: '/', source: { file: 'src/pages/Home.vue' } },
        { path: '/people/:id', source: { file: 'src/pages/Person.vue', export: 'default' } },
      ],
    }),
    [],
  )
})

test('reports bad routes, duplicates and a bad start', () => {
  const errors = validatePrototype({
    version: 1,
    start: 'people',
    routes: [{ path: '/', source: { file: 'a.vue' } }, { path: '/', source: { file: 'b.vue' } }, { path: 'x', source: null }],
  })
  assert.equal(errors.length, 4)
  assert.deepEqual(validatePrototype({ version: 1 }), ['routes must be an array'])
})

test('prototype names', () => {
  assert.ok(isValidPrototypeName('People app'))
  assert.ok(!isValidPrototypeName('../x'))
  assert.ok(!isValidPrototypeName('a/b'))
  assert.ok(!isValidPrototypeName(''))
})
