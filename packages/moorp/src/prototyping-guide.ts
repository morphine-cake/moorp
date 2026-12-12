// The instructions Claude Code / Codex follow when the designer says "make a prototype" (written by `moorp init`).
export const PROTOTYPING_MD = `# Prototyping with Moorp

The designer builds screens, modals and dialogs as Vue components and lays them out on the Moorp canvas
(\`.visual-canvas/canvases/*.canvas.json\`, Design tab). When they ask you to **make a prototype** (or "wire these
screens up", "make it work"), turn those components into a working app that runs in Moorp's Prototype tab.

## What to write

One file per prototype: \`.visual-canvas/prototypes/<Name>.json\`

\`\`\`json
{
  "version": 1,
  "layout": { "file": "src/app/AppLayout.vue" },
  "start": "/",
  "routes": [
    { "path": "/", "source": { "file": "src/pages/Home.vue" } },
    { "path": "/people", "source": { "file": "src/pages/People.vue" } },
    { "path": "/people/:id", "source": { "file": "src/pages/Person.vue" } }
  ]
}
\`\`\`

- \`routes\`: one per **screen** (a full page). Paths start with \`/\`; use \`:param\` for detail pages.
- \`layout\` (optional): wraps every screen and renders \`<RouterView />\` (nav bar, sidebar). Omit it and screens fill the page.
- \`start\`: the route the app opens on.
- Moorp creates the router (vue-router, hash history) from this file. Do not create your own router for the prototype,
  and do not edit \`main.ts\` or the app's real router for it. The Prototype tab reloads when you save the file.

## How to wire it

1. **Find the screens.** Read the canvas files the designer points you to (or all of them). Each frame has a
   \`source\` (the .vue file it draws; a \`"page"\` frame draws it as a whole page at a screen size) and often \`props\` / \`scenario\` showing a state. Frames of the same component in
   different states are one screen, not several. A frame with \`presentation.theme: "dark"\` shows the dark theme
   (\`class="dark"\` on \`<html>\`); it is the same screen, not another one.
   Frames can also carry **notes** (\`annotations\`): text the designer pinned at a point in the frame (\`x\`, \`y\` in
   the frame's own pixels, from its top left) saying what that spot should do or show. Treat notes as requirements.
   A note can have an \`author\`, a time (\`at\`) and \`replies\`: read the whole thread, since a later reply can
   change or settle the request. If a note is unclear or contradicts the design, ask instead of guessing.
   A note with \`done\` was marked completed by someone: skip it.
2. **Screens become routes. Modals, dialogs, drawers, toasts do not.** Open them from the screen that triggers them
   with local state (\`const open = ref(false)\`), rendered by that screen (or the layout, if shared).
3. **Navigation:** replace placeholder links and buttons with \`<RouterLink to="…">\`, \`router.push(…)\` and
   \`router.back()\`. Every visible link or button should do something sensible.
4. **Data:** replace hard-coded text and lists with mock data from \`.visual-canvas/data/<table>.json\` (Data tab):
   arrays of flat objects with an \`id\`. Add tables or columns you need there; keep values realistic.
5. **Make forms work** with \`useTable\` from \`@moorp/vue\`: an in-memory copy shared by every screen, so adding,
   editing and deleting rows shows up everywhere. It resets when the page reloads and never writes the JSON file.

\`\`\`ts
import peopleData from '../../.visual-canvas/data/people.json'
import { useTable } from '@moorp/vue'

const people = useTable('people', peopleData)            // reactive array
people.push({ id: crypto.randomUUID(), name, role })     // a "New person" dialog's submit
people.splice(people.findIndex((p) => p.id === id), 1)   // delete
\`\`\`

   Put such helpers in one small module (e.g. \`src/app/data.ts\`) that screens import.
6. **Keep the designs intact.** Change components only as much as wiring needs: props with the same defaults, so
   the design frames on the canvas still render as before. Do not restyle. If a design frame passes \`props\` a screen
   now reads from data or the route, keep the prop working (prop first, data as the fallback).
7. **States:** empty lists, "not found" for a bad \`:id\`, and form validation messages, in the designer's style.

## Check your work

- The prototype file is valid (Moorp shows problems in the Prototype tab's panel).
- Open \`/__moorp/#prototype?name=<Name>\` on the dev server, or \`/__moorp/preview.html?prototype=<Name>\` for the app alone.
- Click through every screen; open every modal; submit every form.
- Every note on the frames you wired is handled. Reply on each one in the canvas file so the designer sees it on
  the canvas: append \`{ "text": "Done: …", "author": "Claude Code", "at": "<ISO date-time>" }\` to its \`replies\`
  (your own name as the author). For a note you could not handle, reply why. Do not set \`done\` yourself: the
  designer marks a note completed after checking your work.
`

/** A short pointer added to AGENTS.md / CLAUDE.md, so agents find the guide. */
export const AGENT_POINTER = `
<!-- moorp -->
## Moorp prototypes

When asked to make a prototype from the Moorp designs (or to wire screens into a working app), follow
\`.visual-canvas/PROTOTYPING.md\`. Notes (\`annotations\`) on canvas frames are the designer's requirements.
<!-- /moorp -->
`
