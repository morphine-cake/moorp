import test from 'node:test'
import assert from 'node:assert/strict'
import { absolutePrefix, isListable, toProjectPath } from './router-pages.ts'

const sources = ['src/pages/InvoicesPage.vue', 'src/components/InvoicesPage.vue', 'src/App.vue']

test('files Vue reports are matched to project files', () => {
  assert.equal(toProjectPath('/Users/me/app/src/pages/InvoicesPage.vue', sources), 'src/pages/InvoicesPage.vue')
  assert.equal(toProjectPath('C:\\work\\app\\src\\App.vue', sources), 'src/App.vue')
  assert.equal(toProjectPath('src/App.vue', sources), 'src/App.vue')
  assert.equal(toProjectPath('/elsewhere/Other.vue', sources), undefined)
  assert.equal(toProjectPath(undefined, sources), undefined)
})

test('redirects and catch-alls are not listed', () => {
  assert.equal(isListable('/invoices/:id', true), true)
  assert.equal(isListable('/old', false), false)
  assert.equal(isListable('/:pathMatch(.*)*', true), false)
})

test('page URLs work for web history, a base path and hash history', () => {
  assert.equal(absolutePrefix('/', 'http://localhost:5173/') + '/settings', '/settings')
  assert.equal(absolutePrefix('/app/', 'http://localhost:5173/app/') + '/settings', '/app/settings')
  assert.equal(absolutePrefix('#/', 'http://localhost:5173/') + '/settings', '/#/settings')
  assert.equal(absolutePrefix('/#/', 'http://localhost:5173/') + '/settings', '/#/settings')
})
