import type { Canvas, FrameType, PropControl, Prototype, Row } from '@moorp/core'

const BASE = '/__moorp/api'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(BASE + url, init)
  const body = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw new Error(body.error ?? `request failed (${r.status})`)
  return body
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
})
const q = (path: string) => `?path=${encodeURIComponent(path)}`

/** The project's logo and/or name for the top of the sidebar, and its tab icon (`.visual-canvas/brand.json`); empty shows Moorp's. */
export type Brand = { text?: string; logo?: string; logoDark?: string; favicon?: string; faviconDark?: string }
/**
 * `user`: the name notes are signed with (git user.name, else the OS user; empty if neither is known).
 * `snapshotCache`: whether frame snapshots are kept in the browser between visits (see preview-cache.ts).
 * `brand`: what the slot at the top of the sidebar shows.
 */
export type Info = { root: string; adapter: string; hasPreviewSetup: boolean; user?: string; snapshotCache?: boolean; brand?: Brand }
export type OutlineFrame = { id: string; name: string; type: FrameType }
export type TableInfo = { name: string; rows: number }
export type FrameCheck = { embeddable: boolean; reason: string; checked?: boolean }

export const api = {
  info: () => request<Info>('/info'),
  /** The canvases, and every folder they sit in, empty folders too. */
  list: () => request<{ canvases: string[]; folders?: string[] }>('/canvases').then((r) => ({ canvases: r.canvases, folders: r.folders ?? [] })),
  /** Frame names and types of every canvas, for the sidebar's layer list. */
  colorTokens: () => request<{ tokens: { name: string; value: string; file: string }[] }>('/color-tokens').then((r) => r.tokens),
  /** The project's .vue files (paths from the project root), for the frame picker. */
  sources: () => request<{ sources: string[] }>('/sources').then((r) => r.sources),
  /** A component's props, read from its TypeScript types, or why they could not be read. */
  props: (file: string, exportName?: string) =>
    request<{ props: PropControl[] } | { error: string }>('/props?file=' + encodeURIComponent(file) + (exportName ? '&export=' + encodeURIComponent(exportName) : '')),
  outline: () => request<{ outline: Record<string, OutlineFrame[]> }>('/outline').then((r) => r.outline),
  get: (path: string) => request<{ canvas: Canvas | null; errors: string[] }>('/canvas' + q(path)),
  save: (path: string, canvas: Canvas) => request<{ ok: true }>('/canvas' + q(path), json('PUT', canvas)),
  create: (path: string) => request<{ ok: true }>('/canvas' + q(path), json('POST')),
  createFolder: (path: string) => request<{ ok: true }>('/folder' + q(path), json('POST')),
  /** Deletes a folder with the canvases in it; returns those canvases. */
  removeFolder: (path: string) => request<{ ok: true; removed: string[] }>('/folder' + q(path), { method: 'DELETE' }),
  moveFolder: (from: string, to: string) => request<{ ok: true }>('/folder/rename', json('POST', { from, to })),
  remove: (path: string) => request<{ ok: true }>('/canvas' + q(path), { method: 'DELETE' }),
  rename: (from: string, to: string) => request<{ ok: true }>('/canvas/rename', json('POST', { from, to })),
  tables: () => request<{ tables: TableInfo[] }>('/data/tables').then((r) => r.tables),
  table: (name: string) => request<{ rows: Row[] | null; errors: string[] }>('/data' + q(name)),
  saveTable: (name: string, rows: Row[]) => request<{ ok: true }>('/data' + q(name), json('PUT', rows)),
  createTable: (name: string) => request<{ ok: true }>('/data' + q(name), json('POST')),
  removeTable: (name: string) => request<{ ok: true }>('/data' + q(name), { method: 'DELETE' }),
  prototypes: () => request<{ prototypes: string[] }>('/prototypes').then((r) => r.prototypes),
  prototype: (name: string) => request<{ prototype: Prototype | null; errors: string[] }>('/prototype' + q(name)),
  savePrototype: (name: string, prototype: Prototype) => request<{ ok: true }>('/prototype' + q(name), json('PUT', prototype)),
  createPrototype: (name: string) => request<{ ok: true }>('/prototype' + q(name), json('POST')),
  removePrototype: (name: string) => request<{ ok: true }>('/prototype' + q(name), { method: 'DELETE' }),
  renamePrototype: (from: string, to: string) => request<{ ok: true }>('/prototype/rename', json('POST', { from, to })),
  openSource: (file: string) => request<{ opened: string }>('/open-source', json('POST', { file })),
  /**
   * The files behind what a frame's preview had fetched (URL paths and fetch times), their fingerprint now, and
   * whether the preview had the latest of each. `now`: this browser's clock, which the fetch times are by.
   */
  frameDeps: (deps: [string, number][]) => request<{ files: string[]; hash: string; current: boolean }>('/frame-deps', json('POST', { deps, now: Date.now() })),
  /** The fingerprint now of each frame's files (`frames`: frame id to positions in `files`). */
  frameHashes: (files: string[], frames: Record<string, number[]>) => request<{ hashes: Record<string, string> }>('/frame-hashes', json('POST', { files, frames })).then((r) => r.hashes),
}

const checks = new Map<string, Promise<FrameCheck>>()
/** One header check per URL, shared by every frame that embeds it. */
export function checkFrame(url: string): Promise<FrameCheck> {
  let p = checks.get(url)
  if (!p) {
    p = request<FrameCheck>('/frame-check?url=' + encodeURIComponent(url))
    checks.set(url, p)
  }
  return p
}

export type FileEvents = { data?: (name: string) => void; prototype?: (name: string) => void }

export function subscribe(onCanvas: (path: string) => void, on: FileEvents = {}): () => void {
  const es = new EventSource(BASE + '/events')
  es.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data) as { type: string; path: string }
      if (msg.type === 'canvas') onCanvas(msg.path)
      else if (msg.type === 'data') on.data?.(msg.path)
      else if (msg.type === 'prototype') on.prototype?.(msg.path)
      // Project code changed: the properties panel reads the frame's props again.
      else if (msg.type === 'code') window.dispatchEvent(new Event('moorp:code'))
      // Any project file changed: snapshots of frames that do not run may be out of date.
      else if (msg.type === 'source') window.dispatchEvent(new Event('moorp:source'))
      // brand.json or its logo changed: the sidebar shows the new one.
      else if (msg.type === 'brand') window.dispatchEvent(new Event('moorp:brand'))
      // The shell itself was rebuilt (working on Moorp): load the new build. The pause lets a pending save finish.
      else if (msg.type === 'shell') setTimeout(() => location.reload(), 500)
    } catch {
      /* ignore malformed events */
    }
  }
  return () => es.close()
}
