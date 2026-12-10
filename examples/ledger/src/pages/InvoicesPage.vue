<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import InvoiceTable from '../components/InvoiceTable.vue'
import UiButton from '../components/UiButton.vue'
import NewInvoiceDialog from '../components/NewInvoiceDialog.vue'
import { STATUSES, customerOf, invoices, money, totalOf, type Status } from '../app/data'

// `status` and `query` set the starting filter (design frames use them to show a state).
const props = defineProps<{ status?: Status; query?: string }>()
const router = useRouter()
const filter = ref<Status | 'all'>(props.status ?? 'all')
const search = ref(props.query ?? '')
const creating = ref(false)

const countOf = (s: Status | 'all') => (s === 'all' ? invoices.length : invoices.filter((i) => i.status === s).length)
const rows = computed(() => {
  const q = search.value.trim().toLowerCase()
  return [...invoices]
    .reverse()
    .filter((i) => filter.value === 'all' || i.status === filter.value)
    .filter((i) => !q || i.id.toLowerCase().includes(q) || (customerOf(i.customer)?.name ?? '').toLowerCase().includes(q))
})
const shownTotal = computed(() => rows.value.reduce((s, i) => s + totalOf(i.id), 0))
</script>

<template>
  <div class="page">
    <header class="head">
      <div>
        <h1>Invoices</h1>
        <p class="sub num">{{ rows.length }} invoices · {{ money(shownTotal) }}</p>
      </div>
      <UiButton @click="creating = true">New invoice</UiButton>
    </header>

    <div class="toolbar">
      <div class="tabs" role="tablist">
        <button v-for="s in ['all', ...STATUSES] as const" :key="s" role="tab" :aria-selected="filter === s" :class="{ on: filter === s }" @click="filter = s">
          {{ s === 'all' ? 'All' : s[0]!.toUpperCase() + s.slice(1) }}
          <span class="count num">{{ countOf(s) }}</span>
        </button>
      </div>
      <input v-model="search" class="search" type="search" placeholder="Search by number or customer" />
    </div>

    <InvoiceTable :rows="rows">
      <template #empty>
        <template v-if="search">Nothing matches “{{ search }}”.</template>
        <template v-else>No {{ filter === 'all' ? '' : filter }} invoices.</template>
      </template>
    </InvoiceTable>

    <NewInvoiceDialog v-if="creating" @close="creating = false" @created="(id) => router.push(`/invoices/${id}`)" />
  </div>
</template>

<style scoped>
.page { width: 100%; max-width: 1080px; margin: 0 auto; padding: 32px; display: grid; gap: 20px; }
.page > * { min-width: 0; }
.head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; }
h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
.sub { color: var(--muted); }
.toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
.tabs { display: flex; gap: 2px; padding: 3px; background: #ececef; border-radius: 9px; overflow-x: auto; }
.tabs button { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border: 0; border-radius: 7px; background: transparent; color: var(--muted); font-weight: 500; cursor: pointer; white-space: nowrap; }
.tabs button.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow); }
.count { font-size: 12px; color: var(--faint); }
.search { flex: 1 1 220px; max-width: 320px; height: 36px; padding: 0 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); outline: none; }
.search:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
@media (max-width: 720px) { .page { padding: 20px 16px; } .search { max-width: none; } }
</style>
