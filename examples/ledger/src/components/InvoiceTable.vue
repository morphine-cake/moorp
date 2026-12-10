<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import StatusBadge from './StatusBadge.vue'
import { customerOf, invoices, money, shortDate, totalOf, type Invoice } from '../app/data'

// Without `rows` (on the canvas) it shows every invoice.
const props = defineProps<{ rows?: Invoice[]; limit?: number }>()
const router = useRouter()
const shown = computed(() => {
  const list = props.rows ?? [...invoices].reverse()
  return props.limit ? list.slice(0, props.limit) : list
})
</script>

<template>
  <div class="card wrap">
    <table>
      <thead>
        <tr>
          <th>Invoice</th>
          <th>Customer</th>
          <th class="hide-sm">Issued</th>
          <th class="hide-sm">Due</th>
          <th>Status</th>
          <th class="right">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="inv in shown" :key="inv.id" tabindex="0" @click="router.push(`/invoices/${inv.id}`)" @keydown.enter="router.push(`/invoices/${inv.id}`)">
          <td class="id num">{{ inv.id }}</td>
          <td class="customer">{{ customerOf(inv.customer)?.name ?? inv.customer }}</td>
          <td class="hide-sm muted">{{ shortDate(inv.issued) }}</td>
          <td class="hide-sm muted">{{ shortDate(inv.due) }}</td>
          <td><StatusBadge :status="inv.status" /></td>
          <td class="right num strong">{{ money(totalOf(inv.id)) }}</td>
        </tr>
        <tr v-if="!shown.length" class="empty">
          <td colspan="6"><slot name="empty">No invoices yet.</slot></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 12px; font-weight: 500; color: var(--muted); padding: 10px 16px; background: #fafafa; border-bottom: 1px solid var(--border); }
td { padding: 12px 16px; border-bottom: 1px solid var(--border); white-space: nowrap; }
tbody tr:last-child td { border-bottom: 0; }
tbody tr:not(.empty) { cursor: pointer; }
tbody tr:not(.empty):hover td { background: #fafafb; }
tr:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.id { font-weight: 500; }
.customer { overflow: hidden; text-overflow: ellipsis; max-width: 220px; }
.muted { color: var(--muted); }
.right { text-align: right; }
.strong { font-weight: 600; }
.empty td { text-align: center; color: var(--muted); padding: 40px 16px; cursor: default; }
@media (max-width: 720px) { .hide-sm { display: none; } td, th { padding-left: 12px; padding-right: 12px; } }
</style>
