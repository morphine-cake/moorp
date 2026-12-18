<script setup lang="ts">
import { computed, ref } from 'vue'
import UiModal from './UiModal.vue'
import UiButton from './UiButton.vue'
import FormField from './FormField.vue'
import { createInvoice, customers, money } from '../app/data'

// `customer` picks who the invoice is for (a customer's page opens it with them chosen).
const props = defineProps<{ customer?: string }>()
const emit = defineEmits<{ close: []; created: [id: string] }>()

const customer = ref(props.customer ?? customers[0]?.id ?? '')
const description = ref('')
const quantity = ref(1)
const price = ref<number | null>(null)
const tried = ref(false)
const errors = computed(() => ({
  description: description.value.trim() ? '' : 'Describe the work.',
  price: price.value && price.value > 0 ? '' : 'Enter an amount above zero.',
}))
const total = computed(() => (price.value ?? 0) * (quantity.value || 0))

function save(status: 'draft' | 'open') {
  tried.value = true
  if (errors.value.description || errors.value.price) return
  const id = createInvoice({ customer: customer.value, description: description.value.trim(), quantity: quantity.value || 1, price: price.value!, status })
  emit('created', id)
}
</script>

<template>
  <UiModal title="New invoice" description="Bill a customer for one line of work. You can add more later." @close="emit('close')">
    <FormField label="Customer">
      <select v-model="customer">
        <option v-for="c in customers" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </FormField>
    <FormField label="Description" :error="tried ? errors.description : ''">
      <input v-model="description" placeholder="Design sprint, December" autofocus />
    </FormField>
    <div class="pair">
      <FormField label="Quantity">
        <input v-model.number="quantity" type="number" min="1" />
      </FormField>
      <FormField label="Unit price" :error="tried ? errors.price : ''">
        <input v-model.number="price" type="number" min="0" placeholder="1200" />
      </FormField>
    </div>
    <p class="total">Total <strong class="num">{{ money(total) }}</strong></p>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">Cancel</UiButton>
      <UiButton variant="secondary" @click="save('draft')">Save draft</UiButton>
      <UiButton @click="save('open')">Send invoice</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.total { display: flex; justify-content: space-between; padding-top: 4px; color: var(--muted); }
.total strong { color: var(--text); font-size: 16px; }
</style>
