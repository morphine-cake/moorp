<script setup lang="ts">
import Label from '@/components/ui/Label.vue'

// One property row, Framer style: the label on the left, the value control(s) on the right, both 12px.
// `cols` is how many controls sit side by side in the value column (two for X/Y or value + mode);
// `stacked` puts the label above a full-width control instead (for text areas).
withDefaults(defineProps<{ label: string; for?: string; cols?: 1 | 2; stacked?: boolean }>(), { cols: 2, stacked: false })
</script>

<template>
  <div :class="stacked ? 'flex flex-col gap-1.5' : 'grid min-h-7 grid-cols-[76px_minmax(0,1fr)] items-center gap-x-2'">
    <Label :for="$props.for" class="fg-ghost text-xs leading-4 font-normal">{{ label }}</Label>
    <div class="grid items-center gap-2" :class="cols === 2 && !stacked ? 'grid-cols-2' : 'grid-cols-1'">
      <slot />
    </div>
  </div>
</template>
