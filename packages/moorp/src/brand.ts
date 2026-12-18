import { readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * The top of the canvas's sidebar is a slot for the project's own brand. `.visual-canvas/brand.json` fills it:
 *
 *   { "logo": "brand/logo.svg", "logoDark": "brand/logo-white.svg", "text": "Acme Design",
 *     "favicon": "brand/icon.svg", "faviconDark": "brand/icon-white.svg" }
 *
 * `logo` and `logoDark` are image files in `.visual-canvas/` (`logoDark` is shown in the dark theme), `text` a name.
 * Either one, or both side by side. Without the file, or with neither field, the sidebar shows Moorp's logo.
 * `favicon` replaces Moorp's icon in the browser tab, and `faviconDark` is that icon for dark tab bars.
 */
export type BrandFile = { logo?: string; logoDark?: string; text?: string; favicon?: string; faviconDark?: string }

/** What the shell gets in `/api/info`: the text, and addresses to load the images from. */
export type Brand = { text?: string; logo?: string; logoDark?: string; favicon?: string; faviconDark?: string }

export const BRAND_FILE = 'brand.json'
export const MAX_LOGO_BYTES = 1_000_000
export const MAX_TEXT = 60

const TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
}

type Variant = 'light' | 'dark' | 'favicon' | 'faviconDark'

export function createBrand(root: string) {
  const dir = path.join(root, '.visual-canvas')
  const file = path.join(dir, BRAND_FILE)

  /** The file's fields, checked. Problems are reported and the field is left out; a missing file is no problem. */
  function read(): { brand: BrandFile; errors: string[] } {
    let raw: string
    try {
      raw = readFileSync(file, 'utf8')
    } catch {
      return { brand: {}, errors: [] }
    }
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch (e) {
      return { brand: {}, errors: [`${BRAND_FILE} is not valid JSON: ${(e as Error).message}`] }
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) return { brand: {}, errors: [`${BRAND_FILE} must hold an object`] }
    const o = json as Record<string, unknown>
    const brand: BrandFile = {}
    const errors: string[] = []
    if (o.text !== undefined) {
      if (typeof o.text !== 'string') errors.push('"text" must be a string')
      else if (o.text.trim()) brand.text = o.text.trim().slice(0, MAX_TEXT)
    }
    for (const key of ['logo', 'logoDark', 'favicon', 'faviconDark'] as const) {
      const v = o[key]
      if (v === undefined) continue
      const problem = typeof v === 'string' ? imageProblem(v) : `"${key}" must be a path`
      if (problem) errors.push(`"${key}": ${problem}`)
      else brand[key] = v as string
    }
    return { brand, errors }
  }

  /** Why `rel` cannot be shown as the logo, or null. Only images inside `.visual-canvas/`, at most 1 MB. */
  function imageProblem(rel: string): string | null {
    if (!rel || path.isAbsolute(rel) || /^[a-z]+:/i.test(rel) || rel.split(/[\\/]/).includes('..')) return 'use a path inside .visual-canvas/, such as "brand/logo.svg"'
    if (!TYPES[path.extname(rel).toLowerCase()]) return `use an image: ${Object.keys(TYPES).join(', ')}`
    const full = resolve(rel)
    if (!full) return `no such file in .visual-canvas/: ${rel}`
    if (statSync(full).size > MAX_LOGO_BYTES) return 'the image is larger than 1 MB'
    return null
  }

  /** The file's real path, when it is a file inside `.visual-canvas/` (links that lead out of it do not count). */
  function resolve(rel: string): string | null {
    try {
      const base = realpathSync(dir)
      const full = realpathSync(path.join(dir, rel))
      const inside = path.relative(base, full)
      if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) return null
      return statSync(full).isFile() ? full : null
    } catch {
      return null
    }
  }

  /** The image's modification time, so the address changes when the file does. */
  const version = (rel: string) => {
    try {
      return Math.round(statSync(resolve(rel)!).mtimeMs).toString(36)
    } catch {
      return '0'
    }
  }

  return {
    file,
    read,
    /** For `/api/info`, with image addresses under `base` (`/__moorp/api/brand-logo`). */
    info(base: string): Brand {
      const { brand } = read()
      const out: Brand = {}
      if (brand.text) out.text = brand.text
      if (brand.logo) out.logo = `${base}?v=${version(brand.logo)}`
      if (brand.logoDark) out.logoDark = `${base}?theme=dark&v=${version(brand.logoDark)}`
      if (brand.favicon) out.favicon = `${base}?kind=favicon&v=${version(brand.favicon)}`
      if (brand.faviconDark) out.faviconDark = `${base}?kind=favicon&theme=dark&v=${version(brand.faviconDark)}`
      return out
    },
    /** The image to send for a variant (a dark one falls back to its light one), or null. */
    image(variant: Variant): { body: Buffer; type: string } | null {
      const { brand } = read()
      const rel = {
        light: brand.logo,
        dark: brand.logoDark || brand.logo,
        favicon: brand.favicon,
        faviconDark: brand.faviconDark || brand.favicon,
      }[variant]
      if (!rel) return null
      const full = resolve(rel)
      if (!full) return null
      return { body: readFileSync(full), type: TYPES[path.extname(full).toLowerCase()]! }
    },
    /** Whether a changed file is the brand file or one of its images (the open sidebars then load it again). */
    concerns(changed: string): boolean {
      if (path.resolve(changed) === path.resolve(file)) return true
      const rel = path.relative(dir, changed)
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !TYPES[path.extname(changed).toLowerCase()]) return false
      const { brand } = read()
      return [brand.logo, brand.logoDark, brand.favicon, brand.faviconDark].some((rel) => rel && path.resolve(dir, rel) === path.resolve(changed))
    },
  }
}
