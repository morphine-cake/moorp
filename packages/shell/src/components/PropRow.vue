<script setup lang="ts">
import Label from '@/components/ui/Label.vue'

// One property row, Framer style: the label on the left, the value control(s) on the right, both 12px.
// `cols` is how many controls sit side by side in the value column (two for X/Y or value + mode);
// `stacked` puts the label above a full-width control instead (for text areas).
// Rows are top-aligned: the label sits in a 28px box, the height of one control or one line of values, so when a
// value wraps onto more lines the label stays level with its first line.
withDefaults(defineProps<{ label: string; for?: string; cols?: 1 | 2; stacked?: boolean }>(), { cols: 2, stacked: false })
</script>

<template>
  <div :class="stacked ? 'flex flex-col gap-1.5' : 'grid grid-cols-[76px_minmax(0,1fr)] items-start gap-x-2'">
    <Label :for="$props.for" class="fg-ghost text-xs leading-4 font-normal" :class="!stacked && 'flex h-7 items-center'">{{ label }}</Label>
    <div class="grid items-center gap-2" :class="[!stacked && 'min-h-7', cols === 2 && !stacked ? 'grid-cols-2' : 'grid-cols-1']">
      <slot />
    </div>
  </div>
</template>
