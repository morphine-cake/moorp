<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { ChevronDown, ChevronRight, Component as ComponentIcon, Database, LayoutDashboard, Monitor, MousePointerClick, Plus, Trash2 } from 'lucide-vue-next'
import { createCanvas, createFolder, deleteFolder, expanded, framesOf, moveFolder, openCanvas, patchFrame, renameCanvas, selectFrameFromList, state, toggleExpanded } from '../store'
import { canGoInto, keyOf, moveKept, movedPath, nameOf, parentOf, pathIn, place, type Item, type Kept, type Where } from '../tree-order'
import { keepOrder, placed, renameInPlace, setKept, shownIn, tree, type Node } from '../tree'
import type { FrameType } from '@moorp/core'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import AddMenu from './AddMenu.vue'
import ConfirmPopover from '@/components/ui/ConfirmPopover.vue'
import ModeMenu from './ModeMenu.vue'
import SidebarBrand from './SidebarBrand.vue'
import { createPrototype, createTable, openPrototype, openTable, ws } from '../workspace'

const OPEN_KEY = 'moorp:folders'
const closed = reactive(new Set<string>(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[]))
const saveClosed = () => localStorage.setItem(OPEN_KEY, JSON.stringify([...closed]))
const toggle = (p: string) => {
  closed.has(p) ? closed.delete(p) : closed.add(p)
  saveClosed()
}

// The list is folders, canvases, and under each expanded canvas its frames (a layer list).
type Row =
  | { kind: 'folder'; key: string; name: string; path: string; depth: number }
  | { kind: 'canvas'; key: string; name: string; path: string; depth: number; count: number; open: boolean }
  | { kind: 'frame'; key: string; name: string; id: string; canvasPath: string; type: FrameType; depth: number }
type FrameRow = Extract<Row, { kind: 'frame' }>

const rows = computed<Row[]>(() => {
  const out: Row[] = []
  const walk = (nodes: Node[], depth: number) => {
    for (const n of nodes) {
      if (!n.canvas) {
        out.push({ kind: 'folder', key: 'f:' + n.path, name: n.name, path: n.path, depth })
        if (!closed.has(n.path)) walk(n.children, depth + 1)
        continue
      }
      const frames = framesOf(n.path)
      const open = expanded.has(n.path) && frames.length > 0
      out.push({ kind: 'canvas', key: 'c:' + n.path, name: n.name, path: n.path, depth, count: frames.length, open })
      if (open) for (const f of frames) out.push({ kind: 'frame', key: `fr:${n.path}:${f.id}`, name: f.name, id: f.id, canvasPath: n.path, type: f.type, depth: depth + 1 })
    }
  }
  walk(tree.value, 0)
  return out
})

const isCurrent = (path: string) => path === state.current
const isSelectedFrame = (r: FrameRow) => r.canvasPath === state.current && r.id === state.selected

// Row look: quiet by default, a solid brand fill with white text when selected (no border or shadow).
const selectedLook = 'bg-[var(--brand-bg)] text-[var(--brand-fg-on)] [&_.fg-ghost]:text-inherit [&_.fg-ghost]:opacity-80'
const quietLook = 'text-[var(--nav-item-fg-default)] hover:bg-[var(--nav-item-bg-hover)] hover:text-[var(--nav-item-fg-hover)]'

// Inline "new canvas" / "new folder" / rename editor (for canvases and for frames).
const editing = ref<{ kind: 'new'; folder: string; what: 'canvas' | 'folder' } | { kind: 'rename'; path: string } | { kind: 'frame'; id: string } | null>(null)
const draft = ref('')
type InputRef = { $el: HTMLInputElement }
const input = ref<InputRef[] | InputRef | null>(null)
// A row being renamed drops the selected look: its field is see-through, and on the brand colour the text was unreadable.
const renaming = (path: string) => editing.value?.kind === 'rename' && editing.value.path === path
const renamingFrame = (id: string) => editing.value?.kind === 'frame' && editing.value.id === id
function focusInput() {
  const el = (Array.isArray(input.value) ? input.value[0] : input.value)?.$el
  el?.focus()
  el?.select()
}

// The data workspace's "new table" editor.
const newTable = ref<string | null>(null)
async function startNewTable() {
  newTable.value = 'table'
  await nextTick()
  focusInput()
}
async function finishNewTable(apply: boolean) {
  const name = newTable.value?.trim()
  newTable.value = null
  if (apply && name) await createTable(name)
}
const newPrototype = ref<string | null>(null)
async function startNewPrototype() {
  newPrototype.value = 'App'
  await nextTick()
  focusInput()
}
async function finishNewPrototype(apply: boolean) {
  const name = newPrototype.value?.trim()
  newPrototype.value = null
  if (apply && name) await createPrototype(name)
}

async function startNew(folder = '', what: 'canvas' | 'folder' = 'canvas') {
  if (folder) closed.delete(folder)
  editing.value = { kind: 'new', folder, what }
  draft.value = what === 'folder' ? 'New Folder' : 'Untitled Canvas'
  await nextTick()
  focusInput()
}

async function startRename(path: string) {
  editing.value = { kind: 'rename', path }
  draft.value = path.split('/').pop()!
  await nextTick()
  focusInput()
}

/** Frames can only be renamed in the open canvas (a click on a frame opens its canvas first). */
async function startFrameRename(r: FrameRow) {
  if (r.canvasPath !== state.current) return
  editing.value = { kind: 'frame', id: r.id }
  draft.value = r.name
  await nextTick()
  focusInput()
}

/** Enter confirms. Escape cancels. Clicking away applies a rename, but never creates a canvas by accident. */
async function finish(apply: boolean, fromBlur = false) {
  const e = editing.value
  editing.value = null
  if (fromBlur && e?.kind === 'new') return
  const name = draft.value.trim()
  if (!apply || !e || !name) return
  if (e.kind === 'new') {
    const full = e.folder ? `${e.folder}/${name}` : name
    const isFolder = e.what === 'folder'
    // At the top of its folder, where its name field was (not if the name is taken: that only shows an error).
    if (!(isFolder ? state.folders : state.canvases).includes(full)) {
      const key = keyOf({ canvas: !isFolder, path: full })
      keepOrder(e.folder, [key, ...shownIn(e.folder).filter((k) => k !== key)])
    }
    if (isFolder) (closed.delete(full), await createFolder(full))
    else await createCanvas(full)
  } else if (e.kind === 'frame') patchFrame(e.id, { name })
  else {
    await renameInPlace(e.path, pathIn(parentOf(e.path), name))
  }
}
/** How many canvases a folder holds: one with canvases asks before it is deleted, an empty one goes at once. */
const canvasesIn = (path: string) => state.canvases.filter((c) => c.startsWith(path + '/')).length

// ---- Drag and drop -------------------------------------------------------------------------------------------------
// A folder or a canvas goes before or after another one, or into a folder (at its top), or to the end of the top level
// when dropped below the last row. Frames are not dragged here.
type Target = { key: string; where: Where } // key '' = the end of the top level
const dragging = ref<Item | null>(null)
const target = ref<Target | null>(null)

/** The folder an item dropped on `t` goes into. */
const folderFor = (t: Target) => (t.key === '' ? '' : t.where === 'into' ? t.key.slice(2) : parentOf(t.key.slice(2)))

function onDragStart(row: Row, e: DragEvent) {
  if (row.kind === 'frame' || editing.value) return e.preventDefault()
  dragging.value = { canvas: row.kind === 'canvas', path: row.path }
  e.dataTransfer?.setData('text/plain', row.path)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function endDrag() {
  dragging.value = null
  target.value = null
}

function onDragOver(row: Row, e: DragEvent) {
  const d = dragging.value
  if (!d || row.kind === 'frame') return
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const y = (e.clientY - box.top) / box.height
  // A folder: its top quarter is before it, its bottom quarter after it (when closed or empty, or that is its first
  // item's place), the middle is into it. A canvas: its top half is before it, its bottom half after it.
  let where: Where
  if (row.kind === 'folder') where = y < 0.25 ? 'before' : y > 0.75 && (closed.has(row.path) || !shownIn(row.path).length) ? 'after' : 'into'
  else where = y < 0.5 ? 'before' : 'after'
  const t = { key: row.key, where }
  if (row.key === keyOf(d) || !canGoInto(d, folderFor(t))) return void (target.value = null)
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  target.value = t
}

/** Below the last row: the end of the top level. In the gaps between rows the target stays as it was. */
function onTreeOver(e: DragEvent) {
  if (!dragging.value || e.target !== e.currentTarget) return
  const items = (e.currentTarget as HTMLElement).querySelectorAll('[role=treeitem]')
  const last = items[items.length - 1]?.getBoundingClientRect()
  if (!last || e.clientY > last.bottom) target.value = { key: '', where: 'after' }
  if (target.value) e.preventDefault()
}
function onTreeLeave(e: DragEvent) {
  if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as HTMLElement | null)) target.value = null
}

async function onDrop(e: DragEvent) {
  e.preventDefault()
  const d = dragging.value
  const t = target.value
  endDrag()
  if (!d || !t) return
  const folder = folderFor(t)
  const from = d.path
  const to = pathIn(folder, from)
  if (to !== from && (d.canvas ? state.canvases : state.folders).includes(to)) {
    state.error = `${folder ? `“${folder}”` : 'The top level'} already has a ${d.canvas ? 'canvas' : 'folder'} named “${nameOf(from)}”.`
    return
  }
  const keptBefore = JSON.stringify(placed)
  const closedBefore = [...closed]
  const oldKey = keyOf(d)
  const key = keyOf({ canvas: d.canvas, path: to })
  if (to !== from) {
    // A folder takes its own order, and its folders', along; its open or closed state too.
    if (!d.canvas) {
      setKept(moveKept(placed, from, to))
      for (const p of [...closed]) if (movedPath(p, from, to) !== p) (closed.delete(p), closed.add(movedPath(p, from, to)))
    }
    keepOrder(parentOf(from), shownIn(parentOf(from)).filter((k) => k !== oldKey))
  }
  const list = shownIn(folder).filter((k) => k !== oldKey && k !== key)
  keepOrder(folder, t.key === '' ? [...list, key] : place(list, key, t.where === 'into' ? null : t.key, t.where))
  if (t.where === 'into') closed.delete(folder)
  saveClosed()
  if (to === from) return
  const ok = d.canvas ? await renameCanvas(from, to) : await moveFolder(from, to)
  if (ok) return
  // Not moved (the error is shown): the order and the open folders are as they were.
  setKept(JSON.parse(keptBefore) as Kept)
  closed.clear()
  for (const p of closedBefore) closed.add(p)
  saveClosed()
}
const lineAt = (row: Row) => target.value?.key === row.key && target.value.where !== 'into'
const dropInto = (row: Row) => target.value?.key === row.key && target.value.where === 'into'
</script>

<template>
  <aside class="sidebar bg-base flex min-w-0 flex-col overflow-hidden border-r">
    <header class="flex flex-col gap-5 border-b px-3 pt-[18px] pb-3">
      <SidebarBrand />
      <div class="flex items-center justify-between gap-2">
        <ModeMenu />
        <AddMenu v-if="ws.mode === 'design'" label="New canvas or folder" @canvas="startNew('', 'canvas')" @folder="startNew('', 'folder')" />
        <Tooltip v-else-if="ws.mode === 'prototype'" text="New prototype">
          <Button size="icon-sm" aria-label="New prototype" @click="startNewPrototype()"><Plus /></Button>
        </Tooltip>
        <Tooltip v-else-if="ws.mode === 'data'" text="New table">
          <Button size="icon-sm" aria-label="New table" @click="startNewTable()"><Plus /></Button>
        </Tooltip>
      </div>
    </header>

    <!-- Prototype workspace: the prototypes in .visual-canvas/prototypes. -->
    <ul v-if="ws.mode === 'prototype'" class="flex-1 space-y-0.5 overflow-auto p-2" role="listbox" aria-label="Prototypes">
      <li v-if="newPrototype !== null" class="px-1">
        <Input ref="input" v-model="newPrototype" size="sm" aria-label="New prototype name" @keydown.enter="finishNewPrototype(true)" @keydown.esc="finishNewPrototype(false)" @blur="finishNewPrototype(false)" />
      </li>
      <li
        v-for="name in ws.prototypes"
        :key="name"
        class="flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2 transition-colors select-none"
        :class="ws.prototype === name ? selectedLook : quietLook"
        role="option"
        :aria-selected="ws.prototype === name"
        @click="openPrototype(name)"
      >
        <MousePointerClick class="size-3.5 shrink-0" />
        <span class="type-body-s min-w-0 truncate">{{ name }}</span>
      </li>
      <li v-if="!ws.prototypes.length && newPrototype === null" class="type-body-s fg-ghost px-2 py-1">No prototypes yet. Design your screens, then ask Claude Code or Codex to “make a prototype”, or add one with +.</li>
    </ul>

    <!-- Data workspace: the mock data tables. -->
    <ul v-else-if="ws.mode === 'data'" class="flex-1 space-y-0.5 overflow-auto p-2" role="listbox" aria-label="Tables">
      <li v-if="newTable !== null" class="px-1">
        <Input ref="input" v-model="newTable" size="sm" aria-label="New table name" @keydown.enter="finishNewTable(true)" @keydown.esc="finishNewTable(false)" @blur="finishNewTable(false)" />
      </li>
      <li
        v-for="t in ws.tables"
        :key="t.name"
        class="flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2 transition-colors select-none"
        :class="ws.table === t.name ? selectedLook : quietLook"
        role="option"
        :aria-selected="ws.table === t.name"
        @click="openTable(t.name)"
      >
        <Database class="size-3.5 shrink-0" />
        <span class="type-body-s min-w-0 truncate">{{ t.name }}</span>
        <span class="type-body-xs fg-ghost ml-auto shrink-0 tabular-nums">{{ t.rows }}</span>
      </li>
      <li v-if="!ws.tables.length && newTable === null" class="type-body-s fg-ghost px-2 py-1">No tables yet. Add one with +, or put a JSON array in .visual-canvas/data/.</li>
    </ul>

    <ul v-else class="flex-1 space-y-0.5 overflow-auto p-2" role="tree" @dragover="onTreeOver" @dragleave="onTreeLeave" @drop="onDrop">
      <li v-if="editing?.kind === 'new' && !editing.folder" class="px-1">
        <Input ref="input" v-model="draft" size="sm" @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
      </li>

      <template v-for="row in rows" :key="row.key">
        <!-- Folder -->
        <li
          v-if="row.kind === 'folder'"
          class="group relative flex h-7 cursor-pointer items-center gap-1.5 rounded-lg pr-1 transition-colors select-none"
          :class="[quietLook, dropInto(row) && 'bg-[var(--nav-item-bg-hover)] ring-1 ring-[var(--brand-bg)] ring-inset']"
          :style="{ paddingLeft: 6 + row.depth * 14 + 'px' }"
          role="treeitem"
          draggable="true"
          @click="toggle(row.path)"
          @dragstart="onDragStart(row, $event)"
          @dragend="endDrag"
          @dragover="onDragOver(row, $event)"
          @drop.stop="onDrop"
        >
          <component :is="closed.has(row.path) ? ChevronRight : ChevronDown" class="fg-ghost size-3.5 shrink-0" />
          <span class="type-body-s-semibold truncate">{{ row.name }}</span>
          <!-- The tooltip wraps a <span>, not the button: the popover needs the button as its own anchor (see AddMenu). -->
          <Tooltip text="Delete folder">
            <span class="ml-auto inline-flex">
              <ConfirmPopover
                title="Delete this folder?"
                :message="`${row.path} and the ${canvasesIn(row.path) === 1 ? 'canvas' : `${canvasesIn(row.path)} canvases`} in it go. Your source files are not touched.`"
                :skip="!canvasesIn(row.path)"
                @confirm="deleteFolder(row.path)"
              >
                <Button
                  variant="ghost"
                  size="icon-xs"
                  class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                  aria-label="Delete folder"
                  @click.stop
                ><Trash2 /></Button>
              </ConfirmPopover>
            </span>
          </Tooltip>
          <AddMenu
            label="Add to this folder"
            variant="ghost"
            size="icon-xs"
            align="start"
            wrapper-class="-ml-1.5"
            button-class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
            @canvas="startNew(row.path, 'canvas')"
            @folder="startNew(row.path, 'folder')"
          />
          <span v-if="lineAt(row)" class="pointer-events-none absolute right-1 h-0.5 rounded-full bg-[var(--brand-bg)]" :class="target?.where === 'before' ? '-top-0.5' : '-bottom-0.5'" :style="{ left: 6 + row.depth * 14 + 'px' }" />
        </li>

        <!-- Canvas -->
        <li
          v-else-if="row.kind === 'canvas'"
          class="group relative flex h-7 cursor-pointer items-center gap-1.5 rounded-lg pr-2 transition-colors select-none"
          :class="isCurrent(row.path) && !renaming(row.path) ? selectedLook : quietLook"
          :style="{ paddingLeft: 6 + row.depth * 14 + 'px' }"
          role="treeitem"
          :aria-selected="isCurrent(row.path)"
          :aria-expanded="row.count ? row.open : undefined"
          :draggable="!(editing?.kind === 'rename' && editing.path === row.path)"
          @click="openCanvas(row.path)"
          @dblclick.stop="startRename(row.path)"
          @dragstart="onDragStart(row, $event)"
          @dragend="endDrag"
          @dragover="onDragOver(row, $event)"
          @drop.stop="onDrop"
        >
          <template v-if="editing?.kind === 'rename' && editing.path === row.path">
            <Input ref="input" v-model="draft" size="sm" class="h-6" @click.stop @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
          </template>
          <template v-else>
            <!-- A small arrow shows or hides this canvas's frames; canvases without frames keep the space. -->
            <button
              v-if="row.count"
              type="button"
              class="fg-ghost hover:fg-base grid size-3.5 shrink-0 place-items-center rounded-sm"
              :aria-label="row.open ? 'Hide frames' : 'Show frames'"
              @click.stop="toggleExpanded(row.path)"
              @dblclick.stop
            >
              <component :is="row.open ? ChevronDown : ChevronRight" class="size-3.5" />
            </button>
            <span v-else class="size-3.5 shrink-0" />
            <LayoutDashboard class="size-3.5 shrink-0" />
            <span class="type-body-s truncate" :class="isCurrent(row.path) && 'font-medium'">{{ row.name }}</span>
            <span v-if="row.count" class="type-body-xs fg-ghost ml-auto shrink-0 tabular-nums">{{ row.count }}</span>
          </template>
          <span v-if="lineAt(row)" class="pointer-events-none absolute right-1 h-0.5 rounded-full bg-[var(--brand-bg)]" :class="target?.where === 'before' ? '-top-0.5' : '-bottom-0.5'" :style="{ left: 6 + row.depth * 14 + 'px' }" />
        </li>

        <!-- A frame inside a canvas -->
        <li
          v-else
          class="group flex h-7 cursor-pointer items-center gap-1.5 rounded-lg pr-2 transition-colors select-none"
          :class="isSelectedFrame(row) && !renamingFrame(row.id) ? selectedLook : quietLook"
          :style="{ paddingLeft: 6 + row.depth * 14 + 6 + 'px' }"
          role="treeitem"
          :aria-selected="isSelectedFrame(row)"
          @click="selectFrameFromList(row.canvasPath, row.id)"
          @dblclick.stop="startFrameRename(row)"
        >
          <template v-if="editing?.kind === 'frame' && editing.id === row.id && row.canvasPath === state.current">
            <Input ref="input" v-model="draft" size="sm" class="h-6" @click.stop @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
          </template>
          <template v-else>
            <Monitor v-if="row.type === 'page'" class="fg-ghost size-3.5 shrink-0" />
            <ComponentIcon v-else class="fg-ghost size-3.5 shrink-0" />
            <span class="type-body-s truncate" :class="isSelectedFrame(row) && 'font-medium'" :title="row.id">{{ row.name }}</span>
          </template>
        </li>

        <li
          v-if="row.kind === 'folder' && editing?.kind === 'new' && editing.folder === row.path"
          :style="{ paddingLeft: 6 + (row.depth + 1) * 14 + 'px' }"
          class="pr-1"
        >
          <Input ref="input" v-model="draft" size="sm" @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
        </li>
      </template>
      <li v-if="target?.key === ''" class="mx-1.5 h-0.5 rounded-full bg-[var(--brand-bg)]" aria-hidden="true" />
      <li v-if="!rows.length && !editing" class="type-body-s fg-ghost px-2 py-1">No canvases yet.</li>
    </ul>

  </aside>
</template>
