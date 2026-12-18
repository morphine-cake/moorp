import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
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

type Checker = {
  getComponentMeta(file: string, exportName?: string): { props: MetaProp[] }
  updateFile(file: string, text: string): void
  reload(): void
  getProgram(): { getSourceFiles(): readonly { fileName: string }[] } | undefined
}
export type PropsResult = { props: PropControl[] } | { error: string }

const posix = (f: string) => f.replace(/\\/g, '/')
const isComponentFile = (f: string) => /\.(vue|ts|tsx)$/.test(f) && !f.includes(`${path.sep}node_modules${path.sep}`)

/**
 * Reads component props from their TypeScript types with vue-component-meta (the Vue language tools' reader). It is
 * loaded on first use. The checker follows the project's tsconfig (`tsconfig.app.json` from create-vue, else
 * `tsconfig.json`), so path aliases and imported types resolve.
 *
 * Only the components asked about are loaded, with what they import, plus the project's declaration files (global
 * types such as `components.d.ts` or `auto-imports.d.ts`). vue-component-meta on its own loads every file the tsconfig
 * includes: in a project of a few thousand files that takes most of a minute and gigabytes of memory.
 *
 * It runs on Moorp's own TypeScript 5, not the project's: TypeScript 7 (the native compiler, npm's `latest` since
 * 2026) has no JavaScript API, and a project may have no TypeScript at all. npm shares one copy when the project's is
 * a matching 5.x.
 */
export function createPropChecker(root: string) {
  /** Components asked about, and every file the last read loaded: edits to these must reach the checker. */
  const roots = new Set<string>()
  let loaded = new Set<string>()
  let checker: Promise<Checker | string> | null = null
  const load = (): Promise<Checker | string> =>
    (checker ??= (async () => {
      const [{ default: ts }, core, { createCheckerBase }] = await Promise.all([
        import('typescript'),
        import('@vue/language-core'),
        import('vue-component-meta/lib/checker.js'),
      ])
      const options = { noDeclarations: true, schema: { ignore: ['MouseEvent', 'KeyboardEvent', 'Event', 'HTMLElement'] } }
      const tsconfig = ['tsconfig.app.json', 'tsconfig.json'].map((f) => path.join(root, f)).find((f) => existsSync(f))?.replace(/\\/g, '/')
      const base = posix(root)
      // As vue-component-meta's createChecker / createCheckerByJson, with this TypeScript passed in, and with only the
      // declaration files and the components asked about as the program's roots.
      const vueFiles = (vueOptions: Parameters<typeof core.getAllExtensions>[0]) =>
        core.getAllExtensions(vueOptions).map((extension) => ({ extension: extension.slice(1), isMixedContent: true, scriptKind: ts.ScriptKind.Deferred }))
      const rootsOf = (fileNames: string[]) => [...fileNames.filter((f) => /\.d\.[cm]?ts$/.test(f)), ...roots]
      const files = tsconfig
        ? () => {
            const commandLine = core.createParsedCommandLine(ts, ts.sys, tsconfig)
            const json = ts.readJsonConfigFile(tsconfig, ts.sys.readFile)
            const { fileNames } = ts.parseJsonSourceFileConfigFileContent(json, ts.sys, path.posix.dirname(tsconfig), {}, tsconfig, undefined, vueFiles(commandLine.vueOptions))
            return [commandLine, rootsOf(fileNames)] as [typeof commandLine, string[]]
          }
        : () => {
            const json = { include: ['**/*.vue', '**/*.ts'], exclude: ['node_modules', 'dist'] }
            const commandLine = core.createParsedCommandLineByJson(ts, ts.sys, base, json)
            const { fileNames } = ts.parseJsonConfigFileContent(json, ts.sys, base, {}, undefined, undefined, vueFiles(commandLine.vueOptions))
            return [commandLine, rootsOf(fileNames)] as [typeof commandLine, string[]]
          }
      return createCheckerBase(ts, files, options, tsconfig ? path.posix.dirname(tsconfig) : base) as unknown as Checker
    })().catch((e) => `Could not start the prop reader: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`))

  return {
    /** The props of `file` (an absolute path to a component file). */
    async read(file: string, exportName?: string): Promise<PropsResult> {
      const c = await load()
      if (typeof c === 'string') return { error: c }
      const abs = posix(file)
      try {
        // A new root: updateFile also adds it to the program.
        if (!roots.has(abs)) {
          roots.add(abs)
          c.updateFile(abs, readFileSync(file, 'utf8'))
        }
        const props = toControls(c.getComponentMeta(abs, exportName && exportName !== 'default' ? exportName : undefined).props)
        loaded = new Set(c.getProgram()?.getSourceFiles().map((s) => s.fileName))
        return { props }
      } catch (e) {
        return { error: `Could not read the props of ${path.relative(root, file)}: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}` }
      }
    },
    /** A file changed: pass it on when a read has loaded it (others are read from disk when first needed). */
    changed(file: string) {
      const f = posix(file)
      if (!roots.has(f) && !loaded.has(f)) return
      void checker?.then((c) => {
        if (typeof c === 'string') return
        try {
          c.updateFile(f, readFileSync(file, 'utf8'))
        } catch {
          /* a file that is gone or unreadable: the next read reports it */
        }
      })
    },
    /** A file was added or removed: re-read the project's declaration files, and every file from disk. */
    reload() {
      void checker?.then((c) => typeof c !== 'string' && c.reload())
    },
  }
}

/** How long the prop reader keeps its memory after the last read. */
const IDLE_MS = 10 * 60_000
/** The prop reader's memory limit: past it, reads report an error and the dev server carries on. */
const MEMORY_MB = 4096

/**
 * The prop reader of a dev server. The checker runs in a worker thread, so a slow first read never holds up the
 * server, and running out of memory ends the worker, not the server. The worker stops after ten idle minutes, giving
 * its memory back, and starts again on the next read.
 */
export function createPropReader(root: string) {
  let worker: Worker | null = null
  let used = false
  let idle: ReturnType<typeof setTimeout> | undefined
  let nextId = 0
  /** Reads waiting for an answer, and the worker each was sent to: a worker that stops fails only its own. */
  const pending = new Map<number, { worker: Worker; resolve: (r: PropsResult) => void }>()

  const settle = (w: Worker, error: string) => {
    if (worker === w) worker = null
    for (const [id, p] of pending) {
      if (p.worker !== w) continue
      pending.delete(id)
      p.resolve({ error })
    }
  }
  const start = (): Worker => {
    if (worker) return worker
    const ext = import.meta.url.endsWith('.ts') ? 'ts' : 'js'
    const w = new Worker(new URL(`./props-worker.${ext}`, import.meta.url), { workerData: { root }, resourceLimits: { maxOldGenerationSizeMb: MEMORY_MB } })
    w.unref()
    w.on('message', ({ id, result }: { id: number; result: PropsResult }) => {
      pending.get(id)?.resolve(result)
      pending.delete(id)
      if (!pending.size) w.unref()
    })
    w.on('error', (e: Error & { code?: string }) =>
      settle(w, e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? `The prop reader ran out of memory (${MEMORY_MB} MB): this component's imports reach too much of the project.` : `The prop reader stopped: ${e.message.split('\n')[0]}`),
    )
    w.on('exit', () => settle(w, 'The prop reader stopped.'))
    return (worker = w)
  }
  const stop = () => {
    clearTimeout(idle)
    const w = worker
    worker = null
    void w?.terminate()
  }

  return {
    /** The props of `file` (a path from the project root), or why they could not be read. */
    read(file: string, exportName?: string): Promise<PropsResult> {
      const abs = path.resolve(root, file)
      if (!abs.startsWith(root + path.sep) || !/\.(vue|tsx?|jsx?)$/.test(abs) || !existsSync(abs)) return Promise.resolve({ error: `${file} is not a component file in this project` })
      used = true
      clearTimeout(idle)
      idle = setTimeout(stop, IDLE_MS)
      idle.unref()
      const w = start()
      const id = nextId++
      w.ref()
      return new Promise((resolve) => {
        pending.set(id, { worker: w, resolve })
        w.postMessage({ type: 'read', id, file: abs, exportName })
      })
    },
    /** Keep the checker in step with edits, so changed props show up without restarting. True when props may have changed. */
    changed(file: string): boolean {
      if (!used || !isComponentFile(file)) return false
      worker?.postMessage({ type: 'changed', file })
      return true
    },
    /** A file was added or removed. */
    reload(file?: string) {
      if (file && !isComponentFile(file)) return
      worker?.postMessage({ type: 'reload' })
    },
    /** Stop the worker (the dev server is closing). */
    close: stop,
  }
}
