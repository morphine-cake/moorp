<script setup lang="ts">
import type { Status } from '../app/data'

defineProps<{ status: Status }>()
</script>

<template>
  <span class="badge" :class="status">{{ status }}</span>
</template>

<style scoped>
.badge { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px; font-weight: 500; text-transform: capitalize; white-space: nowrap; }
.badge::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.draft { background: #f1f1f3; color: var(--muted); }
.open { background: var(--accent-soft); color: var(--accent); }
.overdue { background: var(--red-soft); color: var(--red); }
.paid { background: var(--green-soft); color: var(--green); }
</style>
