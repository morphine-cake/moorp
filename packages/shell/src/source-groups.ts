// The frame picker's component list: grouped by folder when nothing is typed, ranked matches when searching.

export interface SourceRow {
  kind: 'component'
  file: string
  name: string
  dir: string
  /** Inside a group: indented. */
  indent: boolean
  /** Show the folder on the right (not needed inside that folder's own group). */
  showDir: boolean
}
export interface GroupRow {
  kind: 'group'
  /** A folder path, or ON_CANVAS. */
  key: string
  label: string
  count: number
  open: boolean
}
export type Row = SourceRow | GroupRow

export const ON_CANVAS = '@canvas'
export const ROOT_LABEL = '(project root)'

export function sourceRow(file: string, indent = false, showDir = true): SourceRow {
  const slash = file.lastIndexOf('/')
  return { kind: 'component', file, name: file.slice(slash + 1).replace(/\.vue$/, ''), dir: slash > 0 ? file.slice(0, slash) : '', indent, showDir }
}

/** Whether a group starts open: "On this canvas" does (it is what you reach for most), folders do not. */
export const openByDefault = (key: string) => key === ON_CANVAS

/**
 * Nothing typed: "On this canvas" first (components the canvas already shows), then one group per folder, sorted by
 * path. `toggled` holds the groups the user opened or closed, flipping their default.
 */
export function groupSources(files: string[], used: string[], toggled: ReadonlySet<string>): Row[] {
  const isOpen = (key: string) => openByDefault(key) !== toggled.has(key)
  const rows: Row[] = []
  const known = new Set(files)
  const onCanvas = [...new Set(used)].filter((f) => known.has(f)).sort((a, b) => a.localeCompare(b))
  if (onCanvas.length) {
    const open = isOpen(ON_CANVAS)
    rows.push({ kind: 'group', key: ON_CANVAS, label: 'On this canvas', count: onCanvas.length, open })
    if (open) rows.push(...onCanvas.map((f) => sourceRow(f, true, true)))
  }
  const byDir = new Map<string, string[]>()
  for (const f of files) {
    const dir = sourceRow(f).dir
    byDir.set(dir, [...(byDir.get(dir) ?? []), f])
  }
  for (const dir of [...byDir.keys()].sort((a, b) => a.localeCompare(b))) {
    const list = byDir.get(dir)!.sort((a, b) => a.localeCompare(b))
    const open = isOpen(dir)
    rows.push({ kind: 'group', key: dir, label: dir || ROOT_LABEL, count: list.length, open })
    if (open) rows.push(...list.map((f) => sourceRow(f, true, false)))
  }
  return rows
}

/** Something typed: a flat list, best first. File name starts with it, then contains it, then its folder path does. */
export function searchSources(files: string[], query: string, limit = 200): SourceRow[] {
  const q = query.trim().toLowerCase()
  const rank = (r: SourceRow) => {
    const n = r.name.toLowerCase()
    return n.startsWith(q) ? 0 : n.includes(q) ? 1 : r.file.toLowerCase().includes(q) ? 2 : 3
  }
  return files
    .map((f) => sourceRow(f))
    .map((r) => ({ r, rank: rank(r) }))
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.r.file.localeCompare(b.r.file))
    .slice(0, limit)
    .map((x) => x.r)
}
