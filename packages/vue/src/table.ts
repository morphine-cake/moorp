import { reactive } from 'vue'

// Mock data that works while a prototype runs: a form can add a row, a delete button can remove one, and every
// screen sees the change. Changes last until the page reloads; the JSON file (your design data) is never written.
//
//   import peopleData from '../../.visual-canvas/data/people.json'
//   const people = useTable('people', peopleData)
//   people.push({ id: 'new', name: 'Ada' })            // any array method
//   const ada = people.find((p) => p.id === 'ada')    // rows are reactive: ada.role = '…' updates every screen

type Entry = { source: unknown[]; rows: unknown[] }
const tables = new Map<string, Entry>()

/** A reactive, in-memory copy of a mock data table, shared by every component that asks for the same name. */
export function useTable<T extends object>(name: string, rows: readonly T[]): T[] {
  const entry = tables.get(name)
  // A new array means the JSON file changed (hot reload): start again from it.
  if (entry && entry.source === rows) return entry.rows as T[]
  const copy = reactive(structuredClone(rows as T[])) as T[]
  tables.set(name, { source: rows as unknown[], rows: copy })
  return copy
}

/** Puts every table back as its JSON file has it. */
export function resetTables() {
  for (const [name, { source }] of tables) tables.set(name, { source, rows: reactive(structuredClone(source)) })
}
