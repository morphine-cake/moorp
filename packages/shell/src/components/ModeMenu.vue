<script setup lang="ts">
import { computed } from 'vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { AppWindow, Check, ChevronDown, Frame, Table2 } from 'lucide-vue-next'
import { setMode, ws, type Mode } from '../workspace'
import { state } from '../store'

// Framer-style workspace switcher at the top left of the sidebar.
const modes: { value: Mode; label: string; hint: string; icon: typeof Frame }[] = [
  { value: 'design', label: 'Design', hint: 'Canvas of live frames', icon: Frame },
  { value: 'prototype', label: 'Prototype', hint: 'Use the app like a website', icon: AppWindow },
  { value: 'data', label: 'Data', hint: 'Mock data tables', icon: Table2 },
]
const current = computed(() => modes.find((m) => m.value === ws.mode)!)
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      class="bg-menu shadow-elevation-menu type-heading-4 flex h-9 min-w-0 items-center gap-2 rounded-xl pr-2 pl-1.5 outline-none hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-[var(--brand-bg)]"
      :title="state.info?.root"
      aria-label="Switch workspace"
    >
      <span class="bg-brand fg-brand-on grid size-6 shrink-0 place-items-center rounded-md"><component :is="current.icon" class="size-3.5" /></span>
      <span class="truncate">{{ current.label }}</span>
      <ChevronDown class="fg-ghost size-4 shrink-0" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="start"
        :side-offset="6"
        class="bg-menu fg-base shadow-elevation-menu z-50 min-w-[220px] rounded-xl p-1 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
      >
        <DropdownMenuItem
          v-for="m in modes"
          :key="m.value"
          class="text-field-fg focus:bg-field-bg-hover flex cursor-default items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none select-none"
          @select="setMode(m.value)"
        >
          <component :is="m.icon" class="fg-ghost size-4 shrink-0" />
          <span class="flex min-w-0 flex-col">
            <span class="type-body-m">{{ m.label }}</span>
            <span class="type-body-xs fg-ghost">{{ m.hint }}</span>
          </span>
          <Check v-if="m.value === ws.mode" class="ml-auto size-4 shrink-0" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
