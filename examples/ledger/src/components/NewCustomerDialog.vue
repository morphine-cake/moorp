<script setup lang="ts">
import { computed, ref } from 'vue'
import UiModal from './UiModal.vue'
import UiButton from './UiButton.vue'
import FormField from './FormField.vue'
import { PLANS, createCustomer, type Plan } from '../app/data'

const emit = defineEmits<{ close: []; created: [id: string] }>()

const name = ref('')
const email = ref('')
const country = ref('')
const plan = ref<Plan>('Starter')
const tried = ref(false)
const errors = computed(() => ({
  name: name.value.trim() ? '' : 'Enter the company name.',
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) ? '' : 'Enter an email address invoices can go to.',
}))

function save() {
  tried.value = true
  if (errors.value.name || errors.value.email) return
  const id = createCustomer({ name: name.value.trim(), email: email.value.trim(), country: country.value.trim() || '—', plan: plan.value })
  emit('created', id)
}
</script>

<template>
  <UiModal title="New customer" description="Add a company you bill. Invoices go to the email below." @close="emit('close')">
    <FormField label="Company" :error="tried ? errors.name : ''">
      <input v-model="name" placeholder="Northwind Traders" autofocus />
    </FormField>
    <FormField label="Billing email" :error="tried ? errors.email : ''">
      <input v-model="email" type="email" placeholder="billing@company.com" />
    </FormField>
    <div class="pair">
      <FormField label="Country">
        <input v-model="country" placeholder="Netherlands" />
      </FormField>
      <FormField label="Plan">
        <select v-model="plan">
          <option v-for="p in PLANS" :key="p" :value="p">{{ p }}</option>
        </select>
      </FormField>
    </div>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">Cancel</UiButton>
      <UiButton @click="save">Add customer</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
</style>
