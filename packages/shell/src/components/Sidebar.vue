<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { AppWindow, ChevronDown, ChevronRight, Frame, LayoutGrid, Monitor, Plus, Table2 } from 'lucide-vue-next'
import { createCanvas, expanded, framesOf, openCanvas, patchFrame, renameCanvas, selectFrameFromList, state, toggleExpanded } from '../store'
import type { FrameType } from '@moorp/core'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import ThemeToggle from '@/components/ui/ThemeToggle.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import ModeMenu from './ModeMenu.vue'
import { createPrototype, createTable, openPrototype, openTable, ws } from '../workspace'

type Node = { name: string; path: string; canvas: boolean; children: Node[] }

const OPEN_KEY = 'moorp:folders'
const closed = reactive(new Set<string>(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[]))
const toggle = (p: string) => {
  closed.has(p) ? closed.delete(p) : closed.add(p)
  localStorage.setItem(OPEN_KEY, JSON.stringify([...closed]))
}

const tree = computed<Node[]>(() => {
  const root: Node = { name: '', path: '', canvas: false, children: [] }
  for (const full of state.canvases) {
    let node = root
    const parts = full.split('/')
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/')
      const leaf = i === parts.length - 1
      let child = node.children.find((c) => c.name === part && c.canvas === leaf)
      if (!child) node.children.push((child = { name: part, path, canvas: leaf, children: [] }))
      node = child
    })
  }
  const order = (n: Node) => {
    n.children.sort((a, b) => Number(a.canvas) - Number(b.canvas) || a.name.localeCompare(b.name))
    n.children.forEach(order)
  }
  order(root)
  return root.children
})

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

// Inline "new canvas" / rename editor (for canvases and for frames).
const editing = ref<{ kind: 'new'; folder: string } | { kind: 'rename'; path: string } | { kind: 'frame'; id: string } | null>(null)
const draft = ref('')
type InputRef = { $el: HTMLInputElement }
const input = ref<InputRef[] | InputRef | null>(null)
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

async function startNew(folder = '') {
  if (folder) closed.delete(folder)
  editing.value = { kind: 'new', folder }
  draft.value = 'Untitled Canvas'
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
  if (e.kind === 'new') await createCanvas(e.folder ? `${e.folder}/${name}` : name)
  else if (e.kind === 'frame') patchFrame(e.id, { name })
  else {
    const folder = e.path.includes('/') ? e.path.slice(0, e.path.lastIndexOf('/') + 1) : ''
    await renameCanvas(e.path, folder + name)
  }
}
</script>

<template>
  <aside class="sidebar bg-base flex min-w-0 flex-col overflow-hidden border-r">
    <header class="flex items-center justify-between gap-2 border-b p-3">
      <ModeMenu />
      <Tooltip v-if="ws.mode === 'design'" text="New canvas">
        <Button size="icon-sm" aria-label="New canvas" @click="startNew()"><Plus /></Button>
      </Tooltip>
      <Tooltip v-else-if="ws.mode === 'prototype'" text="New prototype">
        <Button size="icon-sm" aria-label="New prototype" @click="startNewPrototype()"><Plus /></Button>
      </Tooltip>
      <Tooltip v-else-if="ws.mode === 'data'" text="New table">
        <Button size="icon-sm" aria-label="New table" @click="startNewTable()"><Plus /></Button>
      </Tooltip>
    </header>

    <!-- Prototype workspace: the prototypes in .visual-canvas/prototypes. -->
    <ul v-if="ws.mode === 'prototype'" class="flex-1 space-y-0.5 overflow-auto p-2" role="listbox" aria-label="Prototypes">
      <li v-if="newPrototype !== null" class="px-1">
        <Input ref="input" v-model="newPrototype" class="h-7" aria-label="New prototype name" @keydown.enter="finishNewPrototype(true)" @keydown.esc="finishNewPrototype(false)" @blur="finishNewPrototype(false)" />
      </li>
      <li
        v-for="name in ws.prototypes"
        :key="name"
        class="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 transition-colors select-none"
        :class="ws.prototype === name ? selectedLook : quietLook"
        role="option"
        :aria-selected="ws.prototype === name"
        @click="openPrototype(name)"
      >
        <AppWindow class="size-4 shrink-0" />
        <span class="type-body-m min-w-0 truncate">{{ name }}</span>
      </li>
      <li v-if="!ws.prototypes.length && newPrototype === null" class="type-body-s fg-ghost px-2 py-1">No prototypes yet. Design your screens, then ask Claude Code or Codex to “make a prototype”, or add one with +.</li>
    </ul>

    <!-- Data workspace: the mock data tables. -->
    <ul v-else-if="ws.mode === 'data'" class="flex-1 space-y-0.5 overflow-auto p-2" role="listbox" aria-label="Tables">
      <li v-if="newTable !== null" class="px-1">
        <Input ref="input" v-model="newTable" class="h-7" aria-label="New table name" @keydown.enter="finishNewTable(true)" @keydown.esc="finishNewTable(false)" @blur="finishNewTable(false)" />
      </li>
      <li
        v-for="t in ws.tables"
        :key="t.name"
        class="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 transition-colors select-none"
        :class="ws.table === t.name ? selectedLook : quietLook"
        role="option"
        :aria-selected="ws.table === t.name"
        @click="openTable(t.name)"
      >
        <Table2 class="size-4 shrink-0" />
        <span class="type-body-m min-w-0 truncate">{{ t.name }}</span>
        <span class="type-body-xs fg-ghost ml-auto shrink-0 tabular-nums">{{ t.rows }}</span>
      </li>
      <li v-if="!ws.tables.length && newTable === null" class="type-body-s fg-ghost px-2 py-1">No tables yet. Add one with +, or put a JSON array in .visual-canvas/data/.</li>
    </ul>

    <ul v-else class="flex-1 space-y-0.5 overflow-auto p-2" role="tree">
      <li v-if="editing?.kind === 'new' && !editing.folder" class="px-1">
        <Input ref="input" v-model="draft" class="h-7" @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
      </li>

      <template v-for="row in rows" :key="row.key">
        <!-- Folder -->
        <li
          v-if="row.kind === 'folder'"
          class="group flex h-8 cursor-pointer items-center gap-1.5 rounded-lg pr-1 transition-colors select-none"
          :class="quietLook"
          :style="{ paddingLeft: 6 + row.depth * 14 + 'px' }"
          role="treeitem"
          @click="toggle(row.path)"
        >
          <component :is="closed.has(row.path) ? ChevronRight : ChevronDown" class="fg-ghost size-4 shrink-0" />
          <span class="type-body-m-semibold truncate">{{ row.name }}</span>
          <Tooltip text="New canvas in this folder">
            <Button
              variant="ghost"
              size="icon-xs"
              class="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              aria-label="New canvas in this folder"
              @click.stop="startNew(row.path)"
            ><Plus /></Button>
          </Tooltip>
        </li>

        <!-- Canvas -->
        <li
          v-else-if="row.kind === 'canvas'"
          class="group flex h-8 cursor-pointer items-center gap-1.5 rounded-lg pr-2 transition-colors select-none"
          :class="isCurrent(row.path) ? selectedLook : quietLook"
          :style="{ paddingLeft: 6 + row.depth * 14 + 'px' }"
          role="treeitem"
          :aria-selected="isCurrent(row.path)"
          :aria-expanded="row.count ? row.open : undefined"
          @click="openCanvas(row.path)"
          @dblclick.stop="startRename(row.path)"
        >
          <template v-if="editing?.kind === 'rename' && editing.path === row.path">
            <Input ref="input" v-model="draft" class="h-7" @click.stop @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
          </template>
          <template v-else>
            <!-- A small arrow shows or hides this canvas's frames; canvases without frames keep the space. -->
            <button
              v-if="row.count"
              type="button"
              class="fg-ghost hover:fg-base grid size-4 shrink-0 place-items-center rounded-sm"
              :aria-label="row.open ? 'Hide frames' : 'Show frames'"
              @click.stop="toggleExpanded(row.path)"
              @dblclick.stop
            >
              <component :is="row.open ? ChevronDown : ChevronRight" class="size-4" />
            </button>
            <span v-else class="size-4 shrink-0" />
            <LayoutGrid class="size-4 shrink-0" />
            <span class="type-body-m truncate" :class="isCurrent(row.path) && 'font-medium'">{{ row.name }}</span>
            <span v-if="row.count" class="type-body-xs fg-ghost ml-auto shrink-0 tabular-nums">{{ row.count }}</span>
          </template>
        </li>

        <!-- A frame inside a canvas -->
        <li
          v-else
          class="group flex h-7 cursor-pointer items-center gap-1.5 rounded-lg pr-2 transition-colors select-none"
          :class="isSelectedFrame(row) ? selectedLook : quietLook"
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
            <Frame v-else class="fg-ghost size-3.5 shrink-0" />
            <span class="type-body-s truncate" :class="isSelectedFrame(row) && 'font-medium'" :title="row.id">{{ row.name }}</span>
          </template>
        </li>

        <li
          v-if="row.kind === 'folder' && editing?.kind === 'new' && editing.folder === row.path"
          :style="{ paddingLeft: 6 + (row.depth + 1) * 14 + 'px' }"
          class="pr-1"
        >
          <Input ref="input" v-model="draft" class="h-7" @keydown.enter="finish(true)" @keydown.esc="finish(false)" @blur="finish(true, true)" />
        </li>
      </template>
      <li v-if="!rows.length && !editing" class="type-body-s fg-ghost px-2 py-1">No canvases yet.</li>
    </ul>

    <footer class="flex items-center justify-between gap-2 border-t p-2 pl-3">
      <span class="type-body-xs fg-ghost truncate" :title="state.info?.root">{{ ws.mode === 'design' ? 'Double-click a canvas or frame to rename it.' : state.info?.root }}</span>
      <ThemeToggle />
    </footer>
  </aside>
</template>
