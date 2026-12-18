<script setup lang="ts">
import { computed, defineComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { Activity, Maximize, MessageSquarePlus, Plus, Redo2, Undo2 } from 'lucide-vue-next'
import { fitFrames, redo, runAction, state, undo } from '../store'
import Button from '@/components/ui/Button.vue'
import Separator from '@/components/ui/Separator.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import ThemeToggle from '@/components/ui/ThemeToggle.vue'
import FrameBox from './FrameBox.vue'
import FramePicker from './FramePicker.vue'
import { startScheduler } from '../previews'
import { TITLES_MIN_ZOOM, attachCamera, clampZoom, motion, setView, toCanvas } from '../camera'
import { attention, pointerForgotten, pointerLeft, pointerMoved, pointerRested, setKeepRunning } from '../rest'

const host = ref<HTMLElement | null>(null)
const world = ref<HTMLElement | null>(null)
const frames = computed(() => state.canvas?.frames ?? [])
// Read through computed values and a component of its own, so this component does not render again at every step of
// a zoom (the view is drawn by the camera, not by a binding here).
const noTitles = computed(() => state.view.s < TITLES_MIN_ZOOM)
const ZoomPercent = defineComponent({ setup: () => () => `${Math.round(state.view.s * 100)}%` })

/** Pixel-equivalent wheel delta, clamped so one mouse-wheel notch is a modest step (~1.35x) and pinch stays smooth. */
function wheelDelta(deltaY: number, deltaMode = 0) {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 100 : 1)
  return Math.max(-30, Math.min(30, px))
}

// ---- wheel gestures: batched to one view update per screen frame ------------------------------
// A trackpad sends 100+ wheel events a second. Each one only adds to `pending`; the view changes once per
// animation frame, and the camera draws it (camera.ts).

const pending = { dx: 0, dy: 0, zoom: 1, cx: 0, cy: 0 }
let raf = 0

function schedule() {
  if (!raf) raf = requestAnimationFrame(flush)
}

function flush() {
  raf = 0
  let { tx, ty, s } = state.view
  tx += pending.dx
  ty += pending.dy
  if (pending.zoom !== 1) {
    const next = clampZoom(s * pending.zoom)
    tx = pending.cx - ((pending.cx - tx) * next) / s
    ty = pending.cy - ((pending.cy - ty) * next) / s
    s = next
  }
  Object.assign(pending, { dx: 0, dy: 0, zoom: 1 })
  setView(tx, ty, s)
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

// Wheel on the canvas: ctrl/pinch zooms, otherwise pans. Only the selected frame's preview takes the wheel itself,
// and forwards what it does not scroll with (see FrameBox).
function onWheel(e: WheelEvent) {
  e.preventDefault()
  if (e.ctrlKey || e.metaKey) {
    const p = toCanvas(e.clientX, e.clientY)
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

/** Pinch / ctrl+wheel forwarded from inside the selected frame's preview, in viewport coordinates. */
function onFrameZoom(clientX: number, clientY: number, deltaY: number) {
  const p = toCanvas(clientX, clientY)
  zoomAt(p.x, p.y, deltaY)
}
/** A wheel over a frame that the frame did not use: pan. */
function onFramePan(dx: number, dy: number, mode: number) {
  const k = unit(mode)
  panBy(dx * k, dy * k)
}

/** A browser without `overflow: clip` scrolled the canvas (see `.host` in canvas.css): back at once. */
function unscroll() {
  const el = host.value
  if (el && (el.scrollLeft || el.scrollTop)) el.scrollTo(0, 0)
}

// Which frame the pointer is on (rest.ts): that one runs, like the selected one. When the view comes to rest something
// else is under a pointer that has not moved.
const stopPointer = [
  watch(
    () => motion.moving,
    (moving) => !moving && pointerRested(),
  ),
  watch(() => state.current, pointerForgotten),
]

// Another window or app is in front: the pointer is not on anything here any more, though it has not moved (a
// keyboard switch) and the canvas would never hear that it left. (Not when the focus only went into a preview.)
const onBlur = () => setTimeout(() => !document.hasFocus() && pointerLeft())

let observer: ResizeObserver | undefined
let stopScheduler: (() => void) | undefined
let stopCamera: (() => void) | undefined
onMounted(() => {
  window.addEventListener('blur', onBlur)
  stopCamera = attachCamera(host.value!, world.value!)
  // Which frames run their preview: the ones on screen, nearest first (see frame-loading.ts).
  stopScheduler = startScheduler()
  observer = new ResizeObserver(([entry]) => {
    if (entry) state.viewport = { w: entry.contentRect.width, h: entry.contentRect.height }
  })
  observer.observe(host.value!)
})
onUnmounted(() => {
  stopScheduler?.()
  stopCamera?.()
  observer?.disconnect()
  cancelAnimationFrame(raf)
  window.removeEventListener('blur', onBlur)
  for (const stop of stopPointer) stop()
  pointerForgotten()
})
</script>

<template>
  <div ref="host" class="host" :style="{ backgroundColor: state.canvas?.background }" :class="{ dragging: state.dragging, panning: state.spaceDown, moving: motion.moving, annotating: state.annotating, 'no-titles': noTitles }" @wheel="onWheel" @pointerdown="onPointerDown" @pointermove.passive="pointerMoved" @pointerover.passive="pointerMoved" @pointerleave="pointerLeft" @scroll="unscroll">
    <!-- Its transform and the zoom it is sized for (`--s`, `--k`) are written by the camera, not bound here. -->
    <div ref="world" class="world">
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
      <Separator orientation="vertical" class="mx-1 h-5 self-center" />
      <Tooltip text="Undo" shortcut="⌘Z" side="top">
        <Button variant="ghost" size="icon-sm" aria-label="Undo" :disabled="!state.canUndo" @click="undo"><Undo2 /></Button>
      </Tooltip>
      <Tooltip text="Redo" shortcut="⇧⌘Z" side="top">
        <Button variant="ghost" size="icon-sm" aria-label="Redo" :disabled="!state.canRedo" @click="redo"><Redo2 /></Button>
      </Tooltip>
      <Separator orientation="vertical" class="mx-1 h-5 self-center" />
      <Tooltip text="Zoom to fit" shortcut="⇧1" side="top">
        <Button variant="ghost" size="icon-sm" aria-label="Zoom to fit all frames" @click="fitFrames()"><Maximize /></Button>
      </Tooltip>
      <Tooltip text="Zoom to 100%" shortcut="⇧0" side="top">
        <Button variant="ghost" size="sm" class="zoom w-14 tabular-nums" aria-label="Zoom level" @click="runAction({ type: 'zoom100' })"><ZoomPercent /></Button>
      </Tooltip>
      <Separator orientation="vertical" class="mx-1 h-5 self-center" />
      <!-- Off (as it starts): the animations of a frame nobody uses are paused (rest.ts). -->
      <Tooltip :text="attention.keepRunning ? 'Animations run in every frame. Click to pause them in frames you are not using' : 'Animations pause in frames you are not using. Click to keep them running'" side="top">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Keep animations running in every frame"
          :aria-pressed="attention.keepRunning"
          :class="attention.keepRunning ? 'bg-[var(--nav-item-bg-selected)] text-[var(--brand-fg)] hover:bg-[var(--nav-item-bg-selected)] hover:text-[var(--brand-fg)]' : ''"
          @click="setKeepRunning(!attention.keepRunning)"
        ><Activity /></Button>
      </Tooltip>
      <ThemeToggle side="top" />
    </div>

    <FramePicker v-if="state.picker" :key="(state.picker.frameId ?? 'add') + state.picker.tab" />

    <div v-if="state.canvas && !frames.length" class="pointer-events-none absolute inset-0 grid place-content-center gap-1 p-6 text-center">
      <h2 class="type-heading-2">Empty canvas</h2>
      <p class="type-body-m fg-ghost max-w-sm">Press <kbd class="font-sans font-medium">F</kbd> (or + below) to add one of your components, a page of your app, or an empty frame.</p>
    </div>
  </div>
</template>
