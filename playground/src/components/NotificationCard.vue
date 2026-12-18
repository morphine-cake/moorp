<script setup lang="ts">
// A notification card whose props cover every control the properties panel draws: a choice from a union, on/off,
// text, a number, JSON (an object and an array), a required prop, defaults, descriptions and a long name.
import { computed } from 'vue'

type Action = { label: string; primary?: boolean }

const props = withDefaults(
  defineProps<{
    /** The heading of the card. */
    title: string
    /** Shown under the title. */
    message?: string
    tone?: 'info' | 'success' | 'warning' | 'danger'
    size?: 1 | 2 | 3
    /** Shows a close button in the corner. */
    dismissible?: boolean
    /** Unread items, shown as a count beside the title. 0 hides it. */
    count?: number
    author?: { name: string; role?: string }
    actions?: Action[]
    showRelativeTimestampInsteadOfAbsoluteDate?: boolean
  }>(),
  {
    message: '',
    tone: 'info',
    size: 2,
    dismissible: true,
    count: 0,
    showRelativeTimestampInsteadOfAbsoluteDate: false,
  },
)

const initials = computed(() =>
  (props.author?.name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join(''),
)
const when = computed(() => (props.showRelativeTimestampInsteadOfAbsoluteDate ? '5 minutes ago' : '18 Dec 2026, 10:42'))
</script>

<template>
  <article class="card" :class="[`tone-${tone}`, `size-${size}`]">
    <span class="bar" />
    <div class="body">
      <header class="head">
        <h3 class="title">{{ title }}</h3>
        <span v-if="count > 0" class="count">{{ count }}</span>
        <button v-if="dismissible" class="close" type="button" aria-label="Dismiss">×</button>
      </header>
      <p v-if="message" class="message">{{ message }}</p>
      <footer class="foot">
        <span v-if="author" class="author">
          <span class="avatar">{{ initials }}</span>
          <span>{{ author.name }}<template v-if="author.role"> · {{ author.role }}</template></span>
        </span>
        <span class="when">{{ when }}</span>
      </footer>
      <div v-if="actions?.length" class="actions">
        <button v-for="a in actions" :key="a.label" type="button" :class="a.primary ? 'primary' : 'secondary'">{{ a.label }}</button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.card { --tone: #2563eb; --tone-soft: #eff6ff; display: flex; gap: 12px; width: 360px; padding: 14px 16px; border: 1px solid #e5e7eb; border-radius: 12px; background: #fff; color: #111827; font: 14px/1.45 system-ui, sans-serif; box-sizing: border-box; }
.tone-success { --tone: #16a34a; --tone-soft: #f0fdf4; }
.tone-warning { --tone: #d97706; --tone-soft: #fffbeb; }
.tone-danger { --tone: #dc2626; --tone-soft: #fef2f2; }
.size-1 { width: 280px; padding: 10px 12px; font-size: 13px; }
.size-3 { width: 440px; padding: 18px 20px; font-size: 15px; }
.bar { flex: none; width: 4px; border-radius: 4px; background: var(--tone); }
.body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.head { display: flex; align-items: center; gap: 8px; }
.title { margin: 0; font-size: 1em; font-weight: 600; }
.count { padding: 0 7px; border-radius: 999px; background: var(--tone-soft); color: var(--tone); font-size: 12px; font-weight: 600; line-height: 20px; }
.close { margin-left: auto; border: 0; background: none; color: #9ca3af; font-size: 18px; line-height: 1; cursor: pointer; }
.message { margin: 0; color: #4b5563; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: #6b7280; font-size: 12px; }
.author { display: flex; align-items: center; gap: 6px; }
.avatar { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--tone-soft); color: var(--tone); font-size: 10px; font-weight: 600; }
.actions { display: flex; gap: 8px; margin-top: 4px; }
.actions button { padding: 5px 12px; border-radius: 8px; font: inherit; font-size: 13px; cursor: pointer; }
.primary { border: 1px solid var(--tone); background: var(--tone); color: #fff; }
.secondary { border: 1px solid #e5e7eb; background: #fff; color: #374151; }
</style>
