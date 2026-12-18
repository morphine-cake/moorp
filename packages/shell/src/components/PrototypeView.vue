<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { isProtocolMessage } from '@moorp/core'
import { AppWindow, ArrowLeft, ArrowRight, Monitor, RotateCw, Smartphone, SquareArrowOutUpRight, Tablet } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import ToggleGroup from '@/components/ui/ToggleGroup.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import ThemeToggle from '@/components/ui/ThemeToggle.vue'
import { ws } from '../workspace'
import { bindPrototype, navigatePrototype, prototypeRoute } from '../prototype'

// The open prototype, running full-size like the real website: Moorp's preview document with `?prototype=<name>`
// (hash history). It reloads its file itself when the file changes; the toolbar drives it with navigate / route messages.
const iframe = ref<HTMLIFrameElement | null>(null)
const src = computed(() => (ws.prototype ? `/__moorp/preview.html?${new URLSearchParams({ prototype: ws.prototype })}` : ''))
const reloads = ref(0)

const route = prototypeRoute
const address = ref('/')
watch(() => route.path, (p) => (address.value = p), { immediate: true })
watch(src, () => Object.assign(route, { path: '/', canBack: false, canForward: false }))

const navigate = navigatePrototype
bindPrototype(() => ({ window: iframe.value?.contentWindow, frameId: ws.prototype ?? undefined }))

function onMessage(e: MessageEvent) {
  if (e.source !== iframe.value?.contentWindow || !isProtocolMessage(e.data)) return
  if (e.data.type === 'route') Object.assign(route, { path: e.data.path, canBack: e.data.canBack, canForward: e.data.canForward })
}
onMounted(() => window.addEventListener('message', onMessage))
onUnmounted(() => window.removeEventListener('message', onMessage))

// Viewport: the whole area, or a device size centred in it.
const devices = [
  { value: 'fill', label: 'Fill the window', icon: AppWindow, width: 0, height: 0 },
  { value: 'desktop', label: 'Desktop 1440×900', icon: Monitor, width: 1440, height: 900 },
  { value: 'tablet', label: 'Tablet 768×1024', icon: Tablet, width: 768, height: 1024 },
  { value: 'mobile', label: 'Mobile 375×812', icon: Smartphone, width: 375, height: 812 },
]
const DEVICE_KEY = 'moorp:prototype-device'
const device = ref(localStorage.getItem(DEVICE_KEY) ?? 'fill')
watch(device, (d) => localStorage.setItem(DEVICE_KEY, d))
const size = computed(() => devices.find((d) => d.value === device.value) ?? devices[0]!)

// A device larger than the area is scaled down to fit, like a browser's device toolbar.
const stage = ref<HTMLElement | null>(null)
const area = ref({ w: 0, h: 0 })
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([e]) => e && (area.value = { w: e.contentRect.width, h: e.contentRect.height }))
  if (stage.value) observer.observe(stage.value)
})
onUnmounted(() => observer?.disconnect())
const scale = computed(() => {
  const s = size.value
  if (!s.width || !area.value.w) return 1
  return Math.min(1, (area.value.w - 48) / s.width, (area.value.h - 48) / s.height)
})
</script>

<template>
  <div class="flex h-full flex-col bg-[var(--bg-strong)]">
    <template v-if="ws.prototype">
      <form class="bg-base flex h-12 shrink-0 items-center gap-1 border-b px-2" @submit.prevent="navigate('push', address)">
        <Tooltip text="Back">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Back" :disabled="!route.canBack" @click="navigate('back')"><ArrowLeft /></Button>
        </Tooltip>
        <Tooltip text="Forward">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Forward" :disabled="!route.canForward" @click="navigate('forward')"><ArrowRight /></Button>
        </Tooltip>
        <Tooltip text="Reload">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Reload" @click="reloads++"><RotateCw /></Button>
        </Tooltip>
        <Input v-model="address" size="sm" spellcheck="false" aria-label="Address" class="type-code-s mx-1 min-w-0 flex-1" @focus="($event.target as HTMLInputElement).select()" />
        <ToggleGroup class="w-32 shrink-0" label="Viewport size" :model-value="device" :options="devices" @update:model-value="device = $event as string" />
        <Tooltip text="Open in a new tab">
          <Button as="a" variant="ghost" size="icon-sm" aria-label="Open in a new tab" :href="src + '#' + route.path" target="_blank" rel="noopener"><SquareArrowOutUpRight /></Button>
        </Tooltip>
        <ThemeToggle />
      </form>
      <div ref="stage" class="relative min-h-0 flex-1 overflow-hidden" :class="size.width ? 'grid place-items-center' : ''">
        <div
          :style="size.width ? { width: size.width + 'px', height: size.height + 'px', transform: `scale(${scale})` } : { position: 'absolute', inset: 0 }"
          class="bg-white"
          :class="size.width ? 'shadow-elevation-menu shrink-0 overflow-hidden rounded-lg' : ''"
        >
          <iframe :key="src + reloads" ref="iframe" :src="src" title="Prototype" class="block size-full border-0" />
        </div>
      </div>
    </template>
    <div v-else class="grid h-full place-content-center gap-1 p-6 text-center">
      <h2 class="type-heading-2">No prototype open</h2>
      <p class="type-body-m fg-ghost max-w-sm">A prototype runs the screens you designed as a working app. Ask Claude Code or Codex to “make a prototype” of your designs, or add one with + in the sidebar.</p>
    </div>
  </div>
</template>
