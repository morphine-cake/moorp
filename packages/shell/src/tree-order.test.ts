import test from 'node:test'
import assert from 'node:assert/strict'
import { canGoInto, keyOf, moveKept, movedPath, pathIn, place, sortItems } from './tree-order.ts'

const item = (path: string, canvas = true) => ({ canvas, path, name: path.slice(path.lastIndexOf('/') + 1) })
const names = (items: { name: string }[]) => items.map((n) => n.name)

test('without a kept order: folders, then canvases, by name', () => {
  assert.deepEqual(names(sortItems([item('Zeta'), item('Billing', false), item('alpha'), item('Archive', false)])), ['Archive', 'Billing', 'alpha', 'Zeta'])
})

test('kept items come first, in their order; new ones from elsewhere follow by name', () => {
  const kept = ['c:Zeta', 'f:Billing']
  assert.deepEqual(names(sortItems([item('alpha'), item('Billing', false), item('Zeta'), item('Archive', false)], kept)), ['Zeta', 'Billing', 'Archive', 'alpha'])
})

test('place puts an item before, after or into (first)', () => {
  const list = ['f:A', 'c:B', 'c:C']
  assert.deepEqual(place(list, 'c:X', 'c:B', 'before'), ['f:A', 'c:X', 'c:B', 'c:C'])
  assert.deepEqual(place(list, 'c:X', 'c:C', 'after'), ['f:A', 'c:B', 'c:C', 'c:X'])
  assert.deepEqual(place(list, 'c:X', null, 'into'), ['c:X', 'f:A', 'c:B', 'c:C'])
  // Moving within the list: it leaves its old place.
  assert.deepEqual(place(list, 'f:A', 'c:C', 'after'), ['c:B', 'c:C', 'f:A'])
  assert.deepEqual(place(list, 'c:C', 'f:A', 'before'), ['c:C', 'f:A', 'c:B'])
  // A target that is not in the list puts it last.
  assert.deepEqual(place(list, 'c:X', 'c:Gone', 'after'), ['f:A', 'c:B', 'c:C', 'c:X'])
})

test('a folder cannot go into itself or a folder inside it; a canvas can go anywhere', () => {
  const folder = { canvas: false, path: 'Billing' }
  assert.equal(canGoInto(folder, 'Billing'), false)
  assert.equal(canGoInto(folder, 'Billing/Invoices'), false)
  assert.equal(canGoInto(folder, 'Billing archive'), true)
  assert.equal(canGoInto(folder, ''), true)
  assert.equal(canGoInto({ canvas: true, path: 'Billing/Dashboard' }, 'Billing'), true)
  assert.equal(pathIn('Customers', 'Billing/Dashboard'), 'Customers/Dashboard')
  assert.equal(pathIn('', 'Billing/Dashboard'), 'Dashboard')
  assert.equal(keyOf({ canvas: false, path: 'A' }), 'f:A')
})

test('a moved folder takes its kept order, and its folders’, along', () => {
  assert.equal(movedPath('Billing/Invoices/Views', 'Billing', 'Archive/Billing'), 'Archive/Billing/Invoices/Views')
  assert.equal(movedPath('Billing archive', 'Billing', 'X'), 'Billing archive')
  const kept = { '': ['f:Billing', 'f:Customers'], Billing: ['f:Billing/Invoices', 'c:Billing/Dashboard'], 'Billing/Invoices': ['c:Billing/Invoices/Views'] }
  assert.deepEqual(moveKept(kept, 'Billing', 'Customers/Billing'), {
    '': ['f:Customers/Billing', 'f:Customers'],
    'Customers/Billing': ['f:Customers/Billing/Invoices', 'c:Customers/Billing/Dashboard'],
    'Customers/Billing/Invoices': ['c:Customers/Billing/Invoices/Views'],
  })
})
