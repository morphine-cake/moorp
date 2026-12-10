<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="app">
    <header>
      <strong>People</strong>
      <nav>
        <RouterLink to="/">Home</RouterLink>
        <RouterLink to="/people">Directory</RouterLink>
      </nav>
    </header>
    <main><RouterView /></main>
  </div>
</template>

<style scoped>
.app { min-height: 100vh; background: #fafafa; }
header { display: flex; align-items: center; gap: 24px; padding: 14px 24px; background: #fff; border-bottom: 1px solid #e4e4e7; }
nav { display: flex; gap: 16px; }
a { color: #52525b; text-decoration: none; font-size: 14px; }
a.router-link-exact-active { color: var(--accent); font-weight: 600; }
main { max-width: 720px; margin: 0 auto; padding: 32px 24px; }
</style>
