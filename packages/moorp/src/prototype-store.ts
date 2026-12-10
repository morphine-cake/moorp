import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createEmptyPrototype, isValidPrototypeName, validatePrototype, type Prototype } from '@moorp/core'
import { HttpError } from './http.ts'

/** Prototypes: one JSON file each, under `<root>/.visual-canvas/prototypes/<name>.json`. */
export function createPrototypeStore(root: string) {
  const dir = path.join(root, '.visual-canvas', 'prototypes')

  function fileFor(name: unknown): string {
    if (!isValidPrototypeName(name)) throw new HttpError(400, 'Prototype names may use letters, digits, spaces, "-", "_" and "."')
    return path.join(dir, name + '.json')
  }

  function nameOf(file: string): string | null {
    if (path.dirname(file) !== dir || !file.endsWith('.json')) return null
    const name = path.basename(file, '.json')
    return isValidPrototypeName(name) ? name : null
  }

  function list(): string[] {
    if (!existsSync(dir)) return []
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && nameOf(path.join(dir, e.name)))
      .map((e) => path.basename(e.name, '.json'))
      .sort((a, b) => a.localeCompare(b))
  }

  function read(name: string): { prototype: Prototype | null; errors: string[] } {
    const file = fileFor(name)
    if (!existsSync(file)) throw new HttpError(404, 'prototype not found')
    let data: unknown
    try {
      data = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return { prototype: null, errors: ['file is not valid JSON'] }
    }
    const errors = validatePrototype(data)
    return { prototype: errors.length ? null : (data as Prototype), errors }
  }

  function write(name: string, prototype: unknown) {
    const errors = validatePrototype(prototype)
    if (errors.length) throw new HttpError(400, errors.join('; '))
    mkdirSync(dir, { recursive: true })
    writeFileSync(fileFor(name), JSON.stringify(prototype, null, 2) + '\n')
  }

  function create(name: string) {
    const file = fileFor(name)
    if (existsSync(file)) throw new HttpError(409, 'a prototype with this name already exists')
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, JSON.stringify(createEmptyPrototype(), null, 2) + '\n')
  }

  function rename(from: string, to: string) {
    const a = fileFor(from)
    const b = fileFor(to)
    if (!existsSync(a)) throw new HttpError(404, 'prototype not found')
    if (existsSync(b)) throw new HttpError(409, 'a prototype with this name already exists')
    renameSync(a, b)
  }

  function remove(name: string) {
    const file = fileFor(name)
    if (!existsSync(file)) throw new HttpError(404, 'prototype not found')
    rmSync(file)
  }

  return { dir, list, read, write, create, rename, remove, nameOf }
}
