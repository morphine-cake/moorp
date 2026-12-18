<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { invoices, settings } from './data'

const initials = computed(() => settings.company.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())
const overdue = computed(() => invoices.filter((i) => i.status === 'overdue').length)
</script>

<template>
  <div class="shell">
    <aside>
      <div class="brand">
        <span class="logo">{{ initials }}</span>
        <span class="company">{{ settings.company }}</span>
      </div>
      <nav>
        <RouterLink to="/" class="link" exact-active-class="active">
          <svg viewBox="0 0 24 24"><path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z" /></svg>
          Overview
        </RouterLink>
        <RouterLink to="/invoices" class="link" active-class="active">
          <svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6zM14 3v5h5M9 13h7M9 17h7" /></svg>
          Invoices
          <span v-if="overdue" class="count">{{ overdue }}</span>
        </RouterLink>
        <RouterLink to="/customers" class="link" active-class="active">
          <svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></svg>
          Customers
        </RouterLink>
        <RouterLink to="/settings" class="link" active-class="active">
          <svg viewBox="0 0 24 24"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 9h.1a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 2z" /></svg>
          Settings
        </RouterLink>
      </nav>
      <p class="user">{{ settings.email }}</p>
    </aside>
    <main><RouterView /></main>
  </div>
</template>

<style scoped>
.shell { display: grid; grid-template-columns: 232px minmax(0, 1fr); min-height: 100vh; }
aside { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 20px; padding: 18px 12px; background: var(--surface); border-right: 1px solid var(--border); }
.brand { display: flex; align-items: center; gap: 10px; padding: 0 8px; }
.logo { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; background: var(--text); color: #fff; font-size: 12px; font-weight: 700; }
.company { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
nav { display: grid; gap: 2px; }
.link { display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 8px; color: var(--muted); text-decoration: none; font-weight: 500; }
.link:hover { background: #f4f4f5; color: var(--text); }
.link.active { background: var(--accent-soft); color: var(--accent); }
svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.count { margin-left: auto; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--red-soft); color: var(--red); font-size: 12px; display: grid; place-items: center; }
.user { margin-top: auto; padding: 0 8px; color: var(--faint); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
main { min-width: 0; }
@media (max-width: 720px) {
  .shell { grid-template-columns: 1fr; }
  aside { position: static; height: auto; flex-direction: row; align-items: center; gap: 8px; padding: 10px 12px; border-right: 0; border-bottom: 1px solid var(--border); }
  .company, .user { display: none; }
  nav { display: flex; gap: 2px; margin-left: auto; }
  .link { padding: 0 8px; font-size: 13px; }
  .link svg { display: none; }
}
</style>
