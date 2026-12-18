<script setup lang="ts">
import { cn } from '@/lib/cn'

// A vertical one fills the height of its row; give it a height (and `self-center`) for a shorter, centred line.
// Plain classes, not data-attribute variants, so that a caller's classes win over these.
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{ orientation?: 'horizontal' | 'vertical' }>(), { orientation: 'horizontal' })
</script>

<template>
  <div
    v-bind="{ ...$attrs, class: undefined }"
    role="separator"
    data-slot="separator"
    :data-orientation="orientation"
    :aria-orientation="orientation"
    :class="cn('bg-border shrink-0', orientation === 'vertical' ? 'w-px self-stretch' : 'h-px w-full', $attrs.class as string)"
  />
</template>
