import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmptyCanvas, duplicateFrame, isValidCanvasPath, nextAnnotationId, nextFrameId, validateCanvas } from './manifest.ts'

test('empty canvas is valid', () => {
  assert.deepEqual(validateCanvas(createEmptyCanvas()), [])
})

test('blank frame with null source is valid; ids increment', () => {
  const canvas = createEmptyCanvas()
  canvas.frames.push({ id: nextFrameId(canvas), name: 'Untitled', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' })
  assert.deepEqual(validateCanvas(canvas), [])
  assert.equal(nextFrameId(canvas), 'frame-2')
})

test('hand-edited mistakes are reported', () => {
  const errors = validateCanvas({ version: 1, frames: [{ id: 'x', name: 1, type: 'blob', source: 'a', x: 'no', y: 0, width: 1, height: 1 }] })
  assert.ok(errors.length >= 5)
})

test('page frames draw a .vue file; a URL is optional and only for older frames', () => {
  const canvas = createEmptyCanvas()
  canvas.frames.push({ id: 'frame-1', name: 'Home', type: 'page', source: null, x: 0, y: 0, width: 375, height: 600 })
  assert.deepEqual(validateCanvas(canvas), [])
  canvas.frames[0]!.source = { file: 'src/pages/Home.vue' }
  assert.deepEqual(validateCanvas(canvas), [])
  canvas.frames[0]!.url = '/demo.html'
  assert.deepEqual(validateCanvas(canvas), [])
  ;(canvas.frames[0] as { url: unknown }).url = 3
  assert.deepEqual(validateCanvas(canvas), ['frames[0].url must be a string'])
})

test('duplicateFrame copies presentation and source reference with a new id', () => {
  const canvas = createEmptyCanvas()
  canvas.frames.push({ id: 'frame-1', name: 'Card', type: 'design', source: { file: 'a.vue' }, x: 0, y: 0, width: 'hug', height: 'hug', presentation: { padding: 8 } })
  const copy = duplicateFrame(canvas, 'frame-1')!
  assert.equal(copy.id, 'frame-2')
  assert.deepEqual(copy.source, { file: 'a.vue' })
  assert.deepEqual(copy.presentation, { padding: 8 })
  assert.notEqual(copy.presentation, canvas.frames[0]!.presentation)
  assert.equal(duplicateFrame(canvas, 'nope'), null)
})

test('canvas paths', () => {
  for (const ok of ['Welcome', 'Components/Buttons', 'A b/C-d_1']) assert.equal(isValidCanvasPath(ok), true, ok)
  for (const bad of ['', '../x', 'a/../b', '/abs', 'a//b', 'a/', '.hidden', 'x\\y', 'a\0b', 42]) assert.equal(isValidCanvasPath(bad), false, String(bad))
})

test('duplicateFrame accepts a proxy (as a reactive store would pass)', () => {
  const canvas = createEmptyCanvas()
  canvas.frames.push({ id: 'frame-1', name: 'Card', type: 'design', source: { file: 'a.vue' }, x: 0, y: 0, width: 'hug', height: 'hug' })
  const proxied = { ...canvas, frames: canvas.frames.map((f) => new Proxy(f, {})) }
  assert.equal(duplicateFrame(proxied, 'frame-1')!.id, 'frame-2')
})

test('props must be an object when present', () => {
  const frame = { id: 'frame-1', name: 'A', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' }
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, props: { isDark: true } }] }), [])
  for (const bad of [[], 'x', 3, null]) assert.equal(validateCanvas({ version: 1, frames: [{ ...frame, props: bad }] }).length, 1, String(bad))
})

test('presentation fields are validated', () => {
  const frame = { id: 'frame-1', name: 'A', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' }
  const check = (presentation: unknown) => validateCanvas({ version: 1, frames: [{ ...frame, presentation }] })
  assert.deepEqual(check({ background: '#fff', padding: 16, alignment: 'center', overflow: 'hidden', htmlAttributes: { class: 'dark', 'data-theme': 'dark' } }), [])
  assert.equal(check({ padding: -1 }).length, 1)
  assert.equal(check({ alignment: 'left' }).length, 1)
  assert.equal(check({ overflow: 'auto' }).length, 1)
  assert.equal(check({ htmlAttributes: { onclick: 'x()' } }).length, 1)
  assert.equal(check({ htmlAttributes: { 'bad name': 'x' } }).length, 1)
  assert.equal(check({ htmlAttributes: { class: 3 } }).length, 1)
  assert.deepEqual(check({ theme: 'dark' }), [])
  assert.deepEqual(check({ theme: 'light' }), [])
  assert.equal(check({ theme: 'night' }).length, 1)
  assert.equal(check([]).length, 1)
})

test('scenario must be a string when present', () => {
  const frame = { id: 'frame-1', name: 'A', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' }
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, scenario: 'tr' }] }), [])
  assert.equal(validateCanvas({ version: 1, frames: [{ ...frame, scenario: 3 }] }).length, 1)
})

test('annotations: valid notes pass, bad ones are named', () => {
  const frame = { id: 'frame-1', name: 'A', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' }
  const ok = [{ id: 'note-1', x: 10, y: 20, text: 'Empty state goes here' }]
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: ok }] }), [])
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: [] }] }), [])
  const bad = validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ id: 'x', x: '1', y: 2 }, { id: 'note-2', x: 0, y: 0, text: '' }, { id: 'note-2', x: 0, y: 0, text: '' }] }] })
  assert.deepEqual(bad, [
    'frames[0].annotations[0].id must match note-<n>',
    'frames[0].annotations[0].x must be a number',
    'frames[0].annotations[0].text must be a string',
    'frames[0].annotations[2].id "note-2" is duplicated',
  ])
  assert.equal(validateCanvas({ version: 1, frames: [{ ...frame, annotations: {} }] }).length, 1)
})

test('next annotation id follows the highest note number', () => {
  assert.equal(nextAnnotationId({}), 'note-1')
  assert.equal(nextAnnotationId({ annotations: [{ id: 'note-2', x: 0, y: 0, text: '' }, { id: 'note-7', x: 0, y: 0, text: '' }] }), 'note-8')
})

test('annotations: author, time and replies', () => {
  const frame = { id: 'frame-1', name: 'A', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' }
  const note = { id: 'note-1', x: 0, y: 0, text: 'Allow partial payments', author: 'Burak', at: '2026-12-11T10:00:00.000Z' }
  const replies = [{ text: 'Done in RecordPaymentDialog.vue', author: 'Claude Code', at: '2026-12-11T10:05:00Z' }, { text: 'Thanks' }]
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ ...note, replies }] }] }), [])
  const bad = validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ ...note, author: 3, at: 'yesterday', replies: [{ author: 'x' }] }] }] })
  assert.deepEqual(bad, [
    'frames[0].annotations[0].author must be a string',
    'frames[0].annotations[0].at must be an ISO date-time',
    'frames[0].annotations[0].replies[0].text must be a string',
  ])
})

test('annotations: completed notes', () => {
  const frame = { id: 'frame-1', name: 'A', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' }
  const note = { id: 'note-1', x: 0, y: 0, text: 'Allow partial payments' }
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ ...note, done: {} }] }] }), [])
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ ...note, done: { author: 'Burak', at: '2026-12-11T10:00:00Z' } }] }] }), [])
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ ...note, done: true }] }] }), ['frames[0].annotations[0].done must be an object'])
  assert.deepEqual(validateCanvas({ version: 1, frames: [{ ...frame, annotations: [{ ...note, done: { at: 'soon' } }] }] }), ['frames[0].annotations[0].done.at must be an ISO date-time'])
})

test('a canvas may have a background colour', () => {
  assert.deepEqual(validateCanvas({ ...createEmptyCanvas(), background: '#f8fafc' }), [])
  assert.deepEqual(validateCanvas({ ...createEmptyCanvas(), background: 12 }), ['background must be a string'])
})
