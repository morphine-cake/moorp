// Mock data tables (.visual-canvas/data/<name>.json): an array of flat row objects.

export type Cell = string | number | boolean | null
export type Row = Record<string, Cell>

/** Returns a list of problems; empty means valid. Cells are JSON scalars, so every table shows as a grid. */
export function validateTable(input: unknown): string[] {
  if (!Array.isArray(input)) return ['a table must be a JSON array of rows']
  const errors: string[] = []
  input.forEach((row, i) => {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) return void errors.push(`row ${i + 1} must be an object`)
    for (const [k, v] of Object.entries(row)) {
      if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) errors.push(`row ${i + 1}, "${k}": cells must be text, numbers, true/false or null`)
    }
  })
  return errors.slice(0, 20)
}

/** Column names in first-seen order across all rows. */
export function columnsOf(rows: Row[]): string[] {
  const seen = new Set<string>()
  for (const r of rows) for (const k of Object.keys(r)) seen.add(k)
  return [...seen]
}
