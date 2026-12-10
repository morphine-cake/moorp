<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import StatusBadge from '../components/StatusBadge.vue'
import UiButton from '../components/UiButton.vue'
import RecordPaymentDialog from '../components/RecordPaymentDialog.vue'
import { customerOf, deleteInvoice, invoices, itemsOf, money, settings, shortDate, totalOf } from '../app/data'

// `id` comes from the route in the prototype; a design frame passes it as a prop.
const props = defineProps<{ id?: string }>()
const route = useRoute()
const router = useRouter()
const id = computed(() => props.id ?? String(route.params.id ?? ''))
const invoice = computed(() => invoices.find((i) => i.id === id.value))
const customer = computed(() => (invoice.value ? customerOf(invoice.value.customer) : undefined))
const lines = computed(() => itemsOf(id.value))
const total = computed(() => totalOf(id.value))
const paying = ref(false)

function recordPayment(p: { date: string }) {
  if (!invoice.value) return
  invoice.value.status = 'paid'
  invoice.value.paid = p.date
  paying.value = false
}
function send() {
  if (invoice.value) invoice.value.status = 'open'
}
function remove() {
  if (!invoice.value || !confirm(`Delete ${invoice.value.id}? This cannot be undone.`)) return
  deleteInvoice(invoice.value.id)
  router.push('/invoices')
}
</script>

<template>
  <div class="page">
    <RouterLink to="/invoices" class="back">← Invoices</RouterLink>

    <template v-if="invoice">
      <header class="head">
        <div class="title">
          <h1 class="num">{{ invoice.id }}</h1>
          <StatusBadge :status="invoice.status" />
        </div>
        <div class="actions">
          <UiButton variant="danger" @click="remove">Delete</UiButton>
          <UiButton v-if="invoice.status === 'draft'" @click="send">Send invoice</UiButton>
          <UiButton v-else-if="invoice.status !== 'paid'" @click="paying = true">Record payment</UiButton>
        </div>
      </header>

      <p v-if="invoice.status === 'overdue'" class="banner">This invoice was due {{ shortDate(invoice.due) }}. Consider sending {{ customer?.name }} a reminder.</p>
      <p v-else-if="invoice.status === 'paid'" class="banner ok">Paid on {{ shortDate(invoice.paid) }}.</p>

      <div class="grid">
        <section class="card doc">
          <div class="parties">
            <div>
              <span class="label">From</span>
              <strong>{{ settings.company }}</strong>
              <span class="muted">{{ settings.address }}</span>
            </div>
            <div>
              <span class="label">Bill to</span>
              <strong>{{ customer?.name ?? invoice.customer }}</strong>
              <span class="muted">{{ customer?.email }} · {{ customer?.country }}</span>
            </div>
          </div>
          <table>
            <thead>
              <tr><th>Description</th><th class="right">Qty</th><th class="right">Price</th><th class="right">Amount</th></tr>
            </thead>
            <tbody>
              <tr v-for="l in lines" :key="l.id">
                <td>{{ l.description }}</td>
                <td class="right num">{{ l.quantity }}</td>
                <td class="right num">{{ money(l.price) }}</td>
                <td class="right num">{{ money(l.quantity * l.price) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr><td colspan="3">Total</td><td class="right num">{{ money(total) }}</td></tr>
            </tfoot>
          </table>
          <p class="footer-note">{{ settings.footer }}</p>
        </section>

        <aside class="card meta">
          <dl>
            <div><dt>Amount</dt><dd class="num big">{{ money(total) }}</dd></div>
            <div><dt>Issued</dt><dd>{{ shortDate(invoice.issued) }}</dd></div>
            <div><dt>Due</dt><dd>{{ shortDate(invoice.due) }}</dd></div>
            <div><dt>Customer plan</dt><dd>{{ customer?.plan ?? '—' }}</dd></div>
          </dl>
        </aside>
      </div>

      <RecordPaymentDialog v-if="paying" :invoice="invoice.id" :amount="total" @close="paying = false" @confirm="recordPayment" />
    </template>

    <div v-else class="card missing">
      <h1>Invoice not found</h1>
      <p class="muted">There is no invoice “{{ id }}”. It may have been deleted.</p>
      <RouterLink to="/invoices"><UiButton variant="secondary">Back to invoices</UiButton></RouterLink>
    </div>
  </div>
</template>

<style scoped>
.page { width: 100%; max-width: 1080px; margin: 0 auto; padding: 24px 32px 32px; display: grid; gap: 18px; }
.page > * { min-width: 0; }
.back { color: var(--muted); text-decoration: none; font-weight: 500; width: fit-content; }
.back:hover { color: var(--text); }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.title { display: flex; align-items: center; gap: 12px; }
h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
.actions { display: flex; gap: 8px; }
.banner { padding: 10px 14px; border-radius: 8px; background: var(--red-soft); color: var(--red); }
.banner.ok { background: var(--green-soft); color: var(--green); }
.grid { display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 16px; align-items: start; }
.doc { padding: 24px; display: grid; gap: 24px; }
.parties { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.parties div { display: grid; gap: 2px; }
.label { font-size: 12px; color: var(--faint); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px; }
.muted { color: var(--muted); }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 12px; font-weight: 500; color: var(--muted); padding: 8px 0; border-bottom: 1px solid var(--border); }
td { padding: 10px 0; border-bottom: 1px solid var(--border); }
th + th, td + td { padding-left: 12px; }
tfoot td { border-bottom: 0; font-weight: 600; font-size: 16px; padding-top: 14px; }
.right { text-align: right; }
.footer-note { color: var(--muted); font-size: 13px; }
.meta { padding: 18px; }
dl { margin: 0; display: grid; gap: 14px; }
dt { font-size: 12px; color: var(--muted); }
dd { margin: 2px 0 0; font-weight: 500; }
.big { font-size: 22px; font-weight: 600; }
.missing { padding: 40px; display: grid; gap: 10px; justify-items: start; }
.missing a { text-decoration: none; }
@media (max-width: 720px) {
  .page { padding: 16px; }
  .grid, .parties { grid-template-columns: 1fr; }
  .doc { padding: 16px; }
}
</style>
