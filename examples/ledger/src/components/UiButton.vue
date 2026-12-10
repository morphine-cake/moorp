<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md'; type?: 'button' | 'submit' }>(), {
  variant: 'primary',
  size: 'md',
  type: 'button',
})
</script>

<template>
  <button :type="type" class="btn" :class="[variant, size]"><slot>Button</slot></button>
</template>

<style scoped>
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid transparent; border-radius: 8px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: background 0.12s, border-color 0.12s; }
.md { height: 36px; padding: 0 14px; }
.sm { height: 30px; padding: 0 10px; font-size: 13px; }
.primary { background: var(--accent); color: #fff; }
.primary:hover { background: #2549c7; }
.secondary { background: var(--surface); border-color: var(--border); }
.secondary:hover { background: #f4f4f5; }
.ghost { background: transparent; color: var(--muted); }
.ghost:hover { background: #f1f1f3; color: var(--text); }
.danger { background: var(--surface); border-color: #fbd5c4; color: var(--red); }
.danger:hover { background: var(--red-soft); }
.btn:disabled { opacity: 0.5; cursor: default; }
</style>
