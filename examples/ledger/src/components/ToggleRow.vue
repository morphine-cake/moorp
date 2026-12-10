<script setup lang="ts">
withDefaults(defineProps<{ label?: string; description?: string }>(), { label: 'Email me when an invoice is paid' })
const on = defineModel<boolean>({ default: true })
</script>

<template>
  <label class="row">
    <span class="text">
      <span class="label">{{ label }}</span>
      <span v-if="description" class="desc">{{ description }}</span>
    </span>
    <input v-model="on" type="checkbox" role="switch" class="switch" />
  </label>
</template>

<style scoped>
.row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; cursor: pointer; }
.text { display: grid; gap: 2px; }
.label { font-weight: 500; }
.desc { color: var(--muted); font-size: 13px; }
.switch { appearance: none; flex: none; width: 36px; height: 20px; border-radius: 999px; background: #d4d4d8; position: relative; cursor: pointer; transition: background 0.15s; margin: 0; }
.switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / 0.2); transition: transform 0.15s; }
.switch:checked { background: var(--accent); }
.switch:checked::after { transform: translateX(16px); }
</style>
