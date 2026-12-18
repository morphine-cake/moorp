<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Frame, PropControl } from '@moorp/core'
import { api } from '../api'
import { patchFrame } from '../store'
import { UNSET, extraProps, optionsFor, parseField, selectValue, show, withProp } from '../prop-values'
import { Braces, SlidersHorizontal } from 'lucide-vue-next'
import PanelSection from './PanelSection.vue'
import PropRow from './PropRow.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Textarea from '@/components/ui/Textarea.vue'
import Tooltip from '@/components/ui/Tooltip.vue'

// Controls for a component frame's props, built from the component's `defineProps` types (read by the dev server).
// Values are saved in the frame's `props`, as before; "Edit as JSON" shows them all as one object.
const props = defineProps<{ frame: Frame }>()

const controls = ref<PropControl[] | null>(null)
const error = ref('')
const loading = ref(false)
const source = computed(() => props.frame.source)
let ticket = 0

async function load() {
  const s = source.value
  const mine = ++ticket
  if (!s?.file) {
    controls.value = null
    error.value = ''
    return
  }
  loading.value = true
  try {
    const r = await api.props(s.file, s.export)
    if (mine !== ticket) return
    if ('error' in r) {
      controls.value = null
      error.value = r.error
    } else {
      controls.value = r.props
      error.value = ''
    }
  } catch (e) {
    if (mine !== ticket) return
    controls.value = null
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    if (mine === ticket) loading.value = false
  }
}
watch(() => [source.value?.file, source.value?.export], load, { immediate: true })
// The project's code changed (a prop added, a type edited): read the props again.
const onCode = () => void load()
window.addEventListener('moorp:code', onCode)
onBeforeUnmount(() => window.removeEventListener('moorp:code', onCode))

const values = computed(() => props.frame.props ?? {})
const set = (name: string, value: unknown) => patchFrame(props.frame.id, { props: withProp(props.frame.props, name, value) })

// Field errors (a number that does not parse, broken JSON), per prop.
const fieldErrors = ref<Record<string, string>>({})
watch(() => props.frame.id, () => (fieldErrors.value = {}))
function setField(c: PropControl, e: Event) {
  const r = parseField(c, (e.target as HTMLInputElement | HTMLTextAreaElement).value)
  if ('error' in r) {
    fieldErrors.value = { ...fieldErrors.value, [c.name]: r.error }
    return
  }
  const { [c.name]: _, ...rest } = fieldErrors.value
  fieldErrors.value = rest
  set(c.name, r.value)
}
const setChoice = (name: string, v: string | undefined) => set(name, !v || v === UNSET ? undefined : JSON.parse(v))
const jsonText = (v: unknown) => (v === undefined ? '' : JSON.stringify(v, null, 2))
const placeholder = (c: PropControl) => (c.default !== undefined ? show(c.default) : c.required ? 'Required' : 'Not set')

const extras = computed(() => (controls.value ? extraProps(props.frame.props, controls.value) : []))

// The whole object as JSON: always there when the props could not be read, and on request otherwise.
const asJson = ref(false)
const showJson = computed(() => asJson.value || (!controls.value && !loading.value))
const propsText = ref('')
const propsError = ref('')
watch(
  () => [props.frame.id, JSON.stringify(props.frame.props ?? null)],
  () => {
    propsText.value = props.frame.props ? JSON.stringify(props.frame.props, null, 2) : ''
    propsError.value = ''
  },
  { immediate: true },
)
function setProps() {
  const value = propsText.value.trim()
  if (!value) {
    propsError.value = ''
    return patchFrame(props.frame.id, { props: undefined })
  }
  try {
    const parsed = JSON.parse(value) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Props must be a JSON object, like { "isDark": true }')
    propsError.value = ''
    patchFrame(props.frame.id, { props: Object.keys(parsed).length ? (parsed as Record<string, unknown>) : undefined })
  } catch (e) {
    propsError.value = e instanceof Error ? e.message : String(e)
  }
}
</script>

<template>
  <PanelSection title="Props" collapsible hint="Read from the component's defineProps types and saved in the frame. Several frames can show one component in different states.">
    <template v-if="controls" #actions>
      <Tooltip :text="asJson ? 'Show controls' : 'Edit as JSON'">
        <Button variant="ghost" size="icon-xs" class="fg-ghost" :aria-label="asJson ? 'Show controls' : 'Edit as JSON'" @click="asJson = !asJson">
          <SlidersHorizontal v-if="asJson" />
          <Braces v-else />
        </Button>
      </Tooltip>
    </template>
    <p v-if="!source?.file" class="text-[11px] leading-4 fg-ghost">Choose a file to see its props.</p>
    <p v-else-if="loading && !controls" class="text-[11px] leading-4 fg-ghost">Reading props…</p>
    <template v-else-if="controls && !showJson">
      <p v-if="!controls.length" class="text-[11px] leading-4 fg-ghost">This component has no props.</p>
      <div v-if="controls.length" class="flex flex-col gap-3">
        <div v-for="c in controls" :key="c.name" class="flex flex-col gap-1">
          <PropRow :label="c.name" :for="`p-prop-${c.name}`" :cols="1" stacked>
            <template v-if="c.kind === 'select' || c.kind === 'boolean'">
              <Select
                size="sm"
                :model-value="selectValue(values[c.name])"
                :options="optionsFor(c)"
                :placeholder="c.required ? 'Choose…' : undefined"
                :invalid="c.required && values[c.name] === undefined"
                @update:model-value="setChoice(c.name, $event)"
              />
            </template>
            <Input
              v-else-if="c.kind === 'text' || c.kind === 'number'"
              :id="`p-prop-${c.name}`"
              size="sm"
              :type="c.kind === 'number' ? 'number' : 'text'"
              :model-value="values[c.name] === undefined ? '' : show(values[c.name])"
              :placeholder="placeholder(c)"
              :aria-invalid="fieldErrors[c.name] ? 'true' : undefined"
              @change="setField(c, $event)"
            />
            <Textarea
              v-else
              :id="`p-prop-${c.name}`"
              size="sm"
              rows="3"
              spellcheck="false"
              class="font-mono"
              :model-value="jsonText(values[c.name])"
              :placeholder="c.default !== undefined ? jsonText(c.default) : c.type"
              :aria-invalid="fieldErrors[c.name] ? 'true' : undefined"
              @change="setField(c, $event)"
            />
          </PropRow>
          <p v-if="fieldErrors[c.name]" class="text-[11px] leading-4 fg-error">{{ fieldErrors[c.name] }}</p>
          <p v-else-if="c.description" class="text-[11px] leading-4 fg-ghost">{{ c.description }}</p>
          <p v-else-if="c.kind === 'json' || c.required" class="type-code-xs fg-ghost truncate" :title="c.type">{{ c.type }}{{ c.required ? ' · required' : '' }}</p>
        </div>
      </div>
      <p v-if="extras.length" class="text-[11px] leading-4 fg-ghost">
        Also set, but not a prop of this component: <code class="type-code-xs">{{ extras.join(', ') }}</code>. They are passed as attributes; edit them as JSON.
      </p>
    </template>

    <template v-if="showJson">
      <p v-if="error" class="text-[11px] leading-4 fg-ghost">{{ error }}</p>
      <Textarea id="p-props" v-model="propsText" size="sm" rows="4" spellcheck="false" placeholder='{ "isDark": true }' class="font-mono" aria-label="Props as JSON" :aria-invalid="propsError ? 'true' : undefined" @change="setProps" />
      <p v-if="propsError" class="text-[11px] leading-4 fg-error">{{ propsError }}</p>
    </template>
  </PanelSection>
</template>
