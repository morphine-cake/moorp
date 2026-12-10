// Prototypes (.visual-canvas/prototypes/<name>.json): screens designed on the canvas, wired into a working app.
// Usually written by Claude Code or Codex when the designer says "make this a prototype" (see PROTOTYPING.md).
import type { SourceRef } from './manifest.ts'

/** One screen of a prototype: the route path and the component it renders. */
export type PrototypeRoute = {
  path: string
  source: SourceRef
}

export type Prototype = {
  version: 1
  /** Wraps every screen and renders `<RouterView />` (a nav bar, say). Without one, the screens fill the page. */
  layout?: SourceRef
  /** The route the app opens on. Default `/`. */
  start?: string
  routes: PrototypeRoute[]
}

export function createEmptyPrototype(): Prototype {
  return { version: 1, start: '/', routes: [] }
}

const isSource = (v: unknown) => typeof v === 'object' && v !== null && typeof (v as { file?: unknown }).file === 'string' && (v as { file: string }).file !== ''

/** Returns a list of problems; empty means valid. */
export function validatePrototype(input: unknown): string[] {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return ['a prototype must be an object']
  const p = input as Record<string, unknown>
  const errors: string[] = []
  if (p.version !== 1) errors.push('version must be 1')
  if (p.layout !== undefined && !isSource(p.layout)) errors.push('layout must be { file }')
  if (p.start !== undefined && (typeof p.start !== 'string' || !p.start.startsWith('/'))) errors.push('start must start with "/"')
  if (!Array.isArray(p.routes)) return [...errors, 'routes must be an array']
  const seen = new Set<string>()
  p.routes.forEach((raw, i) => {
    const r = raw as Record<string, unknown> | null
    if (typeof r !== 'object' || r === null) return void errors.push(`routes[${i}] must be an object`)
    if (typeof r.path !== 'string' || !r.path.startsWith('/')) errors.push(`routes[${i}].path must start with "/"`)
    else if (seen.has(r.path)) errors.push(`routes[${i}].path "${r.path}" is duplicated`)
    else seen.add(r.path)
    if (!isSource(r.source)) errors.push(`routes[${i}].source must be { file }`)
  })
  return errors
}

/** Prototype names are file names: letters, digits, space, `-`, `_` and `.`. */
export function isValidPrototypeName(name: unknown): name is string {
  return typeof name === 'string' && /^[A-Za-z0-9_][\w .-]{0,79}$/.test(name) && !name.endsWith('.') && !name.endsWith(' ')
}
