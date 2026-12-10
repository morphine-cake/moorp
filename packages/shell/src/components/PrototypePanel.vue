<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, ExternalLink, LayoutGrid, Plus, Trash2, X } from 'lucide-vue-next'
import { addPrototypeFrames, openSourceFile, state } from '../store'
import { deletePrototype, setMode, updatePrototype, ws } from '../workspace'
import { navigatePrototype, prototypeRoute } from '../prototype'
import PanelSection from './PanelSection.vue'
import PropRow from './PropRow.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Tooltip from '@/components/ui/Tooltip.vue'

const file = () => `.visual-canvas/prototypes/${ws.prototype}.json`

/** `/people/:id` matches `/people/ada`. */
function matches(pattern: string, path: string) {
  const re = new RegExp('^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\/:[^/]+/g, '/[^/]+') + '/?$')
  return re.test(path.split(/[?#]/)[0] ?? path)
}
const hasParams = (path: string) => path.includes(':')
const value = (e: Event) => (e.target as HTMLInputElement).value.trim()

function setLayout(e: Event) {
  const v = value(e)
  void updatePrototype((p) => (v ? (p.layout = { file: v }) : delete p.layout))
}
function setStart(e: Event) {
  const v = value(e) || '/'
  void updatePrototype((p) => (p.start = v.startsWith('/') ? v : '/' + v))
}
function setRoute(i: number, key: 'path' | 'file', e: Event) {
  const v = value(e)
  if (!v) return
  void updatePrototype((p) => {
    const r = p.routes[i]
    if (!r) return
    if (key === 'path') r.path = v.startsWith('/') ? v : '/' + v
    else r.source = { file: v }
  })
}
const removeRoute = (i: number) => void updatePrototype((p) => p.routes.splice(i, 1))

const newRoute = ref<string | null>(null)
function commitNewRoute(e: Event) {
  const v = value(e)
  const path = (newRoute.value || '/').trim()
  newRoute.value = null
  if (v) void updatePrototype((p) => p.routes.push({ path: path.startsWith('/') ? path : '/' + path, source: { file: v } }))
}

function confirmDelete() {
  if (ws.prototype && confirm(`Delete the prototype "${ws.prototype}"? Its screens (your components) are kept.`)) void deletePrototype(ws.prototype)
}

/** Desktop and mobile page frames running this prototype, on the open canvas (next to the designs). */
async function addToCanvas() {
  if (!ws.prototype || !state.current) return
  const name = ws.prototype
  await setMode('design')
  addPrototypeFrames(name)
}
</script>

<template>
  <aside class="panel bg-base flex min-w-0 flex-col overflow-auto border-l">
    <template v-if="ws.prototype">
      <header class="flex flex-col gap-1.5 border-b p-3">
        <div class="flex items-center gap-2">
          <strong class="type-heading-4 min-w-0 flex-1 truncate">{{ ws.prototype }}</strong>
          <Tooltip text="Open JSON in editor">
            <Button variant="ghost" size="icon-xs" aria-label="Open JSON in editor" @click="openSourceFile(file())"><ExternalLink /></Button>
          </Tooltip>
        </div>
        <div class="flex items-center gap-2">
          <Badge variant="violet">prototype</Badge>
          <span class="type-body-xs fg-ghost">{{ ws.prototypeDoc?.routes.length ?? 0 }} screens</span>
        </div>
      </header>

      <PanelSection v-if="ws.prototypeErrors.length" title="Problems">
        <ul class="type-body-xs list-disc pl-4 text-[var(--danger-fg,#dc2626)]">
          <li v-for="e in ws.prototypeErrors" :key="e">{{ e }}</li>
        </ul>
        <p class="text-[11px] leading-4 fg-ghost">Fix the file in your editor (or ask the AI that wrote it).</p>
      </PanelSection>

      <template v-if="ws.prototypeDoc">
        <PanelSection title="Screens">
          <div v-for="(r, i) in ws.prototypeDoc.routes" :key="i + r.path" class="group grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-1.5">
            <Input
              :model-value="r.path"
              size="sm"
              class="font-mono"
              :class="matches(r.path, prototypeRoute.path) ? 'text-[var(--brand-fg)]' : ''"
              aria-label="Route path"
              @change="setRoute(i, 'path', $event)"
            />
            <Input :model-value="r.source.file" size="sm" aria-label="Screen component" @change="setRoute(i, 'file', $event)" />
            <div class="flex">
              <Tooltip :text="hasParams(r.path) ? 'Reached from a link' : 'Go to this screen'">
                <Button variant="ghost" size="icon-xs" :disabled="hasParams(r.path)" aria-label="Go to this screen" @click="navigatePrototype('push', r.path)"><ArrowRight /></Button>
              </Tooltip>
              <Tooltip text="Remove screen">
                <Button variant="ghost" size="icon-xs" aria-label="Remove screen" @click="removeRoute(i)"><X /></Button>
              </Tooltip>
            </div>
          </div>
          <div v-if="newRoute !== null" class="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-1.5">
            <Input v-model="newRoute" size="sm" class="font-mono" aria-label="New route path" />
            <Input size="sm" placeholder="src/pages/Home.vue" aria-label="New screen component" autofocus @change="commitNewRoute" @keydown.esc="newRoute = null" />
            <Button variant="ghost" size="icon-xs" aria-label="Cancel" @click="newRoute = null"><X /></Button>
          </div>
          <Button v-else variant="secondary" size="sm" class="self-start text-xs" @click="newRoute = '/'"><Plus /> Add screen</Button>
        </PanelSection>

        <PanelSection title="App">
          <PropRow label="Start" :cols="1">
            <Input :model-value="ws.prototypeDoc.start ?? '/'" size="sm" class="font-mono" aria-label="Start route" @change="setStart" />
          </PropRow>
          <PropRow label="Layout" :cols="1">
            <Input :model-value="ws.prototypeDoc.layout?.file ?? ''" size="sm" placeholder="none" aria-label="Layout component" @change="setLayout" />
          </PropRow>
          <p class="text-[11px] leading-4 fg-ghost">The layout wraps every screen and renders <code class="type-code-xs">&lt;RouterView /&gt;</code> (a nav bar, say).</p>
        </PanelSection>
      </template>

      <PanelSection>
        <Button variant="secondary" size="sm" class="self-start text-xs" :disabled="!state.current" @click="addToCanvas"><LayoutGrid /> Show on canvas</Button>
        <p class="text-[11px] leading-4 fg-ghost">Adds desktop and mobile page frames running this prototype to the open canvas.</p>
        <Button variant="destructive" size="sm" class="self-start text-xs" @click="confirmDelete"><Trash2 /> Delete prototype</Button>
      </PanelSection>
    </template>
    <div v-else class="type-body-s fg-ghost p-3">No prototype open.</div>
  </aside>
</template>
