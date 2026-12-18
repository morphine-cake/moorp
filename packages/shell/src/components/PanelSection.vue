<script setup lang="ts">
import { ref, watch } from 'vue'
import { ChevronDown, ChevronRight, Info } from 'lucide-vue-next'
import Tooltip from '@/components/ui/Tooltip.vue'

// `hint` explains the section in a tooltip on an info icon next to the title, instead of text in the panel.
// `collapsible` lets the title fold the section away; the choice is kept in the browser, per title, so it holds for
// every frame and across reloads. `closedByDefault` starts it folded until it is opened once.
const props = defineProps<{ title?: string; hint?: string; collapsible?: boolean; closedByDefault?: boolean }>()

const key = () => `moorp:section-closed:${props.title}`
const read = () => {
  try {
    const v = localStorage.getItem(key())
    return v === '1' ? true : v === '0' ? false : !!props.closedByDefault
  } catch {
    return !!props.closedByDefault
  }
}
const closed = ref(props.collapsible && props.title ? read() : false)
watch(closed, (v) => {
  try {
    localStorage.setItem(key(), v ? '1' : '0')
  } catch {
    // Storage may be off (private mode): the section still folds, until the panel is shown again.
  }
})
</script>

<template>
  <section class="flex flex-col gap-2 border-b p-3 last:border-b-0">
    <!-- The title row; `actions` puts small icon buttons on its right. -->
    <div v-if="title" class="flex min-h-5 items-center justify-between gap-2">
      <h4 class="type-heading-5 flex items-center gap-1">
        <button
          v-if="collapsible"
          type="button"
          class="hover:fg-base -ml-1 flex cursor-pointer items-center gap-0.5 rounded-sm pr-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-bg)]"
          :aria-expanded="!closed"
          @click="closed = !closed"
        >
          <component :is="closed ? ChevronRight : ChevronDown" class="fg-ghost size-3.5 shrink-0" />
          {{ title }}
        </button>
        <template v-else>{{ title }}</template>
        <Tooltip v-if="hint" :text="hint" side="left">
          <button type="button" class="fg-ghost hover:fg-base grid size-4 cursor-help place-items-center rounded-sm" :aria-label="`About ${title}: ${hint}`"><Info class="size-3" /></button>
        </Tooltip>
      </h4>
      <div v-if="$slots.actions && !closed" class="-my-1 -mr-1 flex items-center gap-0.5"><slot name="actions" /></div>
    </div>
    <!-- The title keeps its place whether the section is open or folded: the space under it belongs to the content. -->
    <div v-if="!closed" class="flex flex-col gap-2 pt-0.5"><slot /></div>
  </section>
</template>
