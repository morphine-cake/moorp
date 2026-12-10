<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import UserCard from '../components/UserCard.vue'
import { people } from '../app/people'

const route = useRoute()
const router = useRouter()
const person = computed(() => people.find((p) => p.id === route.params.id))
</script>

<template>
  <section>
    <button @click="router.back()">← Back</button>
    <template v-if="person">
      <h1>{{ person.name }}</h1>
      <UserCard :name="person.name" :role="person.role" />
    </template>
    <p v-else>No one with the id “{{ route.params.id }}”.</p>
  </section>
</template>

<style scoped>
button { border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; padding: 0; margin-bottom: 16px; }
h1 { margin: 0 0 16px; font-size: 28px; }
</style>
