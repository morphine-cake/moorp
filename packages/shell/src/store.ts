import { computed, nextTick, reactive, watch } from 'vue'
import { duplicateFrame, isValidCanvasPath, nextAnnotationId, nextFrameId, type Annotation, type Canvas, type Frame, type Presentation, type SourceRef } from '@moorp/core'
import { api, subscribe, type FileEvents, type Info, type OutlineFrame } from './api'
import type { Action } from './shortcuts.ts'
import { createUndoStack } from './undo.ts'
import { frameNameFor, pageNameFor } from './frame-names.ts'
import { keepOnly, moveCanvas, useCache } from './preview-cache.ts'
import { applyFavicon } from './favicon.ts'

export { frameNameFor }

type View = { tx: number; ty: number; s: number }

export const state = reactive({
  info: null as Info | null,
  canvases: [] as string[],
  /** Every folder under the canvases folder, empty ones too, so that a new folder shows before it holds a canvas. */
  folders: [] as string[],
  /** Frame names of every canvas (from the server), for the sidebar. The open canvas is read from `canvas` instead, so edits show at once. */
  outline: {} as Record<string, OutlineFrame[]>,
  current: null as string | null,
  canvas: null as Canvas | null,
  selected: null as string | null,
  view: { tx: 40, ty: 40, s: 1 } as View,
  viewport: { w: 800, h: 600 },
  /** True while a frame is being moved or resized, so iframes stop swallowing the pointer. */
  dragging: false,
  /** Space is held: dragging anywhere pans the canvas (Figma's hand tool). */
  spaceDown: false,
  /** Panels hidden (Figma's Cmd+\). */
  hideUI: false,
  /** A frame id whose title should switch to rename mode (Cmd+R). */
  renaming: null as string | null,
  /** Annotate mode (C, as Figma's comment tool): a click on a frame pins a note there. */
  annotating: false,
  /** The note whose editor is open. */
  note: null as { frame: string; id: string; fresh?: boolean } | null,
  /** The frame picker: adding a frame (+ or F), or choosing what a frame shows (beside its File / URL field). */
  picker: null as null | { frameId?: string; tab: 'component' | 'page' },
  canUndo: false,
  canRedo: false,
  error: '',
})

export const selectedFrame = computed(() => state.canvas?.frames.find((f) => f.id === state.selected) ?? null)

const fail = (e: unknown) => (state.error = e instanceof Error ? e.message : String(e))

// ---- undo / redo -----------------------------------------------------------------------------

// Snapshots are the canvas as JSON text; every edit records the state before it. Edits that arrive
// from outside (a file changed by another tool) or switching canvases clear the history, so an undo
// can never bring back a stale copy over someone else's change.
const undoStack = createUndoStack<string>()
const syncHistory = () => {
  state.canUndo = undoStack.canUndo
  state.canRedo = undoStack.canRedo
}
function snapshot() {
  if (!state.canvas) return
  undoStack.record(JSON.stringify(state.canvas))
  syncHistory()
}
/** Call once when a drag or resize starts: the whole gesture becomes a single undo step. */
export function beginGesture() {
  snapshot()
}
function applySnapshot(json: string) {
  state.canvas = JSON.parse(json) as Canvas
  if (state.selected && !state.canvas.frames.some((f) => f.id === state.selected)) state.selected = null
  if (state.note && !findNote(state.note.frame, state.note.id)) state.note = null
  syncHistory()
  scheduleSave()
}
export function undo() {
  if (!state.canvas) return
  const previous = undoStack.undo(JSON.stringify(state.canvas))
  if (previous !== undefined) applySnapshot(previous)
}
export function redo() {
  if (!state.canvas) return
  const next = undoStack.redo(JSON.stringify(state.canvas))
  if (next !== undefined) applySnapshot(next)
}

// ---- persistence -----------------------------------------------------------------------------

let lastSaved = ''
let saveTimer: ReturnType<typeof setTimeout> | undefined
let inflight = 0
/** Counts saves this tab has started. A read of the file that overlapped one may be older than what is on screen. */
let saves = 0

function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = undefined
    void save()
  }, 150)
}

async function save() {
  if (!state.current || !state.canvas) return
  const body = JSON.stringify(state.canvas)
  if (body === lastSaved) return
  lastSaved = body
  saves++
  inflight++
  try {
    await api.save(state.current, state.canvas)
  } catch (e) {
    fail(`Could not save: ${e instanceof Error ? e.message : e}`)
    lastSaved = ''
    inflight--
    await loadCanvas(state.current)
    return
  }
  inflight--
}

/** Flush a pending save now (used when a drag ends). */
export function commit() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  void save()
}

async function loadCanvas(path: string) {
  const savesBefore = saves
  const { canvas, errors } = await api.get(path)
  // Another canvas was opened while this one loaded.
  if (path !== state.current) return
  if (errors.length || !canvas) {
    // Keep the last valid layout on screen and say what is wrong with the file.
    state.error = `${path}.canvas.json is invalid, showing the last valid layout: ${errors.join('; ')}`
    return
  }
  const incoming = JSON.stringify(canvas)
  if (state.error.includes('is invalid')) state.error = ''
  if (incoming === lastSaved || incoming === JSON.stringify(state.canvas)) return
  // Local edits that are not on disk yet win. A read that overlapped one of our saves may predate it: skip it, the
  // save's own file-change event reads the file again. Anything else is a real outside change (another tool, a git
  // checkout), even when it matches a layout this tab saved earlier, so it is shown.
  if (state.dragging || saveTimer !== undefined || inflight > 0 || saves !== savesBefore) return
  lastSaved = incoming
  state.canvas = canvas
  undoStack.clear()
  syncHistory()
  if (state.selected && !canvas.frames.some((f) => f.id === state.selected)) state.selected = null
}

// ---- navigation ------------------------------------------------------------------------------

const viewKey = (p: string) => `moorp:view:${p}`
function readView(p: string): View {
  try {
    const v = JSON.parse(localStorage.getItem(viewKey(p)) ?? 'null') as View | null
    if (v && [v.tx, v.ty, v.s].every(Number.isFinite)) return v
  } catch { /* no stored view */ }
  return { tx: 40, ty: 40, s: 1 }
}

export async function openCanvas(path: string | null) {
  clearTimeout(saveTimer)
  saveTimer = undefined
  await save()
  state.current = path
  if (path) {
    expanded.add(path)
    saveExpanded()
  }
  state.selected = null
  state.canvas = null
  lastSaved = ''
  undoStack.clear()
  syncHistory()
  history.replaceState(null, '', path ? `#/${path}` : '#/')
  if (!path) return
  Object.assign(state.view, readView(path))
  try {
    await loadCanvas(path)
  } catch (e) {
    fail(e)
  }
}

export async function refreshList() {
  const before = state.canvases.join('\n')
  const list = await api.list()
  state.canvases = list.canvases
  state.folders = list.folders
  // A canvas is gone (deleted here or on disk): so are the snapshots kept for it.
  if (state.canvases.join('\n') !== before) void keepOnly(new Set(state.canvases))
}

export async function refreshOutline() {
  try {
    state.outline = await api.outline()
  } catch {
    /* the list just stays as it was */
  }
}

// Which canvases show their frames in the sidebar (remembered). Opening a canvas expands it.
const EXPANDED_KEY = 'moorp:expanded'
export const expanded = reactive(new Set<string>((() => {
  try {
    return JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
})()))
function saveExpanded() {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]))
  } catch {
    /* ignore */
  }
}
export function toggleExpanded(path: string) {
  expanded.has(path) ? expanded.delete(path) : expanded.add(path)
  saveExpanded()
}

/** The frames to list under a canvas: live from the open canvas, the server's summary for the others. */
export function framesOf(path: string): OutlineFrame[] {
  if (path === state.current && state.canvas) return state.canvas.frames.map((f) => ({ id: f.id, name: f.name, type: f.type }))
  return state.outline[path] ?? []
}

/** Bring a frame into view without changing the zoom: only moves the canvas when the frame is not (mostly) on screen. */
export function revealFrame(id: string) {
  const f = state.canvas?.frames.find((x) => x.id === id)
  const el = document.querySelector<HTMLElement>(`.frame[data-id="${id}"] .body`)
  if (!f) return
  const { tx, ty, s } = state.view
  const { w, h } = state.viewport
  const fw = el?.offsetWidth ?? (typeof f.width === 'number' ? f.width : 240)
  const fh = el?.offsetHeight ?? (typeof f.height === 'number' ? f.height : 120)
  const left = f.x * s + tx
  const top = f.y * s + ty
  const margin = 24
  const inside = left >= margin && top >= margin + 36 && left + fw * s <= w - margin && top + fh * s <= h - margin
  if (inside) return
  state.view.tx = w / 2 - (f.x + fw / 2) * s
  state.view.ty = h / 2 - (f.y + fh / 2) * s
}

/** Click on a frame in the sidebar: open its canvas if needed, select the frame, and show it. */
export async function selectFrameFromList(path: string, id: string) {
  if (path !== state.current) await openCanvas(path)
  state.selected = id
  await nextTick()
  requestAnimationFrame(() => revealFrame(id))
}

/** `on`: a mock data table or a prototype changed on disk (the other workspaces reload it). */
export async function init(on: FileEvents = {}) {
  try {
    state.info = await api.info()
    useCache(state.info.snapshotCache !== false)
    applyFavicon(state.info.brand)
    // brand.json or one of its images changed: the sidebar and the tab show the new ones.
    window.addEventListener('moorp:brand', () => {
      api
        .info()
        .then((info) => {
          if (state.info) state.info.brand = info.brand
          applyFavicon(info.brand)
        })
        .catch(() => {})
    })
    await Promise.all([refreshList(), refreshOutline()])
    // `#prototype?…` and `#data?…` belong to the other workspaces (workspace.ts); they open the first canvas here.
    const fromHash = decodeURIComponent(location.hash.replace(/^#\/?/, ''))
    const first = state.canvases.includes(fromHash) ? fromHash : (state.canvases[0] ?? null)
    await openCanvas(first)
    // Back/forward and edited URLs switch canvases too.
    window.addEventListener('hashchange', () => {
      const p = decodeURIComponent(location.hash.replace(/^#\/?/, ''))
      if (p !== state.current && state.canvases.includes(p)) void openCanvas(p)
    })
    subscribe((path) => {
      void refreshList()
      void refreshOutline()
      if (path === state.current) void loadCanvas(path).catch(fail)
    }, on)
  } catch (e) {
    fail(e)
  }
  let viewTimer: ReturnType<typeof setTimeout> | undefined
  watch(state.view, () => {
    clearTimeout(viewTimer)
    viewTimer = setTimeout(() => state.current && localStorage.setItem(viewKey(state.current), JSON.stringify(state.view)), 300)
  })
}

// ---- canvas operations -----------------------------------------------------------------------

export async function createCanvas(path: string) {
  if (!isValidCanvasPath(path)) return fail('Canvas names may use letters, digits, spaces, "-", "_" and "." (use "/" for folders).')
  try {
    await api.create(path)
    await Promise.all([refreshList(), refreshOutline()])
    await openCanvas(path)
  } catch (e) {
    fail(e)
  }
}

export async function createFolder(path: string) {
  if (!isValidCanvasPath(path)) return fail('Folder names may use letters, digits, spaces, "-", "_" and "."')
  try {
    await api.createFolder(path)
    await refreshList()
  } catch (e) {
    fail(e)
  }
}

/** Renames or moves a canvas. False if it could not be (the error is shown). */
export async function renameCanvas(from: string, to: string): Promise<boolean> {
  if (from === to) return true
  if (!isValidCanvasPath(to)) return (fail('Invalid canvas name.'), false)
  try {
    await api.rename(from, to)
    await moveCanvas(from, to)
    if (expanded.delete(from)) (expanded.add(to), saveExpanded())
    await Promise.all([refreshList(), refreshOutline()])
    if (state.current === from) {
      state.current = to
      history.replaceState(null, '', `#/${to}`)
    }
    return true
  } catch (e) {
    fail(e)
    return false
  }
}

/** Moves or renames a folder with everything in it. False if it could not be (the error is shown). */
export async function moveFolder(from: string, to: string): Promise<boolean> {
  if (from === to) return true
  if (!isValidCanvasPath(to)) return (fail('Invalid folder name.'), false)
  const inside = state.canvases.filter((c) => c.startsWith(from + '/'))
  const moved = (c: string) => to + c.slice(from.length)
  try {
    await api.moveFolder(from, to)
    for (const c of inside) {
      await moveCanvas(c, moved(c))
      if (expanded.delete(c)) expanded.add(moved(c))
    }
    saveExpanded()
    await Promise.all([refreshList(), refreshOutline()])
    if (state.current && inside.includes(state.current)) {
      state.current = moved(state.current)
      history.replaceState(null, '', `#/${state.current}`)
    }
    return true
  } catch (e) {
    fail(e)
    return false
  }
}

/** Deletes a folder with the canvases in it. */
export async function deleteFolder(path: string) {
  try {
    const { removed } = await api.removeFolder(path)
    for (const c of removed) expanded.delete(c)
    saveExpanded()
    await Promise.all([refreshList(), refreshOutline()])
    if (state.current && removed.includes(state.current)) await openCanvas(state.canvases[0] ?? null)
  } catch (e) {
    fail(e)
  }
}

export async function deleteCanvas(path: string) {
  try {
    await api.remove(path)
    if (expanded.delete(path)) saveExpanded()
    await Promise.all([refreshList(), refreshOutline()])
    if (state.current === path) await openCanvas(state.canvases[0] ?? null)
  } catch (e) {
    fail(e)
  }
}

// ---- frame operations (canvas metadata only: source files are never touched) ------------------

function mutate(fn: (c: Canvas) => void, { immediate = true, history: record = true } = {}) {
  if (!state.canvas) return
  if (record) snapshot()
  fn(state.canvas)
  immediate ? scheduleSave() : undefined
}

/** A frame's size on the canvas: as rendered when it is on screen, else from its fixed size. */
function frameSize(f: Frame): { w: number; h: number } {
  const body = document.querySelector<HTMLElement>(`.frame[data-id="${f.id}"] .body`)
  return {
    w: body?.offsetWidth || (typeof f.width === 'number' ? f.width : 400),
    h: body?.offsetHeight || (typeof f.height === 'number' ? f.height : 240),
  }
}

/**
 * Where a new frame goes: right of the selected frame; else the middle of the view if that space is free; else right
 * of all frames, so a new frame never lands on top of another.
 */
function placeNewFrame(c: Canvas, size: { w: number; h: number }): { x: number; y: number } {
  const gap = 80
  const sel = c.frames.find((f) => f.id === state.selected)
  if (sel) return { x: Math.round(sel.x + frameSize(sel).w + gap), y: sel.y }
  const { w, h } = state.viewport
  const { tx, ty, s } = state.view
  const x = Math.round((w / 2 - tx) / s - size.w / 2)
  const y = Math.round((h / 2 - ty) / s - size.h / 2)
  const boxes = c.frames.map((f) => ({ f, ...frameSize(f) }))
  const free = boxes.every((b) => x + size.w + gap / 2 <= b.f.x || b.f.x + b.w + gap / 2 <= x || y + size.h + gap / 2 <= b.f.y - 28 || b.f.y + b.h + gap / 2 <= y - 28)
  if (free || !boxes.length) return { x, y }
  return { x: Math.round(Math.max(...boxes.map((b) => b.f.x + b.w)) + gap), y: Math.min(...boxes.map((b) => b.f.y)) }
}

/** Add a frame, bound to a component (design) or a URL (page) when one is given. */
/** The size a new page frame starts at (the Web screen size). */
export const PAGE_SIZE = { width: 1440, height: 900 }

export function addFrame(type: Frame['type'], init: { source?: SourceRef; url?: string } = {}) {
  let id = ''
  mutate((c) => {
    // Both types draw a .vue file: a component frame fits its content, a page frame starts at the Web screen size.
    const { x, y } = placeNewFrame(c, type === 'design' ? { w: 320, h: 200 } : { w: PAGE_SIZE.width, h: PAGE_SIZE.height })
    const name = init.source ? frameNameFor(init.source.file) : init.url ? pageNameFor(init.url) : type === 'design' ? 'Component' : 'Page'
    const frame: Frame =
      type === 'design'
        ? { id: nextFrameId(c), name, type, source: init.source ?? null, x, y, width: 'hug', height: 'hug' }
        : { id: nextFrameId(c), name, type, source: init.source ?? null, ...(init.url ? { url: init.url } : {}), x, y, ...PAGE_SIZE }
    c.frames.push(frame)
    state.selected = id = frame.id
  })
  // Show it if it landed off screen (it is measured once rendered).
  void nextTick(() => requestAnimationFrame(() => id && revealFrame(id)))
}

/** Bind a component to an empty design frame, naming the frame after it if it still has the default name. */
/** A frame still has the name it was given automatically, so binding it may rename it. */
function autoNamed(f: Frame): boolean {
  return f.name === 'Component' || f.name === 'Page' || (f.type === 'page' && !!f.url && (f.name === f.url || f.name === pageNameFor(f.url))) || (!!f.source && f.name === frameNameFor(f.source.file))
}

/** Make a frame show a component (a page frame becomes a component frame). */
export function bindSource(frameId: string, file: string) {
  mutate((c) => {
    const f = c.frames.find((x) => x.id === frameId)
    if (!f) return
    const rename = autoNamed(f)
    // The frame keeps its type: a page frame shows the file as a page.
    f.source = { file }
    delete f.url
    if (rename) f.name = frameNameFor(file)
  })
}

export function setFrameType(frameId: string, type: Frame['type']) {
  const f = state.canvas?.frames.find((x) => x.id === frameId)
  if (!f || f.type === type) return
  // The .vue file stays: only how it is laid out changes. A page needs a screen size, so a hug side gets the Web size.
  mutate((c) => {
    const g = c.frames.find((x) => x.id === frameId)!
    g.type = type
    delete g.url
    if (type === 'page') {
      if (g.width === 'hug') g.width = PAGE_SIZE.width
      if (g.height === 'hug') g.height = PAGE_SIZE.height
    }
    if (!g.source && (g.name === 'Component' || g.name === 'Page')) g.name = type === 'design' ? 'Component' : 'Page'
  })
}

export function copyFrame(id: string) {
  mutate((c) => {
    const copy = duplicateFrame(c, id)
    if (copy) {
      c.frames.push(copy)
      state.selected = copy.id
    }
  })
}

export function removeFrame(id: string) {
  mutate((c) => {
    c.frames = c.frames.filter((f) => f.id !== id)
    if (state.selected === id) state.selected = null
  })
}

/** Change frame fields. Pass `save: false` while dragging and call `commit()` when the gesture ends. */
/** The colour behind the frames; undefined goes back to the theme's. */
export function setCanvasBackground(background: string | undefined) {
  mutate((c) => {
    if (background) c.background = background
    else delete c.background
  })
}

export function patchFrame(id: string, patch: Partial<Omit<Frame, 'id' | 'presentation'>> & { presentation?: Presentation }, { save: persist = true } = {}) {
  mutate((c) => {
    const f = c.frames.find((x) => x.id === id)
    if (!f) return
    const { presentation, ...rest } = patch
    Object.assign(f, rest)
    if (presentation) {
      const merged = { ...f.presentation, ...presentation }
      for (const k of Object.keys(merged) as (keyof Presentation)[]) if (merged[k] === undefined || merged[k] === '' || (k === 'padding' && merged[k] === 0)) delete merged[k]
      if (Object.keys(merged).length) f.presentation = merged
      else delete f.presentation
    }
  }, { immediate: persist, history: persist })
}

// ---- notes (annotations pinned to a point in a frame) -----------------------------------------

function findNote(frameId: string, id: string): Annotation | undefined {
  return state.canvas?.frames.find((f) => f.id === frameId)?.annotations?.find((a) => a.id === id)
}

/** Pin a new, empty note at a point in a frame (frame pixels) and open its editor. */
export function addNote(frameId: string, x: number, y: number) {
  closeNote()
  mutate((c) => {
    const f = c.frames.find((x) => x.id === frameId)
    if (!f) return
    const note: Annotation = { id: nextAnnotationId(f), x: Math.round(x), y: Math.round(y), text: '', ...byline() }
    ;(f.annotations ??= []).push(note)
    state.selected = frameId
    state.note = { frame: frameId, id: note.id, fresh: true }
    noteTyped = false
    // Not saved yet: the file gets the note with its first character, and a note closed empty never reaches it.
  }, { immediate: false })
}

/** Signs a note or reply: the dev server's user (git user.name) and the time. */
function byline(): { author?: string; at: string } {
  const author = state.info?.user?.trim()
  return { ...(author ? { author } : {}), at: new Date().toISOString() }
}

/** The new note's first message is written: from now on its editor shows the thread with a reply box. */
export function postNote() {
  if (!state.note) return
  const note = findNote(state.note.frame, state.note.id)
  if (!note?.text.trim()) return
  // Typing already saved the text; signing it again stamps the time it was posted.
  mutate(() => Object.assign(note, { text: note.text.trim(), ...byline() }), { history: false })
  state.note = { ...state.note, fresh: false }
  commit()
}

export function addReply(frameId: string, id: string, text: string) {
  const body = text.trim()
  if (!body) return
  mutate(() => {
    const note = findNote(frameId, id)
    if (note) (note.replies ??= []).push({ text: body, ...byline() })
  })
}

/** Change a message's text: `index` -1 is the note itself, otherwise a reply. */
export function editMessage(frameId: string, id: string, index: number, text: string) {
  const body = text.trim()
  if (!body) return
  mutate(() => {
    const note = findNote(frameId, id)
    const target = index < 0 ? note : note?.replies?.[index]
    if (target) target.text = body
  })
}

/** Mark a note completed (hidden on the canvas, listed in the panel) or open it again. */
export function setNoteDone(frameId: string, id: string, done: boolean) {
  if (done && state.note?.frame === frameId && state.note.id === id) state.note = null
  mutate(() => {
    const note = findNote(frameId, id)
    if (!note) return
    if (done) note.done = (({ author, at }) => (author ? { author, at } : { at }))(byline())
    else delete note.done
  })
}

export function removeReply(frameId: string, id: string, index: number) {
  mutate(() => {
    const note = findNote(frameId, id)
    if (!note?.replies) return
    note.replies.splice(index, 1)
    if (!note.replies.length) delete note.replies
  })
}

let noteTyped = false
/** Typing in the open note: one undo step per editing session, none for a new note (adding it was the step). */
export function typeNote(frameId: string, id: string, text: string) {
  if (!noteTyped) {
    noteTyped = true
    if (!state.note?.fresh) snapshot()
  }
  mutate(() => {
    const note = findNote(frameId, id)
    if (note) note.text = text
  }, { history: false })
}

/** Change a note's text or position. Pass `save: false` while dragging and call `commit()` when the gesture ends. */
export function patchNote(frameId: string, id: string, patch: Partial<Omit<Annotation, 'id'>>, { save: persist = true } = {}) {
  mutate(() => {
    const note = findNote(frameId, id)
    if (note) Object.assign(note, patch)
  }, { immediate: persist, history: persist })
}

export function removeNote(frameId: string, id: string, { history = true } = {}) {
  mutate((c) => {
    const f = c.frames.find((x) => x.id === frameId)
    if (!f?.annotations) return
    f.annotations = f.annotations.filter((a) => a.id !== id)
    if (!f.annotations.length) delete f.annotations
    if (state.note?.frame === frameId && state.note.id === id) state.note = null
  }, { history })
}

export function openNote(frameId: string, id: string) {
  if (state.note && (state.note.frame !== frameId || state.note.id !== id)) closeNote()
  state.selected = frameId
  state.note = { frame: frameId, id }
  noteTyped = false
}

/** Close the open note's editor. A note left empty is removed (it never held anything worth an undo step). */
export function closeNote() {
  const open = state.note
  if (!open) return
  state.note = null
  const note = findNote(open.frame, open.id)
  if (note && !note.text.trim()) removeNote(open.frame, open.id, { history: false })
  commit()
}

/** Open a frame's bound source file in the editor (the panel and the frame bar both use this). */
export async function openFrameSource(id: string) {
  const file = state.canvas?.frames.find((f) => f.id === id)?.source?.file
  if (file) await openSourceFile(file)
}

/** A design frame on its own in a new browser tab. */
export function openFrameInTab(id: string) {
  if (!state.current) return
  const q = new URLSearchParams({ canvas: state.current, frame: id })
  window.open(`/__moorp/preview.html?${q}`, '_blank', 'noopener')
}

export async function openSourceFile(file: string) {
  try {
    await api.openSource(file)
  } catch (e) {
    state.error = `Open source failed: ${e instanceof Error ? e.message : e}`
  }
}

/** Alt+drag (Figma): leave a copy where the frame was, then keep dragging the original. Part of the gesture's undo step. */
export function duplicateInPlace(id: string) {
  mutate((c) => {
    const original = c.frames.find((f) => f.id === id)
    const copy = duplicateFrame(c, id)
    if (original && copy) c.frames.push({ ...copy, x: original.x, y: original.y })
  }, { history: false })
}

// In-memory clipboard: a frame reference (never source files). Survives switching canvases, so a frame can be pasted elsewhere.
let clipboard: Frame | null = null
let pasteCount = 0

export function copySelected() {
  const f = selectedFrame.value
  if (!f) return
  clipboard = JSON.parse(JSON.stringify(f)) as Frame
  pasteCount = 0
}

export function pasteFrame() {
  if (!clipboard || !state.canvas) return
  const source = clipboard
  pasteCount++
  mutate((c) => {
    const frame: Frame = { ...(JSON.parse(JSON.stringify(source)) as Frame), id: nextFrameId(c), x: source.x + 40 * pasteCount, y: source.y + 40 * pasteCount }
    c.frames.push(frame)
    state.selected = frame.id
  })
}

let lastNudge = 0
/** Arrow keys: held or repeated presses within 600 ms are one undo step. */
export function nudgeSelected(dx: number, dy: number) {
  const f = selectedFrame.value
  if (!f) return
  const now = Date.now()
  if (now - lastNudge > 600) snapshot()
  lastNudge = now
  mutate(() => {
    f.x += dx
    f.y += dy
  }, { history: false })
}

export function cycleSelection(direction: 1 | -1) {
  const frames = state.canvas?.frames
  if (!frames?.length) return
  const i = frames.findIndex((f) => f.id === state.selected)
  state.selected = frames[(i + direction + frames.length) % frames.length]!.id
}

/** Zoom around the middle of the canvas area (keyboard zoom), keeping what is there in place. */
function setScale(next: number) {
  const { w, h } = state.viewport
  const v = state.view
  const s = Math.min(4, Math.max(0.02, next))
  v.tx = w / 2 - ((w / 2 - v.tx) * s) / v.s
  v.ty = h / 2 - ((h / 2 - v.ty) * s) / v.s
  v.s = s
}

/** Run a shortcut matched by `matchShortcut`. */
export function runAction(a: Action) {
  switch (a.type) {
    case 'undo': return undo()
    case 'redo': return redo()
    case 'duplicate': return state.selected ? copyFrame(state.selected) : undefined
    case 'copy': return copySelected()
    case 'paste': return pasteFrame()
    case 'rename': return void (state.renaming = state.selected)
    case 'delete': return state.selected ? removeFrame(state.selected) : undefined
    case 'deselect':
      // Esc steps back one level: the open note, then annotate mode, then the selection.
      if (state.note) return closeNote()
      if (state.annotating) return void (state.annotating = false)
      return void (state.selected = null)
    case 'annotate':
      closeNote()
      return void (state.annotating = !state.annotating)
    case 'nudge': return nudgeSelected(a.dx, a.dy)
    case 'next': return cycleSelection(1)
    case 'previous': return cycleSelection(-1)
    case 'zoomFit': return fitFrames()
    case 'zoomSelection': return state.selected ? fitFrames(state.selected) : fitFrames()
    case 'zoom100': return setScale(1)
    case 'zoomIn': return setScale(state.view.s * 1.25)
    case 'zoomOut': return setScale(state.view.s / 1.25)
    case 'toggleUI': return void (state.hideUI = !state.hideUI)
    case 'addFrame': return void (state.picker = state.picker && !state.picker.frameId ? null : { tab: 'component' })
  }
}

/** Zoom and pan so one frame (or all frames) fills the canvas area, measured from what is on screen. */
export function fitFrames(id?: string) {
  const els = [...document.querySelectorAll<HTMLElement>('.frame')].filter((el) => !id || el.dataset.id === id)
  if (!els.length) return
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const el of els) {
    const body = el.querySelector<HTMLElement>('.body')!
    const x = parseFloat(el.style.left)
    const y = parseFloat(el.style.top)
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y - 28)
    x1 = Math.max(x1, x + body.offsetWidth)
    y1 = Math.max(y1, y + body.offsetHeight)
  }
  const pad = 48
  const { w, h } = state.viewport
  const s = Math.min(4, Math.max(0.02, Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0), id ? 2 : 1)))
  state.view.s = s
  state.view.tx = (w - (x1 - x0) * s) / 2 - x0 * s
  state.view.ty = (h - (y1 - y0) * s) / 2 - y0 * s
}

export function resetView() {
  Object.assign(state.view, { tx: 40, ty: 40, s: 1 })
}

export function dismissError() {
  state.error = ''
}
