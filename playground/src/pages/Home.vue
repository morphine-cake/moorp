<script setup lang="ts">
import Counter from '../components/Counter.vue'
</script>

<template>
  <section>
    <h1>Welcome</h1>
    <p>This prototype runs as a real app: the links navigate, and the counter keeps its state while you stay on this page.</p>
    <Counter />
    <p><RouterLink to="/people">Browse the directory →</RouterLink></p>
  </section>
</template>

<style scoped>
h1 { margin: 0 0 8px; font-size: 28px; }
p { color: #52525b; line-height: 1.5; }
a { color: var(--accent); }
</style>
