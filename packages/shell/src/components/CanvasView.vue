<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Maximize, MessageSquarePlus, Plus, Redo2, Undo2 } from 'lucide-vue-next'
import { fitFrames, redo, runAction, state, undo } from '../store'
import Button from '@/components/ui/Button.vue'
import Separator from '@/components/ui/Separator.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import FrameBox from './FrameBox.vue'
import FramePicker from './FramePicker.vue'
import { startScheduler } from '../previews'

const MIN_ZOOM = 0.02
/** Frame titles keep their size down to this zoom, then shrink with the frames (so they do not overlap)... */
const TITLES_FULL_ZOOM = 0.5
/** ...and below this zoom they are too small to read and are hidden. */
const TITLES_MIN_ZOOM = 0.12
const titleScale = computed(() => Math.min(1, state.view.s / TITLES_FULL_ZOOM))
const host = ref<HTMLElement | null>(null)
const frames = computed(() => state.canvas?.frames ?? [])

/** Pixel-equivalent wheel delta, clamped so one mouse-wheel notch is a modest step (~1.35x) and pinch stays smooth. */
function wheelDelta(deltaY: number, deltaMode = 0) {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 100 : 1)
  return Math.max(-30, Math.min(30, px))
}

// ---- wheel gestures: batched to one view update per screen frame ------------------------------
// A trackpad sends 100+ wheel events a second. Each one only adds to `pending`; the view changes once per
// animation frame. While a gesture runs, `moving` promotes the world to its own layer (will-change) and
// makes iframes ignore the pointer, so the gesture keeps panning when the pointer passes over a frame.

const pending = { dx: 0, dy: 0, zoom: 1, cx: 0, cy: 0 }
let raf = 0
const moving = ref(false)
let idle: ReturnType<typeof setTimeout> | undefined

function schedule() {
  moving.value = true
  clearTimeout(idle)
  // After the gesture, drop will-change so the zoomed content is drawn sharp again.
  idle = setTimeout(() => (moving.value = false), 160)
  if (!raf) raf = requestAnimationFrame(flush)
}

function flush() {
  raf = 0
  const v = state.view
  let { tx, ty, s } = v
  tx += pending.dx
  ty += pending.dy
  if (pending.zoom !== 1) {
    const next = Math.min(4, Math.max(MIN_ZOOM, s * pending.zoom))
    tx = pending.cx - ((pending.cx - tx) * next) / s
    ty = pending.cy - ((pending.cy - ty) * next) / s
    s = next
  }
  Object.assign(pending, { dx: 0, dy: 0, zoom: 1 })
  // One reactive write per frame.
  if (tx !== v.tx || ty !== v.ty || s !== v.s) Object.assign(v, { tx, ty, s })
}

function panBy(dx: number, dy: number) {
  pending.dx -= dx
  pending.dy -= dy
  schedule()
}

function zoomAt(cx: number, cy: number, deltaY: number, deltaMode = 0) {
  pending.zoom *= Math.exp(-wheelDelta(deltaY, deltaMode) * 0.01)
  pending.cx = cx
  pending.cy = cy
  schedule()
}

/** Pixels per wheel unit: lines and pages become pixels (Firefox mouse wheels report lines). */
const unit = (mode: number) => (mode === 1 ? 16 : mode === 2 ? 100 : 1)

/** Screen coordinates relative to the canvas area. */
function local(clientX: number, clientY: number) {
  const r = host.value!.getBoundingClientRect()
  return { x: clientX - r.left, y: clientY - r.top }
}

// Wheel on the canvas: ctrl/pinch zooms, otherwise pans. Over a frame, the preview forwards it (see FrameBox).
function onWheel(e: WheelEvent) {
  e.preventDefault()
  if (e.ctrlKey || e.metaKey) {
    const p = local(e.clientX, e.clientY)
    zoomAt(p.x, p.y, e.deltaY, e.deltaMode)
  } else {
    // Shift + mouse wheel scrolls sideways, as in Figma.
    const k = unit(e.deltaMode)
    if (e.shiftKey && !e.deltaX) panBy(e.deltaY * k, 0)
    else panBy(e.deltaX * k, e.deltaY * k)
  }
}

// Drag on empty canvas pans; a click on it clears the selection.
function onPointerDown(e: PointerEvent) {
  const onBackground = e.target === host.value || (e.target as HTMLElement).classList.contains('world')
  // Space held (Figma's hand tool): pan from anywhere, including over a frame.
  if (!onBackground && !state.spaceDown) return
  if (onBackground && !state.spaceDown) state.selected = null
  const el = host.value!
  el.setPointerCapture(e.pointerId)
  let lx = e.clientX
  let ly = e.clientY
  const move = (m: PointerEvent) => {
    panBy(lx - m.clientX, ly - m.clientY)
    lx = m.clientX
    ly = m.clientY
  }
  const up = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
}

/** Pinch / ctrl+wheel forwarded from inside an iframe, already converted to canvas-area coordinates by the frame. */
function onFrameZoom(clientX: number, clientY: number, deltaY: number) {
  const p = local(clientX, clientY)
  zoomAt(p.x, p.y, deltaY)
}
/** A wheel over a frame that the frame did not use: pan. */
function onFramePan(dx: number, dy: number, mode: number) {
  const k = unit(mode)
  panBy(dx * k, dy * k)
}

let observer: ResizeObserver | undefined
let stopScheduler: (() => void) | undefined
onMounted(() => {
  // Which frames run their preview: the ones on screen, nearest first (see frame-loading.ts).
  stopScheduler = startScheduler()
  observer = new ResizeObserver(([entry]) => {
    if (entry) state.viewport = { w: entry.contentRect.width, h: entry.contentRect.height }
  })
  observer.observe(host.value!)
})
onUnmounted(() => {
  stopScheduler?.()
  observer?.disconnect()
  cancelAnimationFrame(raf)
  clearTimeout(idle)
})
</script>

<template>
  <div ref="host" class="host" :class="{ dragging: state.dragging, panning: state.spaceDown, moving, annotating: state.annotating, 'no-titles': state.view.s < TITLES_MIN_ZOOM }" @wheel="onWheel" @pointerdown="onPointerDown">
    <div
      class="world"
      :style="{ transform: `translate(${state.view.tx}px, ${state.view.ty}px) scale(${state.view.s})`, '--s': state.view.s, '--k': titleScale }"
    >
      <FrameBox v-for="f in frames" :key="f.id" :frame="f" @zoom="onFrameZoom" @pan="onFramePan" />
    </div>

    <div class="bg-menu shadow-elevation-menu absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-xl p-1">
      <Tooltip text="Add a frame" shortcut="F" side="top">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Add a frame"
          data-picker-toggle
          :aria-expanded="!!state.picker && !state.picker.frameId"
          :class="state.picker && !state.picker.frameId ? 'bg-black/[0.06] dark:bg-white/10' : ''"
          @click="runAction({ type: 'addFrame' })"
        ><Plus /></Button>
      </Tooltip>
      <Tooltip text="Add notes: click on a frame" shortcut="C" side="top">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Add notes"
          :aria-pressed="state.annotating"
          :class="state.annotating ? 'bg-[var(--brand-bg)] text-white hover:bg-[var(--brand-bg)] hover:text-white' : ''"
          @click="runAction({ type: 'annotate' })"
        ><MessageSquarePlus /></Button>
      </Tooltip>
      <Separator orientation="vertical" class="mx-1 h-5" />
      <Tooltip text="Undo" shortcut="⌘Z" side="top">
        <Button variant="ghost" size="icon-sm" aria-label="Undo" :disabled="!state.canUndo" @click="undo"><Undo2 /></Button>
      </Tooltip>
      <Tooltip text="Redo" shortcut="⇧⌘Z" side="top">
        <Button variant="ghost" size="icon-sm" aria-label="Redo" :disabled="!state.canRedo" @click="redo"><Redo2 /></Button>
      </Tooltip>
      <Separator orientation="vertical" class="mx-1 h-5" />
      <Tooltip text="Zoom to fit" shortcut="⇧1" side="top">
        <Button variant="ghost" size="icon-sm" aria-label="Zoom to fit all frames" @click="fitFrames()"><Maximize /></Button>
      </Tooltip>
      <Tooltip text="Zoom to 100%" shortcut="⇧0" side="top">
        <Button variant="ghost" size="sm" class="zoom w-14 tabular-nums" aria-label="Zoom level" @click="runAction({ type: 'zoom100' })">{{ Math.round(state.view.s * 100) }}%</Button>
      </Tooltip>
    </div>

    <FramePicker v-if="state.picker" :key="(state.picker.frameId ?? 'add') + state.picker.tab" />

    <div v-if="state.canvas && !frames.length" class="pointer-events-none absolute inset-0 grid place-content-center gap-1 p-6 text-center">
      <h2 class="type-heading-2">Empty canvas</h2>
      <p class="type-body-m fg-ghost max-w-sm">Press <kbd class="font-sans font-medium">F</kbd> (or + below) to add one of your components, a page of your app, or an empty frame.</p>
    </div>
  </div>
</template>
