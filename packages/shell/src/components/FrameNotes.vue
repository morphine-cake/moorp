<script setup lang="ts">
// Notes pinned to points in a frame (Figma-style annotations), each with a thread of replies. Drawn by the shell over
// the preview, never inside it, so they work on every frame type and never change the component's layout.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import type { Annotation, Frame } from '@moorp/core'
import { ArrowUp, CircleCheck, Pencil, RotateCcw, Trash2, X } from 'lucide-vue-next'
import { addNote, addReply, beginGesture, closeNote, commit, editMessage, openNote, patchNote, postNote, removeNote, removeReply, setNoteDone, state, typeNote } from '../store'
import { avatarHue, initials, timeAgo } from '../notes'
import Button from '@/components/ui/Button.vue'
import Tooltip from '@/components/ui/Tooltip.vue'

const props = defineProps<{ frame: Frame }>()
const notes = computed(() => props.frame.annotations ?? [])
const openId = computed(() => (state.note?.frame === props.frame.id ? state.note.id : null))
/** A new note whose first message is still being written. */
const composing = computed(() => !!state.note?.fresh)

/** The note and its replies as one list; index -1 is the note itself. */
const thread = (n: Annotation) => [{ index: -1, text: n.text, author: n.author, at: n.at }, ...(n.replies ?? []).map((r, index) => ({ index, ...r }))]

/** Annotate mode: a press on the frame pins a new note there (in frame pixels). Space held still pans. */
function place(e: PointerEvent) {
  if (state.spaceDown || e.button !== 0) return
  e.stopPropagation()
  // Keep the browser from moving focus on this press: the new note's text box takes it.
  e.preventDefault()
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  addNote(props.frame.id, (e.clientX - r.left) / state.view.s, (e.clientY - r.top) / state.view.s)
}

/** A press on a pin: drag to move it, or click to open (or close) its note. */
function pinDown(e: PointerEvent, note: Annotation) {
  if (state.spaceDown || e.button !== 0) return
  e.stopPropagation()
  e.preventDefault()
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const x0 = e.clientX
  const y0 = e.clientY
  const { x: nx, y: ny, id } = note
  let moved = false
  const move = (m: PointerEvent) => {
    const dx = m.clientX - x0
    const dy = m.clientY - y0
    if (!moved && Math.hypot(dx, dy) < 3) return
    if (!moved) {
      moved = true
      state.dragging = true
      beginGesture()
    }
    patchNote(props.frame.id, id, { x: Math.round(nx + dx / state.view.s), y: Math.round(ny + dy / state.view.s) }, { save: false })
  }
  const up = () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    if (moved) {
      state.dragging = false
      commit()
    } else if (openId.value === id) closeNote()
    else openNote(props.frame.id, id)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
}

// ---- the open note's card ----------------------------------------------------------------------

// Function refs: inside the v-for a plain template ref would collect an array.
let composer: HTMLTextAreaElement | null = null
let replyBox: HTMLTextAreaElement | null = null
const setComposer = (el: unknown) => (composer = el as HTMLTextAreaElement | null)
const setReplyBox = (el: unknown) => (replyBox = el as HTMLTextAreaElement | null)
const replyDraft = ref('')
/** The message being edited (-1 = the note itself) and its draft. */
const editing = ref<number | null>(null)
const editDraft = ref('')

function focusEnd(el: HTMLTextAreaElement | null) {
  el?.focus()
  el?.setSelectionRange(el.value.length, el.value.length)
}

// Close the card on a press anywhere else (pins handle their own presses).
function outside(e: PointerEvent) {
  const t = e.target as HTMLElement | null
  if (!t?.closest?.('.note-card, .note-pin')) closeNote()
}
watch(
  openId,
  async (id) => {
    window.removeEventListener('pointerdown', outside, true)
    replyDraft.value = ''
    editing.value = null
    if (!id) return
    window.addEventListener('pointerdown', outside, true)
    await nextTick()
    focusEnd(composing.value ? composer : replyBox)
  },
  { immediate: true },
)
onUnmounted(() => window.removeEventListener('pointerdown', outside, true))

/** Enter sends, Shift+Enter is a new line, Esc closes (as in Figma's comments). */
function keys(e: KeyboardEvent, send: () => void, cancel: () => void = closeNote) {
  if (e.key === 'Escape') {
    e.preventDefault()
    cancel()
  } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send()
  }
}

async function post() {
  postNote()
  await nextTick()
  replyBox?.focus()
}

function sendReply(note: Annotation) {
  if (!replyDraft.value.trim()) return
  addReply(props.frame.id, note.id, replyDraft.value)
  replyDraft.value = ''
}

async function startEdit(index: number, text: string) {
  editing.value = index
  editDraft.value = text
  await nextTick()
  focusEnd(document.querySelector<HTMLTextAreaElement>('.note-card textarea.edit'))
}
function saveEdit(note: Annotation) {
  if (editing.value === null) return
  editMessage(props.frame.id, note.id, editing.value, editDraft.value)
  editing.value = null
  void nextTick(() => replyBox?.focus())
}
function cancelEdit() {
  editing.value = null
  void nextTick(() => replyBox?.focus())
}

/** Deleting the note's own message deletes the whole thread. */
function remove(note: Annotation, index: number) {
  if (index < 0) removeNote(props.frame.id, note.id)
  else removeReply(props.frame.id, note.id, index)
}

const field =
  'bg-field-solid text-field-fg placeholder:text-field-fg-placeholder field-sizing-content w-full resize-none rounded-lg px-2 py-1.5 text-xs leading-4 outline-none focus-visible:shadow-[inset_0_0_0_1.5px_var(--field-border-focus)]'
</script>

<template>
  <div v-if="state.annotating" class="catcher" @pointerdown="place" />
  <!-- Completed notes are hidden on the canvas; one opened from the panel shows until it is closed. -->
  <template v-for="(note, i) in notes" :key="note.id">
  <div v-if="!note.done || openId === note.id" class="note" :class="{ open: openId === note.id, done: !!note.done }" :style="{ left: note.x + 'px', top: note.y + 'px' }">
    <div class="note-scale">
      <button type="button" class="note-pin" :aria-label="`Note ${i + 1}${note.text ? ': ' + note.text : ''}`" @pointerdown="pinDown($event, note)">{{ i + 1 }}</button>

      <!-- Hover preview. -->
      <div v-if="openId !== note.id && note.text" class="note-preview bg-menu shadow-elevation-menu">
        <div class="mb-0.5 flex items-baseline gap-1.5">
          <strong class="truncate text-xs font-semibold">{{ note.author || 'Someone' }}</strong>
          <span class="fg-ghost shrink-0 text-[11px]">{{ timeAgo(note.at) }}</span>
        </div>
        <p class="line-clamp-4">{{ note.text }}</p>
        <p v-if="note.replies?.length" class="fg-ghost mt-1 text-[11px]">{{ note.replies.length }} {{ note.replies.length === 1 ? 'reply' : 'replies' }}</p>
      </div>

      <!-- The open note: a composer for a new note, otherwise the thread and a reply box. -->
      <div v-if="openId === note.id" class="note-card bg-menu shadow-elevation-menu flex flex-col rounded-xl" @pointerdown.stop @wheel.stop>
        <template v-if="composing">
          <div class="flex flex-col gap-1.5 p-2">
            <textarea
              :ref="setComposer"
              :value="note.text"
              rows="2"
              placeholder="What should this spot do or show?"
              :class="[field, 'max-h-60 min-h-12']"
              @input="typeNote(frame.id, note.id, ($event.target as HTMLTextAreaElement).value)"
              @keydown="keys($event, post)"
            />
            <div class="flex items-center gap-1">
              <span class="fg-ghost mr-auto pl-1 text-[11px]">Enter to post, ⇧Enter for a new line</span>
              <Button size="sm" class="h-6 px-2 text-xs" :disabled="!note.text.trim()" @click="post">Post</Button>
            </div>
          </div>
        </template>

        <template v-else>
          <header class="flex items-center gap-1 border-b py-1 pr-1 pl-3">
            <span class="mr-auto text-xs font-semibold">Note {{ i + 1 }}</span>
            <Tooltip v-if="!note.done" text="Mark as completed">
              <Button variant="ghost" size="icon-xs" aria-label="Mark as completed" @click="setNoteDone(frame.id, note.id, true)"><CircleCheck /></Button>
            </Tooltip>
            <Tooltip text="Delete note and replies">
              <Button variant="ghost" size="icon-xs" aria-label="Delete note and replies" @click="removeNote(frame.id, note.id)"><Trash2 /></Button>
            </Tooltip>
            <Tooltip text="Close" shortcut="Esc">
              <Button variant="ghost" size="icon-xs" aria-label="Close" @click="closeNote()"><X /></Button>
            </Tooltip>
          </header>

          <div v-if="note.done" class="flex items-center gap-2 border-b bg-[var(--status-success-bg-subtle,transparent)] py-1.5 pr-1.5 pl-3">
            <CircleCheck class="size-3.5 shrink-0 text-[var(--status-success-fg-strong,currentColor)]" />
            <span class="min-w-0 flex-1 truncate text-[11px] leading-4">Completed{{ note.done.author ? ` by ${note.done.author}` : '' }}{{ note.done.at ? ` · ${timeAgo(note.done.at)}` : '' }}</span>
            <Button variant="ghost" size="sm" class="h-6 shrink-0 px-1.5 text-xs" @click="setNoteDone(frame.id, note.id, false)"><RotateCcw class="size-3" /> Reopen</Button>
          </div>
          <ol class="flex max-h-80 flex-col gap-3 overflow-y-auto p-3">
            <li v-for="m in thread(note)" :key="m.index" class="group/msg flex gap-2">
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white"
                :style="{ background: `hsl(${avatarHue(m.author)} 55% 48%)` }"
                aria-hidden="true"
              >{{ initials(m.author) }}</span>
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <div class="flex items-center gap-1.5">
                  <strong class="truncate text-xs font-semibold">{{ m.author || 'Someone' }}</strong>
                  <span class="fg-ghost shrink-0 text-[11px]" :title="m.at ? new Date(m.at).toLocaleString() : undefined">{{ timeAgo(m.at) }}</span>
                  <span v-if="editing !== m.index" class="ml-auto flex shrink-0 opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100">
                    <Button variant="ghost" size="icon-xs" class="size-5" aria-label="Edit" @click="startEdit(m.index, m.text)"><Pencil class="size-3" /></Button>
                    <Button variant="ghost" size="icon-xs" class="size-5" :aria-label="m.index < 0 ? 'Delete note and replies' : 'Delete reply'" @click="remove(note, m.index)"><Trash2 class="size-3" /></Button>
                  </span>
                </div>
                <template v-if="editing === m.index">
                  <textarea v-model="editDraft" rows="2" :class="[field, 'edit max-h-40 min-h-10']" @keydown="keys($event, () => saveEdit(note), cancelEdit)" />
                  <div class="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" class="h-6 px-2 text-xs" @click="cancelEdit">Cancel</Button>
                    <Button size="sm" class="h-6 px-2 text-xs" :disabled="!editDraft.trim()" @click="saveEdit(note)">Save</Button>
                  </div>
                </template>
                <p v-else class="text-xs leading-4 whitespace-pre-wrap [overflow-wrap:anywhere]">{{ m.text }}</p>
              </div>
            </li>
          </ol>

          <div class="flex items-end gap-1 border-t p-2">
            <textarea :ref="setReplyBox" v-model="replyDraft" rows="1" placeholder="Reply" :class="[field, 'max-h-32 min-h-7']" @keydown="keys($event, () => sendReply(note))" />
            <Tooltip text="Send" shortcut="Enter">
              <Button size="icon-xs" class="size-7 shrink-0 rounded-lg" aria-label="Send reply" :disabled="!replyDraft.trim()" @click="sendReply(note)"><ArrowUp /></Button>
            </Tooltip>
          </div>
        </template>
      </div>
    </div>
  </div>
  </template>
</template>
