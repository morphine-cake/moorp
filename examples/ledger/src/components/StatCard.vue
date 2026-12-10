<script setup lang="ts">
withDefaults(defineProps<{ label: string; value: string; note?: string; tone?: 'neutral' | 'good' | 'warn' }>(), {
  label: 'Outstanding',
  value: '$12,400',
  tone: 'neutral',
})
</script>

<template>
  <div class="card stat">
    <span class="label">{{ label }}</span>
    <strong class="value num">{{ value }}</strong>
    <span v-if="note" class="note" :class="tone">{{ note }}</span>
  </div>
</template>

<style scoped>
.stat { display: grid; gap: 6px; padding: 16px 18px; min-width: 200px; }
.label { color: var(--muted); font-size: 13px; }
.value { font-size: 26px; font-weight: 600; letter-spacing: -0.02em; }
.note { font-size: 12px; color: var(--muted); }
.good { color: var(--green); }
.warn { color: var(--red); }
</style>
