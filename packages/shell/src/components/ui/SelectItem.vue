<script setup lang="ts">
import { SelectItem, SelectItemIndicator, SelectItemText, type SelectItemProps } from 'reka-ui'
import { Check } from 'lucide-vue-next'
import { cn } from '@/lib/cn'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<SelectItemProps & { size?: 'default' | 'sm' }>(), { size: 'default' })
</script>

<template>
  <!-- Copied from codeva's components/ui/select.tsx (SelectItem). -->
  <SelectItem
    v-bind="{ ...$attrs, ...props, size: undefined, class: undefined }"
    data-slot="select-item"
    :class="
      cn(
        'relative flex w-full cursor-default items-center gap-2 rounded-lg pl-2 outline-none select-none',
        size === 'sm' ? 'min-h-6 py-1 pr-7 text-xs leading-4' : 'type-body-m min-h-5 py-1.5 pr-8',
        'text-field-fg focus:bg-field-bg-hover data-[state=checked]:bg-field-bg-selected',
        'data-[disabled]:text-field-fg-ghost data-[disabled]:pointer-events-none',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=\'size-\'])]:size-4 [&_svg]:text-field-fg-subtle data-[state=checked]:[&_svg]:text-field-fg',
        $attrs.class as string,
      )
    "
  >
    <span data-slot="select-item-indicator" class="absolute right-2 flex size-3.5 items-center justify-center">
      <SelectItemIndicator>
        <Check class="size-4" />
      </SelectItemIndicator>
    </span>
    <SelectItemText><slot /></SelectItemText>
  </SelectItem>
</template>
