import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { listSources } from './sources.ts'

test('lists the project Vue files, skipping dependencies, build output and hidden folders', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'moorp-sources-'))
  const file = (p: string) => {
    mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
    writeFileSync(path.join(root, p), '<template />')
  }
  for (const p of ['src/App.vue', 'src/components/Card.vue', 'src/pages/Home.vue', 'src/main.ts', 'node_modules/lib/Button.vue', 'dist/Out.vue', '.visual-canvas/X.vue', 'src/.hidden/Y.vue'])
    file(p)
  assert.deepEqual(listSources(root), ['src/App.vue', 'src/components/Card.vue', 'src/pages/Home.vue'])
})
