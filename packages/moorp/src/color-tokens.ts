import fs from 'node:fs'
import path from 'node:path'

export type ColorToken = { name: string; value: string; file: string }

const SKIP = new Set(['node_modules', 'dist', 'build', '.git', '.visual-canvas', '.next', '.nuxt', '.output', 'coverage'])
const COLOR = /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(.+\)|transparent|white|black)$/i
const MAX_FILES = 400

function cssFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 8 || out.length >= MAX_FILES) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (e.name.startsWith('.') && e.name !== '.') { if (SKIP.has(e.name) || e.isDirectory()) continue }
      if (SKIP.has(e.name)) continue
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full, depth + 1)
      else if (/\.(css|pcss|scss)$/i.test(e.name)) out.push(full)
    }
  }
  walk(root, 0)
  return out
}

/** Custom properties in the project's own stylesheets whose value is a colour (directly or through var()). First declaration of a name wins. */
export function scanColorTokens(root: string): ColorToken[] {
  const raw = new Map<string, { value: string; file: string }>()
  for (const file of cssFiles(root)) {
    let text: string
    try { text = fs.readFileSync(file, 'utf8') } catch { continue }
    text = text.replace(/\/\*[\s\S]*?\*\//g, '')
    const rel = path.relative(root, file).split(path.sep).join('/')
    for (const m of text.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+?)\s*(?:!important)?\s*(?=[;}])/g)) {
      if (!raw.has(m[1]!)) raw.set(m[1]!, { value: m[2]!.trim(), file: rel })
    }
  }
  const resolve = (name: string, seen = new Set<string>()): string | null => {
    const entry = raw.get(name)
    if (!entry || seen.has(name)) return null
    seen.add(name)
    const ref = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/.exec(entry.value)
    if (ref) return resolve(ref[1]!, seen)
    return COLOR.test(entry.value) ? entry.value : null
  }
  const tokens: ColorToken[] = []
  for (const [name, { file }] of raw) {
    const value = resolve(name)
    if (value) tokens.push({ name, value, file })
  }
  return tokens.sort((a, b) => a.file.localeCompare(b.file) || a.name.localeCompare(b.name))
}
