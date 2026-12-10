<script setup lang="ts">
import { ref } from 'vue'
import FormField from '../components/FormField.vue'
import ToggleRow from '../components/ToggleRow.vue'
import UiButton from '../components/UiButton.vue'
import { settings } from '../app/data'

// Edits apply right away (the sidebar shows the new company name); Save only confirms.
const saved = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
function save() {
  saved.value = true
  clearTimeout(timer)
  timer = setTimeout(() => (saved.value = false), 2000)
}
</script>

<template>
  <div class="page">
    <header class="head">
      <div>
        <h1>Settings</h1>
        <p class="sub">Your company details and how invoices are sent.</p>
      </div>
    </header>

    <form class="sections" @submit.prevent="save">
      <section class="card section">
        <div class="intro">
          <h2>Company</h2>
          <p class="sub">Shown on every invoice.</p>
        </div>
        <div class="fields">
          <FormField label="Company name"><input v-model="settings.company" /></FormField>
          <FormField label="Billing email"><input v-model="settings.email" type="email" /></FormField>
          <FormField label="Address"><input v-model="settings.address" /></FormField>
        </div>
      </section>

      <section class="card section">
        <div class="intro">
          <h2>Invoices</h2>
          <p class="sub">Defaults for new invoices.</p>
        </div>
        <div class="fields">
          <div class="pair">
            <FormField label="Currency">
              <select v-model="settings.currency">
                <option>USD</option>
                <option>EUR</option>
                <option>GBP</option>
                <option>TRY</option>
              </select>
            </FormField>
            <FormField label="Payment terms" hint="Days until due">
              <input v-model.number="settings.terms" type="number" min="0" />
            </FormField>
          </div>
          <FormField label="Footer note"><textarea v-model="settings.footer" /></FormField>
        </div>
      </section>

      <section class="card section">
        <div class="intro">
          <h2>Notifications</h2>
          <p class="sub">Emails to {{ settings.email }}.</p>
        </div>
        <div class="fields toggles">
          <ToggleRow v-model="settings.notifyPayment" label="Payment received" description="When a customer pays an invoice." />
          <ToggleRow v-model="settings.remindOverdue" label="Overdue reminders" description="Remind customers 3 days after the due date." />
          <ToggleRow v-model="settings.weeklySummary" label="Weekly summary" description="Every Monday: what came in and what is still open." />
        </div>
      </section>

      <footer class="bar">
        <span v-if="saved" class="saved">Saved</span>
        <UiButton type="submit">Save changes</UiButton>
      </footer>
    </form>
  </div>
</template>

<style scoped>
.page { width: 100%; max-width: 880px; margin: 0 auto; padding: 32px; display: grid; gap: 24px; }
.page > * { min-width: 0; }
h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
h2 { font-size: 15px; font-weight: 600; }
.sub { color: var(--muted); }
.sections { display: grid; gap: 16px; }
.section { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 24px; padding: 22px; }
.intro { display: grid; gap: 4px; align-content: start; }
.fields { display: grid; gap: 14px; }
.toggles { gap: 0; }
.toggles > :not(:last-child) { border-bottom: 1px solid var(--border); }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.bar { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
.saved { color: var(--green); font-weight: 500; }
@media (max-width: 720px) { .page { padding: 20px 16px; } .section { grid-template-columns: 1fr; gap: 14px; padding: 16px; } }
</style>
