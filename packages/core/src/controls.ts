/** A literal value a prop can take, from its TypeScript type (`'sm' | 'md'`, `1 | 2`, `true`). */
export type PropLiteral = string | number | boolean

/** The control the properties panel shows for one prop of a component frame. */
export type PropControlKind =
  | { kind: 'select'; options: PropLiteral[] }
  | { kind: 'boolean' }
  | { kind: 'number' }
  | { kind: 'text' }
  /** Objects, arrays, functions and mixed types: edited as JSON. */
  | { kind: 'json' }

/** One prop of a component, read from its `defineProps` types by the dev server (`GET /__moorp/api/props`). */
export type PropControl = PropControlKind & {
  name: string
  /** The prop's type as written in TypeScript, for display (`"sm" | "md"`, `Invoice[]`). */
  type: string
  required: boolean
  /** The default from `withDefaults` or a destructured default, when it is a plain JSON value. */
  default?: unknown
  description?: string
}
