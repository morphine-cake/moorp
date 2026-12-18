<script setup lang="ts">
import { computed } from 'vue'
import { Moon, Sun } from 'lucide-vue-next'
import { theme, toggleTheme } from '@/theme'
import Button from './Button.vue'
import Tooltip from './Tooltip.vue'

// Light or dark: the icon shows the theme now, a click switches to the other one (theme.ts).
withDefaults(defineProps<{ side?: 'top' | 'right' | 'bottom' | 'left' }>(), { side: 'bottom' })

const label = computed(() => (theme.dark ? 'Switch to light theme' : 'Switch to dark theme'))
</script>

<template>
  <Tooltip :text="label" :side="side">
    <Button variant="ghost" size="icon-sm" :aria-label="label" :aria-pressed="theme.dark" @click="toggleTheme">
      <Moon v-if="theme.dark" />
      <Sun v-else />
    </Button>
  </Tooltip>
</template>
