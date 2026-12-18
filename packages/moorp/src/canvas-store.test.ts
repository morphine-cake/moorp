import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readdirSync, symlinkSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createCanvasStore } from './canvas-store.ts'
import { HttpError } from './http.ts'

const fresh = () => createCanvasStore(mkdtempSync(path.join(tmpdir(), 'moorp-store-')))
const status = (fn: () => unknown) => {
  try {
    fn()
    return 200
  } catch (e) {
    return e instanceof HttpError ? e.status : -1
  }
}

test('create, list, read, write, rename, remove', () => {
  const s = fresh()
  s.create('Components/Buttons')
  s.create('Welcome')
  assert.deepEqual(s.list(), ['Components/Buttons', 'Welcome'])
  const { canvas, errors } = s.read('Welcome')
  assert.deepEqual(errors, [])
  const c = canvas as { version: 1; frames: unknown[] }
  c.frames.push({ id: 'frame-1', name: 'A', type: 'design', source: null, x: 1, y: 2, width: 'hug', height: 'hug' })
  s.write('Welcome', c)
  assert.equal((s.read('Welcome').canvas as { frames: unknown[] }).frames.length, 1)
  s.rename('Welcome', 'Docs/Intro')
  assert.deepEqual(s.list(), ['Components/Buttons', 'Docs/Intro'])
  s.remove('Docs/Intro')
  assert.deepEqual(s.list(), ['Components/Buttons'])
})

test('writes are atomic and leave no temp files', () => {
  const s = fresh()
  s.create('A')
  s.write('A', { version: 1, frames: [] })
  assert.deepEqual(readdirSync(s.dir), ['A.canvas.json'])
})

test('invalid manifests are rejected and the file is untouched', () => {
  const s = fresh()
  s.create('A')
  assert.equal(status(() => s.write('A', { version: 1, frames: [{ id: 'x' }] })), 422)
  assert.deepEqual(s.read('A').errors, [])
})

test('paths cannot escape and conflicts are reported', () => {
  const s = fresh()
  for (const bad of ['../x', 'a/../../x', '/abs', '', 'a\0b']) assert.equal(status(() => s.create(bad)), 400, bad)
  s.create('A')
  assert.equal(status(() => s.create('A')), 409)
  assert.equal(status(() => s.read('Missing')), 404)
  assert.equal(status(() => s.rename('A', 'A')), 409)
})

test('a symlinked folder cannot lead outside the canvases dir', () => {
  const s = fresh()
  mkdirSync(s.dir, { recursive: true })
  const outside = mkdtempSync(path.join(tmpdir(), 'moorp-outside-'))
  symlinkSync(outside, path.join(s.dir, 'evil'))
  assert.equal(status(() => s.create('evil/Stolen')), 403)
  assert.equal(existsSync(path.join(outside, 'Stolen.canvas.json')), false)
})

test('a folder left empty by a delete or a move stays, until it is deleted itself', () => {
  const s = fresh()
  s.create('A/B/One')
  s.create('A/Two')
  s.remove('A/B/One')
  s.rename('A/Two', 'Two')
  assert.deepEqual(s.folders(), ['A', 'A/B'])
  assert.deepEqual(s.list(), ['Two'])
})

test('a folder moves with everything in it, but not into itself', () => {
  const s = fresh()
  s.create('Billing/Invoices/Views')
  s.create('Billing/Dashboard')
  s.createFolder('Archive')
  s.moveFolder('Billing/Invoices', 'Archive/Invoices')
  assert.deepEqual(s.list(), ['Archive/Invoices/Views', 'Billing/Dashboard'])
  s.moveFolder('Billing', 'Old billing')
  assert.deepEqual(s.folders(), ['Archive', 'Archive/Invoices', 'Old billing'])
  assert.throws(() => s.moveFolder('Archive', 'Archive/Invoices/Archive'), /into itself/)
  assert.throws(() => s.moveFolder('Archive', 'Old billing'), /already exists/)
  assert.throws(() => s.moveFolder('Nope', 'Elsewhere'), /not found/)
  assert.throws(() => s.moveFolder('Archive', '../out'), /invalid/)
})

test('folders are listed, empty ones too, and new ones can be made', () => {
  const store = fresh()
  store.create('Billing/Invoices/Views')
  store.createFolder('Billing/Drafts')
  store.createFolder('Workspace')
  assert.deepEqual(store.folders(), ['Billing', 'Billing/Drafts', 'Billing/Invoices', 'Workspace'])
  assert.deepEqual(store.list(), ['Billing/Invoices/Views'])
  assert.throws(() => store.createFolder('Workspace'), /already exists/)
  for (const bad of ['../out', 'a/../b', '.hidden', '', 'x\\y']) assert.throws(() => store.createFolder(bad), /invalid/, bad)
  // A canvas made in the new folder, then deleted: the folder stays.
  store.create('Workspace/Settings')
  store.remove('Workspace/Settings')
  assert.ok(store.folders().includes('Workspace'))
})

test('a folder is deleted with its canvases, but not if it holds anything else', () => {
  const store = fresh()
  store.create('Billing/Invoices/Views')
  store.create('Billing/Invoices/Detail')
  store.create('Billing/Dashboard')
  store.createFolder('Billing/Invoices/Empty')
  writeFileSync(path.join(store.dir, 'Billing', 'Invoices', '.DS_Store'), '')
  assert.deepEqual(store.removeFolder('Billing/Invoices'), ['Billing/Invoices/Detail', 'Billing/Invoices/Views'])
  assert.deepEqual(store.list(), ['Billing/Dashboard'])
  assert.deepEqual(store.folders(), ['Billing'])
  // An empty folder goes too; one that is not there is reported.
  store.createFolder('Drafts')
  assert.deepEqual(store.removeFolder('Drafts'), [])
  assert.throws(() => store.removeFolder('Drafts'), /not found/)
  // A file that is not a canvas keeps the whole folder.
  store.create('Notes/Plan')
  writeFileSync(path.join(store.dir, 'Notes', 'readme.md'), 'mine')
  assert.throws(() => store.removeFolder('Notes'), /Notes\/readme\.md, which is not a canvas/)
  assert.deepEqual(store.list(), ['Billing/Dashboard', 'Notes/Plan'])
  for (const bad of ['../out', '.hidden', '']) assert.throws(() => store.removeFolder(bad), /invalid/, bad)
})

test('outline lists the frames of every valid canvas and skips broken files', () => {
  const s = fresh()
  s.create('A')
  s.create('Docs/B')
  s.write('A', {
    version: 1,
    frames: [
      { id: 'frame-1', name: 'Card', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' },
      { id: 'frame-2', name: 'Home', type: 'page', url: '/', source: null, x: 0, y: 0, width: 375, height: 640 },
    ],
  })
  writeFileSync(path.join(s.dir, 'Broken.canvas.json'), '{ nope')
  assert.deepEqual(s.outline(), {
    A: [
      { id: 'frame-1', name: 'Card', type: 'design' },
      { id: 'frame-2', name: 'Home', type: 'page' },
    ],
    'Docs/B': [],
  })
})
