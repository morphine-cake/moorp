import test from 'node:test'
import assert from 'node:assert/strict'
import { groupSources, ON_CANVAS, searchSources, type Row } from './source-groups.ts'

const files = ['src/components/StatCard.vue', 'src/components/forms/FormField.vue', 'src/pages/InvoicesPage.vue', 'App.vue', 'src/components/Badge.vue']
const show = (rows: Row[]) => rows.map((r) => (r.kind === 'group' ? `${r.open ? 'v' : '>'} ${r.label} (${r.count})` : `  ${r.name}`))

test('folders are closed groups; the canvas group is open and first', () => {
  assert.deepEqual(show(groupSources(files, ['src/components/StatCard.vue', 'src/gone/Old.vue'], new Set())), [
    'v On this canvas (1)',
    '  StatCard',
    '> (project root) (1)',
    '> src/components (2)',
    '> src/components/forms (1)',
    '> src/pages (1)',
  ])
})

test('toggling opens a folder and closes the canvas group', () => {
  assert.deepEqual(show(groupSources(files, ['src/components/StatCard.vue'], new Set([ON_CANVAS, 'src/components']))), [
    '> On this canvas (1)',
    '> (project root) (1)',
    'v src/components (2)',
    '  Badge',
    '  StatCard',
    '> src/components/forms (1)',
    '> src/pages (1)',
  ])
})

test('no canvas group when the canvas uses no project component', () => {
  assert.equal(show(groupSources(files, [], new Set()))[0], '> (project root) (1)')
})

test('search ranks name prefix, then name, then folder', () => {
  assert.deepEqual(searchSources(files, 'form').map((r) => r.name), ['FormField'])
  assert.deepEqual(searchSources(files, 'pages').map((r) => r.name), ['InvoicesPage'])
  assert.deepEqual(searchSources(files, 'a').map((r) => r.name).slice(0, 2), ['App', 'Badge'])
  assert.deepEqual(searchSources(files, 'components').map((r) => r.name), ['Badge', 'FormField', 'StatCard'])
})
