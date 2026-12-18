import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

// The guides Moorp writes into a project (`.visual-canvas/MOORP.md`, `PROTOTYPING.md`) and the section that points
// AGENTS.md / CLAUDE.md at them, so people and AI assistants can read how Moorp works in that project. `moorp init`
// writes them; the dev server adds missing ones and replaces outdated ones it wrote, so they follow Moorp updates.

/** How Moorp works: files, frames, dark mode, mock data, prototypes, settings. For people and AI assistants. */
export const MOORP_MD = `<!-- moorp:guide · Written by Moorp, which keeps it up to date (\`moorp dev\` replaces it when Moorp changes). Put your own notes in AGENTS.md or CLAUDE.md. -->
# Moorp in this project

Moorp is a visual canvas for this project's Vue components. It runs in the project's own Vite dev server
(\`npx moorp dev\`, then open \`/__moorp/\` on the printed address) and draws the real components from the code, so what
you see on the canvas is what the code does. Moorp writes only in \`.visual-canvas/\`. It never changes the app's source
files: you or an AI assistant do that, and the canvas updates as files change.

This guide is for people and for AI assistants (Claude Code, Codex and others). To turn the designs into a clickable
app, follow \`PROTOTYPING.md\` next to this file.

## Files

| Path | What it is | Edited in |
| --- | --- | --- |
| \`.visual-canvas/canvases/<Name>.canvas.json\` | A canvas: its frames, their places, sizes, props and notes. Folders group canvases (\`Checkout/Screens.canvas.json\`). | Design tab, or the file |
| \`.visual-canvas/data/<table>.json\` | Mock data, one table per file. | Data tab, or the file |
| \`.visual-canvas/prototypes/<Name>.json\` | A prototype: which screen each route shows. | Prototype tab, or the file |
| \`.visual-canvas/preview.ts\` | Runs before every frame: global CSS, fonts, plugins, theme set-up. | The file |
| \`.visual-canvas/brand.json\` | Optional: your logo or name at the top of the sidebar, and your tab icon, instead of Moorp's (see Settings). | The file |
| \`.visual-canvas/MOORP.md\`, \`PROTOTYPING.md\` | These guides. | Moorp |

All of them are meant to be committed. Edits on disk show on the canvas at once, whoever makes them. Snapshots of
frames are kept in the browser, not in these files.

The canvas has three workspaces (the menu at the top left): **Design** for canvases and frames, **Data** for mock
data tables, and **Prototype** for clickable apps.

## Frames

A frame draws one \`.vue\` file of the project (\`source.file\`, a path from the project root). There are two kinds,
because a part and a screen are sized differently:

- **Component frame** (\`"type": "design"\`): a part such as a button, a card, a form or a dialog. It hugs its content
  (\`"width": "hug"\`, \`"height": "hug"\`) or takes a fixed size, with optional padding, background and alignment around
  it. Use one frame per state: the same file with other \`props\` or another \`scenario\`.
- **Page frame** (\`"type": "page"\`): a whole screen at a device size, as in a browser window: Mobile 375×812,
  Tablet 768×1024, Web 1440×900, or any size. The component fills the frame and scrolls inside it.

The same file can be on many frames: states, sizes, light and dark. A frame with no \`source\` waits for one: pick a
file in its properties, or ask an assistant to write the component and set \`source.file\`.

### Canvas file

\`\`\`json
{
  "version": 1,
  "background": "#f4f4f5",
  "frames": [
    {
      "id": "frame-1",
      "name": "Button / primary",
      "type": "design",
      "source": { "file": "src/components/AppButton.vue" },
      "x": 0, "y": 0, "width": "hug", "height": "hug",
      "props": { "variant": "primary", "label": "Save" },
      "presentation": { "padding": 24, "background": "#ffffff" }
    },
    {
      "id": "frame-2",
      "name": "Invoices · Mobile · dark",
      "type": "page",
      "source": { "file": "src/pages/Invoices.vue" },
      "x": 400, "y": 0, "width": 375, "height": 812,
      "scenario": "empty",
      "presentation": { "theme": "dark" }
    }
  ]
}
\`\`\`

| Field | Meaning |
| --- | --- |
| \`background\` | Optional, on the canvas itself: the colour behind the frames (a CSS colour). Without it the canvas follows Moorp's light or dark theme. |
| \`id\` | \`frame-<n>\`, unique in the canvas and never reused. A new frame takes the next number. |
| \`name\` | Shown above the frame and in the sidebar. |
| \`type\` | \`"design"\` (component frame) or \`"page"\` (page frame). |
| \`source\` | \`{ "file": "<path from the project root>" }\`, plus \`"export": "<name>"\` when the file exports several components (otherwise its default export). |
| \`x\`, \`y\` | Position on the canvas, in pixels. Leave room between frames (80 px is usual) so they do not overlap. |
| \`width\`, \`height\` | Pixels, or \`"hug"\` for a component frame that fits its content. |
| \`props\` | JSON passed to the component as props (component frames). |
| \`scenario\` | A name \`preview.ts\` reads to set the frame up differently (see below). |
| \`presentation\` | \`theme\` (\`"light"\` or \`"dark"\`), \`background\` (a CSS colour), \`padding\` (px), \`alignment\` and \`verticalAlignment\` (\`"start"\`, \`"center"\`, \`"end"\`), \`overflow\` (\`"visible"\`, \`"hidden"\`, \`"scroll"\`), \`htmlAttributes\` (attributes for the frame's \`<html>\`, such as \`{ "data-theme": "dark" }\`). |
| \`annotations\` | Notes pinned to the frame (see Notes). |

If a canvas file is not valid, the canvas says what is wrong and keeps showing the last valid version until the file
is fixed.

### Colours

The Background picker offers the project's own colour variables: CSS custom properties with a colour value, found in
the project's \`.css\` and \`.scss\` files (\`--surface\`, \`--brand-500\`, …). Picking one saves \`var(--name)\`, so the frame
uses the same colour as the app, and follows dark mode when the variable is set again under \`.dark\`. A hex colour or
the eyedropper works too.

### Props

The properties panel shows a control for each prop of a component frame, read from the component's
\`defineProps\` types: a choice for unions of literals (\`'sm' | 'md'\`), a switch for booleans, number and text fields,
and JSON for objects and arrays. Whatever you set is saved in the frame's \`props\`.

### Scenario

\`scenario\` is a name you choose per frame (\`"empty"\`, \`"tr"\`, \`"admin"\`, …). \`preview.ts\` gets it as
\`context.scenario\` and can set the frame up from it: a locale, a signed-in user, a store preset.

## Dark mode

A frame's **Theme** switch (\`presentation.theme: "dark"\`) puts \`class="dark"\` and \`color-scheme: dark\` on the frame's
\`<html>\`. That one convention covers most projects:

- **Tailwind** with dark mode on the \`dark\` class, and **shadcn-vue**: works as it is. (Tailwind 4:
  \`@custom-variant dark (&:where(.dark, .dark *));\` in your CSS.)
- **Your own CSS**: write dark styles under \`.dark\`, for example \`.dark .card { … }\`, or set your colour variables
  again under \`.dark { --bg: #111; }\`.
- **\`@media (prefers-color-scheme: dark)\`** follows the computer's setting, not the frame. Move those styles under
  \`.dark\` to switch them per frame.
- **Another switch** (a \`data-theme\` attribute, Vuetify or Quasar themes, a store): use \`presentation.htmlAttributes\`
  for an attribute, or read \`context.theme\` in \`preview.ts\`:

\`\`\`ts
export function setup(app: App, context: PreviewContext) {
  document.documentElement.dataset.theme = context.theme // 'light' or 'dark'
}
\`\`\`

## Mock data

Mock data is what screens show and prototypes change: customers, orders, messages.

- **A table** is \`.visual-canvas/data/<name>.json\`: a JSON array of rows. Cells are text, numbers, \`true\`/\`false\` or
  \`null\`, so every table shows as a grid; there are no nested objects. Give every row an \`id\`, and link tables through
  id columns (an invoice row has \`"customer": "cus_3"\`).
- **By hand:** in the Data tab, + in the sidebar adds a table; then add rows and columns, type in the cells, and
  double-click a column name to rename it. Every change is saved to the file. Editing the JSON file works too.
- **With an AI assistant:** ask for it in words, for example: *"Add a \`customers\` table to \`.visual-canvas/data\` with
  20 realistic rows: id, name, email, plan, signed_up."* or *"Add a \`status\` column to invoices, mostly paid, a few
  overdue."* It writes the JSON file; the Data tab and the frames update.
- **In components:** import the file. The Data tab shows the import line for each table.

\`\`\`ts
import customers from '../../.visual-canvas/data/customers.json' // path from the component's folder
\`\`\`

  A component frame can also get rows through \`props\`. In a prototype, \`useTable\` from \`@moorp/vue\` gives every screen
  the same in-memory copy, so adding, editing and deleting rows shows up everywhere (see \`PROTOTYPING.md\`).
- The data files are committed with the code, so keep the data made up. No real customer records.

## Prototypes

A prototype turns the screens into a clickable app. It is one file, \`.visual-canvas/prototypes/<Name>.json\`: routes,
the screen each one shows, an optional layout around them, and the route it starts on. Moorp builds the router from
that file, so the app's own router and \`main.ts\` stay as they are. Prototypes need \`vue-router\` in the project.

The usual way is to ask an assistant to *"make a prototype from the Screens canvas"*; it follows \`PROTOTYPING.md\`.
You can also make one by hand: + in the Prototype tab's sidebar adds a prototype, and its panel adds screens (a route
path and a \`.vue\` file), the layout and the start route, and lists problems with the file.

The Prototype tab runs the app like a small browser:

- **Address bar** with back, forward and reload. Type a route (\`/invoices/INV-1042\`) and press Enter to go there.
- **Size:** fill the window, or Desktop 1440×900, Tablet 768×1024, Mobile 375×812. A size larger than the window is
  scaled down to fit.
- **Open in a new tab** runs the prototype on its own, to share the screen or try it at full size.
- Rows added, changed or deleted while clicking through (\`useTable\`) stay until the page reloads; the JSON files do
  not change.

## Notes

Anyone can pin a note to a point in a frame (Add a note, in the frame's properties): what a spot should do or show.
Notes are saved in the frame's \`annotations\` with their author, time and replies. Assistants treat open notes as
requirements and reply when they have handled one; the person who asked marks it done.

## \`preview.ts\`

Every frame and prototype runs \`.visual-canvas/preview.ts\` first. Load what the components expect there:

\`\`\`ts
import type { App } from 'vue'
import type { PreviewContext } from '@moorp/vue'
import '../src/styles/main.css' // global CSS and fonts
import { createPinia } from 'pinia'

export function setup(app: App, context: PreviewContext) {
  app.use(createPinia())
  // context.frameId, context.scenario, context.props, context.theme ('light' | 'dark'),
  // context.frameType ('design' for canvas frames, 'prototype' for prototypes)
}
\`\`\`

- **Global CSS missing** (components look unstyled): import it here.
- **Plugins** (Pinia, i18n, a UI library): install them here, configured from \`context.scenario\` if frames need
  different set-ups.
- **Router:** a prototype gets its router from Moorp; do not install yours when \`context.frameType\` is
  \`'prototype'\`. If screens use \`<RouterLink>\` on the canvas, give canvas frames a small stand-in router:

\`\`\`ts
import { createRouter, createMemoryHistory } from 'vue-router'

if (context.frameType !== 'prototype') {
  app.use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { render: () => null } }] }))
}
\`\`\`

## Settings

Moorp runs with the project's own Vite config: aliases, plugins and \`server\` options apply as they do for the app.

| Setting | What it does |
| --- | --- |
| \`npx moorp dev --port <n>\` | Starts on that port. |
| \`npx moorp dev --no-snapshot-cache\` | Frame snapshots last only while the page is open and are not kept in the browser between visits (those kept before are deleted). Use it if frames show real customer data. |
| \`?no-lanes\` in the canvas address | Runs every frame from the canvas's own address instead of \`lane-N.localhost\`. For troubleshooting. |

To use a setting every time, put it in the project's \`package.json\` scripts, for example
\`"canvas": "moorp dev --port 5180"\`.

### Your logo

The top of the sidebar shows Moorp's logo. To show your own logo, your product's name, or both, add
\`.visual-canvas/brand.json\`:

\`\`\`json
{ "logo": "brand/logo.svg", "logoDark": "brand/logo-white.svg", "text": "Acme Design" }
\`\`\`

- \`logo\`: an image in \`.visual-canvas/\` (SVG, PNG, JPEG, WebP, GIF or AVIF, at most 1 MB), shown 20 px high.
- \`logoDark\`: optional, shown instead of \`logo\` in the dark theme (a light logo for a dark background).
- \`text\`: a name, shown beside the logo, or alone without one.
- \`favicon\`: optional, an image shown as the browser tab's icon instead of Moorp's (a square SVG or PNG).
- \`faviconDark\`: optional, the tab's icon when the browser is dark (a white mark for a dark tab bar).

Changes show at once. If the file has a mistake, \`moorp dev\` says what it is and the sidebar shows Moorp's logo.

## How a big canvas stays fast

Only frames on screen, and a margin around them, run, nearest first. Zoomed far out, and off screen, a frame shows a
snapshot (a picture its preview took) and runs again when you come back or select it. While the canvas is panned or
zoomed every frame shows its snapshot; the running previews show again when the view rests. Frames load from
\`lane-0.localhost\` to \`lane-5.localhost\` on the same dev server, so the browser runs them in their own processes and
the canvas stays smooth. Snapshots and sizes are kept in the browser, so a canvas opens with its frames drawn. Each
snapshot is kept with a fingerprint of the files it was taken from (what its preview fetched from the dev server, plus
the project's configuration files and lockfile): when a canvas opens, and after a save, only the frames whose files
changed are taken again.

A frame takes clicks, typing and scrolling once it is selected: the first click on a frame selects it. Until then the
wheel over it moves the canvas.

A frame nobody uses comes to rest: a few seconds after it is neither selected nor under the pointer, its animations
pause where they are, so a canvas of animated frames costs nothing while it is only looked at. They run again as soon
as the pointer stays on the frame or it is selected, and for a moment after a save that changed it. The button beside
the zoom in the bottom toolbar keeps animations running in every frame.

## When something looks wrong

- **A frame shows an error:** the message is the component's own error. Often a plugin, store or provider the
  component needs is missing in \`preview.ts\`.
- **No styles or fonts:** import the global CSS in \`preview.ts\`.
- **Dark frames look light:** see Dark mode.
- **A frame stays on Loading:** look at the terminal running \`moorp dev\` for build errors.
- **A file change does not show:** frames follow Vite's hot reload. Files outside the project, or ignored by Vite's
  watcher, do not trigger it.
- **An animation stops after a few seconds:** the frame is at rest (see above). Point at it or select it, or turn on
  "Keep animations running in every frame" in the bottom toolbar. Videos, GIFs and what a script draws by itself are
  not paused.
- **Something disappears from a frame while the canvas moves:** the frame then shows its snapshot, and a snapshot
  cannot hold what the browser does not let a page copy: a CSS background image, a video or an embedded page from
  another site that sends no CORS headers. (An \`<img>\` from such a site is shown over the snapshot.) Serve the file
  from the project, or use an \`<img>\`.

## For AI assistants

- Canvases, data and prototypes are plain JSON in \`.visual-canvas/\`: read them, and edit them directly when asked.
  Moorp picks up the change. Keep \`"version": 1\`, keep frame ids unique, and do not change ids of existing frames.
- To show a component on the canvas, add a frame with its \`source.file\`; for each state, a frame with other \`props\`.
  Do not change a component only so it shows on the canvas: set things up in \`preview.ts\` instead.
- Treat open notes (\`annotations\`) as requirements and reply in the note's \`replies\` when done. Do not set \`done\`.
- Do not edit \`MOORP.md\` or \`PROTOTYPING.md\`: Moorp replaces them. Project-specific instructions belong in AGENTS.md
  or CLAUDE.md.
`

/** The instructions Claude Code / Codex follow when the designer says "make a prototype". */
export const PROTOTYPING_MD = `<!-- moorp:guide · Written by Moorp, which keeps it up to date (\`moorp dev\` replaces it when Moorp changes). Put your own notes in AGENTS.md or CLAUDE.md. -->
# Prototyping with Moorp

How Moorp works (frames, mock data, dark mode, \`preview.ts\`) is in \`MOORP.md\` next to this file.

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

/** The section added to AGENTS.md / CLAUDE.md, so assistants find the guides. */
export const AGENT_POINTER = `
<!-- moorp -->
## Moorp

This project uses Moorp, a visual canvas for its Vue components (\`.visual-canvas/\`). Before working on canvases,
frames, mock data, dark mode or \`.visual-canvas/preview.ts\`, read \`.visual-canvas/MOORP.md\`. When asked to make a
prototype from the designs (or to wire screens into a working app), follow \`.visual-canvas/PROTOTYPING.md\`. Notes
(\`annotations\`) on canvas frames are the designer's requirements.
<!-- /moorp -->
`

const GUIDES = [
  ['.visual-canvas/MOORP.md', MOORP_MD],
  ['.visual-canvas/PROTOTYPING.md', PROTOTYPING_MD],
] as const

/** A guide Moorp wrote (it carries the marker; Moorp 0.4 wrote PROTOTYPING.md without one), not the user's own file. */
const written = (text: string) => text.startsWith('<!-- moorp:guide') || text.startsWith('# Prototyping with Moorp')
const SECTION = /<!-- moorp -->[\s\S]*?<!-- \/moorp -->\n?/

export type GuidesResult = { created: string[]; updated: string[]; skipped: string[] }

/**
 * Writes the guides that are missing, and replaces those Moorp wrote that are out of date. A file of the user's own
 * with the same name is kept (`skipped`), unless `force`. The Moorp section of AGENTS.md / CLAUDE.md is brought up to
 * date where it exists; with `addPointer` (`moorp init`) it is added where missing, creating AGENTS.md if neither
 * file exists.
 */
export function syncGuides(root: string, { addPointer = false, force = false } = {}): GuidesResult {
  const result: GuidesResult = { created: [], updated: [], skipped: [] }
  const read = (rel: string) => (existsSync(path.join(root, rel)) ? readFileSync(path.join(root, rel), 'utf8') : null)
  const write = (rel: string, content: string) => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    writeFileSync(path.join(root, rel), content)
  }

  for (const [rel, content] of GUIDES) {
    const old = read(rel)
    if (old === null) (write(rel, content), result.created.push(rel))
    else if (old === content) continue
    else if (written(old) || force) (write(rel, content), result.updated.push(rel))
    else result.skipped.push(rel)
  }

  const agentFiles = ['AGENTS.md', 'CLAUDE.md'].filter((f) => read(f) !== null)
  if (addPointer && !agentFiles.length) agentFiles.push('AGENTS.md')
  for (const rel of agentFiles) {
    const old = read(rel)
    const section = AGENT_POINTER.trimStart()
    if (old !== null && SECTION.test(old)) {
      const next = old.replace(SECTION, section)
      if (next !== old) (write(rel, next), result.updated.push(`${rel} (Moorp section)`))
    } else if (addPointer) {
      write(rel, old === null ? section : old + AGENT_POINTER)
      result.created.push(old === null ? rel : `${rel} (Moorp section)`)
    }
  }
  return result
}
