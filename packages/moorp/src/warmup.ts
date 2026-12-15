import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { Canvas } from '@moorp/core'
import { createCanvasStore } from './canvas-store.ts'
import { createPrototypeStore } from './prototype-store.ts'

/**
 * Files the previews load that the app's own entry may never import: `.visual-canvas/preview.ts`, every frame's
 * source and every prototype screen. Relative to the root, with forward slashes, and only files that exist.
 *
 * Vite uses them twice: it scans them for dependencies at startup (otherwise it finds a dependency only when a frame
 * first loads it, then re-optimizes and reloads every open frame), and it transforms them before the first frame asks.
 */
export function previewFiles(root: string): string[] {
  const files = new Set<string>()
  for (const f of ['preview.ts', 'preview.js']) if (existsSync(path.join(root, '.visual-canvas', f))) files.add(`.visual-canvas/${f}`)
  try {
    const canvases = createCanvasStore(root)
    for (const p of canvases.list()) {
      const canvas = canvases.read(p).canvas as Canvas | null
      for (const frame of canvas?.frames ?? []) if (frame.source?.file) files.add(frame.source.file)
    }
    const prototypes = createPrototypeStore(root)
    for (const name of prototypes.list()) {
      const proto = prototypes.read(name).prototype
      if (proto?.layout?.file) files.add(proto.layout.file)
      for (const r of proto?.routes ?? []) if (r.source?.file) files.add(r.source.file)
    }
  } catch {
    /* an unreadable canvas folder: Vite finds what it needs as frames load, as before */
  }
  return [...files].filter((f) => !f.includes('..') && existsSync(path.join(root, f)))
}

/**
 * Dependencies only the previews import, so Vite's startup scan cannot see them: the adapter (when installed from npm;
 * a linked one, as in Moorp's own repository, is served as source) and what it loads lazily, and vue-router for
 * prototypes.
 */
export function previewDeps(root: string, adapter: string): string[] {
  const deps: string[] = []
  const req = createRequire(path.join(root, 'package.json'))
  let adapterDir: string | null = null
  try {
    adapterDir = packageDir(req.resolve(adapter))
  } catch {
    /* the adapter is missing: Vite reports that itself */
  }
  if (adapterDir) {
    if (realpathSync(adapterDir).split(path.sep).includes('node_modules')) deps.push(adapter)
    else {
      try {
        createRequire(path.join(adapterDir, 'package.json')).resolve('modern-screenshot')
        deps.push(`${adapter} > modern-screenshot`)
      } catch {
        /* another adapter, without snapshots */
      }
    }
  }
  try {
    req.resolve('vue-router')
    deps.push('vue-router')
  } catch {
    /* no prototypes without it */
  }
  return deps
}

function packageDir(file: string): string | null {
  for (let dir = path.dirname(file); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, 'package.json'))) return dir
  }
  return null
}
