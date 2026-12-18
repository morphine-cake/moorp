<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Plus, X } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import ThemeToggle from '@/components/ui/ThemeToggle.vue'
import { addColumn, addRow, columnKind, parseCell, removeColumn, removeRow, renameColumn, setCell, ws } from '../workspace'

// The open mock data table as an editable grid: every cell is a field, changes are saved to the JSON file.
const display = (v: unknown) => (v === null || v === undefined ? '' : String(v))

function onCell(row: number, column: string, e: Event) {
  setCell(row, column, parseCell((e.target as HTMLInputElement).value, columnKind(column)))
}

// Column header editing: double-click renames, the + at the end adds one.
const editing = ref<{ column: string | null; draft: string } | null>(null)
const headerInput = ref<HTMLInputElement[] | HTMLInputElement | null>(null)
async function startEdit(column: string | null) {
  editing.value = { column, draft: column ?? '' }
  await nextTick()
  const el = Array.isArray(headerInput.value) ? headerInput.value[0] : headerInput.value
  el?.focus()
  el?.select()
}
function finishEdit(apply: boolean) {
  const e = editing.value
  editing.value = null
  if (!apply || !e) return
  if (e.column === null) addColumn(e.draft)
  else renameColumn(e.column, e.draft)
}

async function addRowAndFocus() {
  addRow()
  await nextTick()
  document.querySelector<HTMLInputElement>('.data-grid tbody tr:last-child input:not([type=checkbox])')?.focus()
}

/** Enter moves down a row, like a spreadsheet. */
function down(e: KeyboardEvent) {
  const td = (e.target as HTMLElement).closest('td')
  const tr = td?.parentElement
  const next = tr?.nextElementSibling?.children[td!.cellIndex]?.querySelector<HTMLInputElement>('input')
  if (next) {
    e.preventDefault()
    next.focus()
    next.select()
  }
}
</script>

<template>
  <div class="flex h-full flex-col">
    <div v-if="ws.table" class="bg-base flex h-12 shrink-0 items-center gap-2 border-b px-4">
      <strong class="type-heading-4">{{ ws.table }}</strong>
      <span class="type-body-s fg-ghost tabular-nums">{{ ws.rows?.length ?? 0 }} rows · {{ ws.columns.length }} columns</span>
      <Button variant="secondary" size="sm" class="ml-auto text-xs" :disabled="!ws.rows" @click="addRowAndFocus"><Plus /> Row</Button>
      <Button variant="secondary" size="sm" class="text-xs" :disabled="!ws.rows" @click="startEdit(null)"><Plus /> Column</Button>
      <ThemeToggle />
    </div>

    <div v-if="ws.tableErrors.length" class="bg-error-soft fg-error-strong type-body-s m-4 rounded-xl p-3">
      <strong>{{ ws.table }}.json can't be shown as a table:</strong>
      <ul class="mt-1 list-disc pl-5">
        <li v-for="e in ws.tableErrors" :key="e">{{ e }}</li>
      </ul>
    </div>

    <div v-else-if="ws.rows" class="min-h-0 flex-1 overflow-auto">
      <table class="data-grid type-body-s min-w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th class="row-number" />
            <th v-for="c in ws.columns" :key="c" class="group">
              <input
                v-if="editing?.column === c"
                ref="headerInput"
                v-model="editing.draft"
                class="cell-input font-semibold"
                aria-label="Column name"
                @keydown.enter="finishEdit(true)"
                @keydown.esc="finishEdit(false)"
                @blur="finishEdit(true)"
              />
              <div v-else class="flex items-center gap-1.5 px-2.5" @dblclick="startEdit(c)">
                <span class="truncate font-semibold" title="Double-click to rename">{{ c }}</span>
                <span class="type-code-xs fg-ghost">{{ columnKind(c) === 'text' ? 'Aa' : columnKind(c) === 'number' ? '#' : '✓' }}</span>
                <Tooltip text="Remove column">
                  <Button variant="ghost" size="icon-xs" class="ml-auto opacity-0 group-hover:opacity-100" :aria-label="`Remove column ${c}`" @click="removeColumn(c)"><X /></Button>
                </Tooltip>
              </div>
            </th>
            <th v-if="editing && editing.column === null">
              <input
                ref="headerInput"
                v-model="editing.draft"
                class="cell-input font-semibold"
                placeholder="Column name"
                aria-label="New column name"
                @keydown.enter="finishEdit(true)"
                @keydown.esc="finishEdit(false)"
                @blur="finishEdit(true)"
              />
            </th>
            <th class="w-full" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in ws.rows" :key="i" class="group">
            <td class="row-number">
              <div class="flex h-full items-center justify-center">
                <span class="type-code-xs fg-ghost tabular-nums group-hover:hidden">{{ i + 1 }}</span>
                <Tooltip text="Remove row">
                  <Button variant="ghost" size="icon-xs" class="hidden group-hover:inline-flex" :aria-label="`Remove row ${i + 1}`" @click="removeRow(i)"><X /></Button>
                </Tooltip>
              </div>
            </td>
            <td v-for="c in ws.columns" :key="c">
              <label v-if="columnKind(c) === 'boolean'" class="flex h-8 items-center px-2.5">
                <input type="checkbox" :checked="row[c] === true" :aria-label="`${c}, row ${i + 1}`" @change="setCell(i, c, ($event.target as HTMLInputElement).checked)" />
              </label>
              <input
                v-else
                class="cell-input"
                :class="columnKind(c) === 'number' && 'text-right tabular-nums'"
                :value="display(row[c])"
                :placeholder="row[c] === null ? 'null' : ''"
                :aria-label="`${c}, row ${i + 1}`"
                spellcheck="false"
                @change="onCell(i, c, $event)"
                @keydown.enter="down"
              />
            </td>
            <td v-if="editing && editing.column === null" />
            <td />
          </tr>
        </tbody>
      </table>
      <button type="button" class="type-body-s fg-ghost hover:fg-base flex h-9 items-center gap-1.5 px-4" @click="addRowAndFocus"><Plus class="size-4" /> New row</button>
    </div>

    <div v-else-if="!ws.table" class="grid h-full place-content-center gap-1 p-6 text-center">
      <h2 class="type-heading-2">No table open</h2>
      <p class="type-body-m fg-ghost max-w-sm">Mock data lives in <code class="type-code-s">.visual-canvas/data/*.json</code>, one table per file. Create one with + in the sidebar; your components import the file, and frames update as you edit.</p>
    </div>
  </div>
</template>

<style scoped>
.data-grid th,
.data-grid td {
  height: 32px;
  padding: 0;
  border-bottom: 1px solid var(--border-base);
  border-right: 1px solid var(--border-base);
  white-space: nowrap;
}
.data-grid th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-base);
  text-align: left;
  min-width: 140px;
}
.data-grid th:first-child,
.data-grid th:last-child,
.data-grid td:last-child {
  min-width: 0;
  border-right: 0;
}
/* Row numbers: a quiet gutter on the left, wide enough for 4 digits, that stays put while the grid scrolls sideways. */
.data-grid th.row-number,
.data-grid td.row-number {
  position: sticky;
  left: 0;
  z-index: 1;
  width: 56px;
  min-width: 56px;
  background: var(--bg-base);
  border-right: 1px solid var(--border-base);
}
.data-grid th.row-number {
  z-index: 2;
}
.data-grid tbody tr:hover td {
  background: var(--bg-hover);
}
.cell-input {
  display: block;
  width: 100%;
  height: 31px;
  padding: 0 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  outline: none;
}
.cell-input:focus {
  box-shadow: inset 0 0 0 2px var(--brand-bg);
  background: var(--bg-base);
}
</style>
