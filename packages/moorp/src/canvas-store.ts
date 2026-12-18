import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { createEmptyCanvas, isValidCanvasPath, validateCanvas, type Canvas } from '@moorp/core'
import { HttpError } from './http.ts'

const SUFFIX = '.canvas.json'

/** File-based canvas manifests under `<root>/.visual-canvas/canvases/**.canvas.json`. */
export function createCanvasStore(root: string) {
  const dir = path.join(root, '.visual-canvas', 'canvases')

  function fileFor(canvasPath: unknown): string {
    if (!isValidCanvasPath(canvasPath)) throw new HttpError(400, 'invalid canvas path')
    const file = path.join(dir, ...canvasPath.split('/')) + SUFFIX
    if (path.relative(dir, file).startsWith('..')) throw new HttpError(403, 'path escapes the canvases folder')
    // A symlink inside the folder must not lead outside it.
    let probe = path.dirname(file)
    while (!existsSync(probe) && probe !== dir) probe = path.dirname(probe)
    if (existsSync(probe) && existsSync(dir) && path.relative(realpathSync(dir), realpathSync(probe)).startsWith('..')) {
      throw new HttpError(403, 'path escapes the canvases folder')
    }
    return file
  }

  function pathOf(file: string): string | null {
    const rel = path.relative(dir, file)
    if (rel.startsWith('..') || !rel.endsWith(SUFFIX)) return null
    const p = rel.slice(0, -SUFFIX.length).split(path.sep).join('/')
    return isValidCanvasPath(p) ? p : null
  }

  function list(): string[] {
    const out: string[] = []
    const walk = (d: string) => {
      if (!existsSync(d)) return
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name)
        if (e.isSymbolicLink()) continue
        if (e.isDirectory()) walk(full)
        else if (e.isFile()) {
          const p = pathOf(full)
          if (p) out.push(p)
        }
      }
    }
    walk(dir)
    return out.sort((a, b) => a.localeCompare(b))
  }

  /** Every folder under the canvases root, empty ones too (`Components`, `Components/Buttons`), so that a folder made
   *  in the sidebar shows before it holds a canvas. */
  function folders(): string[] {
    const out: string[] = []
    const walk = (d: string) => {
      if (!existsSync(d)) return
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (!e.isDirectory() || e.isSymbolicLink()) continue
        const full = path.join(d, e.name)
        const p = path.relative(dir, full).split(path.sep).join('/')
        if (!isValidCanvasPath(p)) continue
        out.push(p)
        walk(full)
      }
    }
    walk(dir)
    return out.sort((a, b) => a.localeCompare(b))
  }

  /** A new, empty folder. Its name follows the rules of a canvas path. It stays, empty or not, until it is deleted
   *  (removeFolder). */
  function createFolder(folderPath: unknown): void {
    fileFor(folderPath) // the same checks as for a canvas at that path: a valid name, inside the canvases folder
    const full = path.join(dir, ...(folderPath as string).split('/'))
    if (existsSync(full)) throw new HttpError(409, 'a folder with that name already exists')
    mkdirSync(full, { recursive: true })
  }

  /** Deletes a folder with the canvases and folders in it, and returns the canvases it deleted. A folder that holds
   *  anything else (a file that is not a canvas, a link) is refused and left as it is. */
  function removeFolder(folderPath: unknown): string[] {
    fileFor(folderPath) // a valid name, inside the canvases folder
    const full = path.join(dir, ...(folderPath as string).split('/'))
    if (!existsSync(full) || !lstatSync(full).isDirectory()) throw new HttpError(404, 'folder not found')
    const canvases: string[] = []
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name)
        if (e.isDirectory() && !e.isSymbolicLink()) walk(f)
        else if (e.isFile() && pathOf(f)) canvases.push(pathOf(f)!)
        else if (!(e.isFile() && e.name === '.DS_Store')) {
          throw new HttpError(409, `the folder holds ${path.relative(dir, f).split(path.sep).join('/')}, which is not a canvas: nothing was deleted`)
        }
      }
    }
    walk(full)
    rmSync(full, { recursive: true })
    return canvases.sort((a, b) => a.localeCompare(b))
  }

  function read(canvasPath: string): { canvas: unknown; errors: string[] } {
    const file = fileFor(canvasPath)
    if (!existsSync(file)) throw new HttpError(404, 'canvas not found')
    let canvas: unknown
    try {
      canvas = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      return { canvas: null, errors: ['file is not valid JSON'] }
    }
    return { canvas, errors: validateCanvas(canvas) }
  }

  /** Every valid canvas with a short summary of its frames, for the sidebar's layer list. Invalid or unreadable files are left out. */
  function outline(): Record<string, { id: string; name: string; type: Canvas['frames'][number]['type'] }[]> {
    const out: Record<string, { id: string; name: string; type: Canvas['frames'][number]['type'] }[]> = {}
    for (const p of list()) {
      try {
        const { canvas, errors } = read(p)
        if (!errors.length && canvas) out[p] = (canvas as Canvas).frames.map((f) => ({ id: f.id, name: f.name, type: f.type }))
      } catch {
        /* vanished between list and read */
      }
    }
    return out
  }

  function writeAtomic(file: string, canvas: Canvas) {
    mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(canvas, null, 2) + '\n')
    renameSync(tmp, file)
  }

  function write(canvasPath: string, canvas: unknown): void {
    const errors = validateCanvas(canvas)
    if (errors.length) throw new HttpError(422, errors.join('; '))
    const file = fileFor(canvasPath)
    if (!existsSync(file)) throw new HttpError(404, 'canvas not found')
    writeAtomic(file, canvas as Canvas)
  }

  function create(canvasPath: string): void {
    const file = fileFor(canvasPath)
    if (existsSync(file)) throw new HttpError(409, 'canvas already exists')
    writeAtomic(file, createEmptyCanvas())
  }

  function remove(canvasPath: string): void {
    const file = fileFor(canvasPath)
    if (!existsSync(file)) throw new HttpError(404, 'canvas not found')
    // Its folder stays, empty or not: folders are made and deleted on their own (createFolder, removeFolder).
    rmSync(file)
  }

  function rename(from: string, to: string): void {
    const a = fileFor(from)
    const b = fileFor(to)
    if (!existsSync(a)) throw new HttpError(404, 'canvas not found')
    if (existsSync(b)) throw new HttpError(409, 'a canvas with that name already exists')
    mkdirSync(path.dirname(b), { recursive: true })
    renameSync(a, b)
  }

  /** Moves or renames a folder, with everything in it. It cannot go into itself. */
  function moveFolder(from: unknown, to: unknown): void {
    fileFor(from)
    fileFor(to)
    const a = path.join(dir, ...(from as string).split('/'))
    const b = path.join(dir, ...(to as string).split('/'))
    if (!existsSync(a) || !lstatSync(a).isDirectory()) throw new HttpError(404, 'folder not found')
    if (to === from || (to as string).startsWith(from + '/')) throw new HttpError(400, 'a folder cannot go into itself')
    if (existsSync(b)) throw new HttpError(409, 'a folder with that name already exists')
    mkdirSync(path.dirname(b), { recursive: true })
    renameSync(a, b)
  }

  return { dir, list, folders, outline, read, write, create, createFolder, removeFolder, moveFolder, remove, rename, pathOf }
}

export type CanvasStore = ReturnType<typeof createCanvasStore>
