<script lang="ts">
import { reactive } from 'vue'
// Folders opened or closed in the picker, kept while the shell is open (not saved).
const toggledGroups = reactive(new Set<string>())
</script>

<script setup lang="ts">
// The frame picker. From + or F it adds a frame: a component of the project, a page of the app, or an empty frame.
// Beside a frame's File / URL field it sets what that frame shows (and its type).
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ChevronRight, Component as ComponentIcon, Folder, Globe, LayoutGrid, Search, SquareDashed } from 'lucide-vue-next'
import { api } from '../api'
import { addFrame, bindPage, bindSource, frameNameFor, state } from '../store'
import { groupSources, ON_CANVAS, searchSources, type Row } from '../source-groups'
import { readRouterPages, type RouterPage } from '../router-pages'

type Tab = 'component' | 'page'
type Item =
  | Row
  | { kind: 'page'; url: string; label: string; note?: string; needsParam?: boolean }
  | { kind: 'empty'; type: 'design' | 'page' }

const adding = !state.picker?.frameId
const tab = ref<Tab>(state.picker?.tab ?? 'component')
const query = ref('')
const sources = ref<string[] | null>(null)
const failed = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)
const list = ref<HTMLElement | null>(null)
/** Screens of the project's prototypes: Moorp serves them, so they work even when the app has no page of its own. */
const routes = ref<{ prototype: string; path: string; url: string }[]>([])
/** Whether the app answers at "/" (a library or prototype-only project may not). */
const hasHome = ref<boolean | null>(null)
/** The app's own pages, from its router; null while reading. */
const appPages = ref<RouterPage[] | null>(null)

onMounted(async () => {
  await nextTick()
  input.value?.focus()
  void loadPages()
  try {
    sources.value = await api.sources()
  } catch (e) {
    failed.value = e instanceof Error ? e.message : String(e)
    sources.value = []
  }
  appPages.value = await readRouterPages(sources.value).catch(() => [])
})

async function loadPages() {
  fetch('/', { method: 'HEAD' }).then((r) => (hasHome.value = r.ok), () => (hasHome.value = false))
  try {
    const names = await api.prototypes()
    const all = await Promise.all(names.map(async (name) => ({ name, proto: (await api.prototype(name)).prototype })))
    routes.value = all.flatMap(({ name, proto }) =>
      (proto?.routes ?? []).map((r) => ({ prototype: name, path: r.path, url: `/__moorp/preview.html?prototype=${encodeURIComponent(name)}#${r.path}` })),
    )
  } catch {
    routes.value = []
  }
}

/** A page frame's URL, shown short: a prototype screen as "Ledger /invoices". */
function describeUrl(url: string): { label: string; note?: string } {
  const m = /^\/__moorp\/preview\.html\?prototype=([^#&]+)#(.*)$/.exec(url)
  if (m) return { label: m[2] || '/', note: decodeURIComponent(m[1]!) }
  return { label: url }
}

const looksLikeUrl = (q: string) => /^(\/|https?:)/i.test(q.trim())
// Typing a URL on the Component tab means a page.
watch(query, (q) => {
  if (tab.value === 'component' && looksLikeUrl(q)) tab.value = 'page'
  active.value = 0
})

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

/** What is typed, the app's home, prototype screens, and URLs already used on this canvas. */
const pages = computed<Item[]>(() => {
  const q = query.value.trim()
  const out: Item[] = []
  const seen = new Set<string>()
  const add = (item: Extract<Item, { kind: 'page' }>) => {
    if (seen.has(item.url)) return
    seen.add(item.url)
    out.push(item)
  }
  const typed = q ? (q.startsWith('/') || /^https?:/i.test(q) ? q : '/' + q) : ''
  if (typed && !typed.includes('/:')) add({ kind: 'page', url: typed, label: typed, note: 'open this URL' })
  const fromRouter = (appPages.value ?? []).map((p) => ({
    kind: 'page' as const,
    url: p.url,
    label: p.path,
    note: p.file ? p.file.split('/').pop()! : 'your app',
    needsParam: p.needsParam,
  }))
  const all: Extract<Item, { kind: 'page' }>[] = [
    // The router lists the home page itself; without one, offer "/" as is.
    // The router lists the home page itself; without one, offer "/" if something answers there.
    ...(fromRouter.length ? fromRouter : hasHome.value === false ? [] : [{ kind: 'page' as const, url: '/', label: 'Home page', note: '/' }]),
    ...routes.value.map((r) => ({ kind: 'page' as const, url: r.url, label: r.path, note: r.prototype, needsParam: r.path.includes('/:') })),
    ...(state.canvas?.frames ?? []).filter((f) => f.type === 'page' && f.url).map((f) => ({ kind: 'page' as const, url: f.url!, ...describeUrl(f.url!) })),
  ]
  const ql = q.toLowerCase()
  for (const item of all) if (!q || item.url.toLowerCase().includes(ql) || item.label.toLowerCase().includes(ql) || item.note?.toLowerCase().includes(ql)) add(item)
  return out
})

const items = computed<Item[]>(() => {
  const list = tab.value === 'page' ? pages.value : components.value
  // Adding: an empty component frame comes first (no search yet); pages always have a URL, so no empty page.
  return adding && !query.value.trim() ? [{ kind: 'empty', type: tab.value === 'page' ? 'page' : 'design' }, ...list] : list
})

const hint = computed(() => {
  const item = items.value[active.value]
  if (!item) return ''
  if (item.kind === 'empty') return item.type === 'page' ? 'Adds an empty page frame. Choose its page later in the panel.' : 'Adds an empty component frame. Choose its file later in the panel.'
  if (item.kind === 'group') return item.open ? `${item.count} components. ← closes the folder.` : `${item.count} components. → or Enter opens the folder.`
  if (item.kind === 'page' && item.needsParam) return `Fills in the URL: replace ${item.label.match(/:\w+/)?.[0]} with a real value, then Enter.`
  if (item.kind === 'page' && item.note && item.note.endsWith('.vue')) return `A page of your app (${item.note}). ${adding ? 'Adds a page frame for it.' : 'This frame becomes a page frame for it.'}`
  if (adding) return item.kind === 'page' ? 'Adds a page frame that runs this URL.' : `Adds a component frame named “${frameNameFor(item.file)}”.`
  if (item.kind === 'page') return 'This frame becomes a page frame for this URL.'
  return `Shows this component. The frame is named “${frameNameFor(item.file)}” if you have not renamed it.`
})

watch(active, async (i) => {
  await nextTick()
  list.value?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.scrollIntoView({ block: 'nearest' })
})

function choose(item: Item) {
  if (item.kind === 'group') return toggleGroup(item.key)
  if (item.kind === 'page' && item.needsParam) {
    // A route with a parameter needs a real value: put it in the box to edit.
    query.value = item.url
    void nextTick(() => {
      const el = input.value
      const at = item.url.indexOf('/:')
      if (!el || at < 0) return
      el.focus()
      const end = item.url.slice(at + 2).search(/[/?#]|$/) + at + 2
      el.setSelectionRange(at + 1, end)
    })
    return
  }
  const picker = state.picker
  state.picker = null
  const id = picker?.frameId
  if (item.kind === 'empty') addFrame(item.type, item.type === 'page' ? { url: '' } : {})
  else if (item.kind === 'component') id ? bindSource(id, item.file) : addFrame('design', { source: { file: item.file } })
  else id ? bindPage(id, item.url) : addFrame('page', { url: item.url })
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
          <Globe class="size-3.5" />Page
        </button>
      </div>
    </div>

    <label class="flex items-center gap-2 border-b px-3 py-2">
      <Search class="fg-ghost size-4 shrink-0" />
      <input
        ref="input"
        v-model="query"
        class="type-body-m min-w-0 flex-1 bg-transparent outline-none placeholder:text-field-fg-placeholder"
        :placeholder="tab === 'page' ? 'Type a URL, like /invoices' : 'Search components'"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="frame-picker-list"
        :aria-activedescendant="items.length ? `frame-picker-${active}` : undefined"
        spellcheck="false"
        @keydown="onKey"
      />
    </label>

    <div id="frame-picker-list" ref="list" class="flex flex-col overflow-y-auto p-1.5" role="listbox">
      <p v-if="tab === 'component' && sources === null" class="type-body-s fg-ghost px-2 py-3">Looking for components…</p>
      <template v-else>
        <button
          v-for="(item, i) in items"
          :id="`frame-picker-${i}`"
          :key="item.kind === 'component' ? (item.showDir && item.indent ? 'canvas:' : '') + item.file : item.kind === 'group' ? 'group:' + item.key : item.kind === 'page' ? 'page:' + item.url : 'empty'"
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
            <component :is="item.key === ON_CANVAS ? LayoutGrid : Folder" class="fg-ghost size-4 shrink-0" />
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
          <template v-else>
            <Globe class="fg-ghost size-4 shrink-0" />
            <span class="min-w-0 flex-1 truncate text-xs font-medium" :title="item.url">{{ item.label }}</span>
            <span v-if="item.note" class="fg-ghost shrink-0 text-[11px]">{{ item.note }}</span>
          </template>
        </button>
        <p v-if="tab === 'page' && appPages === null" class="type-body-s fg-ghost px-2 py-1.5">Reading your app's routes…</p>
        <p v-if="tab === 'component' && !components.length" class="type-body-s fg-ghost px-2 py-1.5">
          {{ failed ? `Could not list components: ${failed}` : query ? 'No component matches.' : 'No .vue files in this project.' }}
        </p>
      </template>
    </div>

    <p class="fg-ghost border-t px-3 py-1.5 text-[11px]">
      {{ hint }} Tab switches type. Enter to {{ adding ? 'add' : 'choose' }}, Esc to close.
    </p>
  </div>
</template>
