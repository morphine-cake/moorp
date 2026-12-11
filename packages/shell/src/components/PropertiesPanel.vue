<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Presentation } from '@moorp/core'
import { ChevronRight, CircleCheck, ListFilter, RotateCcw } from 'lucide-vue-next'
import { AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Copy, ExternalLink, Focus, MessageSquarePlus, SquareArrowOutUpRight, Trash2 } from 'lucide-vue-next'
import { copyFrame, deleteCanvas, fitFrames, openFrameInTab, openFrameSource, openNote, patchFrame, removeFrame, removeNote, resetView, runAction, selectedFrame as frame, setFrameType, setNoteDone, state } from '../store'
import { timeAgo } from '../notes'
import PanelSection from './PanelSection.vue'
import PropRow from './PropRow.vue'
import Badge from '@/components/ui/Badge.vue'
import ColorPicker from '@/components/ui/ColorPicker.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Kbd from '@/components/ui/Kbd.vue'
import Select from '@/components/ui/Select.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import Textarea from '@/components/ui/Textarea.vue'
import Tooltip from '@/components/ui/Tooltip.vue'

const isDesign = computed(() => frame.value?.type === 'design')
const badge = computed(() => (isDesign.value ? 'indigo' : 'teal'))

// Device sizes for page frames.
const devices = [
  { value: 'mobile', label: 'Mobile', width: 375, height: 640 },
  { value: 'tablet', label: 'Tablet', width: 768, height: 1024 },
  { value: 'laptop', label: 'Laptop', width: 1280, height: 800 },
  { value: 'desktop', label: 'Desktop', width: 1440, height: 900 },
]
const deviceOptions = devices.map((d) => ({ value: d.value, label: `${d.label} · ${d.width}×${d.height}` }))
const device = computed(() => devices.find((d) => d.width === frame.value?.width && d.height === frame.value?.height)?.value)
const applyDevice = (value: string | undefined) => {
  const d = devices.find((x) => x.value === value)
  if (d) patchFrame(id(), { width: d.width, height: d.height })
}

const id = () => frame.value!.id
const text = (e: Event) => (e.target as HTMLInputElement).value.trim()
/** A whole number from a field: positions may be negative, sizes are at least 40. */
const int = (e: Event) => Math.round(Number((e.target as HTMLInputElement).value) || 0)
const size = (e: Event) => Math.max(40, int(e))
const setPres = (p: Presentation) => patchFrame(id(), { presentation: p })

function setMode(axis: 'width' | 'height', mode: string) {
  patchFrame(id(), { [axis]: mode === 'hug' ? 'hug' : axis === 'width' ? 240 : 120 })
}

function setSource(e: Event) {
  const file = text(e)
  patchFrame(id(), { source: file ? { file } : null })
}

const frameTypes = [
  { value: 'design', label: 'Component' },
  { value: 'page', label: 'Page' },
] as const

/** Open the picker for this frame, on the component or page tab. */
function choose(tab: 'component' | 'page') {
  state.picker = { frameId: id(), tab }
}

function setUrl(e: Event) {
  patchFrame(id(), { url: text(e) })
}

function removeCanvas() {
  const path = state.current
  if (path && window.confirm(`Delete canvas “${path}”? Source files are not touched.`)) void deleteCanvas(path)
}

// Props are edited as JSON text; only a valid object replaces the frame's props.
const propsText = ref('')
const propsError = ref('')
watch(
  () => [frame.value?.id, JSON.stringify(frame.value?.props ?? null)],
  () => {
    propsText.value = frame.value?.props ? JSON.stringify(frame.value.props, null, 2) : ''
    propsError.value = ''
  },
  { immediate: true },
)
function setProps() {
  const value = propsText.value.trim()
  if (!value) {
    propsError.value = ''
    return patchFrame(id(), { props: undefined })
  }
  try {
    const parsed = JSON.parse(value) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Props must be a JSON object, like { "isDark": true }')
    propsError.value = ''
    patchFrame(id(), { props: Object.keys(parsed).length ? (parsed as Record<string, unknown>) : undefined })
  } catch (e) {
    propsError.value = e instanceof Error ? e.message : String(e)
  }
}

/** The `class` attribute on the preview's <html> element (e.g. Tailwind's `dark`); other attributes stay as they are in the file. */
function setHtmlClass(e: Event) {
  const value = text(e)
  const attrs = { ...frame.value?.presentation?.htmlAttributes }
  if (value) attrs.class = value
  else delete attrs.class
  setPres({ htmlAttributes: Object.keys(attrs).length ? attrs : undefined })
}

// Select options. Option values cannot be empty strings, so "unset" has a name ("default", "visible").
const sizeModes = [
  { value: 'hug', label: 'Hug' },
  { value: 'fixed', label: 'Fixed' },
]
const hAlign = [
  { value: 'start', label: 'Align left', icon: AlignHorizontalJustifyStart },
  { value: 'center', label: 'Align centre', icon: AlignHorizontalJustifyCenter },
  { value: 'end', label: 'Align right', icon: AlignHorizontalJustifyEnd },
]
const vAlign = [
  { value: 'start', label: 'Align top', icon: AlignVerticalJustifyStart },
  { value: 'center', label: 'Align middle', icon: AlignVerticalJustifyCenter },
  { value: 'end', label: 'Align bottom', icon: AlignVerticalJustifyEnd },
]
const overflowOptions = [
  { value: 'visible', label: 'Visible' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'scroll', label: 'Scroll' },
]

const shortcuts: [string, string[]][] = [
  ['Undo, redo', ['⌘Z', '⇧⌘Z']],
  ['Duplicate', ['⌘D', 'Alt+drag']],
  ['Copy, paste', ['⌘C', '⌘V']],
  ['Rename', ['⌘R']],
  ['Delete, deselect', ['⌫', 'Esc']],
  ['Nudge 1 / 10 px', ['Arrows', '⇧ Arrows']],
  ['Next frame', ['Tab', '⇧Tab']],
  ['Fit, selection, 100%', ['⇧1', '⇧2', '⇧0']],
  ['Zoom in, out', ['⌘+', '⌘−']],
  ['Pan', ['Space+drag']],
  ['Constrain, keep ratio', ['⇧ drag']],
  ['Add a component or page', ['F']],
  ['Add notes', ['C']],
  ['Hide panels', ['⌘\\']],
]

// Notes keep their number (their place in the frame's list) whether open or completed.
const numbered = computed(() => (frame.value?.annotations ?? []).map((n, i) => ({ n, num: i + 1 })))
const openNotes = computed(() => numbered.value.filter(({ n }) => !n.done))
const doneNotes = computed(() => numbered.value.filter(({ n }) => n.done))
const showDone = ref(false)
</script>

<template>
  <aside class="panel bg-base flex min-w-0 flex-col overflow-auto border-l">
    <template v-if="frame">
      <header class="flex flex-col gap-1.5 border-b p-3">
        <div class="flex items-center gap-2">
          <strong class="type-heading-4 min-w-0 flex-1 truncate">{{ frame.name }}</strong>
          <!-- The frame's actions: ghost icons at the top right. -->
          <div class="-mr-1 flex shrink-0 items-center">
            <Tooltip v-if="frame.source" text="Open source in editor">
              <Button variant="ghost" size="icon-sm" aria-label="Open source in editor" @click="openFrameSource(id())"><ExternalLink /></Button>
            </Tooltip>
              <Tooltip v-if="isDesign && frame.source" text="Open in a new tab">
              <Button variant="ghost" size="icon-sm" aria-label="Open in a new tab" @click="openFrameInTab(id())"><SquareArrowOutUpRight /></Button>
            </Tooltip>
            <Tooltip text="Duplicate" shortcut="⌘D">
              <Button variant="ghost" size="icon-sm" aria-label="Duplicate frame (source files are not copied)" @click="copyFrame(id())"><Copy /></Button>
            </Tooltip>
            <Tooltip text="Zoom to frame" shortcut="⇧2">
              <Button variant="ghost" size="icon-sm" aria-label="Zoom to this frame" @click="fitFrames(id())"><Focus /></Button>
            </Tooltip>
            <Tooltip text="Remove from canvas" shortcut="⌫">
              <Button
                variant="ghost"
                size="icon-sm"
                class="hover:bg-btn-destructive hover:text-btn-destructive-foreground"
                aria-label="Remove from canvas (source files are not deleted)"
                @click="removeFrame(id())"
              ><Trash2 /></Button>
            </Tooltip>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <Badge :variant="badge">{{ isDesign ? 'component' : 'page' }}</Badge>
          <span class="type-code-xs fg-ghost">{{ frame.id }}</span>
        </div>
      </header>

      <PanelSection title="Frame">
        <PropRow label="Name" for="p-name" :cols="1">
          <Input id="p-name" size="sm" :model-value="frame.name" @change="patchFrame(id(), { name: text($event) || frame.name })" />
        </PropRow>
        <PropRow label="Type" :cols="1">
          <div role="group" aria-label="Frame type" class="bg-field-solid flex h-7 items-center gap-0.5 rounded-lg p-0.5">
            <button
              v-for="t in frameTypes"
              :key="t.value"
              type="button"
              :aria-pressed="frame.type === t.value"
              class="fg-ghost hover:fg-base h-6 min-w-0 flex-1 truncate rounded-md px-2 text-xs font-medium transition-colors aria-pressed:bg-[var(--nav-item-bg-selected)] aria-pressed:text-[var(--brand-fg)] aria-pressed:shadow-sm"
              @click="setFrameType(id(), t.value)"
            >
              {{ t.label }}
            </button>
          </div>
        </PropRow>
        <PropRow v-if="isDesign" label="File" for="p-source" :cols="1">
          <div class="flex gap-1">
            <Input id="p-source" size="sm" class="min-w-0 flex-1" :model-value="frame.source?.file ?? ''" placeholder="Not chosen yet" @change="setSource" />
            <Tooltip text="Choose a component">
              <Button variant="ghost" size="icon-sm" aria-label="Choose a component" data-picker-toggle @click="choose('component')"><ListFilter /></Button>
            </Tooltip>
          </div>
        </PropRow>
        <PropRow v-else label="URL" for="p-url" :cols="1">
          <div class="flex gap-1">
            <Input id="p-url" size="sm" class="min-w-0 flex-1" :model-value="frame.url ?? ''" placeholder="Not chosen yet" @change="setUrl" />
            <Tooltip text="Choose a page">
              <Button variant="ghost" size="icon-sm" aria-label="Choose a page" data-picker-toggle @click="choose('page')"><ListFilter /></Button>
            </Tooltip>
          </div>
        </PropRow>
        <p class="text-[11px] leading-4 fg-ghost">
          A component frame shows one .vue file; a page frame runs a URL of your app, like a browser. Switching keeps the frame's place and size.
        </p>
      </PanelSection>

      <PanelSection title="Notes">
        <ol v-if="openNotes.length" class="-mx-1.5 flex flex-col gap-0.5">
          <li
            v-for="{ n, num } in openNotes"
            :key="n.id"
            class="group flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-black/5 dark:hover:bg-white/5"
            :class="state.note?.frame === frame.id && state.note.id === n.id ? 'bg-black/5 dark:bg-white/5' : ''"
            @click="openNote(id(), n.id)"
          >
            <span class="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--brand-bg)] text-[10px] font-semibold text-white">{{ num }}</span>
            <span class="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
              <span class="fg-ghost truncate text-[11px] leading-4">{{ [n.author, timeAgo(n.at)].filter(Boolean).join(' · ') || 'Note' }}</span>
              <span class="line-clamp-3 text-xs leading-4 whitespace-pre-wrap" :class="n.text ? '' : 'fg-ghost'">{{ n.text || 'Empty note' }}</span>
              <span v-if="n.replies?.length" class="fg-ghost text-[11px] leading-4">{{ n.replies.length }} {{ n.replies.length === 1 ? 'reply' : 'replies' }}</span>
            </span>
            <span class="flex shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
              <Tooltip text="Mark as completed">
                <Button variant="ghost" size="icon-xs" aria-label="Mark as completed" @click.stop="setNoteDone(id(), n.id, true)"><CircleCheck /></Button>
              </Tooltip>
              <Tooltip text="Delete note">
                <Button variant="ghost" size="icon-xs" aria-label="Delete note" @click.stop="removeNote(id(), n.id)"><Trash2 /></Button>
              </Tooltip>
            </span>
          </li>
        </ol>
        <p v-else-if="doneNotes.length" class="type-body-s fg-ghost">All notes are completed.</p>
        <Button v-else variant="secondary" size="sm" class="self-start text-xs" @click="runAction({ type: 'annotate' })"><MessageSquarePlus /> Add a note</Button>

        <!-- Completed notes: hidden on the canvas, kept here. -->
        <div v-if="doneNotes.length" class="flex flex-col gap-0.5">
          <button
            type="button"
            class="fg-ghost -mx-1.5 flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/5"
            :aria-expanded="showDone"
            @click="showDone = !showDone"
          >
            <ChevronRight class="size-3 transition-transform" :class="showDone ? 'rotate-90' : ''" />
            Completed ({{ doneNotes.length }})
          </button>
          <ol v-if="showDone" class="-mx-1.5 flex flex-col gap-0.5">
            <li
              v-for="{ n, num } in doneNotes"
              :key="n.id"
              class="group flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-black/5 dark:hover:bg-white/5"
              :class="state.note?.frame === frame.id && state.note.id === n.id ? 'bg-black/5 dark:bg-white/5' : ''"
              @click="openNote(id(), n.id)"
            >
              <span class="grid size-5 shrink-0 place-items-center rounded-full bg-neutral-400 text-[10px] font-semibold text-white dark:bg-neutral-600">{{ num }}</span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
                <span class="fg-ghost truncate text-[11px] leading-4">Completed{{ n.done?.author ? ` by ${n.done.author}` : '' }}{{ n.done?.at ? ` · ${timeAgo(n.done.at)}` : '' }}</span>
                <span class="fg-ghost line-clamp-2 text-xs leading-4 whitespace-pre-wrap line-through decoration-1">{{ n.text || 'Empty note' }}</span>
              </span>
              <span class="flex shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                <Tooltip text="Reopen">
                  <Button variant="ghost" size="icon-xs" aria-label="Reopen note" @click.stop="setNoteDone(id(), n.id, false)"><RotateCcw /></Button>
                </Tooltip>
                <Tooltip text="Delete note">
                  <Button variant="ghost" size="icon-xs" aria-label="Delete note" @click.stop="removeNote(id(), n.id)"><Trash2 /></Button>
                </Tooltip>
              </span>
            </li>
          </ol>
        </div>
        <p class="text-[11px] leading-4 fg-ghost">Press <Kbd>C</Kbd>, then click on a frame to pin a note: what the screen should do or show. Completed notes are hidden on the canvas and kept here. Notes are saved in the canvas file, where developers and AI assistants read them.</p>
      </PanelSection>

      <PanelSection title="Layout">
        <PropRow label="Position" for="p-x">
          <Input id="p-x" size="sm" type="number" suffix="X" :model-value="frame.x" aria-label="X position" @change="patchFrame(id(), { x: int($event) })" />
          <Input size="sm" type="number" suffix="Y" :model-value="frame.y" aria-label="Y position" @change="patchFrame(id(), { y: int($event) })" />
        </PropRow>
        <PropRow v-if="!isDesign" label="Device" :cols="1">
          <Select size="sm" :model-value="device" :options="deviceOptions" placeholder="Custom" @update:model-value="applyDevice($event)" />
        </PropRow>
        <PropRow label="Width" for="p-w">
          <Input
            id="p-w"
            size="sm"
            type="number"
            min="40"
            suffix="px"
            :model-value="frame.width === 'hug' ? '' : frame.width"
            :disabled="frame.width === 'hug'"
            placeholder="Auto"
            aria-label="Width in pixels"
            @change="patchFrame(id(), { width: size($event) })"
          />
          <Select v-if="isDesign" size="sm" :model-value="frame.width === 'hug' ? 'hug' : 'fixed'" :options="sizeModes" @update:model-value="setMode('width', $event as string)" />
          <span v-else class="fg-ghost px-2 text-xs leading-4">Fixed</span>
        </PropRow>
        <PropRow label="Height" for="p-h">
          <Input
            id="p-h"
            size="sm"
            type="number"
            min="40"
            suffix="px"
            :model-value="frame.height === 'hug' ? '' : frame.height"
            :disabled="frame.height === 'hug'"
            placeholder="Auto"
            aria-label="Height in pixels"
            @change="patchFrame(id(), { height: size($event) })"
          />
          <Select v-if="isDesign" size="sm" :model-value="frame.height === 'hug' ? 'hug' : 'fixed'" :options="sizeModes" @update:model-value="setMode('height', $event as string)" />
          <span v-else class="fg-ghost px-2 text-xs leading-4">Fixed</span>
        </PropRow>
      </PanelSection>

      <PanelSection v-if="isDesign" title="Component">
        <PropRow label="Scenario" for="p-scenario" :cols="1">
          <Input id="p-scenario" size="sm" :model-value="frame.scenario ?? ''" placeholder="e.g. tr" @change="patchFrame(id(), { scenario: text($event) || undefined })" />
        </PropRow>
        <p class="text-[11px] leading-4 fg-ghost">A name your <code class="type-code-xs">.visual-canvas/preview.ts</code> can read from <code class="type-code-xs">setup(app, context)</code>, for example to pick a locale or seed a store. Changing it reloads the frame.</p>
        <PropRow label="Props" for="p-props" stacked>
          <Textarea id="p-props" v-model="propsText" size="sm" rows="4" spellcheck="false" placeholder='{ "isDark": true }' class="font-mono" :aria-invalid="propsError ? 'true' : undefined" @change="setProps" />
        </PropRow>
        <p v-if="propsError" class="text-[11px] leading-4 fg-error">{{ propsError }}</p>
        <p v-else class="text-[11px] leading-4 fg-ghost">JSON passed to the component as props. Several frames can show one component in different states.</p>
      </PanelSection>

      <PanelSection v-if="isDesign" title="Presentation">
        <PropRow label="Background" for="p-bg" :cols="1">
          <ColorPicker id="p-bg" :model-value="frame.presentation?.background ?? ''" @update:model-value="setPres({ background: $event || undefined })" />
        </PropRow>
        <PropRow label="Padding" for="p-padding" :cols="1">
          <Input id="p-padding" size="sm" type="number" min="0" suffix="px" :model-value="frame.presentation?.padding ?? 0" @change="setPres({ padding: Math.max(0, int($event)) })" />
        </PropRow>
        <PropRow label="Overflow" :cols="1">
          <Select size="sm" :model-value="frame.presentation?.overflow ?? 'visible'" :options="overflowOptions" @update:model-value="setPres({ overflow: $event === 'visible' ? undefined : ($event as Presentation['overflow']) })" />
        </PropRow>
        <PropRow label="Align" :cols="1">
          <div class="grid grid-cols-2 gap-2">
            <ToggleGroup label="Horizontal alignment" :model-value="frame.presentation?.alignment ?? 'center'" :options="hAlign" @update:model-value="setPres({ alignment: ($event === 'center' ? undefined : $event) as Presentation['alignment'] })" />
            <ToggleGroup label="Vertical alignment" :model-value="frame.presentation?.verticalAlignment ?? 'center'" :options="vAlign" @update:model-value="setPres({ verticalAlignment: ($event === 'center' ? undefined : $event) as Presentation['verticalAlignment'] })" />
          </div>
        </PropRow>
        <PropRow label="HTML class" for="p-html" :cols="1">
          <Input id="p-html" size="sm" :model-value="frame.presentation?.htmlAttributes?.class ?? ''" placeholder="dark" @change="setHtmlClass" />
        </PropRow>
        <p class="text-[11px] leading-4 fg-ghost">Frame settings only. They never change the component's own CSS. Alignment places the component inside fixed-size frames (centred by default; hug frames fit their content). The HTML class lets one frame show a dark theme (Tailwind <code class="type-code-xs">dark</code>); other attributes, like <code class="type-code-xs">data-theme</code>, can be set in the canvas file.</p>
      </PanelSection>

    </template>

    <template v-else-if="state.current">
      <header class="flex flex-col gap-1.5 border-b p-3">
        <strong class="type-heading-4">Canvas</strong>
        <span class="type-code-xs fg-ghost truncate">{{ state.current }}</span>
      </header>
      <PanelSection>
        <PropRow label="Frames" :cols="1">
          <div><Badge variant="neutral">{{ state.canvas?.frames.length ?? 0 }}</Badge></div>
        </PropRow>
        <p class="type-body-s fg-ghost">Click a frame's title to select it. Drag the title to move it, and drag its edges to resize.</p>
        <Button variant="secondary" size="sm" class="self-start text-xs" @click="resetView">Reset view</Button>
      </PanelSection>
      <PanelSection title="Shortcuts (as in Figma)">
        <dl class="flex flex-col gap-1.5">
          <div v-for="[label, keys] in shortcuts" :key="label" class="flex items-center justify-between gap-3">
            <dt class="type-body-s fg-ghost">{{ label }}</dt>
            <dd class="flex flex-wrap justify-end gap-1"><Kbd v-for="k in keys" :key="k">{{ k }}</Kbd></dd>
          </div>
        </dl>
        <p class="text-[11px] leading-4 fg-ghost">Ctrl instead of ⌘ on Windows and Linux.</p>
      </PanelSection>
      <PanelSection>
        <Button
          variant="destructive"
          size="sm"
          class="self-start text-xs"
          title="Deletes this canvas's layout file only. Application source files are never touched."
          @click="removeCanvas"
        ><Trash2 /> Delete canvas</Button>
      </PanelSection>
    </template>
  </aside>
</template>
