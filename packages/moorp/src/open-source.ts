import { execFile } from 'node:child_process'
import { realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { HttpError } from './http.ts'

const ALLOWED_EXT = new Set(['.vue', '.ts', '.tsx', '.js', '.jsx', '.css', '.json', '.html', '.svelte'])

export type Resolved = { ok: true; file: string } | { ok: false; status: number; reason: string }

/** Maps a manifest source path to a real file inside the project, or says why not. */
export function resolveSourcePath(root: string, file: unknown): Resolved {
  if (typeof file !== 'string' || file === '' || file.includes('\0')) return { ok: false, status: 400, reason: 'file must be a non-empty string' }
  if (path.isAbsolute(file)) return { ok: false, status: 403, reason: 'absolute paths are not allowed' }
  const rootReal = realpathSync(root)
  const candidate = path.resolve(rootReal, file)
  if (!candidate.startsWith(rootReal + path.sep)) return { ok: false, status: 403, reason: 'path escapes the project' }
  let real: string
  try {
    real = realpathSync(candidate)
  } catch {
    return { ok: false, status: 404, reason: 'file not found' }
  }
  // Resolve symlinks first, so a link inside the project cannot point outside it.
  if (!real.startsWith(rootReal + path.sep)) return { ok: false, status: 403, reason: 'path escapes the project' }
  if (real.split(path.sep).includes('node_modules')) return { ok: false, status: 403, reason: 'node_modules is not allowed' }
  if (!ALLOWED_EXT.has(path.extname(real))) return { ok: false, status: 403, reason: 'file type is not allowed' }
  if (!statSync(real).isFile()) return { ok: false, status: 400, reason: 'not a file' }
  return { ok: true, file: real }
}

/**
 * Commands to try, in order, to open a file. MOORP_EDITOR (e.g. `cursor`, `zed -n`) is the only one when set.
 * Otherwise the usual editor CLIs, then (macOS) the editor apps themselves, whose CLIs are often not on the PATH,
 * and last the system's default app for the file.
 */
export function editorCandidates(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string[][] {
  if (env.MOORP_EDITOR?.trim()) return [env.MOORP_EDITOR.trim().split(/\s+/)]
  const clis = [['code'], ['cursor']]
  if (platform === 'darwin') return [...clis, ['open', '-a', 'Visual Studio Code'], ['open', '-a', 'Cursor'], ['open', '-a', 'Zed'], ['open']]
  if (platform === 'win32') return [['cmd', '/c', 'code'], ['cmd', '/c', 'cursor'], ['cmd', '/c', 'start', '""']]
  return [...clis, ['xdg-open']]
}

const run = (cmd: string, args: string[]) => new Promise<boolean>((resolve) => execFile(cmd, args, (err) => resolve(!err)))

/** Opens a project file in the first editor that starts. No shell: the path is one argv entry. */
export async function openInEditor(root: string, file: unknown): Promise<{ opened: string }> {
  const r = resolveSourcePath(root, file)
  if (!r.ok) throw new HttpError(r.status, r.reason)
  for (const [cmd, ...args] of editorCandidates()) {
    if (await run(cmd!, [...args, r.file])) return { opened: path.relative(root, r.file) }
  }
  const hint = process.env.MOORP_EDITOR ? `MOORP_EDITOR ("${process.env.MOORP_EDITOR}") failed to start` : 'no editor found'
  throw new HttpError(502, `${hint}. Set MOORP_EDITOR to your editor's command, for example MOORP_EDITOR=cursor`)
}
