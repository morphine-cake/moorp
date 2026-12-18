<script setup lang="ts">
// The slot at the top of the sidebar for the project's brand: its logo, its name, or both, set in
// `.visual-canvas/brand.json`. Without one, Moorp's logo.
import { computed, ref, watch } from 'vue'
import { state } from '../store'
import { theme } from '../theme'
import MoorpLogo from './MoorpLogo.vue'

const brand = computed(() => state.info?.brand ?? {})
const src = computed(() => (theme.dark && brand.value.logoDark) || brand.value.logo || '')
// An image that does not load (deleted since) gives way to the text, or to Moorp's logo.
const broken = ref(false)
watch(src, () => (broken.value = false))
const showImage = computed(() => !!src.value && !broken.value)
const own = computed(() => showImage.value || !!brand.value.text)
</script>

<template>
  <div class="flex h-5 min-w-0 items-center gap-2">
    <template v-if="own">
      <img v-if="showImage" :src="src" :alt="brand.text ? '' : 'Logo'" class="block h-5 w-auto max-w-full min-w-0 object-contain object-left" @error="broken = true" />
      <span v-if="brand.text" class="type-heading-4 fg-base min-w-0 truncate" :title="brand.text">{{ brand.text }}</span>
    </template>
    <MoorpLogo v-else class="fg-base ml-0.5 block h-5 w-auto shrink-0" />
  </div>
</template>
