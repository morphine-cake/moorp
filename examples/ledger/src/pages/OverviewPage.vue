<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import StatCard from '../components/StatCard.vue'
import InvoiceTable from '../components/InvoiceTable.vue'
import UiButton from '../components/UiButton.vue'
import NewInvoiceDialog from '../components/NewInvoiceDialog.vue'
import { customers, invoices, money, settings, totalOf } from '../app/data'

const router = useRouter()
const creating = ref(false)
const sum = (list: typeof invoices) => list.reduce((s, i) => s + totalOf(i.id), 0)

const outstanding = computed(() => invoices.filter((i) => i.status === 'open' || i.status === 'overdue'))
const overdue = computed(() => invoices.filter((i) => i.status === 'overdue'))
const paid = computed(() => invoices.filter((i) => i.status === 'paid'))

// Paid per month, the last six months.
const months = computed(() => {
  const now = new Date()
  return Array.from({ length: 6 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + k, 1)
    const key = d.toISOString().slice(0, 7)
    const total = sum(paid.value.filter((i) => i.paid.startsWith(key)))
    return { key, label: d.toLocaleDateString('en-US', { month: 'short' }), total }
  })
})
const peak = computed(() => Math.max(1, ...months.value.map((m) => m.total)))
const hello = computed(() => (new Date().getHours() < 12 ? 'Good morning' : 'Good afternoon'))
</script>

<template>
  <div class="page">
    <header class="head">
      <div>
        <h1>{{ hello }}</h1>
        <p class="sub">Here is how {{ settings.company }} is doing.</p>
      </div>
      <UiButton @click="creating = true">New invoice</UiButton>
    </header>

    <section class="stats">
      <StatCard label="Outstanding" :value="money(sum(outstanding))" :note="`${outstanding.length} invoices`" />
      <StatCard label="Overdue" :value="money(sum(overdue))" :note="overdue.length ? `${overdue.length} need a reminder` : 'All on time'" :tone="overdue.length ? 'warn' : 'good'" />
      <StatCard label="Collected" :value="money(sum(paid))" :note="`${paid.length} paid invoices`" tone="good" />
      <StatCard label="Customers" :value="String(customers.length)" note="Active this year" />
    </section>

    <section class="card chart">
      <div class="chart-head">
        <h2>Collected per month</h2>
        <span class="sub num">{{ money(months.reduce((s, m) => s + m.total, 0)) }} in six months</span>
      </div>
      <div class="bars">
        <div v-for="m in months" :key="m.key" class="bar-col">
          <div class="track">
            <span class="amount num">{{ m.total ? money(m.total) : '' }}</span>
            <div class="bar" :style="{ height: `${Math.max(2, (m.total / peak) * 85)}%` }" />
          </div>
          <span class="month">{{ m.label }}</span>
        </div>
      </div>
    </section>

    <section class="recent">
      <div class="section-head">
        <h2>Recent invoices</h2>
        <RouterLink to="/invoices" class="more">View all</RouterLink>
      </div>
      <InvoiceTable :limit="5" />
    </section>

    <NewInvoiceDialog v-if="creating" @close="creating = false" @created="(id) => router.push(`/invoices/${id}`)" />
  </div>
</template>

<style scoped>
.page { width: 100%; max-width: 1080px; margin: 0 auto; padding: 32px; display: grid; gap: 24px; }
.page > * { min-width: 0; }
.head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; }
h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
h2 { font-size: 15px; font-weight: 600; }
.sub { color: var(--muted); }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.chart { padding: 18px 20px; display: grid; gap: 16px; }
.chart-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.bars { display: grid; grid-template-columns: repeat(6, 1fr); gap: 14px; height: 180px; }
.bar-col { display: flex; flex-direction: column; gap: 6px; text-align: center; min-width: 0; }
/* The track is a fixed-height flex box, so the bar's percentage height has something to resolve against. */
.track { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: flex-end; gap: 6px; }
.bar { flex: none; border-radius: 6px 6px 2px 2px; background: linear-gradient(var(--accent), #6d8cf5); }
.amount { font-size: 11px; color: var(--muted); }
.month { font-size: 12px; color: var(--muted); }
.recent { display: grid; gap: 12px; }
.section-head { display: flex; justify-content: space-between; align-items: baseline; }
.more { color: var(--accent); text-decoration: none; font-weight: 500; }
@media (max-width: 720px) { .page { padding: 20px 16px; } .amount { display: none; } }
</style>
