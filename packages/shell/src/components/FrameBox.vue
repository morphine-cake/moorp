<script setup lang="ts">
import { computed, h, nextTick, onMounted, onUnmounted, ref, watch, type FunctionalComponent, type VNode } from 'vue'
import { PROTOCOL, isProtocolMessage, type Frame, type SnapshotImage } from '@moorp/core'
import { api, checkFrame } from '../api'
import { beginGesture, closeNote, commit, copyFrame, duplicateInPlace, openFrameInTab, openFrameSource, patchFrame, removeFrame, runAction, state } from '../store'
import { matchShortcut } from '../shortcuts.ts'
import { Copy, Code, SquareArrowOutUpRight, Trash2 } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import FrameNotes from './FrameNotes.vue'
import { frameOrigin } from '../lanes'
import { MEASURE_SIZE, canSnapshot, contentKey, frameSize, markLoading, markReady, pictureScale, previews, reloadKeyOf, setMeasured, setSnapshot, snapshotFailed } from '../previews'
import { forwarded, motion, rest } from '../camera'
import { REST_MS, attention } from '../rest'

const props = defineProps<{ frame: Frame }>()
const emit = defineEmits<{ zoom: [clientX: number, clientY: number, deltaY: number]; pan: [deltaX: number, deltaY: number, deltaMode: number] }>()

const iframe = ref<HTMLIFrameElement | null>(null)
/** To the frame's preview (Moorp's own previews only: a page embedded by URL does not speak the protocol). */
function send(message: Record<string, unknown> & { type: string }) {
  if (showsFile.value) iframe.value?.contentWindow?.postMessage({ protocol: PROTOCOL, frameId: props.frame.id, ...message }, '*')
}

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
/** A hug frame measuring its content runs unseen, in a large viewport; the frame shows a placeholder meanwhile. */
const measuring = computed(() => size.value.measuring)
// Unseen through `opacity`, not `visibility: hidden`: a browser does not run the rendering steps of a hidden frame
// from another origin (as the lanes are), and reporting a size is one of them. Hidden, a hug frame was never
// measured: it stayed "Loading…" at the placeholder's size.
const iframeStyle = computed<Record<string, string>>(() => ({
  background: isUrl.value ? '#fff' : 'transparent',
  ...(measuring.value
    ? { position: 'absolute', left: '0', top: '0', opacity: '0', pointerEvents: 'none', width: (hugW.value ? MEASURE_SIZE : width.value) + 'px', height: (hugH.value ? MEASURE_SIZE : height.value) + 'px' }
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
 * preview that does not, a moment after it is ready).
 */
const settled = ref(false)
/**
 * The running preview shows, instead of the frame's picture. Only a frame that has settled, and only while the view
 * rests: while the view moves every frame shows its picture (see camera.ts), and when it rests again the preview is
 * uncovered once it has drawn itself where it now is. The picture fades out over it, so the switch does not flash.
 */
const revealed = ref(false)
let settleTimer: ReturnType<typeof setTimeout> | undefined
let paintTimer: ReturnType<typeof setTimeout> | undefined
/** The last `paint` asked for; an answer to an older one is ignored. */
let paintToken = 0

function conceal() {
  paintToken++
  clearTimeout(paintTimer)
  revealed.value = false
}
/** The preview can show: it runs, has drawn its content, is not being measured, and the view rests. */
const showable = () => live.value && settled.value && !measuring.value && !motion.moving
function uncover() {
  clearTimeout(paintTimer)
  if (!showable()) return
  revealed.value = true
  sharpen()
}
/** The view came to rest: show the preview again once it has drawn at its new place and scale. */
function reveal() {
  if (revealed.value || !showable()) return
  if (!snapshot.value) return uncover()
  const token = ++paintToken
  send({ type: 'paint', token })
  clearTimeout(paintTimer)
  // A preview that does not answer (an older adapter) shows a moment later.
  paintTimer = setTimeout(() => token === paintToken && uncover(), 300)
}
function becameSettled() {
  clearTimeout(settleTimer)
  if (settled.value) return
  settled.value = true
  // It has just drawn: that is what it reports.
  uncover()
}
watch(live, (l) => {
  if (l) return
  settled.value = false
  conceal()
  // (No preview: nothing rests.)
  clearTimeout(restTimer)
  restTimer = undefined
  resting.value = false
})
// A hug frame shows once it has its size (until then its preview is in the large viewport it is measured in).
watch(measuring, (m) => (m ? conceal() : reveal()))
watch(
  () => motion.moving,
  (moving) => {
    // A frame with no picture to stand in for it keeps showing while the view moves.
    if (!moving) reveal()
    else if (snapshot.value) conceal()
  },
)

// ---- at rest (rest.ts): nothing moves by itself in a frame nobody uses ---------------------------------------------

/** Somebody uses the frame: it is selected or under the pointer (or the user keeps every frame running). */
const used = computed(() => selected.value || attention.over === props.frame.id || attention.keepRunning)
/** The preview has been told to rest: it holds its animations where they are. */
const resting = ref(false)
let restTimer: ReturnType<typeof setTimeout> | undefined
/** Left alone from now on, the frame comes to rest in a while. (Not a page of another site: it is not told anything.) */
function restSoon() {
  clearTimeout(restTimer)
  restTimer = undefined
  if (used.value || resting.value || !ready.value || isUrl.value) return
  restTimer = setTimeout(() => {
    restTimer = undefined
    if (used.value || !ready.value) return
    resting.value = true
    send({ type: 'rest', resting: true })
  }, REST_MS)
}
/** Used again, or it has something new to show: it runs. */
function stir() {
  clearTimeout(restTimer)
  restTimer = undefined
  if (!resting.value) return
  resting.value = false
  send({ type: 'rest', resting: false })
}
watch(used, (u) => (u ? stir() : restSoon()))

/** False for a preview whose pictures do not say how sharp they are (an older adapter): it only takes the small one. */
let sharpens = true
/**
 * An image the frame's picture could not hold (another site's, which may be shown but not copied), drawn over the
 * picture where the frame showed it, inside the boxes that cut it off there. The browser loads it from the same
 * address the frame did.
 */
const Over: FunctionalComponent<{ image: SnapshotImage }> = ({ image: o }) => {
  const box = (i: number, x: number, y: number): VNode => {
    const c = o.clips?.[i]
    if (!c) {
      return h('img', {
        class: 'over',
        src: o.src,
        alt: '',
        draggable: false,
        // Only when its frame comes near the screen: a canvas can hold hundreds.
        loading: 'lazy',
        decoding: 'async',
        // One that does not load here (a site that only serves its own pages) shows nothing, not a broken image.
        onError: (e: Event) => ((e.target as HTMLElement).style.visibility = 'hidden'),
        style: { left: `${o.x - x}px`, top: `${o.y - y}px`, width: `${o.width}px`, height: `${o.height}px`, objectFit: o.fit, objectPosition: o.position, borderRadius: o.radius, opacity: o.opacity },
      })
    }
    return h('div', { class: 'over-clip', style: { left: `${c.x - x}px`, top: `${c.y - y}px`, width: `${c.width}px`, height: `${c.height}px`, borderRadius: c.radius } }, [box(i + 1, c.x, c.y)])
  }
  return box(0, 0, 0)
}
Over.props = ['image']

/** What was last asked of the preview (content and scale), so that it is not asked the same again. */
let askedSharper = ''
/** Looked at closer than its picture was taken for: take a sharper one, so it stands in for the frame unnoticed. */
function sharpen() {
  const s = snapshot.value
  if (!sharpens || !s || !canSnapshot(props.frame) || s.key !== contentKey(props.frame)) return
  const scale = pictureScale(width.value, height.value)
  if (scale <= s.scale * 1.05) return
  // Once: a preview that cannot take it that sharp must not be asked again every time the view comes to rest.
  const ask = `${s.key}@${scale}`
  if (ask === askedSharper) return
  askedSharper = ask
  send({ type: 'take-snapshot', scale })
}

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
  clearTimeout(paintTimer)
  clearTimeout(restTimer)
})

/** The preview has mounted its component (it said `ready`) since its page loaded. */
let mounted = false

function onLoad() {
  mounted = false
  settled.value = false
  conceal()
  markLoading(props.frame.id)
  clearTimeout(readyTimer)
  readyTimer = setTimeout(() => markReady(props.frame.id), 20_000)
  if (isUrl.value) {
    // A page embedded by URL does not speak the protocol: loaded is all it can say.
    becameReady()
    becameSettled()
  } else init()
}

function init() {
  const f = props.frame
  if (!f.source) return
  send({
    type: 'init',
    source: plain(f.source),
    scenario: f.scenario,
    hug: hugW.value || hugH.value,
    hugWidth: hugW.value,
    presentation: plain(f.presentation),
    props: plain(f.props),
    page: !isDesign.value,
    // At least as sharp as the picture it replaces.
    ...(canSnapshot(f) ? { snapshotKey: contentKey(f), snapshotScale: Math.max(pictureScale(width.value, height.value), snapshot.value?.scale ?? 0) } : {}),
  })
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

// The code this frame shows changed: it updates itself (hot update) and takes a new snapshot.
watch(
  () => previews.retake[props.frame.id],
  () => {
    if (ready.value) send({ type: 'take-snapshot' })
  },
)

/** Only the selected frame scrolls its content; the others hand the wheel to the canvas. */
function sendActive() {
  send({ type: 'active', active: selected.value })
}
watch(selected, sendActive)

// Presentation and props change in place: the component is updated, not remounted.
watch(
  () => [props.frame.presentation, props.frame.props],
  () => {
    send({ type: 'update', presentation: plain(props.frame.presentation), props: plain(props.frame.props), snapshotKey: contentKey(props.frame) })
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
    // Not 0 × 0 (nothing drawn yet): the frame would vanish, and its content would lay out in no room.
    if ((hugW.value || hugH.value) && (m.width >= 1 || m.height >= 1)) setMeasured(props.frame, Math.max(1, Math.ceil(m.width)), Math.max(1, Math.ceil(m.height)))
  } else if (m.type === 'error') {
    previewError.value = m.message
    becameReady()
    becameSettled()
  } else if (m.type === 'ready') {
    mounted = true
    previewError.value = ''
    becameReady()
    // A preview that has just started runs.
    resting.value = false
    restSoon()
  } else if (m.type === 'settled') {
    becameSettled()
  } else if (m.type === 'hmr') {
    // Its code changed: at rest, it runs for a while again, so that what changed is seen as it moves.
    stir()
    restSoon()
  } else if (m.type === 'snapshot') {
    // From a preview that has not mounted its component yet, it is a picture of an empty page (a preview up to 0.5.1
    // takes one when something asks for it while the component is still being loaded). Kept, the frame would count as
    // pictured, and one that runs only for its picture would stop before it had anything to show.
    if (!mounted) return
    clearTimeout(snapshotTimer)
    sharpens = m.scale !== undefined
    if (m.image) setSnapshot(props.frame, { ...m, image: m.image })
    else snapshotFailed(props.frame)
  } else if (m.type === 'painted') {
    if (m.token === paintToken) uncover()
  } else if (m.type === 'pan') {
    standIn()
    emit('pan', m.deltaX, m.deltaY, m.deltaMode)
  } else if (m.type === 'press') {
    // A press that reached the preview while it stood in for the pointer (below): it was aimed at what is on screen there.
    const p = toViewport(m.clientX, m.clientY)
    rest()
    pressAt(p.x, p.y)
  } else if (m.type === 'focus' && !state.dragging) {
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
    const p = toViewport(m.clientX, m.clientY)
    standIn()
    emit('zoom', p.x, p.y, m.deltaY)
  }
}

/** A point in the preview's own pixels, in the shell's viewport: offset by the iframe's place and scale on screen. */
function toViewport(x: number, y: number): { x: number; y: number } {
  const el = iframe.value!
  const r = el.getBoundingClientRect()
  const scale = el.offsetWidth ? r.width / el.offsetWidth : state.view.s
  return { x: r.left + x * scale, y: r.top + y * scale }
}

/**
 * This frame's preview forwards a canvas gesture (it is the selected frame, which takes the wheel itself). The
 * browser sends the rest of the gesture there too, but only while the preview is under the pointer. So, covered by
 * its picture, it stays where it is on screen until the view rests (camera.ts), and is told that presses reaching it
 * meanwhile are not for the component.
 */
function standIn() {
  const el = iframe.value
  if (!el || !snapshot.value || measuring.value) return
  if (forwarded(props.frame.id, el, () => send({ type: 'gesture', active: false }))) send({ type: 'gesture', active: true })
}

/** A press at a point of the shell's viewport that no element received: select the frame there, or nothing. */
function pressAt(x: number, y: number) {
  if (state.dragging || state.spaceDown) return
  const el = document.elementFromPoint(x, y)
  const frame = el?.closest<HTMLElement>('.frame')
  if (frame && el!.closest('.body')) {
    closeNote()
    state.selected = frame.dataset.id ?? null
  } else if (el?.classList.contains('host') || el?.classList.contains('world')) state.selected = null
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

/**
 * A press on the frame's content selects the frame. Only the selected frame's preview takes the pointer itself (see
 * canvas.css), so the first press on a frame never reaches the component: as in a design tool, it selects.
 */
function press(e: PointerEvent) {
  if (state.dragging || state.spaceDown) return
  if ((e.target as HTMLElement).closest('.note, .handle, .catcher')) return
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
  <div class="frame" :data-id="frame.id" :class="{ selected, live, revealed, resting, pictured: !!snapshot }" :style="{ left: frame.x + 'px', top: frame.y + 'px', width: width + 'px' }">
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

    <div class="body" :style="{ width: width + 'px', height: height + 'px' }" @pointerdown="press">
      <iframe
        v-if="live"
        :key="reloadKey"
        ref="iframe"
        :src="src"
        :data-frame-id="frame.id"
        :style="iframeStyle"
        @load="onLoad"
      />
      <!-- The frame's last picture. It is all there is of a frame that does not run (zoomed out, off screen), and it
           covers one that runs while it loads and while the view moves (canvas.css). -->
      <div v-if="snapshot" class="snapshot">
        <img :src="snapshot.url" alt="" draggable="false" :style="{ width: snapshot.width + 'px', height: snapshot.height + 'px' }" />
        <!-- Keyed by what it shows and where: one that failed to load stays hidden, and another image in its place does not. -->
        <Over v-for="(image, i) in snapshot.images" :key="`${i} ${image.src} ${image.x},${image.y}`" :image="image" />
      </div>
      <!-- No picture yet: a placeholder until it runs (and, while the view moves, until it has drawn). -->
      <div v-else-if="!blank && (!live || measuring || !settled)" class="overlay muted cover" :class="{ waiting: live && !measuring }">Loading…</div>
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
