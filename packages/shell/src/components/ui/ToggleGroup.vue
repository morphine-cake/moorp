<script setup lang="ts">
import type { Component } from 'vue'

// A small segmented control: pick one of a few icon options, click the active one again to clear it.
defineProps<{ label: string; options: { value: string; label: string; icon: Component }[] }>()
const model = defineModel<string | undefined>()
</script>

<template>
  <div role="group" :aria-label="label" class="bg-field-solid flex h-7 items-center gap-0.5 rounded-lg p-0.5">
    <button
      v-for="o in options"
      :key="o.value"
      type="button"
      :title="o.label"
      :aria-label="o.label"
      :aria-pressed="model === o.value"
      class="fg-ghost hover:fg-base grid h-6 flex-1 place-items-center rounded-md transition-colors aria-pressed:bg-[var(--nav-item-bg-selected)] aria-pressed:text-[var(--brand-fg)] aria-pressed:shadow-sm"
      @click="model = model === o.value ? undefined : o.value"
    >
      <component :is="o.icon" class="size-3.5" />
    </button>
  </div>
</template>
