<script setup lang="ts">
defineProps<{ label: string; hint?: string; error?: string }>()
</script>

<template>
  <label class="field">
    <span class="label">{{ label }}</span>
    <slot />
    <span v-if="error" class="error">{{ error }}</span>
    <span v-else-if="hint" class="hint">{{ hint }}</span>
  </label>
</template>

<style scoped>
.field { display: grid; gap: 6px; }
.label { font-size: 13px; font-weight: 500; }
.hint { font-size: 12px; color: var(--muted); }
.error { font-size: 12px; color: var(--red); }
.field :slotted(input), .field :slotted(select), .field :slotted(textarea) {
  width: 100%; height: 36px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); outline: none;
}
.field :slotted(textarea) { height: auto; min-height: 72px; padding: 8px 10px; resize: vertical; }
.field :slotted(:is(input, select, textarea):focus) { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
</style>
