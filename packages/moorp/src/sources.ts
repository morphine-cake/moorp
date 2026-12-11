import { readdirSync } from 'node:fs'
import path from 'node:path'

/** Folders that never hold the project's own components. */
const SKIP = new Set(['node_modules', 'dist', 'build', 'coverage', 'out'])
const MAX = 5000

/**
 * The project's Vue single-file components, as `/`-separated paths from the project root, sorted. Only names are read,
 * never file contents. Hidden folders (`.git`, `.visual-canvas`, ...) and build output are skipped.
 */
export function listSources(root: string): string[] {
  const found: string[] = []
  const walk = (dir: string, rel: string) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (found.length >= MAX) return
      if (e.name.startsWith('.')) continue
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(path.join(dir, e.name), rel ? `${rel}/${e.name}` : e.name)
      } else if (e.isFile() && e.name.endsWith('.vue')) found.push(rel ? `${rel}/${e.name}` : e.name)
    }
  }
  walk(root, '')
  return found.sort((a, b) => a.localeCompare(b))
}
