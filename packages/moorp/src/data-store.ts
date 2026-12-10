import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { validateTable, type Row } from '@moorp/core'
import { HttpError } from './http.ts'

/** Mock data tables: one JSON array of row objects per file, under `<root>/.visual-canvas/data/<name>.json`. */
export function createDataStore(root: string) {
  const dir = path.join(root, '.visual-canvas', 'data')

  const isName = (name: unknown): name is string => typeof name === 'string' && /^[A-Za-z0-9_][\w.-]{0,79}$/.test(name) && !name.endsWith('.')

  function fileFor(name: unknown): string {
    if (!isName(name)) throw new HttpError(400, 'Table names may use letters, digits, "-", "_" and "."')
    return path.join(dir, name + '.json')
  }

  function nameOf(file: string): string | null {
    if (path.dirname(file) !== dir || !file.endsWith('.json')) return null
    const name = path.basename(file, '.json')
    return isName(name) ? name : null
  }

  function list(): { name: string; rows: number }[] {
    if (!existsSync(dir)) return []
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && nameOf(path.join(dir, e.name)))
      .map((e) => {
        const name = path.basename(e.name, '.json')
        const { rows } = read(name)
        return { name, rows: rows?.length ?? 0 }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  function read(name: string): { rows: Row[] | null; errors: string[] } {
    const file = fileFor(name)
    if (!existsSync(file)) throw new HttpError(404, 'table not found')
    let data: unknown
    try {
      data = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return { rows: null, errors: ['file is not valid JSON'] }
    }
    const errors = validateTable(data)
    return { rows: errors.length ? null : (data as Row[]), errors }
  }

  function write(name: string, rows: unknown) {
    const errors = validateTable(rows)
    if (errors.length) throw new HttpError(400, errors.join('; '))
    mkdirSync(dir, { recursive: true })
    writeFileSync(fileFor(name), JSON.stringify(rows, null, 2) + '\n')
  }

  function create(name: string) {
    const file = fileFor(name)
    if (existsSync(file)) throw new HttpError(409, 'a table with this name already exists')
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, JSON.stringify([{ id: 1, name: 'First row' }], null, 2) + '\n')
  }

  function remove(name: string) {
    const file = fileFor(name)
    if (!existsSync(file)) throw new HttpError(404, 'table not found')
    rmSync(file)
  }

  return { dir, list, read, write, create, remove, nameOf }
}
