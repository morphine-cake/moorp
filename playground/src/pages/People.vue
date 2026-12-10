<script setup lang="ts">
import { computed, ref } from 'vue'
import UserCard from '../components/UserCard.vue'
import NewPersonDialog from '../components/NewPersonDialog.vue'
import { people } from '../app/people'

const query = ref('')
const adding = ref(false)
function add(person: { name: string; role: string }) {
  const id = person.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + people.length
  people.push({ id, name: person.name, role: person.role, born: 0, featured: false })
  adding.value = false
}
const shown = computed(() => people.filter((p) => p.name.toLowerCase().includes(query.value.toLowerCase())))
</script>

<template>
  <section>
    <header>
      <h1>Directory</h1>
      <button type="button" @click="adding = true">New person</button>
    </header>
    <input v-model="query" placeholder="Search people" />
    <ul>
      <li v-for="p in shown" :key="p.id">
        <RouterLink :to="`/people/${p.id}`"><UserCard :name="p.name" :role="p.role" /></RouterLink>
      </li>
    </ul>
    <p v-if="!shown.length">Nobody matches “{{ query }}”.</p>
    <NewPersonDialog v-if="adding" @close="adding = false" @save="add" />
  </section>
</template>

<style scoped>
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
h1 { margin: 0; font-size: 28px; }
header button { border: 0; border-radius: 8px; padding: 9px 14px; font: inherit; font-weight: 500; cursor: pointer; background: var(--accent, #4f46e5); color: #fff; }
input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #d4d4d8; border-radius: 8px; font: inherit; margin-bottom: 16px; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
a { text-decoration: none; color: inherit; }
p { color: #71717a; }
</style>
