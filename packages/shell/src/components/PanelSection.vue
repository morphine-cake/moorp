<script setup lang="ts">
defineProps<{ title?: string }>()
</script>

<template>
  <section class="flex flex-col gap-2 border-b p-3 last:border-b-0">
    <h4 v-if="title" class="type-heading-5 pb-0.5">{{ title }}</h4>
    <slot />
  </section>
</template>
