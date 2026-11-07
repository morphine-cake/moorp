import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { scanColorTokens } from './color-tokens.ts'

test('finds colour custom properties, resolves var() chains and skips node_modules', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'moorp-tokens-'))
  fs.mkdirSync(path.join(root, 'src'))
  fs.mkdirSync(path.join(root, 'node_modules/x'), { recursive: true })
  fs.writeFileSync(path.join(root, 'src/a.css'), ':root { --brand: #4f46e5; --accent: var(--brand); --gap: 8px; --bad: var(--nope); /* --c: #fff; */ }')
  fs.writeFileSync(path.join(root, 'node_modules/x/b.css'), ':root { --ext: #000; }')
  const tokens = scanColorTokens(root)
  assert.deepEqual(tokens.map((t) => [t.name, t.value]), [['--accent', '#4f46e5'], ['--brand', '#4f46e5']])
  assert.equal(tokens[0]!.file, 'src/a.css')
})
