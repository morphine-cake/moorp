import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { PropControl, PropControlKind, PropLiteral } from '@moorp/core'

/** The parts of a vue-component-meta prop this module reads. */
export type MetaSchema = string | { kind: string; type: string; schema?: unknown }
export type MetaProp = { name: string; type: string; description?: string; default?: string; required: boolean; global: boolean; schema: MetaSchema }

/** A literal from a printed TypeScript type: `"sm"` → 'sm', `2` → 2, `true` → true; anything else → undefined. */
function literal(t: string): PropLiteral | undefined {
  if (t === 'true') return true
  if (t === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t)
  if (/^"(?:[^"\\]|\\.)*"$/.test(t) || /^'(?:[^'\\]|\\.)*'$/.test(t)) {
    try {
      return JSON.parse(t.startsWith("'") ? `"${t.slice(1, -1).replace(/"/g, '\\"')}"` : t) as string
    } catch {
      return undefined
    }
  }
  return undefined
}

/** The members of a union, without `undefined` and `null` (a prop that may be left out is shown with an empty choice). */
function members(schema: MetaSchema): MetaSchema[] {
  const list = typeof schema === 'object' && schema.kind === 'enum' && Array.isArray(schema.schema) ? (schema.schema as MetaSchema[]) : [schema]
  return list.filter((s) => s !== 'undefined' && s !== 'null')
}

/** The control for one prop's type. */
export function controlFor(schema: MetaSchema): PropControlKind {
  const parts = members(schema)
  if (parts.length === 0) return { kind: 'json' }
  if (parts.every((p) => typeof p === 'string')) {
    const names = parts as string[]
    if (names.length === 1 && names[0] === 'string') return { kind: 'text' }
    if (names.length === 1 && names[0] === 'number') return { kind: 'number' }
    if (names.length === 1 && names[0] === 'boolean') return { kind: 'boolean' }
    const values = names.map(literal)
    if (values.every((v) => v !== undefined)) {
      const set = values as PropLiteral[]
      if (set.length === 2 && set.includes(true) && set.includes(false)) return { kind: 'boolean' }
      return { kind: 'select', options: set }
    }
    // `'sm' | 'md' | string` and the like: any text is allowed.
    if (names.includes('string') && names.every((n) => n === 'string' || typeof literal(n) === 'string')) return { kind: 'text' }
    if (names.includes('number') && names.every((n) => n === 'number' || typeof literal(n) === 'number')) return { kind: 'number' }
  }
  return { kind: 'json' }
}

/** A default written in code, when it is a plain JSON value (`"primary"`, `3`, `true`); factories and expressions are left out. */
function parseDefault(code: string | undefined): unknown {
  if (code === undefined) return undefined
  const t = code.trim()
  const lit = literal(t)
  if (lit !== undefined) return lit
  if (t === 'null') return null
  try {
    return JSON.parse(t)
  } catch {
    return undefined
  }
}

/** Props a frame can set: the component's own props, without Vue's built-ins (`key`, `class`, ...) and event listeners. */
export function toControls(props: MetaProp[]): PropControl[] {
  return props
    .filter((p) => !p.global && !/^on[A-Z]/.test(p.name) && !p.name.startsWith('onUpdate:'))
    .map((p) => {
      const value = parseDefault(p.default)
      return {
        name: p.name,
        type: p.type.replace(/ \| undefined$/, ''),
        required: p.required,
        ...(value !== undefined ? { default: value } : {}),
        ...(p.description ? { description: p.description } : {}),
        ...controlFor(p.schema),
      }
    })
}

type Checker = { getComponentMeta(file: string, exportName?: string): { props: MetaProp[] }; updateFile(file: string, text: string): void; reload(): void }

/**
 * Reads component props from their TypeScript types with vue-component-meta (the Vue language tools' reader). It is
 * loaded on first use, and only works when the project has `typescript` installed. The checker follows the project's
 * tsconfig (`tsconfig.app.json` from create-vue, else `tsconfig.json`), so path aliases and imported types resolve.
 */
export function createPropReader(root: string) {
  let checker: Promise<Checker | string> | null = null
  const load = (): Promise<Checker | string> =>
    (checker ??= import('vue-component-meta').then(
      (meta) => {
        const options = { noDeclarations: true, schema: { ignore: ['MouseEvent', 'KeyboardEvent', 'Event', 'HTMLElement'] } }
        const tsconfig = ['tsconfig.app.json', 'tsconfig.json'].map((f) => path.join(root, f)).find((f) => existsSync(f))
        return (tsconfig
          ? meta.createChecker(tsconfig, options)
          : meta.createCheckerByJson(root, { include: ['**/*.vue', '**/*.ts'], exclude: ['node_modules', 'dist'] }, options)) as unknown as Checker
      },
      () => 'Prop controls need TypeScript in the project: npm i -D typescript',
    ))

  return {
    /** The props of `file` (a path from the project root), or why they could not be read. */
    async read(file: string, exportName?: string): Promise<{ props: PropControl[] } | { error: string }> {
      const abs = path.resolve(root, file)
      if (!abs.startsWith(root + path.sep) || !/\.(vue|tsx?|jsx?)$/.test(abs) || !existsSync(abs)) return { error: `${file} is not a component file in this project` }
      const c = await load()
      if (typeof c === 'string') return { error: c }
      try {
        return { props: toControls(c.getComponentMeta(abs, exportName && exportName !== 'default' ? exportName : undefined).props) }
      } catch (e) {
        return { error: `Could not read the props of ${file}: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}` }
      }
    },
    /** Keep the checker in step with edits, so changed props show up without restarting. True when props may have changed. */
    changed(file: string): boolean {
      if (!checker || !/\.(vue|ts|tsx)$/.test(file) || file.includes(`${path.sep}node_modules${path.sep}`)) return false
      void checker.then((c) => {
        if (typeof c === 'string') return
        try {
          c.updateFile(file, readFileSync(file, 'utf8'))
        } catch {
          /* a file that is gone or unreadable: the next read reports it */
        }
      })
      return true
    },
    /** A file was added or removed: re-read the project's file list. */
    reload() {
      void checker?.then((c) => typeof c !== 'string' && c.reload())
    },
  }
}
