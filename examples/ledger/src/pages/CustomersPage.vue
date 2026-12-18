<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import UiButton from '../components/UiButton.vue'
import StatusBadge from '../components/StatusBadge.vue'
import NewCustomerDialog from '../components/NewCustomerDialog.vue'
import { PLANS, customers, invoicesOf, money, outstandingOf, type Plan } from '../app/data'

// `plan` and `query` set the starting filter (design frames use them to show a state).
const props = defineProps<{ plan?: Plan; query?: string }>()
const router = useRouter()
const filter = ref<Plan | 'all'>(props.plan ?? 'all')
const search = ref(props.query ?? '')
const creating = ref(false)

const countOf = (p: Plan | 'all') => (p === 'all' ? customers.length : customers.filter((c) => c.plan === p).length)
const rows = computed(() => {
  const q = search.value.trim().toLowerCase()
  return [...customers]
    .filter((c) => filter.value === 'all' || c.plan === filter.value)
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || c.country.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name))
})
const overdueOf = (id: string) => invoicesOf(id).some((i) => i.status === 'overdue')
const shownOwed = computed(() => rows.value.reduce((s, c) => s + outstandingOf(c.id), 0))
const open = (id: string) => router.push(`/customers/${id}`)
</script>

<template>
  <div class="page">
    <header class="head">
      <div>
        <h1>Customers</h1>
        <p class="sub num">{{ rows.length }} customers · {{ money(shownOwed) }} outstanding</p>
      </div>
      <UiButton @click="creating = true">New customer</UiButton>
    </header>

    <div class="toolbar">
      <div class="tabs" role="tablist">
        <button v-for="p in ['all', ...PLANS] as const" :key="p" role="tab" :aria-selected="filter === p" :class="{ on: filter === p }" @click="filter = p">
          {{ p === 'all' ? 'All' : p }}
          <span class="count num">{{ countOf(p) }}</span>
        </button>
      </div>
      <input v-model="search" class="search" type="search" placeholder="Search by name, email or country" />
    </div>

    <div class="card wrap">
      <table>
        <thead>
          <tr>
            <th>Customer</th>
            <th class="hide-sm">Country</th>
            <th>Plan</th>
            <th class="right hide-sm">Invoices</th>
            <th class="right">Outstanding</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id" tabindex="0" @click="open(c.id)" @keydown.enter="open(c.id)">
            <td>
              <div class="who">
                <span class="avatar">{{ c.name.slice(0, 1) }}</span>
                <div class="names">
                  <strong>{{ c.name }}</strong>
                  <span class="muted">{{ c.email }}</span>
                </div>
              </div>
            </td>
            <td class="hide-sm muted">{{ c.country }}</td>
            <td><span class="plan" :class="c.plan.toLowerCase()">{{ c.plan }}</span></td>
            <td class="right num hide-sm">{{ invoicesOf(c.id).length }}</td>
            <td class="right num">
              <span class="owed">
                <StatusBadge v-if="overdueOf(c.id)" status="overdue" />
                <strong>{{ money(outstandingOf(c.id)) }}</strong>
              </span>
            </td>
          </tr>
          <tr v-if="!rows.length" class="empty">
            <td colspan="5">
              <template v-if="search">No customer matches “{{ search }}”.</template>
              <template v-else>No {{ filter === 'all' ? '' : filter }} customers.</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <NewCustomerDialog v-if="creating" @close="creating = false" @created="(id) => router.push(`/customers/${id}`)" />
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
.wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 12px; font-weight: 500; color: var(--muted); padding: 10px 16px; background: #fafafa; border-bottom: 1px solid var(--border); }
td { padding: 12px 16px; border-bottom: 1px solid var(--border); white-space: nowrap; }
tbody tr:last-child td { border-bottom: 0; }
tbody tr:not(.empty) { cursor: pointer; }
tbody tr:not(.empty):hover td { background: #fafafb; }
tr:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.who { display: flex; align-items: center; gap: 12px; }
.avatar { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-weight: 600; flex: none; }
.names { display: grid; min-width: 0; }
.names strong { font-weight: 500; }
.names span { font-size: 13px; overflow: hidden; text-overflow: ellipsis; }
.muted { color: var(--muted); }
.right { text-align: right; }
.plan { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px; font-weight: 500; background: #f1f1f3; color: var(--muted); }
.plan.enterprise { background: var(--accent-soft); color: var(--accent); }
.plan.growth { background: var(--green-soft); color: var(--green); }
.owed { display: inline-flex; align-items: center; gap: 8px; }
.owed strong { font-weight: 600; }
.empty td { text-align: center; color: var(--muted); padding: 40px 16px; cursor: default; }
@media (max-width: 720px) {
  .page { padding: 20px 16px; }
  .search { max-width: none; }
  .hide-sm { display: none; }
  td, th { padding-left: 12px; padding-right: 12px; }
}
</style>
