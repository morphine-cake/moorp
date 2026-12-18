<script lang="ts">
import { reactive } from 'vue'
// Folders opened or closed in the picker, kept while the shell is open (not saved).
const toggledGroups = reactive(new Set<string>())
</script>

<script setup lang="ts">
// The frame picker. From + or F it adds a frame that draws a .vue file of the project, or an empty frame.
// The tab is the frame's type: a component frame fits its content, a page frame is a screen size.
// Beside a frame's File field it sets the file that frame shows (and its type).
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ChevronRight, Component as ComponentIcon, Folder, LayoutDashboard, Monitor, Search, SquareDashed } from 'lucide-vue-next'
import { api } from '../api'
import { addFrame, bindSource, frameNameFor, setFrameType, state } from '../store'
import { groupSources, ON_CANVAS, searchSources, type Row } from '../source-groups'

type Tab = 'component' | 'page'
type Item = Row | { kind: 'empty' }

const adding = !state.picker?.frameId
const tab = ref<Tab>(state.picker?.tab ?? 'component')
const query = ref('')
const sources = ref<string[] | null>(null)
const failed = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
onMounted(async () => {
  await nextTick()
  input.value?.focus()
  try {
    sources.value = await api.sources()
  } catch (e) {
    failed.value = e instanceof Error ? e.message : String(e)
    sources.value = []
  }
})

watch(query, () => (active.value = 0))

function setTab(t: Tab) {
  tab.value = t
  active.value = 0
  input.value?.focus()
}

/** Grouped by folder when nothing is typed; ranked matches when searching. */
const components = computed<Item[]>(() => {
  const files = sources.value ?? []
  const q = query.value.trim()
  if (q) return searchSources(files, q)
  const used = (state.canvas?.frames ?? []).map((f) => f.source?.file).filter((f): f is string => !!f)
  return groupSources(files, used, toggledGroups)
})

function toggleGroup(key: string, open?: boolean) {
  const row = items.value.find((r) => r.kind === 'group' && r.key === key)
  if (!row || row.kind !== 'group' || open === row.open) return
  if (toggledGroups.has(key)) toggledGroups.delete(key)
  else toggledGroups.add(key)
}

const items = computed<Item[]>(() => (adding && !query.value.trim() ? [{ kind: 'empty' as const }, ...components.value] : components.value))

/** The frame type the tab stands for. */
const frameType = computed(() => (tab.value === 'page' ? 'page' : 'design'))
const typeName = computed(() => (tab.value === 'page' ? 'page' : 'component'))

const hint = computed(() => {
  const item = items.value[active.value]
  if (!item) return ''
  if (item.kind === 'empty') return `Adds an empty ${typeName.value} frame. Choose its .vue file later in the panel.`
  if (item.kind === 'group') return item.open ? `${item.count} files. ← closes the folder.` : `${item.count} files. → or Enter opens the folder.`
  if (adding) return `Adds a ${typeName.value} frame named “${frameNameFor(item.file)}”.`
  return `Shows this file as a ${typeName.value}. The frame is named “${frameNameFor(item.file)}” if you have not renamed it.`
})

watch(active, async (i) => {
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.scrollIntoView({ block: 'nearest' })
})

function choose(item: Item) {
  if (item.kind === 'group') return toggleGroup(item.key)
  const picker = state.picker
  state.picker = null
  const id = picker?.frameId
  if (item.kind === 'empty') return addFrame(frameType.value)
  if (!id) return addFrame(frameType.value, { source: { file: item.file } })
  bindSource(id, item.file)
  setFrameType(id, frameType.value)
}

function onKey(e: KeyboardEvent) {
  const n = items.value.length
  if (e.key === 'Escape') {
    e.preventDefault()
    state.picker = null
  } else if (e.key === 'Tab') {
    e.preventDefault()
    setTab(tab.value === 'component' ? 'page' : 'component')
  } else if (e.key === 'ArrowDown' && n) {
    e.preventDefault()
    active.value = (active.value + 1) % n
  } else if (e.key === 'ArrowUp' && n) {
    e.preventDefault()
    active.value = (active.value - 1 + n) % n
  } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !query.value && n) {
    // Open or close the highlighted folder; from a file, ← goes up to its folder.
    const item = items.value[active.value]!
    const opening = e.key === 'ArrowRight'
    if (item.kind === 'group') {
      e.preventDefault()
      toggleGroup(item.key, opening)
    } else if (!opening && item.kind === 'component' && item.indent) {
      e.preventDefault()
      for (let i = active.value; i >= 0; i--) if (items.value[i]!.kind === 'group') return void (active.value = i)
    }
  } else if (e.key === 'Enter' && n) {
    e.preventDefault()
    choose(items.value[active.value]!)
  }
}

// A press outside closes it.
const root = ref<HTMLElement | null>(null)
function outside(e: PointerEvent) {
  if (!root.value?.contains(e.target as Node) && !(e.target as HTMLElement)?.closest?.('[data-picker-toggle]')) state.picker = null
}
onMounted(() => window.addEventListener('pointerdown', outside, true))
onUnmounted(() => window.removeEventListener('pointerdown', outside, true))

const rowClass = (i: number) => [
  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left',
  i === active.value ? 'bg-black/[0.06] dark:bg-white/10' : 'hover:bg-black/[0.04] dark:hover:bg-white/5',
]
const tabClass = (t: Tab) => [
  'flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium',
  tab.value === t ? 'bg-white text-fg shadow-sm dark:bg-white/15' : 'fg-ghost hover:text-fg',
]
</script>

<template>
  <div
    ref="root"
    class="bg-menu shadow-elevation-menu absolute bottom-16 left-1/2 z-20 flex h-[min(480px,70%)] w-[360px] -translate-x-1/2 flex-col overflow-hidden rounded-xl"
    role="dialog"
    :aria-label="adding ? 'Add a frame' : 'Choose what this frame shows'"
    @wheel.stop
    @pointerdown.stop
  >
    <div class="flex gap-1 p-1.5 pb-0" role="tablist" aria-label="Frame type">
      <div class="flex flex-1 gap-1 rounded-lg bg-black/[0.05] p-0.5 dark:bg-white/5">
        <button type="button" role="tab" :aria-selected="tab === 'component'" :class="tabClass('component')" @click="setTab('component')">
          <ComponentIcon class="size-3.5" />Component
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'page'" :class="tabClass('page')" @click="setTab('page')">
          <Monitor class="size-3.5" />Page
        </button>
      </div>
    </div>

    <label class="flex items-center gap-2 border-b px-3 py-2">
      <Search class="fg-ghost size-4 shrink-0" />
      <input
        ref="input"
        v-model="query"
        class="type-body-m min-w-0 flex-1 bg-transparent outline-none placeholder:text-field-fg-placeholder"
        :placeholder="'Search .vue files'"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="frame-picker-list"
        :aria-activedescendant="items.length ? `frame-picker-${active}` : undefined"
        spellcheck="false"
        @keydown="onKey"
      />
    </label>

    <div id="frame-picker-list" ref="list" class="flex flex-col overflow-y-auto p-1.5" role="listbox">
      <p v-if="sources === null" class="type-body-s fg-ghost px-2 py-3">Looking for .vue files…</p>
      <template v-else>
        <button
          v-for="(item, i) in items"
          :id="`frame-picker-${i}`"
          :key="item.kind === 'component' ? (item.showDir && item.indent ? 'canvas:' : '') + item.file : item.kind === 'group' ? 'group:' + item.key : 'empty'"
          :aria-expanded="item.kind === 'group' ? item.open : undefined"
          type="button"
          role="option"
          :aria-selected="i === active"
          :data-index="i"
          :class="rowClass(i)"
          @pointermove="active = i"
          @click="choose(item)"
        >
          <template v-if="item.kind === 'group'">
            <ChevronRight class="fg-ghost size-3.5 shrink-0 transition-transform" :class="item.open ? 'rotate-90' : ''" />
            <component :is="item.key === ON_CANVAS ? LayoutDashboard : Folder" class="fg-ghost size-4 shrink-0" />
            <span class="min-w-0 flex-1 truncate text-xs font-medium" :title="item.label">{{ item.label }}</span>
            <span class="fg-ghost text-[11px] tabular-nums">{{ item.count }}</span>
          </template>
          <template v-else-if="item.kind === 'component'">
            <ComponentIcon class="fg-ghost size-4 shrink-0" :class="item.indent ? 'ml-[22px]' : ''" />
            <span class="min-w-0 shrink-0 truncate text-xs font-medium">{{ item.name }}</span>
            <span v-if="item.showDir" class="fg-ghost min-w-0 flex-1 truncate text-right text-[11px]" :title="item.file">{{ item.dir }}</span>
          </template>
          <template v-else-if="item.kind === 'empty'">
            <SquareDashed class="fg-ghost size-4 shrink-0" />
            <span class="min-w-0 flex-1 truncate text-xs font-medium">Empty frame</span>
            <span class="fg-ghost text-[11px]">choose later</span>
          </template>
        </button>
        <p v-if="!components.length" class="type-body-s fg-ghost px-2 py-1.5">
          {{ failed ? `Could not list .vue files: ${failed}` : query ? 'No file matches.' : 'No .vue files in this project.' }}
        </p>
      </template>
    </div>

    <p class="fg-ghost border-t px-3 py-1.5 text-[11px]">
      {{ hint }} Tab switches type. Enter to {{ adding ? 'add' : 'choose' }}, Esc to close.
    </p>
  </div>
</template>
