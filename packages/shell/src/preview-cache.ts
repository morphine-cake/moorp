/**
 * Snapshots and measured sizes kept in the browser (IndexedDB) between visits, per canvas and frame, so a canvas that
 * opens shows its frames at once instead of placeholders. A snapshot is kept with the list of files it was taken
 * from: one whose files changed while the canvas was closed is taken again in the background. Nothing here leaves
 * the machine.
 *
 * On by default; `moorp dev --no-snapshot-cache` (or `snapshotCache: false`) turns it off, and then what was kept
 * before is deleted. Rows of canvases that no longer exist (deleted, renamed, removed on disk) are deleted too.
 */
import type { SnapshotImage } from '@moorp/core'

/**
 * `scale`: picture pixels per frame pixel (missing from rows kept by an older version, which took small ones).
 * `files`, `hash`: the files the picture was taken from and their fingerprint then (see previews.ts). Missing when
 * that is not known: the picture then counts as out of date when the canvas opens.
 * `images`: other sites' images the picture could not hold (addresses and places, not the images themselves).
 */
export type CachedSnapshot = { blob: Blob; key: string; width: number; height: number; scale?: number; files?: string[]; hash?: string; images?: SnapshotImage[] }
export type CachedSize = { key: string; w: number; h: number }
type Row<T> = { canvas: string; frame: string; value: T }

const STORES = ['snapshots', 'sizes'] as const
type Store = (typeof STORES)[number]

const NAME = 'moorp-previews'

// Whether anything is kept: known once the server's info has loaded (`useCache`). Until then nothing is read or written.
let decide: (on: boolean) => void = () => {}
const enabled = new Promise<boolean>((resolve) => (decide = resolve))

/** Turn keeping on or off for this server. Off: what an earlier visit kept is deleted. */
export function useCache(on: boolean) {
  decide(on)
  if (on) return
  try {
    indexedDB.deleteDatabase(NAME)
  } catch {
    /* no IndexedDB: nothing was kept */
  }
}

let db: Promise<IDBDatabase | null> | null = null
function open(): Promise<IDBDatabase | null> {
  db ??= enabled.then((on) => (on ? openDatabase() : null))
  return db
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(NAME, 1)
      req.onupgradeneeded = () => {
        for (const name of STORES) req.result.createObjectStore(name, { keyPath: ['canvas', 'frame'] })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null) // no IndexedDB (a private window in some browsers): nothing is kept
    }
  })
}

const range = (canvas: string) => IDBKeyRange.bound([canvas, ''], [canvas, '￿'])

async function all<T>(store: Store, canvas: string): Promise<Row<T>[]> {
  const d = await open()
  if (!d) return []
  return new Promise((resolve) => {
    const req = d.transaction(store).objectStore(store).getAll(range(canvas))
    req.onsuccess = () => resolve(req.result as Row<T>[])
    req.onerror = () => resolve([])
  })
}

async function put<T>(store: Store, canvas: string, frame: string, value: T) {
  const d = await open()
  if (!d) return
  try {
    d.transaction(store, 'readwrite').objectStore(store).put({ canvas, frame, value } satisfies Row<T>)
  } catch {
    /* storage full or unavailable: the snapshot is simply not kept */
  }
}

/** Everything kept for a canvas, and forget frames it no longer has. */
export async function readCanvas(canvas: string, frames: Set<string>) {
  const [snapshots, sizes] = await Promise.all([all<CachedSnapshot>('snapshots', canvas), all<CachedSize>('sizes', canvas)])
  const d = await open()
  const gone = (rows: Row<unknown>[], store: Store) => {
    const stale = rows.filter((r) => !frames.has(r.frame))
    if (!d || !stale.length) return
    const s = d.transaction(store, 'readwrite').objectStore(store)
    for (const r of stale) s.delete([r.canvas, r.frame])
  }
  gone(snapshots, 'snapshots')
  gone(sizes, 'sizes')
  return {
    snapshots: snapshots.filter((r) => frames.has(r.frame)),
    sizes: sizes.filter((r) => frames.has(r.frame)),
  }
}

/** A canvas was renamed: its rows go with it. */
export async function moveCanvas(from: string, to: string) {
  const d = await open()
  if (!d) return
  await Promise.all(
    STORES.map(
      (store) =>
        new Promise<void>((resolve) => {
          const tx = d.transaction(store, 'readwrite')
          const s = tx.objectStore(store)
          const req = s.getAll(range(from))
          req.onsuccess = () => {
            for (const r of req.result as Row<unknown>[]) {
              s.delete([r.canvas, r.frame])
              s.put({ ...r, canvas: to })
            }
          }
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve()
        }),
    ),
  )
}

/** Delete the rows of every canvas not in `canvases` (deleted in Moorp, or removed from disk). */
export async function keepOnly(canvases: Set<string>) {
  const d = await open()
  if (!d) return
  for (const store of STORES) {
    const s = d.transaction(store, 'readwrite').objectStore(store)
    const req = s.getAllKeys()
    req.onsuccess = () => {
      for (const key of req.result as [string, string][]) if (!canvases.has(key[0])) s.delete(key)
    }
  }
}

export const keepSnapshot = (canvas: string, frame: string, s: CachedSnapshot) => void put('snapshots', canvas, frame, s)
export const keepSize = (canvas: string, frame: string, s: CachedSize) => void put('sizes', canvas, frame, s)
