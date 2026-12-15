import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MOORP_MD, PROTOTYPING_MD, syncGuides } from './guides.ts'

const project = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'moorp-guides-'))
  mkdirSync(path.join(dir, '.visual-canvas'))
  return dir
}
const read = (dir: string, rel: string) => readFileSync(path.join(dir, rel), 'utf8')

test('the dev server adds missing guides but no AGENTS.md of its own', () => {
  const dir = project()
  const r = syncGuides(dir)
  assert.deepEqual(r.created.sort(), ['.visual-canvas/MOORP.md', '.visual-canvas/PROTOTYPING.md'])
  assert.equal(read(dir, '.visual-canvas/MOORP.md'), MOORP_MD)
  assert.equal(existsSync(path.join(dir, 'AGENTS.md')), false)
  assert.deepEqual(syncGuides(dir), { created: [], updated: [], skipped: [] })
})

test('replaces guides Moorp wrote, including 0.4 ones without the marker, but keeps the user\'s own file', () => {
  const dir = project()
  writeFileSync(path.join(dir, '.visual-canvas/PROTOTYPING.md'), '# Prototyping with Moorp\n\nold text\n')
  writeFileSync(path.join(dir, '.visual-canvas/MOORP.md'), '# Our own notes\n')
  const r = syncGuides(dir)
  assert.deepEqual(r.updated, ['.visual-canvas/PROTOTYPING.md'])
  assert.deepEqual(r.skipped, ['.visual-canvas/MOORP.md'])
  assert.equal(read(dir, '.visual-canvas/PROTOTYPING.md'), PROTOTYPING_MD)
  assert.equal(read(dir, '.visual-canvas/MOORP.md'), '# Our own notes\n')
})

test('brings the Moorp section of CLAUDE.md up to date and leaves the rest alone', () => {
  const dir = project()
  writeFileSync(path.join(dir, 'CLAUDE.md'), '# Mine\n\n<!-- moorp -->\n## Moorp prototypes\nold\n<!-- /moorp -->\n\n## After\n')
  const r = syncGuides(dir)
  assert.deepEqual(r.updated, ['CLAUDE.md (Moorp section)'])
  const md = read(dir, 'CLAUDE.md')
  assert.ok(md.startsWith('# Mine\n\n<!-- moorp -->'))
  assert.ok(md.includes('.visual-canvas/MOORP.md'))
  assert.ok(md.endsWith('<!-- /moorp -->\n\n## After\n'))
  assert.equal(md.split('<!-- moorp -->').length, 2)
  assert.deepEqual(syncGuides(dir).updated, [])
})
