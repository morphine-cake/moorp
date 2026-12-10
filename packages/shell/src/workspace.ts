// The three workspaces of the shell (Framer-style menu at the top left):
//   design    – the canvas of live frames (store.ts)
//   prototype – the prototypes in .visual-canvas/prototypes/*.json, each running as a working app
//   data      – the mock data tables in .visual-canvas/data/*.json
import { reactive } from 'vue'
import { columnsOf, type Cell, type Prototype, type Row } from '@moorp/core'
import { api, type TableInfo } from './api'
import { init, state } from './store'

export type Mode = 'design' | 'prototype' | 'data'

export const ws = reactive({
  mode: 'design' as Mode,
  prototypes: [] as string[],
  /** The prototype open in the prototype workspace, and its file. */
  prototype: null as string | null,
  prototypeDoc: null as Prototype | null,
  prototypeErrors: [] as string[],
  tables: [] as TableInfo[],
  table: null as string | null,
  /** Rows of the open table; edited in place and saved shortly after. */
  rows: null as Row[] | null,
  /** Column order of the open table (kept even while a column has no values). */
  columns: [] as string[],
  tableErrors: [] as string[],
})

const fail = (e: unknown) => (state.error = e instanceof Error ? e.message : String(e))

// ---- address (hash) ---------------------------------------------------------------------------
// Design keeps its `#/Canvas/Path`. The others: `#prototype?name=…` and `#data?table=…`.

export function readModeHash(): { mode: Mode; params: URLSearchParams } {
  const m = /^#(prototype|data)(?:\?(.*))?$/.exec(location.hash)
  if (!m) return { mode: 'design', params: new URLSearchParams() }
  return { mode: m[1] as Mode, params: new URLSearchParams(m[2] ?? '') }
}

function writeHash() {
  let hash = state.current ? `#/${state.current}` : '#/'
  if (ws.mode === 'prototype') hash = ws.prototype ? `#prototype?${new URLSearchParams({ name: ws.prototype })}` : '#prototype'
  if (ws.mode === 'data') hash = ws.table ? `#data?${new URLSearchParams({ table: ws.table })}` : '#data'
  if (location.hash !== hash) history.replaceState(null, '', hash)
}

/** Loads the design workspace, then restores the workspace named in the address (opening a canvas rewrites it). */
export async function startWorkspace() {
  const initial = location.hash
  await init({ data: onDataChanged, prototype: onPrototypeChanged })
  if (readModeHash().mode === 'design' && /^#(prototype|data)\b/.test(initial)) history.replaceState(null, '', initial)
  await applyHash()
  window.addEventListener('hashchange', () => void applyHash())
}

async function applyHash() {
  const { mode, params } = readModeHash()
  if (mode === 'prototype') {
    await setMode('prototype', params.get('name') ?? undefined)
  } else if (mode === 'data') await setMode('data', params.get('table') ?? undefined)
  else if (ws.mode !== 'design') await setMode('design')
}

// ---- switching --------------------------------------------------------------------------------

export async function setMode(mode: Mode, target?: string) {
  ws.mode = mode
  if (mode === 'prototype') {
    await refreshPrototypes()
    const name = target ?? ws.prototype
    const pick = ws.prototypes.includes(name ?? '') ? name : (ws.prototypes[0] ?? null)
    if (pick !== ws.prototype || !ws.prototypeDoc) await openPrototype(pick)
  }
  if (mode === 'data') {
    await refreshTables()
    const name = target ?? ws.table
    const pick = ws.tables.find((t) => t.name === name)?.name ?? ws.tables[0]?.name ?? null
    if (pick !== ws.table || !ws.rows) await openTable(pick)
  }
  writeHash()
}

// ---- prototype workspace ----------------------------------------------------------------------

export async function refreshPrototypes() {
  try {
    ws.prototypes = await api.prototypes()
  } catch (e) {
    fail(e)
  }
}

/** Saves of the open prototype still running: a read that overlapped one may predate it (see store.ts). */
let protoSaves = 0
let protoInflight = 0

export async function openPrototype(name: string | null) {
  ws.prototype = name
  ws.prototypeDoc = null
  ws.prototypeErrors = []
  writeHash()
  if (name) await loadPrototype(name)
}

async function loadPrototype(name: string) {
  const before = protoSaves
  try {
    const { prototype, errors } = await api.prototype(name)
    if (name !== ws.prototype || protoInflight > 0 || protoSaves !== before) return
    ws.prototypeDoc = prototype
    ws.prototypeErrors = errors
  } catch (e) {
    fail(e)
  }
}

/** A prototype file changed on disk (often Claude Code / Codex building it). */
function onPrototypeChanged(name: string) {
  void refreshPrototypes()
  if (name === ws.prototype) void loadPrototype(name)
}

/** Edits from the panel: the running app picks the file change up itself. */
export async function updatePrototype(change: (p: Prototype) => void) {
  const name = ws.prototype
  if (!name || !ws.prototypeDoc) return
  const next = JSON.parse(JSON.stringify(ws.prototypeDoc)) as Prototype
  change(next)
  ws.prototypeDoc = next
  protoSaves++
  protoInflight++
  try {
    await api.savePrototype(name, next)
  } catch (e) {
    fail(e)
    void loadPrototype(name)
  } finally {
    protoInflight--
  }
}

export async function createPrototype(name: string) {
  try {
    await api.createPrototype(name)
    await refreshPrototypes()
    await openPrototype(name)
  } catch (e) {
    fail(e)
  }
}

export async function deletePrototype(name: string) {
  try {
    await api.removePrototype(name)
    await refreshPrototypes()
    await openPrototype(ws.prototypes[0] ?? null)
  } catch (e) {
    fail(e)
  }
}

// ---- data workspace ---------------------------------------------------------------------------

export async function refreshTables() {
  try {
    ws.tables = await api.tables()
  } catch (e) {
    fail(e)
  }
}

let lastSaved = ''
let saveTimer: ReturnType<typeof setTimeout> | undefined
/** Saves started and still running: a read of the file that overlapped one may predate it (see store.ts). */
let saves = 0
let inflight = 0

export async function openTable(name: string | null) {
  await flushTable()
  ws.table = name
  // A fresh table: nothing on screen to protect, so whatever the file holds is shown.
  lastSaved = ''
  ws.rows = null
  ws.columns = []
  ws.tableErrors = []
  writeHash()
  if (name) await loadTable(name)
}

async function loadTable(name: string) {
  try {
    const savesBefore = saves
    const { rows, errors } = await api.table(name)
    if (name !== ws.table) return
    ws.tableErrors = errors
    if (!rows) return
    const text = JSON.stringify(rows)
    // Our own save coming back, unsaved edits on screen, or a read that overlapped a save: keep what is on screen.
    if (text === lastSaved || saveTimer !== undefined || inflight > 0 || saves !== savesBefore) return
    lastSaved = text
    ws.rows = rows
    ws.columns = [...new Set([...ws.columns.filter((c) => rows.some((r) => c in r)), ...columnsOf(rows)])]
  } catch (e) {
    fail(e)
  }
}

/** A table file changed on disk (another tool, or Claude): reload it if it is open. */
export function onDataChanged(name: string) {
  void refreshTables()
  if (name === ws.table) void loadTable(name)
}

function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void flushTable(), 400)
}

async function flushTable() {
  if (saveTimer === undefined) return
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (!ws.table || !ws.rows) return
  // Columns are kept in the table's column order, so the file reads like the grid.
  const rows = ws.rows.map((r) => Object.fromEntries(ws.columns.filter((c) => c in r).map((c) => [c, r[c] ?? null])) as Row)
  const text = JSON.stringify(rows)
  if (text === lastSaved) return
  lastSaved = text
  saves++
  inflight++
  try {
    await api.saveTable(ws.table, rows)
    const t = ws.tables.find((x) => x.name === ws.table)
    if (t) t.rows = rows.length
  } catch (e) {
    lastSaved = ''
    fail(e)
  } finally {
    inflight--
  }
}

/** What kind of values a column holds, from its existing cells: numbers and booleans keep their type when edited. */
export function columnKind(column: string): 'number' | 'boolean' | 'text' {
  const values = (ws.rows ?? []).map((r) => r[column]).filter((v) => v !== null && v !== undefined && v !== '')
  if (values.length && values.every((v) => typeof v === 'boolean')) return 'boolean'
  if (values.length && values.every((v) => typeof v === 'number')) return 'number'
  return 'text'
}

export function parseCell(text: string, kind: 'number' | 'boolean' | 'text'): Cell {
  if (kind === 'number' && text.trim() !== '' && Number.isFinite(Number(text))) return Number(text)
  if (text === 'null') return null
  return text
}

export function setCell(row: number, column: string, value: Cell) {
  const r = ws.rows?.[row]
  if (!r || r[column] === value) return
  r[column] = value
  scheduleSave()
}

export function addRow() {
  if (!ws.rows) return
  const kinds = Object.fromEntries(ws.columns.map((c) => [c, columnKind(c)]))
  const row: Row = {}
  for (const c of ws.columns) {
    // A numeric `id` column counts up; everything else starts empty.
    if (c === 'id' && kinds[c] === 'number') row[c] = Math.max(0, ...ws.rows.map((r) => Number(r.id) || 0)) + 1
    else row[c] = kinds[c] === 'boolean' ? false : kinds[c] === 'number' ? 0 : ''
  }
  ws.rows.push(row)
  scheduleSave()
}

export function removeRow(index: number) {
  ws.rows?.splice(index, 1)
  scheduleSave()
}

export function addColumn(name: string) {
  const n = name.trim()
  if (!n || !ws.rows || ws.columns.includes(n)) return
  ws.columns.push(n)
  for (const r of ws.rows) r[n] = ''
  scheduleSave()
}

export function renameColumn(from: string, to: string) {
  const n = to.trim()
  if (!n || n === from || !ws.rows || ws.columns.includes(n)) return
  ws.columns = ws.columns.map((c) => (c === from ? n : c))
  for (const r of ws.rows) {
    if (from in r) r[n] = r[from]!
    delete r[from]
  }
  scheduleSave()
}

export function removeColumn(name: string) {
  if (!ws.rows) return
  ws.columns = ws.columns.filter((c) => c !== name)
  for (const r of ws.rows) delete r[name]
  scheduleSave()
}

export async function createTable(name: string) {
  try {
    await api.createTable(name.trim())
    await refreshTables()
    await openTable(name.trim())
  } catch (e) {
    fail(e)
  }
}

export async function deleteTable(name: string) {
  try {
    clearTimeout(saveTimer)
    saveTimer = undefined
    await api.removeTable(name)
    await refreshTables()
    await openTable(ws.tables[0]?.name ?? null)
  } catch (e) {
    fail(e)
  }
}
