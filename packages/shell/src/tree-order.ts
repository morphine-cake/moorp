// The order of the sidebar's tree. Each item has a key: `f:` + path for a folder, `c:` + path for a canvas. A folder
// whose order was kept (an item was made, renamed or dragged in it) lists those keys first, in that order; anything
// else (a canvas an agent made, say) follows, folders then canvases, by name. Kept by folder path, '' for the top.

export type Kept = Record<string, string[]>
export type Item = { canvas: boolean; path: string }
export type Where = 'before' | 'after' | 'into'

export const keyOf = (n: Item) => (n.canvas ? 'c:' : 'f:') + n.path
export const parentOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
export const nameOf = (p: string) => p.slice(p.lastIndexOf('/') + 1)

/** Sorts one folder's items: kept ones first, in their kept order, then the rest, folders first, by name. */
export function sortItems<T extends Item & { name: string }>(items: T[], kept: string[] = []): T[] {
  const rank = (n: T) => {
    const i = kept.indexOf(keyOf(n))
    return i < 0 ? Infinity : i
  }
  return items.sort((a, b) => rank(a) - rank(b) || Number(a.canvas) - Number(b.canvas) || a.name.localeCompare(b.name))
}

/** `list` with `key` put next to `target` (before or after it), or first when there is no target. */
export function place(list: string[], key: string, target: string | null, where: Where): string[] {
  const rest = list.filter((k) => k !== key)
  const i = target ? rest.indexOf(target) : -1
  if (!target || where === 'into') return [key, ...rest]
  if (i < 0) return [...rest, key]
  rest.splice(where === 'before' ? i : i + 1, 0, key)
  return rest
}

/** The path a dragged item gets in `folder`, keeping its name. */
export const pathIn = (folder: string, path: string) => (folder ? folder + '/' : '') + nameOf(path)

/** Whether `item` may go into `folder`: a folder cannot go into itself or into a folder inside it. */
export function canGoInto(item: Item, folder: string): boolean {
  if (item.canvas) return true
  return folder !== item.path && !folder.startsWith(item.path + '/')
}

/** Rewrites a path that is `from` or inside it, for a folder moved from `from` to `to`. */
export function movedPath(p: string, from: string, to: string): string {
  if (p === from) return to
  return p.startsWith(from + '/') ? to + p.slice(from.length) : p
}

/** The kept order after a folder moved from `from` to `to`: its own order, and those of the folders in it, go along. */
export function moveKept(kept: Kept, from: string, to: string): Kept {
  const out: Kept = {}
  for (const [folder, keys] of Object.entries(kept)) {
    out[movedPath(folder, from, to)] = keys.map((k) => k.slice(0, 2) + movedPath(k.slice(2), from, to))
  }
  return out
}
