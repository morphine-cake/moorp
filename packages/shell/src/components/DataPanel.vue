<script setup lang="ts">
import { computed } from 'vue'
import { Code, Trash2 } from 'lucide-vue-next'
import { openSourceFile } from '../store'
import { columnKind, deleteTable, ws } from '../workspace'
import PanelSection from './PanelSection.vue'
import PropRow from './PropRow.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'

const file = computed(() => (ws.table ? `.visual-canvas/data/${ws.table}.json` : ''))
/** A valid JavaScript name for the import line. */
const binding = computed(() => (ws.table ?? 'rows').replace(/[^\w$]+(.)?/g, (_, c: string | undefined) => (c ?? '').toUpperCase()).replace(/^(\d)/, '_$1'))

function remove() {
  if (ws.table && window.confirm(`Delete the table “${ws.table}”? This deletes ${file.value}.`)) void deleteTable(ws.table)
}
</script>

<template>
  <aside class="panel bg-base flex min-w-0 flex-col overflow-auto border-l [scrollbar-gutter:stable]">
    <template v-if="ws.table">
      <header class="flex flex-col gap-1.5 border-b p-3">
        <strong class="type-heading-4 truncate">{{ ws.table }}</strong>
        <div class="flex items-center gap-2">
          <Badge variant="neutral">table</Badge>
          <span class="type-code-xs fg-ghost truncate">{{ file }}</span>
        </div>
      </header>

      <PanelSection title="Table">
        <PropRow label="Rows" :cols="1"><span class="type-body-s tabular-nums">{{ ws.rows?.length ?? '–' }}</span></PropRow>
        <PropRow label="Columns" :cols="1">
          <!-- 3px above and below a 22px badge = one 28px line, so the label lines up with the first row of badges. -->
          <div class="flex flex-wrap gap-1 py-[3px]">
            <Badge v-for="c in ws.columns" :key="c" variant="neutral">{{ c }} · {{ columnKind(c) }}</Badge>
          </div>
        </PropRow>
        <Button variant="secondary" size="sm" class="self-start text-xs" @click="openSourceFile(file)"><Code /> Open JSON in editor</Button>
      </PanelSection>

      <PanelSection title="Use it in a component">
        <pre class="type-code-xs bg-field-solid overflow-x-auto rounded-lg p-2.5 whitespace-pre">// in a file under src/
import {{ binding }} from '../{{ file }}'</pre>
        <p class="text-[11px] leading-4 fg-ghost">Import the JSON file from any component (the path is relative to that file). Edits here save to the file, and frames and prototypes using it update at once. Claude Code or Codex can edit the file too.</p>
      </PanelSection>

      <PanelSection>
        <Button variant="destructive" size="sm" class="self-start text-xs" @click="remove"><Trash2 /> Delete table</Button>
      </PanelSection>
    </template>
    <div v-else class="type-body-s fg-ghost p-3">No table open.</div>
  </aside>
</template>
