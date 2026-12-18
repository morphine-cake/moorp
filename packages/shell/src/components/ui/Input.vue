<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { cn } from '@/lib/cn'

defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    /** `sm` is the compact 12px field used in the properties panel. */
    size?: 'default' | 'sm'
    /** A short unit or axis shown inside the field on the right, like `px` or `X`. */
    suffix?: string
    /** The same on the left, like `#` before a hex colour. */
    prefix?: string
  }>(),
  { size: 'default' },
)
const model = defineModel<string | number>()
const attrs = useAttrs()
const rest = computed(() => {
  const { class: _class, ...others } = attrs
  return others
})

// The two sizes are separate class strings: `type-body-m` sets its own font size, so it cannot be overridden by `text-xs`.
const sizing = computed(() => (props.size === 'sm' ? 'h-7 px-2 py-1 text-xs leading-4' : 'type-body-m h-8 px-2 py-1.5'))
const field = computed(() =>
  cn(
    'w-full min-w-0 rounded-lg outline-none transition-[color,box-shadow,background-color]',
    sizing.value,
    'bg-field-solid text-field-fg placeholder:text-field-fg-placeholder',
    'hover:bg-field-solid-hover',
    'focus-visible:bg-field-solid-focus focus-visible:shadow-[inset_0_0_0_1.5px_var(--field-border-focus)]',
    'aria-invalid:shadow-[inset_0_0_0_1.5px_var(--field-border-error)]',
    'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
    'selection:bg-primary selection:text-primary-foreground',
    props.suffix && 'pr-7',
    props.prefix && 'pl-5',
    attrs.class as string,
  ),
)
</script>

<template>
  <!-- Solid, borderless field. The structure follows codeva's components/ui/input.tsx, with a filled shape instead of a border. -->
  <div v-if="suffix || prefix" class="relative min-w-0 w-full">
    <span v-if="prefix" class="fg-placeholder pointer-events-none absolute inset-y-0 left-2 grid place-items-center text-xs">{{ prefix }}</span>
    <input v-model="model" v-bind="rest" data-slot="input" :class="field" />
    <span v-if="suffix" class="fg-placeholder pointer-events-none absolute inset-y-0 right-2 grid place-items-center text-xs">{{ suffix }}</span>
  </div>
  <input v-else v-model="model" v-bind="rest" data-slot="input" :class="field" />
</template>
