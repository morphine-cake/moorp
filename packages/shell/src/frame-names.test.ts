import test from 'node:test'
import assert from 'node:assert/strict'
import { frameNameFor, pageNameFor } from './frame-names.ts'

test('frame names from component files', () => {
  assert.equal(frameNameFor('src/components/StatCard.vue'), 'Stat card')
  assert.equal(frameNameFor('src/pages/InvoiceDetailPage.vue'), 'Invoice detail page')
  assert.equal(frameNameFor('invoice-table.vue'), 'Invoice table')
  assert.equal(frameNameFor('App.vue'), 'App')
  assert.equal(frameNameFor('src/UI2Button.vue'), 'Ui2 button')
})

test('page frame names from URLs', () => {
  assert.equal(pageNameFor('/'), 'Page')
  assert.equal(pageNameFor('/settings'), '/settings')
  assert.equal(pageNameFor('/__moorp/preview.html?prototype=Ledger#/invoices/INV-1042'), '/invoices/INV-1042')
  assert.equal(pageNameFor('/__moorp/preview.html?prototype=Ledger#/'), 'Page')
  assert.equal(pageNameFor('/#/settings'), '/settings')
  assert.equal(pageNameFor('/#/'), 'Page')
})
