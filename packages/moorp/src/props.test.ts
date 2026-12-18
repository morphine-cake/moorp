import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { controlFor, createPropReader, toControls, type MetaProp } from './props.ts'

test('controls from prop types', () => {
  assert.deepEqual(controlFor('string'), { kind: 'text' })
  assert.deepEqual(controlFor({ kind: 'enum', type: 'number | undefined', schema: ['undefined', 'number'] }), { kind: 'number' })
  assert.deepEqual(controlFor({ kind: 'enum', type: 'boolean | undefined', schema: ['undefined', 'false', 'true'] }), { kind: 'boolean' })
  assert.deepEqual(controlFor({ kind: 'enum', type: 'Status', schema: ['"draft"', '"paid"'] }), { kind: 'select', options: ['draft', 'paid'] })
  assert.deepEqual(controlFor({ kind: 'enum', type: '1 | 2 | 3', schema: ['1', '2', '3'] }), { kind: 'select', options: [1, 2, 3] })
  // Suggested values plus any text is still text.
  assert.deepEqual(controlFor({ kind: 'enum', type: 'string', schema: ['"sm"', 'string'] }), { kind: 'text' })
  assert.deepEqual(controlFor({ kind: 'array', type: 'Invoice[]' }), { kind: 'json' })
  assert.deepEqual(controlFor({ kind: 'enum', type: 'string | number', schema: ['string', 'number'] }), { kind: 'json' })
})

test('frame props leave out built-ins and listeners, and keep plain defaults', () => {
  const base = { description: '', required: false, global: false }
  const props: MetaProp[] = [
    { ...base, name: 'variant', type: '"a" | "b" | undefined', default: '"a"', schema: { kind: 'enum', type: '', schema: ['undefined', '"a"', '"b"'] } },
    { ...base, name: 'rows', type: 'Row[] | undefined', default: '() => []', schema: { kind: 'array', type: 'Row[]' } },
    { ...base, name: 'onSave', type: '() => void', schema: { kind: 'event', type: '' } },
    { ...base, name: 'key', type: 'PropertyKey', global: true, schema: 'PropertyKey' },
  ]
  assert.deepEqual(toControls(props), [
    { name: 'variant', type: '"a" | "b"', required: false, default: 'a', kind: 'select', options: ['a', 'b'] },
    { name: 'rows', type: 'Row[]', required: false, kind: 'json' },
  ])
})

/** A small project with Vue's types: the copy the example project uses, linked as in a real one. */
function project(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'moorp-props-'))
  mkdirSync(path.join(root, 'src'))
  mkdirSync(path.join(root, 'node_modules'))
  const vue = path.dirname(createRequire(path.resolve('../../examples/ledger/package.json')).resolve('vue/package.json'))
  symlinkSync(realpathSync(vue), path.join(root, 'node_modules/vue'), 'dir')
  writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler' }, include: ['src'] }))
  return root
}
const names = (r: Awaited<ReturnType<ReturnType<typeof createPropReader>['read']>>) => ('props' in r ? r.props.map((p) => `${p.name}:${p.kind}`) : r.error)

test('reads props from a component and the types it imports', async () => {
  const root = project()
  writeFileSync(path.join(root, 'src/types.ts'), "export type Tone = 'good' | 'bad'\n")
  writeFileSync(
    path.join(root, 'src/Card.vue'),
    `<script setup lang="ts">
import type { Tone } from './types'
withDefaults(defineProps<{ title: string; tone?: Tone; count?: number; open?: boolean }>(), { tone: 'good' })
</script>
<template><div>{{ title }}</div></template>
`,
  )
  const reader = createPropReader(root)
  const r = await reader.read('src/Card.vue')
  assert.ok('props' in r, JSON.stringify(r))
  assert.deepEqual(
    r.props.map((p) => [p.name, p.kind, p.required, p.default]),
    [
      ['title', 'text', true, undefined],
      ['tone', 'select', false, 'good'],
      ['count', 'number', false, undefined],
      ['open', 'boolean', false, undefined],
    ],
  )
  assert.deepEqual((r.props[1] as { options: unknown }).options, ['good', 'bad'])
  assert.ok('error' in (await reader.read('../outside.vue')))
  assert.ok('error' in (await reader.read('src/types.json')))
  reader.close()
})

test('props follow edits to the component and to the types it imports', async () => {
  const root = project()
  writeFileSync(path.join(root, 'src/types.ts'), "export type Tone = 'good' | 'bad'\n")
  const card = (props: string) => `<script setup lang="ts">\nimport type { Tone } from './types'\ndefineProps<{ ${props} }>()\n</script>\n<template><div /></template>\n`
  writeFileSync(path.join(root, 'src/Card.vue'), card('title: string; tone?: Tone'))
  const reader = createPropReader(root)
  assert.deepEqual(names(await reader.read('src/Card.vue')), ['title:text', 'tone:select'])

  writeFileSync(path.join(root, 'src/Card.vue'), card('title: string; tone?: Tone; count?: number'))
  assert.equal(reader.changed(path.join(root, 'src/Card.vue')), true)
  assert.deepEqual(names(await reader.read('src/Card.vue')), ['title:text', 'tone:select', 'count:number'])

  writeFileSync(path.join(root, 'src/types.ts'), "export type Tone = 'good' | 'bad' | 'odd'\n")
  reader.changed(path.join(root, 'src/types.ts'))
  const r = await reader.read('src/Card.vue')
  assert.ok('props' in r)
  assert.deepEqual((r.props[1] as { options: unknown }).options, ['good', 'bad', 'odd'])
  reader.close()
})

test('global types from the project\'s declaration files resolve, without loading its other files', async () => {
  const root = project()
  // A declared global, as auto-imports.d.ts and components.d.ts declare them.
  writeFileSync(path.join(root, 'src/globals.d.ts'), "declare global { type Size = 'sm' | 'lg' }\nexport {}\n")
  writeFileSync(path.join(root, 'src/Chip.vue'), '<script setup lang="ts">\ndefineProps<{ size?: Size }>()\n</script>\n<template><span /></template>\n')
  // A file nothing imports, which would fail the read if it were loaded with the component.
  writeFileSync(path.join(root, 'src/a-unrelated.ts'), "declare global { type Size = number }\nexport {}\n")
  const reader = createPropReader(root)
  const r = await reader.read('src/Chip.vue')
  assert.ok('props' in r, JSON.stringify(r))
  assert.deepEqual(r.props.map((p) => [p.name, p.kind, (p as { options?: unknown }).options]), [['size', 'select', ['sm', 'lg']]])
  reader.close()
})

test('a read sent right after the reader was stopped is answered by the new worker', async () => {
  const root = project()
  writeFileSync(path.join(root, 'src/Chip.vue'), '<script setup lang="ts">\ndefineProps<{ label?: string }>()\n</script>\n<template><span /></template>\n')
  const reader = createPropReader(root)
  // A read is on its way, the reader is stopped (it had been idle, or the dev server restarts), and the next read
  // comes at once: the first worker has not ended yet, and its end must not take the second one's read with it.
  const first = reader.read('src/Chip.vue')
  reader.close()
  const second = await reader.read('src/Chip.vue')
  assert.deepEqual(names(second), ['label:text'])
  // The read the stopped worker had ends too, saying why.
  assert.deepEqual(await first, { error: 'The prop reader stopped.' })
  reader.close()
})
