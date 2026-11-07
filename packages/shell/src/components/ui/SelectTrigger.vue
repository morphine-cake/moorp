<script setup lang="ts">
import { SelectIcon, SelectTrigger, type SelectTriggerProps } from 'reka-ui'
import { ChevronDown } from 'lucide-vue-next'
import { cn } from '@/lib/cn'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<SelectTriggerProps & { size?: 'sm' | 'default' }>(), { size: 'default' })
</script>

<template>
  <!-- Solid, borderless trigger. The structure follows codeva's components/ui/select.tsx (SelectTrigger). -->
  <SelectTrigger
    v-bind="{ ...$attrs, ...props, class: undefined }"
    data-slot="select-trigger"
    :data-size="size"
    :class="
      cn(
        'flex w-fit items-center justify-between gap-2 rounded-lg px-2 whitespace-nowrap outline-none transition-[color,box-shadow,background-color]',
        size === 'sm' ? 'py-1 text-xs leading-4' : 'type-body-m py-1.5',
        'bg-field-solid text-field-fg data-[placeholder]:text-field-fg-placeholder [&_svg:not([class*=\'text-\']):not([class*=\'fg-\'])]:text-field-fg-placeholder',
        'hover:bg-field-solid-hover',
        'focus-visible:bg-field-solid-focus focus-visible:shadow-[inset_0_0_0_1.5px_var(--field-border-focus)]',
        'data-[state=open]:bg-field-solid-focus data-[state=open]:shadow-[inset_0_0_0_1.5px_var(--field-border-focus)]',
        'aria-invalid:shadow-[inset_0_0_0_1.5px_var(--field-border-error)]',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'data-[size=default]:h-8 data-[size=sm]:h-7',
        '*:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=\'size-\'])]:size-4',
        $attrs.class as string,
      )
    "
  >
    <slot />
    <SelectIcon as-child>
      <ChevronDown class="size-4" />
    </SelectIcon>
  </SelectTrigger>
</template>
