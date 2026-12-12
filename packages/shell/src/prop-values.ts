import type { PropControl, PropLiteral } from '@moorp/core'

/** The select value for "leave this prop out" (option values cannot be empty). */
export const UNSET = '__unset__'

/** How a value reads in a control: strings as they are, everything else as JSON. */
export const show = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v))

/** Options of a select or boolean prop. Values are JSON, so `"1"` and `1` stay apart; optional props start with "Default". */
export function optionsFor(control: PropControl): { value: string; label: string }[] {
  const values: PropLiteral[] = control.kind === 'select' ? control.options : control.kind === 'boolean' ? [true, false] : []
  const opts = values.map((v) => ({ value: JSON.stringify(v), label: show(v) }))
  if (control.required) return opts
  const label = control.default !== undefined ? `Default (${show(control.default)})` : 'Not set'
  return [{ value: UNSET, label }, ...opts]
}

/** The select value for a prop's current value. */
export function selectValue(value: unknown): string | undefined {
  return value === undefined ? UNSET : JSON.stringify(value)
}

/** The frame's props with one prop set, or left out when `value` is undefined; undefined when none are left. */
export function withProp(props: Record<string, unknown> | undefined, name: string, value: unknown): Record<string, unknown> | undefined {
  const next = { ...props }
  if (value === undefined) delete next[name]
  else next[name] = value
  return Object.keys(next).length ? next : undefined
}

/** A field's text as a prop value: empty leaves the prop out. Numbers that do not parse are refused (undefined + error). */
export function parseField(control: PropControl, text: string): { value: unknown } | { error: string } {
  const t = control.kind === 'text' ? text : text.trim()
  if (t === '') return { value: undefined }
  if (control.kind === 'text') return { value: t }
  if (control.kind === 'number') {
    const n = Number(t)
    return Number.isFinite(n) ? { value: n } : { error: `${control.name} must be a number` }
  }
  try {
    return { value: JSON.parse(t) as unknown }
  } catch {
    return { error: `${control.name} must be JSON, like ${control.type.endsWith('[]') ? '[{ "id": 1 }]' : '{ "id": 1 }'}` }
  }
}

/** Props set on the frame that the component does not declare (renamed or removed props, or attributes). */
export function extraProps(props: Record<string, unknown> | undefined, controls: PropControl[]): string[] {
  const known = new Set(controls.map((c) => c.name))
  return Object.keys(props ?? {}).filter((k) => !known.has(k))
}
