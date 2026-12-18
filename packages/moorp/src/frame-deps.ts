import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * What a frame's picture was taken from.
 *
 * A picture stands in for a frame that does not run. It is out of date once the code behind it changes, and the only
 * way to find out used to be to run the frame again: every frame of a canvas each time it opened, and after every
 * save. Here a frame's preview reports what it fetched from the dev server. That is mapped to files, and the files'
 * modification times and sizes give a fingerprint. A picture whose fingerprint is still the same is up to date, and
 * nothing has to run to know it.
 *
 * It errs on the side of taking a picture again: a file it cannot place is left out, and a picture is only given a
 * fingerprint when its frame had the latest of every file (`current`).
 */

/** A URL path the preview fetched from the dev server, and when: ms since the epoch, by the browser's clock. */
export type Fetched = [url: string, time: number]

export type FrameDepsOptions = {
  root: string
  /** Vite's `base`. */
  base: string
  publicDir: string | null
  /** Directories the dev server may serve files from besides the root (Vite's `server.fs.allow`). */
  allow: string[]
  /** What the dev server never serves, as globs (Vite's `server.fs.deny`: `.env` files, keys, `.git`). */
  deny?: string[]
  /** The style files a file pulls in when the dev server compiles it (`@import`): the preview never fetches those. */
  styleDeps: (file: string) => string[]
}

/** Files that can pull in style files when they are compiled. */
const STYLED = /\.(css|scss|sass|less|styl|stylus|pcss|postcss|sss|vue|svelte|astro)$/i
/**
 * Files in the project root that change what every frame shows without any frame fetching them: the tools'
 * configuration and the installed packages. They are part of every fingerprint.
 */
const PROJECT = /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|.+\.config\.([cm]?[jt]s|json)|[tj]sconfig(\..+)?\.json|\.env(\..+)?|\.postcssrc(\..+)?|\.babelrc(\..+)?|\.browserslistrc)$/

const posix = (p: string) => p.split(path.sep).join('/')

/**
 * Whether a file matches one of these globs, the way Vite reads `server.fs.deny`: a glob without a slash is matched
 * with the file's name, one with a slash with its whole path; letter case does not count, and a leading dot is an
 * ordinary character. (`*`, `**`, `?` and `{a,b}`: what such lists use.)
 */
export function denyMatcher(globs: string[]): (file: string) => boolean {
  const escape = (text: string) => text.replace(/[.+^$()|[\]\\]/g, '\\$&')
  const source = (glob: string): string => {
    let out = ''
    for (let i = 0; i < glob.length; i++) {
      const c = glob[i]!
      if (c === '*') {
        if (glob[i + 1] !== '*') out += '[^/]*'
        else if (glob[i + 2] === '/') {
          // "**/": any number of directories, none included.
          out += '(?:.*/)?'
          i += 2
        } else {
          out += '.*'
          i++
        }
      } else if (c === '?') out += '[^/]'
      else if (c === '{') {
        const end = glob.indexOf('}', i)
        if (end < 0) out += '\\{'
        else {
          out += '(?:' + glob.slice(i + 1, end).split(',').map(source).join('|') + ')'
          i = end
        }
      } else out += escape(c)
    }
    return out
  }
  const tests = globs.filter(Boolean).map((glob) => ({ whole: glob.includes('/'), re: new RegExp('^' + source(posix(glob)) + '$', 'i') }))
  return (file) => {
    const full = posix(file)
    const name = full.slice(full.lastIndexOf('/') + 1)
    return tests.some((t) => t.re.test(t.whole ? full : name))
  }
}

export function createFrameDeps(options: FrameDepsOptions) {
  const root = path.resolve(options.root)
  const base = options.base.endsWith('/') ? options.base : options.base + '/'
  const dirs = [root, ...options.allow.map((d) => path.resolve(d))]

  const within = (dir: string, file: string) => {
    const rel = path.relative(dir, file)
    return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
  }
  const denied = denyMatcher(options.deny ?? [])
  /** A file the dev server would serve: nothing is said about any other (not even whether it exists). */
  const allowed = (file: string) => dirs.some((dir) => within(dir, file)) && !denied(file)

  /** How a file is named in the lists the browser keeps: from the root, or in full when it is outside it. */
  const nameOf = (file: string) => (within(root, file) ? posix(path.relative(root, file)) : posix(file))
  const fileOf = (name: string) => path.normalize(path.isAbsolute(name) || /^[A-Za-z]:[\\/]/.test(name) ? name : path.join(root, name))

  /** One round of questions about the files: each is looked at once. */
  function look() {
    const seen = new Map<string, { mtimeMs: number; size: number } | null>()
    const stat = (file: string) => {
      let s = seen.get(file)
      if (s === undefined) {
        try {
          const st = statSync(file)
          s = st.isFile() ? { mtimeMs: st.mtimeMs, size: st.size } : null
        } catch {
          s = null
        }
        seen.set(file, s)
      }
      return s
    }
    const about = (name: string, s: { mtimeMs: number; size: number } | null) => name + '\0' + (s ? s.mtimeMs + '\0' + s.size : '-')
    /** Worked out once for each name: the frames of a canvas share most of their files. */
    const lines = new Map<string, string>()
    const line = (name: string) => {
      let l = lines.get(name)
      if (l === undefined) {
        const file = fileOf(name)
        lines.set(name, (l = about(name, allowed(file) ? stat(file) : null)))
      }
      return l
    }
    let project: string | undefined
    const projectLines = () => {
      if (project === undefined) {
        let names: string[] = []
        try {
          names = readdirSync(root).filter((n) => PROJECT.test(n))
        } catch {
          /* no root: no project files */
        }
        // Found here, not named by the browser: `.env` counts too, though the server does not serve it.
        project = names.sort().map((name) => about(name, stat(path.join(root, name)))).join('\n')
      }
      return project
    }
    const hash = (names: string[]) =>
      createHash('sha1')
        .update(names.map(line).join('\n') + '\n\n' + projectLines())
        .digest('hex')
        .slice(0, 32)
    return { stat, hash }
  }

  /** The file behind a URL path of the dev server, if it is one the server may serve. */
  function fileOfUrl(url: string): string | null {
    let p = url.split(/[?#]/)[0]!
    try {
      p = decodeURIComponent(p)
    } catch {
      return null
    }
    if (p.includes('\0')) return null
    if (base !== '/' && p.startsWith(base)) p = '/' + p.slice(base.length)
    if (p.startsWith('/@fs/')) {
      // As Vite writes a file outside the root: "/@fs/Users/…", or "/@fs/C:/…" on Windows.
      const rest = p.slice('/@fs/'.length)
      return path.normalize(/^[A-Za-z]:\//.test(rest) ? rest : '/' + rest)
    }
    // Virtual modules, and Vite's and Moorp's own pages and endpoints.
    if (!p.startsWith('/') || p.startsWith('/@') || p.startsWith('/__')) return null
    return path.join(root, p)
  }

  return {
    /**
     * The files behind what a preview fetched, their fingerprint now, and whether the preview had the latest of each
     * (false when a file changed after the preview fetched it: its picture may show the file as it was).
     * `skew`: how far the server's clock is ahead of the browser's, in ms.
     */
    resolve(fetched: Fetched[], skew = 0): { files: string[]; hash: string; current: boolean } {
      const { stat, hash } = look()
      /** Each file, and when the preview last fetched it (or the file that includes it). */
      const times = new Map<string, number>()
      const note = (file: string, time: number) => {
        if (!allowed(file) || !stat(file)) return false
        times.set(file, Math.max(times.get(file) ?? -Infinity, time))
        return true
      }
      for (const [url, time] of fetched) {
        const file = fileOfUrl(url)
        if (!file) continue
        // A file in the public directory is served from the root of the site.
        if (!note(file, time) && options.publicDir && within(root, file)) note(path.join(options.publicDir, path.relative(root, file)), time)
      }
      for (const [file, time] of [...times]) {
        if (!STYLED.test(file)) continue
        for (const dep of options.styleDeps(file)) note(path.normalize(dep), time)
      }
      let current = true
      for (const [file, time] of times) if (stat(file)!.mtimeMs > time + skew) current = false
      const files = [...times.keys()].map(nameOf).sort()
      return { files, hash: hash(files), current }
    },

    /** The fingerprint now of each frame's files (`frames`: frame id to positions in `files`). */
    hashes(files: string[], frames: Record<string, number[]>): Record<string, string> {
      const { hash } = look()
      const out: Record<string, string> = {}
      for (const [id, at] of Object.entries(frames)) out[id] = hash(at.map((i) => files[i] ?? ''))
      return out
    },
  }
}
