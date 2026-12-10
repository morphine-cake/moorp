<script setup lang="ts">
// A centred dialog over a backdrop. Clicking the backdrop or pressing Escape closes it.
withDefaults(defineProps<{ title?: string; description?: string }>(), { title: 'Dialog' })
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div class="backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <div class="dialog" role="dialog" aria-modal="true" :aria-label="title">
      <header>
        <h2>{{ title }}</h2>
        <p v-if="description">{{ description }}</p>
      </header>
      <div class="body"><slot /></div>
      <footer><slot name="footer" /></footer>
    </div>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 24px; background: rgb(15 15 20 / 0.4); }
.dialog { width: min(440px, 100%); background: var(--surface); border-radius: 14px; box-shadow: 0 24px 60px rgb(0 0 0 / 0.22); }
header { padding: 20px 22px 4px; display: grid; gap: 4px; }
h2 { font-size: 17px; font-weight: 600; }
header p { color: var(--muted); }
.body { padding: 14px 22px; display: grid; gap: 14px; }
footer { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 22px 20px; }
</style>
