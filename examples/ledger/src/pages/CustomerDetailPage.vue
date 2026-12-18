<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import StatCard from '../components/StatCard.vue'
import InvoiceTable from '../components/InvoiceTable.vue'
import UiButton from '../components/UiButton.vue'
import NewInvoiceDialog from '../components/NewInvoiceDialog.vue'
import { customerOf, invoicesOf, money, outstandingOf, totalOf } from '../app/data'

// `id` comes from the route in the prototype; a design frame passes it as a prop.
const props = defineProps<{ id?: string }>()
const route = useRoute()
const router = useRouter()
const id = computed(() => props.id ?? String(route.params.id ?? ''))
const customer = computed(() => customerOf(id.value))
const list = computed(() => [...invoicesOf(id.value)].reverse())
const billed = computed(() => list.value.filter((i) => i.status !== 'draft').reduce((s, i) => s + totalOf(i.id), 0))
const overdue = computed(() => list.value.filter((i) => i.status === 'overdue'))
const creating = ref(false)
</script>

<template>
  <div class="page">
    <RouterLink to="/customers" class="back">← Customers</RouterLink>

    <template v-if="customer">
      <header class="head">
        <div class="title">
          <span class="avatar">{{ customer.name.slice(0, 1) }}</span>
          <div>
            <h1>{{ customer.name }}</h1>
            <p class="sub">{{ customer.email }} · {{ customer.country }}</p>
          </div>
        </div>
        <div class="actions">
          <a :href="`mailto:${customer.email}`"><UiButton variant="secondary">Email</UiButton></a>
          <UiButton @click="creating = true">New invoice</UiButton>
        </div>
      </header>

      <p v-if="overdue.length" class="banner">
        {{ overdue.length === 1 ? `${overdue[0]!.id} is` : `${overdue.length} invoices are` }} overdue. Consider sending {{ customer.name }} a reminder.
      </p>

      <div class="stats">
        <StatCard label="Billed" :value="money(billed)" :note="`${list.length} invoices`" />
        <StatCard label="Outstanding" :value="money(outstandingOf(customer.id))" :note="overdue.length ? `${overdue.length} overdue` : 'Nothing overdue'" :tone="overdue.length ? 'warn' : 'good'" />
        <StatCard label="Plan" :value="customer.plan" note="Billed monthly" />
      </div>

      <section class="section">
        <h2>Invoices</h2>
        <InvoiceTable :rows="list">
          <template #empty>No invoices for {{ customer.name }} yet.</template>
        </InvoiceTable>
      </section>

      <NewInvoiceDialog v-if="creating" :customer="customer.id" @close="creating = false" @created="(inv) => router.push(`/invoices/${inv}`)" />
    </template>

    <div v-else class="card missing">
      <h1>Customer not found</h1>
      <p class="muted">There is no customer “{{ id }}”. They may have been removed.</p>
      <RouterLink to="/customers"><UiButton variant="secondary">Back to customers</UiButton></RouterLink>
    </div>
  </div>
</template>

<style scoped>
.page { width: 100%; max-width: 1080px; margin: 0 auto; padding: 24px 32px 32px; display: grid; gap: 18px; }
.page > * { min-width: 0; }
.back { color: var(--muted); text-decoration: none; font-weight: 500; width: fit-content; }
.back:hover { color: var(--text); }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.title { display: flex; align-items: center; gap: 14px; min-width: 0; }
.avatar { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-size: 18px; font-weight: 600; flex: none; }
h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
h2 { font-size: 16px; font-weight: 600; }
.sub, .muted { color: var(--muted); }
.actions { display: flex; gap: 8px; }
.actions a { text-decoration: none; }
.banner { padding: 10px 14px; border-radius: 8px; background: var(--red-soft); color: var(--red); }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.section { display: grid; gap: 12px; }
.missing { padding: 40px; display: grid; gap: 10px; justify-items: start; }
.missing a { text-decoration: none; }
@media (max-width: 720px) {
  .page { padding: 16px; }
  .stats { grid-template-columns: 1fr; }
}
</style>
