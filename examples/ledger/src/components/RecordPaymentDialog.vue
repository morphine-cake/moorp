<script setup lang="ts">
import { ref } from 'vue'
import UiModal from './UiModal.vue'
import UiButton from './UiButton.vue'
import FormField from './FormField.vue'
import { money, today } from '../app/data'

withDefaults(defineProps<{ invoice?: string; amount?: number }>(), { invoice: 'INV-1042', amount: 3720 })
const emit = defineEmits<{ close: []; confirm: [payment: { date: string; method: string }] }>()

const date = ref(today())
const method = ref('Bank transfer')
</script>

<template>
  <UiModal :title="`Record payment for ${invoice}`" :description="`Marks the invoice as paid in full (${money(amount)}).`" @close="emit('close')">
    <FormField label="Payment date">
      <input v-model="date" type="date" />
    </FormField>
    <FormField label="Method">
      <select v-model="method">
        <option>Bank transfer</option>
        <option>Card</option>
        <option>PayPal</option>
        <option>Cash</option>
      </select>
    </FormField>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">Cancel</UiButton>
      <UiButton @click="emit('confirm', { date, method })">Record payment</UiButton>
    </template>
  </UiModal>
</template>
