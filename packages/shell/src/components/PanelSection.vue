<script setup lang="ts">
import { Info } from 'lucide-vue-next'
import Tooltip from '@/components/ui/Tooltip.vue'

// `hint` explains the section in a tooltip on an info icon next to the title, instead of text in the panel.
defineProps<{ title?: string; hint?: string }>()
</script>

<template>
  <section class="flex flex-col gap-2 border-b p-3 last:border-b-0">
    <!-- The title row; `actions` puts small icon buttons on its right. -->
    <div v-if="title" class="flex min-h-5 items-center justify-between gap-2 pb-0.5">
      <h4 class="type-heading-5 flex items-center gap-1">
        {{ title }}
        <Tooltip v-if="hint" :text="hint" side="left">
          <button type="button" class="fg-ghost hover:fg-base grid size-4 cursor-help place-items-center rounded-sm" :aria-label="`About ${title}: ${hint}`"><Info class="size-3" /></button>
        </Tooltip>
      </h4>
      <div v-if="$slots.actions" class="-my-1 -mr-1 flex items-center gap-0.5"><slot name="actions" /></div>
    </div>
    <slot />
  </section>
</template>
