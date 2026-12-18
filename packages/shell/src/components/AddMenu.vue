<script setup lang="ts">
import { ref } from "vue";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from "reka-ui";
import { Folder, LayoutDashboard, Plus } from "lucide-vue-next";
import Button from "@/components/ui/Button.vue";
import Tooltip from "@/components/ui/Tooltip.vue";

// A + button that asks what to add: a canvas or a folder. The sidebar's header has one, and so does every folder row.
// The tooltip wraps a <span> around the whole menu, not the button: a tooltip trigger between the menu and its button
// would take the menu's place as the button's anchor (both are poppers) and share its `data-state`.
const props = withDefaults(
  defineProps<{
    label: string;
    size?: "icon-sm" | "icon-xs";
    variant?: "default" | "ghost";
    buttonClass?: string;
    wrapperClass?: string;
    align?: "start" | "end";
  }>(),
  {
    size: "icon-sm",
    variant: "default",
    buttonClass: "",
    wrapperClass: "",
    align: "end",
  },
);
const emit = defineEmits<{ canvas: []; folder: [] }>();

// The choice is acted on once the menu has closed: the name field it opens takes the focus, which the menu would
// otherwise hand back to the + button (and a name field that loses focus is cancelled).
const chosen = ref<"canvas" | "folder" | null>(null);
function afterClose(e: Event) {
  const what = chosen.value;
  if (!what) return;
  chosen.value = null;
  e.preventDefault();
  if (what === "canvas") emit("canvas");
  else emit("folder");
}
</script>

<template>
  <Tooltip :text="props.label">
    <span class="inline-flex" :class="wrapperClass">
      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <Button
            :variant="variant"
            :size="size"
            :class="buttonClass"
            :aria-label="props.label"
            @click.stop
            ><Plus
          /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            :align="align"
            :side-offset="6"
            class="bg-menu fg-base shadow-elevation-menu z-50 min-w-[160px] rounded-xl p-1 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
            @close-auto-focus="afterClose"
          >
            <DropdownMenuItem
              class="text-field-fg focus:bg-field-bg-hover type-body-m flex h-8 cursor-default items-center gap-2.5 rounded-lg px-2 outline-none select-none"
              @select="chosen = 'canvas'"
            >
              <LayoutDashboard class="fg-ghost size-4 shrink-0" />
              Canvas
            </DropdownMenuItem>
            <DropdownMenuItem
              class="text-field-fg focus:bg-field-bg-hover type-body-m flex h-8 cursor-default items-center gap-2.5 rounded-lg px-2 outline-none select-none"
              @select="chosen = 'folder'"
            >
              <Folder class="fg-ghost size-4 shrink-0" />
              Folder
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </span>
  </Tooltip>
</template>
