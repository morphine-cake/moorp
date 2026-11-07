<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { cn } from '@/lib/cn'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ size?: 'default' | 'sm' }>(), { size: 'default' })
const model = defineModel<string>()
const attrs = useAttrs()
const rest = computed(() => {
  const { class: _class, ...others } = attrs
  return others
})
</script>

<template>
  <!-- Solid, borderless field. The structure follows codeva's components/ui/textarea.tsx, with a filled shape instead of a border. -->
  <textarea
    v-model="model"
    v-bind="rest"
    data-slot="textarea"
    :class="
      cn(
        'flex field-sizing-content w-full min-w-0 rounded-lg px-2 py-1.5 outline-none transition-[color,box-shadow,background-color]',
        props.size === 'sm' ? 'min-h-16 text-xs leading-4' : 'type-body-m min-h-20',
        'bg-field-solid text-field-fg placeholder:text-field-fg-placeholder',
        'hover:bg-field-solid-hover',
        'focus-visible:bg-field-solid-focus focus-visible:shadow-[inset_0_0_0_1.5px_var(--field-border-focus)]',
        'aria-invalid:shadow-[inset_0_0_0_1.5px_var(--field-border-error)]',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'selection:bg-primary selection:text-primary-foreground',
        attrs.class as string,
      )
    "
  />
</template>
