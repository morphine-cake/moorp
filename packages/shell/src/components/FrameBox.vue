<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { PROTOCOL, isProtocolMessage, type Frame } from '@moorp/core'
import { api, checkFrame } from '../api'
import { beginGesture, closeNote, commit, copyFrame, duplicateInPlace, openFrameInTab, openFrameSource, patchFrame, removeFrame, runAction, state } from '../store'
import { matchShortcut } from '../shortcuts.ts'
import { Copy, Code, SquareArrowOutUpRight, Trash2 } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import FrameNotes from './FrameNotes.vue'
import { frameOrigin } from '../lanes'
import { MEASURE_SIZE, canSnapshot, contentKey, frameSize, markLoading, markReady, previews, reloadKeyOf, setMeasured, setSnapshot, snapshotFailed } from '../previews'

const props = defineProps<{ frame: Frame }>()
const emit = defineEmits<{ zoom: [clientX: number, clientY: number, deltaY: number]; pan: [deltaX: number, deltaY: number, deltaMode: number] }>()

const iframe = ref<HTMLIFrameElement | null>(null)

// Header bar colours: a soft grey in light mode, black in dark mode.
const barButton = 'text-neutral-500 hover:bg-black/5 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white'
/** On the selected frame's title, which is filled with the brand colour. */
const selectedBarButton = 'text-white/80 hover:bg-white/15 hover:text-white dark:text-white/80 dark:hover:bg-white/15 dark:hover:text-white'

/** postMessage needs structured-cloneable data, and Vue's reactive proxies are not. */
const plain = <T,>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T))
const selected = computed(() => state.selected === props.frame.id)

const isDesign = computed(() => props.frame.type === 'design')
/** Both types draw a .vue file. Only older page frames without a file embed a URL of the running app instead. */
const showsFile = computed(() => !!props.frame.source)
const isUrl = computed(() => !isDesign.value && !props.frame.source && !!props.frame.url)
/** Nothing chosen yet. */
const blank = computed(() => !showsFile.value && !isUrl.value)
const hugW = computed(() => isDesign.value && !blank.value && props.frame.width === 'hug')
const hugH = computed(() => isDesign.value && !blank.value && props.frame.height === 'hug')

// A hug frame starts large so its content is measured unconstrained, then shrinks to the size the preview reports.
// The measured size is kept (in `previews`) while the frame does not run, so it keeps its place on the canvas.
const size = computed(() => frameSize(props.frame))
const width = computed(() => size.value.w)
const height = computed(() => size.value.h)
/** A hug frame measuring its content runs out of sight, in a large viewport; the frame shows a placeholder meanwhile. */
const measuring = computed(() => size.value.measuring)
const iframeStyle = computed<Record<string, string>>(() => ({
  background: isUrl.value ? '#fff' : 'transparent',
  ...(measuring.value
    ? { position: 'absolute', left: '0', top: '0', visibility: 'hidden', width: (hugW.value ? MEASURE_SIZE : width.value) + 'px', height: (hugH.value ? MEASURE_SIZE : height.value) + 'px' }
    : {}),
}))

// Anything that needs a fresh preview document.
const reloadKey = computed(() => reloadKeyOf(props.frame))
watch(reloadKey, () => (previewError.value = ''))

// Only frames the canvas decides on run a preview (on screen, nearest first; see frame-loading.ts). The others show
// their last snapshot, or a placeholder until they load.
const live = computed(() => !blank.value && !!previews.live[props.frame.id])
const ready = computed(() => previews.live[props.frame.id] === 'ready')
const snapshot = computed(() => (showsFile.value ? previews.snapshots[props.frame.id] : undefined))
/**
 * The live preview has drawn its content: it says so once its data, fonts and late parts have settled (or, for a
 * preview that does not, a moment after it is ready). Until then the snapshot stays on top, then fades out, so
 * switching from the picture to the running frame does not flash.
 */
const settled = ref(false)
const fading = ref(false)
const zoomCover = ref(false)
let settleTimer: ReturnType<typeof setTimeout> | undefined
let fadeTimer: ReturnType<typeof setTimeout> | undefined
function becameSettled() {
  clearTimeout(settleTimer)
  if (settled.value) return
  settled.value = true
  if (snapshot.value) {
    fading.value = true
    clearTimeout(fadeTimer)
    fadeTimer = setTimeout(() => (fading.value = false), 180)
  }
}
watch(live, (l) => {
  if (l) return
  settled.value = false
  fading.value = false
  zoomCover.value = false
})

// While the zoom changes, a running frame in its own process is blank until it has drawn at the new scale (see
// `previews.zooming`): its snapshot covers it, and fades out once the zoom has stopped.
watch(
  () => previews.zooming,
  (zooming) => {
    clearTimeout(fadeTimer)
    if (zooming) {
      fading.value = false
      zoomCover.value = live.value && settled.value && !!snapshot.value
    } else if (zoomCover.value) {
      fading.value = true
      fadeTimer = setTimeout(() => {
        fading.value = false
        zoomCover.value = false
      }, 180)
    }
  },
)

/** The snapshot covers the frame while it does not run, while it loads and settles, and while the zoom changes. */
const showSnapshot = computed(() => !!snapshot.value && (!live.value || !settled.value || fading.value || zoomCover.value))

// From a lane (lanes.ts): the preview runs in a process of its own, off the canvas's main thread.
const src = computed(() => (isUrl.value ? props.frame.url! : `${frameOrigin(props.frame.id)}/__moorp/preview.html`))
const previewError = ref('')

/** A preview that never says it is ready (a broken page) must not hold a loading slot forever. */
let readyTimer: ReturnType<typeof setTimeout> | undefined
/** Nor wait for a snapshot that does not come. */
let snapshotTimer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => {
  clearTimeout(readyTimer)
  clearTimeout(snapshotTimer)
  clearTimeout(settleTimer)
  clearTimeout(fadeTimer)
})

function onLoad() {
  settled.value = false
  fading.value = false
  markLoading(props.frame.id)
  clearTimeout(readyTimer)
  readyTimer = setTimeout(() => markReady(props.frame.id), 20_000)
  init()
}

function init() {
  const f = props.frame
  if (!f.source) return
  iframe.value?.contentWindow?.postMessage(
    {
      protocol: PROTOCOL,
      type: 'init',
      frameId: f.id,
      source: plain(f.source),
      scenario: f.scenario,
      hug: hugW.value || hugH.value,
      presentation: plain(f.presentation),
      props: plain(f.props),
      page: !isDesign.value,
      ...(canSnapshot(f) ? { snapshotKey: contentKey(f) } : {}),
    },
    '*',
  )
  sendActive()
}

function becameReady() {
  clearTimeout(readyTimer)
  markReady(props.frame.id)
  clearTimeout(settleTimer)
  settleTimer = setTimeout(becameSettled, 2500)
  if (!canSnapshot(props.frame)) return
  clearTimeout(snapshotTimer)
  snapshotTimer = setTimeout(() => {
    if (snapshot.value?.key !== contentKey(props.frame)) snapshotFailed(props.frame)
  }, 20_000)
}

// Project code changed: a running frame updates itself (hot update) and takes a new snapshot.
watch(
  () => previews.codeVersion,
  () => {
    if (ready.value && showsFile.value) iframe.value?.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'take-snapshot', frameId: props.frame.id }, '*')
  },
)

/** Only the selected frame scrolls its content; the others hand the wheel to the canvas. */
function sendActive() {
  if (showsFile.value) iframe.value?.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'active', frameId: props.frame.id, active: selected.value }, '*')
}
watch(selected, sendActive)

// Presentation and props change in place: the component is updated, not remounted.
watch(
  () => [props.frame.presentation, props.frame.props],
  () => {
    if (showsFile.value) {
      iframe.value?.contentWindow?.postMessage(
        { protocol: PROTOCOL, type: 'update', frameId: props.frame.id, presentation: plain(props.frame.presentation), props: plain(props.frame.props), snapshotKey: contentKey(props.frame) },
        '*',
      )
    }
  },
  { deep: true },
)

// Page frames: say why a page cannot be embedded (the browser only shows a blank frame).
const blocked = ref('')
watch(
  () => (isUrl.value ? props.frame.url : null),
  async (url) => {
    blocked.value = ''
    if (!url) return
    try {
      const r = await checkFrame(url)
      if (!r.embeddable) blocked.value = `Cannot embed ${url}: ${r.reason}`
    } catch {
      /* a failed check is not an error worth showing */
    }
  },
  { immediate: true },
)

function onMessage(e: MessageEvent) {
  if (e.source !== iframe.value?.contentWindow || !isProtocolMessage(e.data)) return
  const m = e.data
  if (m.type === 'size') {
    if (hugW.value || hugH.value) setMeasured(props.frame, Math.ceil(m.width), Math.ceil(m.height))
  } else if (m.type === 'error') {
    previewError.value = m.message
    becameReady()
    becameSettled()
  } else if (m.type === 'ready') {
    previewError.value = ''
    becameReady()
  } else if (m.type === 'settled') {
    becameSettled()
  } else if (m.type === 'snapshot') {
    clearTimeout(snapshotTimer)
    if (m.image) setSnapshot(props.frame, m.image, m.key, m.width, m.height)
    else snapshotFailed(props.frame)
  }
  else if (m.type === 'pan') emit('pan', m.deltaX, m.deltaY, m.deltaMode)
  else if (m.type === 'focus' && !state.dragging) {
    // A press inside a preview is outside any open note.
    closeNote()
    state.selected = props.frame.id
  }
  else if (m.type === 'key') {
    // A shortcut pressed while a component had focus: handle it exactly like one pressed in the shell.
    const action = matchShortcut(m)
    if (action) runAction(action)
  } else if (m.type === 'space') {
    // Space pressed while a component had focus: the hand tool still works.
    state.spaceDown = m.down
  } else if (m.type === 'zoom') {
    // Iframe coordinates -> screen coordinates: offset by the iframe's rect plus the canvas scale.
    const r = iframe.value!.getBoundingClientRect()
    emit('zoom', r.left + m.clientX * state.view.s, r.top + m.clientY * state.view.s, m.deltaY)
  }
}
onMounted(() => window.addEventListener('message', onMessage))
onUnmounted(() => window.removeEventListener('message', onMessage))

// ---- drag to move (toolbar) and resize (handles) ----------------------------------------------

/** Pointer gesture on this frame. `onMove` gets the total movement since the pointer went down, in canvas pixels. */
function drag(e: PointerEvent, onMove: (total: { x: number; y: number }, ev: PointerEvent) => void, onStart?: () => void) {
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  state.dragging = true
  const x0 = e.clientX
  const y0 = e.clientY
  let started = false
  const move = (m: PointerEvent) => {
    // The first real movement opens the undo step (a plain click only selects), and the whole drag is that one step.
    if (!started) {
      started = true
      beginGesture()
      onStart?.()
    }
    onMove({ x: (m.clientX - x0) / state.view.s, y: (m.clientY - y0) / state.view.s }, m)
  }
  const up = () => {
    state.dragging = false
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    commit()
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
}

function startMove(e: PointerEvent) {
  // Space held is the hand tool: let the press reach the canvas, which pans, instead of also moving the frame.
  if (state.spaceDown) return
  state.selected = props.frame.id
  const { x: startX, y: startY, id } = props.frame
  drag(
    e,
    (t, ev) => {
      let { x, y } = t
      // Shift (Figma): constrain to the dominant axis.
      if (ev.shiftKey) Math.abs(x) >= Math.abs(y) ? (y = 0) : (x = 0)
      patchFrame(id, { x: Math.round(startX + x), y: Math.round(startY + y) }, { save: false })
    },
    // Alt (Figma): leave a copy behind and keep dragging the original.
    e.altKey ? () => duplicateInPlace(id) : undefined,
  )
}

function startResize(e: PointerEvent, axis: 'x' | 'y' | 'xy') {
  if (state.spaceDown) return
  e.stopPropagation()
  state.selected = props.frame.id
  // Resizing a hug frame turns that dimension into a fixed one, starting from the size it has now.
  const w0 = width.value
  const h0 = height.value
  const id = props.frame.id
  drag(e, (t, ev) => {
    let w = Math.max(40, w0 + (axis !== 'y' ? t.x : 0))
    let h = Math.max(40, h0 + (axis !== 'x' ? t.y : 0))
    // Shift on the corner (Figma): keep the proportions.
    if (ev.shiftKey && axis === 'xy') {
      const ratio = w0 / h0
      if (Math.abs(t.x) >= Math.abs(t.y) * ratio) h = Math.max(40, w / ratio)
      else w = Math.max(40, h * ratio)
    }
    patchFrame(id, { ...(axis !== 'y' ? { width: Math.round(w) } : {}), ...(axis !== 'x' ? { height: Math.round(h) } : {}) }, { save: false })
  })
}

function selectFromCover() {
  if (state.dragging || state.spaceDown) return
  closeNote()
  state.selected = props.frame.id
}

// ---- title rename and actions -----------------------------------------------------------------

const renaming = ref(false)
const nameDraft = ref('')
const nameInput = ref<{ $el: HTMLInputElement } | null>(null)
async function startRename() {
  nameDraft.value = props.frame.name
  renaming.value = true
  await nextTick()
  nameInput.value?.$el.focus()
  nameInput.value?.$el.select()
}
watch(
  () => state.renaming,
  (id) => {
    if (id === props.frame.id) {
      state.renaming = null
      void startRename()
    }
  },
)
function finishRename(apply: boolean) {
  if (!renaming.value) return
  renaming.value = false
  const name = nameDraft.value.trim()
  if (apply && name && name !== props.frame.name) patchFrame(props.frame.id, { name })
}

</script>

<template>
  <div class="frame" :data-id="frame.id" :class="{ selected }" :style="{ left: frame.x + 'px', top: frame.y + 'px', width: width + 'px' }">
    <!-- Framer-style header, as wide as the frame: soft grey in light mode, black in dark mode. Just the name (then the id and the size
         when there is room) on the left, the actions on the right. As the frame gets smaller on screen the size, the id and then the
         actions drop out, leaving only the name; every action is also in the frame's details (properties panel). -->
    <div
      class="bar group/bar @container/bar flex h-7 items-center gap-1.5 rounded-lg pr-0.5 pl-2 transition-colors"
      :class="selected ? 'bg-[var(--brand-bg)] text-white' : 'bg-black/[0.06] dark:bg-neutral-950 dark:shadow-[0_0_0_1px_var(--neutral-800)]'"
      @pointerdown="startMove"
      @dblclick="startRename"
    >
      <Input
        v-if="renaming"
        ref="nameInput"
        v-model="nameDraft"
        size="sm"
        class="min-w-0 flex-1 bg-black/[0.06] text-neutral-900 hover:bg-black/[0.08] focus-visible:bg-black/[0.06] dark:bg-white/10 dark:text-neutral-100 dark:hover:bg-white/15 dark:focus-visible:bg-white/10"
        @pointerdown.stop
        @keydown.enter="finishRename(true)"
        @keydown.esc="finishRename(false)"
        @blur="finishRename(true)"
      />
      <template v-else>
        <span class="min-w-0 truncate text-xs leading-4 font-medium" :class="selected ? 'text-white' : 'text-neutral-500 dark:text-neutral-400'" :title="frame.id">{{ frame.name }}</span>
        <span class="hidden shrink-0 font-mono text-[11px] leading-4 @[200px]/bar:inline" :class="selected ? 'text-white/70' : 'text-neutral-400 dark:text-neutral-500'">{{ frame.id }}</span>
        <span class="hidden shrink-0 font-mono text-[11px] leading-4 @[260px]/bar:inline" :class="selected ? 'text-white/70' : 'text-neutral-400 dark:text-neutral-500'" title="Width × height">{{ Math.round(width) }} × {{ Math.round(height) }}</span>
      </template>
      <!-- Actions show on hover, or while the frame is selected. -->
      <span class="ml-auto hidden shrink-0 items-center @[200px]/bar:flex" :class="selected ? '' : 'invisible group-hover/bar:visible'" @pointerdown.stop>
        <Tooltip v-if="frame.source" text="Open source in editor">
          <Button variant="ghost" size="icon-xs" :class="selected ? selectedBarButton : barButton" aria-label="Open source in editor" @click="openFrameSource(frame.id)"><Code /></Button>
        </Tooltip>
        <Tooltip v-if="showsFile" text="Open in a new tab">
          <Button variant="ghost" size="icon-xs" :class="selected ? selectedBarButton : barButton" aria-label="Open in a new tab" @click="openFrameInTab(frame.id)"><SquareArrowOutUpRight /></Button>
        </Tooltip>
        <Tooltip text="Duplicate" shortcut="⌘D">
          <Button variant="ghost" size="icon-xs" :class="selected ? selectedBarButton : barButton" aria-label="Duplicate frame (source files are not copied)" @click="copyFrame(frame.id)"><Copy /></Button>
        </Tooltip>
        <Tooltip text="Remove from canvas" shortcut="⌫">
          <Button variant="ghost" size="icon-xs" :class="selected ? selectedBarButton : barButton" aria-label="Remove from canvas (source files are not deleted)" @click="removeFrame(frame.id)"><Trash2 /></Button>
        </Tooltip>
      </span>
    </div>

    <div class="body" :style="{ width: width + 'px', height: height + 'px' }">
      <iframe
        v-if="live"
        :key="reloadKey"
        ref="iframe"
        :src="src"
        :data-frame-id="frame.id"
        :style="iframeStyle"
        @load="onLoad"
      />
      <!-- Not running (zoomed out, off screen) or still loading: its last picture, or a placeholder. A press selects
           the frame, which makes it run. -->
      <div v-if="showSnapshot" class="snapshot" :class="{ fading }" @pointerdown="selectFromCover">
        <img :src="snapshot!.url" alt="" draggable="false" :style="{ width: snapshot!.width + 'px', height: snapshot!.height + 'px' }" />
      </div>
      <div v-else-if="!blank && (!live || measuring)" class="overlay muted cover" @pointerdown="selectFromCover">Loading…</div>
      <!-- Page frames run other pages we cannot script: until selected, a shield takes the wheel (the canvas pans)
           and the first click (which selects the frame). -->
      <div v-if="isUrl && !selected && !blocked" class="shield" @pointerdown="state.selected = frame.id" />
      <div v-if="blank" class="overlay muted">Choose a .vue file in the properties panel.</div>
      <div v-if="blocked" class="overlay error">{{ blocked }}</div>
      <div v-else-if="previewError" class="overlay error">{{ previewError }}</div>
      <FrameNotes :frame="frame" />
      <template v-if="selected">
        <div class="handle r" @pointerdown="startResize($event, 'x')" />
        <div class="handle b" @pointerdown="startResize($event, 'y')" />
        <div class="handle c" @pointerdown="startResize($event, 'xy')" />
      </template>
    </div>
  </div>
</template>
