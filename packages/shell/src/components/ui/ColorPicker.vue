<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { Pipette, Search, X } from 'lucide-vue-next'
import { api } from '../../api'
import { hsvToRgb, parseColor, rgbToHsv, toHex, type HSVA } from '../../lib/color'
import Input from './Input.vue'

// A Framer-style fill picker: saturation/brightness square, hue and alpha sliders, hex + opacity fields,
// an eyedropper, and the project's own colour tokens (CSS custom properties found in its stylesheets).
// The value is a CSS colour string: a hex, or `var(--token)` when a token is picked.
const model = defineModel<string>({ default: '' })
// `placeholder` names the empty value (no colour set): it is shown in the field, and the picker offers it as its first
// choice, so the default can be chosen again.
const props = withDefaults(defineProps<{ placeholder?: string }>(), { placeholder: 'transparent' })
const defaultLabel = computed(() => props.placeholder.charAt(0).toUpperCase() + props.placeholder.slice(1))

type Token = { name: string; value: string; file: string }
const tokens = ref<Token[]>([])
const query = ref('')
const open = ref(false)
const tokenOf = (v: string) => /^var\(\s*(--[\w-]+)/.exec(v)?.[1]
const tokenByName = computed(() => new Map(tokens.value.map((t) => [t.name, t])))

/** The real colour behind the value, resolving a token through the project's stylesheets. */
const resolved = computed(() => {
  const name = tokenOf(model.value)
  return name ? (tokenByName.value.get(name)?.value ?? '') : model.value
})
const swatch = computed(() => resolved.value || 'transparent')

const hsv = reactive<HSVA>({ h: 0, s: 0, v: 1, a: 1 })
const hexText = ref('')
const alphaText = ref('100')

function load(css: string) {
  const rgba = parseColor(css)
  if (!rgba) return
  const next = rgbToHsv(rgba)
  // Hue and saturation are undefined for greys and black: keep the previous hue so the slider does not jump.
  hsv.h = next.s === 0 || next.v === 0 ? hsv.h : next.h
  hsv.s = next.s
  hsv.v = next.v
  hsv.a = next.a
  sync()
}
function sync() {
  const rgb = hsvToRgb({ ...hsv, a: 1 })
  hexText.value = toHex(rgb).slice(1).toUpperCase()
  alphaText.value = String(Math.round(hsv.a * 100))
}
watch(() => resolved.value, (v) => load(v), { immediate: true })

function emit() {
  sync()
  model.value = toHex(hsvToRgb(hsv))
}

// One drag helper for the three surfaces.
function drag(e: PointerEvent, apply: (x: number, y: number) => void) {
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const move = (ev: PointerEvent) => {
    const r = el.getBoundingClientRect()
    apply(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)))
    emit()
  }
  move(e)
  const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
}
const onSquare = (e: PointerEvent) => drag(e, (x, y) => { hsv.s = x; hsv.v = 1 - y })
const onHue = (e: PointerEvent) => drag(e, (x) => { hsv.h = x * 360 })
const onAlpha = (e: PointerEvent) => drag(e, (x) => { hsv.a = Math.round(x * 100) / 100 })

function commitHex() {
  const raw = hexText.value.replace('#', '').trim()
  const full = raw.length === 3 ? raw.replace(/./g, (c) => c + c) : raw
  if (!/^[0-9a-f]{6}$/i.test(full)) return sync()
  const alpha = hsv.a
  load('#' + full)
  hsv.a = alpha
  emit()
}
function commitAlpha() {
  const n = Number(alphaText.value.replace('%', ''))
  if (Number.isNaN(n)) return sync()
  hsv.a = Math.min(100, Math.max(0, n)) / 100
  emit()
}

const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window
async function pick() {
  try {
    const { sRGBHex } = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open()
    load(sRGBHex)
    emit()
  } catch { /* cancelled */ }
}

function chooseToken(t: Token) {
  model.value = `var(${t.name})`
}
function clear() {
  model.value = ''
}

const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return tokens.value.filter((t) => !q || t.name.toLowerCase().includes(q) || t.value.toLowerCase().includes(q))
})
const groups = computed(() => {
  const map = new Map<string, Token[]>()
  for (const t of shown.value) (map.get(t.file) ?? map.set(t.file, []).get(t.file)!).push(t)
  return [...map]
})

onMounted(() => { api.colorTokens().then((t) => (tokens.value = t)).catch(() => {}) })
watch(open, (o) => { if (o) api.colorTokens().then((t) => (tokens.value = t)).catch(() => {}) })

const checker = 'bg-[length:8px_8px] bg-[position:0_0,0_4px,4px_-4px,-4px_0] bg-[image:linear-gradient(45deg,#d4d4d4_25%,transparent_25%),linear-gradient(-45deg,#d4d4d4_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#d4d4d4_75%),linear-gradient(-45deg,transparent_75%,#d4d4d4_75%)]'
const hueColor = computed(() => toHex(hsvToRgb({ h: hsv.h, s: 1, v: 1, a: 1 })))
const solid = computed(() => toHex(hsvToRgb({ ...hsv, a: 1 })))
</script>

<template>
  <PopoverRoot v-model:open="open">
    <div class="bg-field-solid hover:bg-field-solid-hover focus-within:bg-field-solid-focus flex h-7 min-w-0 items-center gap-2 rounded-lg pr-1 pl-1">
      <PopoverTrigger as-child>
        <button type="button" class="relative size-5 shrink-0 overflow-hidden rounded-[6px] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" :class="checker" aria-label="Open colour picker">
          <span class="absolute inset-0" :style="{ background: swatch }" />
        </button>
      </PopoverTrigger>
      <input
        class="text-field-fg placeholder:text-field-fg-placeholder min-w-0 flex-1 bg-transparent text-xs leading-4 outline-none"
        :value="model"
        :placeholder="placeholder"
        aria-label="Colour value"
        @change="model = ($event.target as HTMLInputElement).value.trim()"
      />
      <button v-if="model" type="button" class="fg-ghost hover:fg-base grid size-5 shrink-0 place-items-center rounded-sm" aria-label="Clear colour" @click="clear"><X class="size-3.5" /></button>
    </div>

    <PopoverPortal>
      <PopoverContent
        side="left"
        align="start"
        :side-offset="12"
        :collision-padding="12"
        class="bg-base z-50 flex max-h-[min(640px,var(--reka-popover-content-available-height))] w-[264px] flex-col gap-3 overflow-y-auto rounded-2xl border p-3 shadow-[var(--effect-nav-item)] outline-none [&>*]:shrink-0"
        style="box-shadow: 0 12px 40px rgb(0 0 0 / 0.18)"
      >
        <div class="flex items-center justify-between">
          <h4 class="type-heading-5">Fill</h4>
          <button type="button" class="fg-ghost hover:fg-base grid size-5 place-items-center rounded-sm" aria-label="Close" @click="open = false"><X class="size-4" /></button>
        </div>

        <!-- Every part keeps its size (shrink-0 above): when the popover is short it scrolls, rather than squeezing the
             square and the sliders flat. -->
        <!-- Saturation (x) and brightness (y) -->
        <div class="relative h-32 w-full cursor-crosshair touch-none overflow-hidden rounded-lg" :style="{ background: hueColor }" @pointerdown="onSquare">
          <div class="absolute inset-0" style="background: linear-gradient(to right, #fff, transparent)" />
          <div class="absolute inset-0" style="background: linear-gradient(to top, #000, transparent)" />
          <span class="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.3)]" :style="{ left: hsv.s * 100 + '%', top: (1 - hsv.v) * 100 + '%', background: solid }" />
        </div>

        <!-- Hue -->
        <div class="relative h-3 w-full cursor-pointer touch-none rounded-full" style="background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" @pointerdown="onHue">
          <span class="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.3)]" :style="{ left: (hsv.h / 360) * 100 + '%', background: hueColor }" />
        </div>
        <!-- Alpha -->
        <div class="relative h-3 w-full cursor-pointer touch-none overflow-hidden rounded-full" :class="checker" @pointerdown="onAlpha">
          <div class="absolute inset-0" :style="{ background: `linear-gradient(to right, transparent, ${solid})` }" />
        </div>

        <div class="grid grid-cols-[1fr_72px] gap-2">
          <Input v-model="hexText" size="sm" prefix="#" class="font-mono uppercase" aria-label="Hex" @change="commitHex" @keydown.enter="commitHex" />
          <Input v-model="alphaText" size="sm" suffix="%" aria-label="Opacity" @change="commitAlpha" @keydown.enter="commitAlpha" />
        </div>
        <button
          v-if="hasEyeDropper"
          type="button"
          class="bg-field-solid hover:bg-field-solid-hover flex h-7 items-center justify-center gap-1.5 rounded-lg text-xs"
          @click="pick"
        ><Pipette class="size-3.5" /> Pick from screen</button>

        <div class="border-t pt-3">
          <label class="flex h-7 items-center gap-2 px-1">
            <Search class="fg-ghost size-3.5 shrink-0" />
            <input v-model="query" class="placeholder:text-field-fg-placeholder min-w-0 flex-1 bg-transparent text-xs leading-4 outline-none" placeholder="Search colours..." />
          </label>
        </div>

        <div class="flex flex-col gap-2">
          <button
            type="button"
            class="hover:bg-field-solid-hover flex h-7 items-center gap-2 rounded-lg px-1 text-left text-xs"
            :class="!model && 'bg-field-solid'"
            @click="clear"
          >
            <span class="relative size-5 shrink-0 overflow-hidden rounded-[6px] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" :class="checker" />
            <span class="min-w-0 flex-1 truncate">{{ defaultLabel }}</span>
            <span class="fg-ghost shrink-0 text-[11px]">Default</span>
          </button>
          <p v-if="!tokens.length" class="fg-ghost px-1 text-[11px] leading-4">No colour tokens found. Declare colours as CSS custom properties (for example <code class="type-code-xs">--brand: #4f46e5</code>) in a stylesheet of your project.</p>
          <p v-else-if="!groups.length" class="fg-ghost px-1 text-[11px] leading-4">No colours match.</p>
          <section v-for="[file, list] in groups" :key="file" class="flex flex-col gap-0.5">
            <h5 class="fg-ghost truncate px-1 text-[11px] leading-4" :title="file">{{ file }}</h5>
            <button
              v-for="t in list"
              :key="t.name"
              type="button"
              class="hover:bg-field-solid-hover flex h-7 items-center gap-2 rounded-lg px-1 text-left text-xs"
              :class="tokenOf(model) === t.name && 'bg-field-solid'"
              :title="t.value"
              @click="chooseToken(t)"
            >
              <span class="relative size-5 shrink-0 overflow-hidden rounded-[6px] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" :class="checker"><span class="absolute inset-0" :style="{ background: t.value }" /></span>
              <span class="min-w-0 flex-1 truncate">{{ t.name.replace(/^--/, '') }}</span>
              <span class="fg-ghost type-code-xs shrink-0">{{ t.value }}</span>
            </button>
          </section>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
