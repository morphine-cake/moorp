import { computed, reactive } from 'vue'
import { renameCanvas, state } from './store'
import { keyOf, parentOf, sortItems, type Kept } from './tree-order'

// The sidebar's tree of folders and canvases, in the order kept for each folder (tree-order.ts). Here, not in the
// sidebar, so that a rename elsewhere (the properties panel) keeps the canvas in its place too.

export type Node = { name: string; path: string; canvas: boolean; children: Node[] }

export const tree = computed<Node[]>(() => {
  const root: Node = { name: '', path: '', canvas: false, children: [] }
  const add = (full: string, isCanvas: boolean) => {
    let node = root
    const parts = full.split('/')
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/')
      const leaf = isCanvas && i === parts.length - 1
      let child = node.children.find((c) => c.name === part && c.canvas === leaf)
      if (!child) node.children.push((child = { name: part, path, canvas: leaf, children: [] }))
      node = child
    })
  }
  // Folders first, so that an empty one (just made here) shows too.
  for (const f of state.folders) add(f, false)
  for (const c of state.canvases) add(c, true)
  // The order kept for a folder first (tree-order.ts), then folders and canvases by name.
  const sort = (n: Node) => {
    sortItems(n.children, placed[n.path])
    n.children.forEach(sort)
  }
  sort(root)
  return root.children
})

// An item made, renamed or dragged here stays where it was put: a new one at the top of its folder, where its name
// field was, a renamed one in its place, a dragged one where it was dropped. The order of that folder is kept then, by
// folder path ('' for the top level), in this browser.
const ORDER_KEY = 'moorp:order'
export const placed = reactive<Kept>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(ORDER_KEY) ?? '{}') as Kept
    } catch {
      return {}
    }
  })(),
)
function saveKept() {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(placed))
  } catch {
    /* storage can be unavailable */
  }
}
export function keepOrder(folder: string, keys: string[]) {
  placed[folder] = keys
  saveKept()
}
export function setKept(all: Kept) {
  for (const k of Object.keys(placed)) delete placed[k]
  Object.assign(placed, all)
  saveKept()
}
/** The keys of a folder's items, as they are shown now. */
export function shownIn(folder: string): string[] {
  let nodes = tree.value
  if (folder) {
    const parts = folder.split('/')
    for (let i = 0; i < parts.length; i++) {
      const path = parts.slice(0, i + 1).join('/')
      nodes = nodes.find((n) => !n.canvas && n.path === path)?.children ?? []
    }
  }
  return nodes.map(keyOf)
}

/** Renames or moves a canvas; one renamed in its folder stays in its place there. False if it could not be. */
export async function renameInPlace(from: string, to: string): Promise<boolean> {
  const folder = parentOf(from)
  const before = JSON.stringify(placed)
  if (to !== from && parentOf(to) === folder && !state.canvases.includes(to)) {
    keepOrder(folder, shownIn(folder).map((k) => (k === 'c:' + from ? 'c:' + to : k)))
  }
  const ok = await renameCanvas(from, to)
  if (!ok) setKept(JSON.parse(before) as Kept)
  return ok
}
