<script setup lang="ts">
import { computed, ref } from 'vue'

// A modal for adding a person. On the canvas it is shown on its own; in the prototype, the directory opens it.
const props = withDefaults(defineProps<{ title?: string }>(), { title: 'New person' })
const emit = defineEmits<{ close: []; save: [person: { name: string; role: string }] }>()

const name = ref('')
const role = ref('')
const tried = ref(false)
const missing = computed(() => !name.value.trim())

function submit() {
  tried.value = true
  if (missing.value) return
  emit('save', { name: name.value.trim(), role: role.value.trim() })
}
</script>

<template>
  <div class="backdrop" @click.self="emit('close')">
    <form class="dialog" role="dialog" aria-modal="true" :aria-label="props.title" @submit.prevent="submit">
      <h2>{{ props.title }}</h2>
      <label>
        Name
        <input v-model="name" autofocus placeholder="Katherine Johnson" />
      </label>
      <p v-if="tried && missing" class="error">Enter a name.</p>
      <label>
        Role
        <input v-model="role" placeholder="Mathematician" />
      </label>
      <footer>
        <button type="button" class="ghost" @click="emit('close')">Cancel</button>
        <button type="submit">Add person</button>
      </footer>
    </form>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 0.35); padding: 24px; }
.dialog { width: min(400px, 100%); background: #fff; border-radius: 14px; padding: 24px; box-shadow: 0 20px 50px rgb(0 0 0 / 0.2); display: grid; gap: 14px; }
h2 { margin: 0; font-size: 20px; }
label { display: grid; gap: 6px; font-size: 14px; font-weight: 500; }
input { padding: 10px 12px; border: 1px solid #d4d4d8; border-radius: 8px; font: inherit; font-weight: 400; }
.error { margin: -8px 0 0; color: #dc2626; font-size: 13px; }
footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
button { border: 0; border-radius: 8px; padding: 9px 14px; font: inherit; font-weight: 500; cursor: pointer; background: var(--accent, #4f46e5); color: #fff; }
button.ghost { background: transparent; color: inherit; }
</style>
