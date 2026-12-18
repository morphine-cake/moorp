<script setup lang="ts">
import { ref } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import Button from './Button.vue'

// Asks before a destructive action, in a small popover under its button instead of the browser's confirm dialog.
// The element in the default slot is the trigger; `confirm` is emitted when the popover's own button is pressed.
// `skip` goes straight to `confirm` without asking (an empty folder: nothing would be lost).
const props = withDefaults(defineProps<{ title: string; message?: string; confirmLabel?: string; skip?: boolean }>(), { confirmLabel: 'Delete' })
const emit = defineEmits<{ confirm: [] }>()
const open = ref(false)
function setOpen(v: boolean) {
  if (v && props.skip) return emit('confirm')
  open.value = v
}
function confirm() {
  open.value = false
  emit('confirm')
}
</script>

<template>
  <PopoverRoot :open="open" @update:open="setOpen">
    <PopoverTrigger as-child><slot /></PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        side="bottom"
        align="start"
        :side-offset="6"
        :collision-padding="12"
        class="bg-menu fg-base shadow-elevation-menu z-50 flex w-[240px] flex-col gap-3 rounded-xl p-3 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
      >
        <div class="flex flex-col gap-1">
          <p class="type-body-s-semibold">{{ title }}</p>
          <p v-if="message" class="type-body-s fg-ghost">{{ message }}</p>
        </div>
        <div class="flex justify-end gap-2">
          <Button variant="ghost" size="sm" class="text-xs" @click="open = false">Cancel</Button>
          <Button variant="destructive" size="sm" class="text-xs" @click="confirm">{{ confirmLabel }}</Button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
