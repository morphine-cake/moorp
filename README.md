# Moorp

A local-first, open-source visual workspace for code-driven frontend design: an infinite canvas of live Page and Design frames. Code stays the source of truth; Claude Code, Codex or a developer edits real source files and frames update through HMR.

Status: early. Phase 0 (technical spike) is done and the Phase 1 shell and CLI work for Vue + Vite projects. See [docs/phase-0-spike.md](docs/phase-0-spike.md), [docs/phase-1-shell.md](docs/phase-1-shell.md) and [docs/real-project-trial.md](docs/real-project-trial.md).

## Try it

```bash
pnpm install
pnpm build
pnpm --filter @moorp/playground dev
```

Then open http://localhost:5173/__moorp/. The playground is a small Vue + Vite project with a few components and canvases. For a fuller example (design canvases, mock data and a working prototype), run `pnpm --filter @moorp/example-ledger dev` and open http://localhost:9006/__moorp/.

In your own Vue 3 + Vite project, install it and run:

```bash
npm i -D moorp @moorp/vue
npx moorp init   # creates .visual-canvas/ with a preview setup, a sample canvas and the guides
npx moorp dev    # starts your Vite dev server with the canvas at /__moorp/
```

`.visual-canvas/MOORP.md` explains how Moorp works in your project: the two kinds of frame, dark mode, mock data, prototypes, `preview.ts` and settings. `PROTOTYPING.md` is the step-by-step an AI assistant follows to turn designs into a clickable app, and `moorp init` points `AGENTS.md` / `CLAUDE.md` at both. `moorp dev` adds them to projects set up with an older Moorp and keeps them up to date.

Prototypes also need `vue-router` in your project. Then import your global CSS in `.visual-canvas/preview.ts` (the generated file shows where), and add frames in the canvas or by editing `.visual-canvas/canvases/*.canvas.json`.

A frame's Theme switch shows it light or dark. Moorp follows one convention for dark: `class="dark"` and `color-scheme: dark` on the frame's `<html>`. Write your dark styles under `.dark` (Tailwind's `dark:` in class mode and shadcn already do) and they show in dark frames. Styles under `@media (prefers-color-scheme: dark)` follow the computer's setting instead, in every frame; to switch them per frame, move them under `.dark`, or read `context.theme` in `.visual-canvas/preview.ts` if your app switches themes another way.

Big canvases stay responsive. Only the frames on screen (and a margin around them) run, nearest first; zoomed far out, and off screen, a frame shows a snapshot its preview took, and it runs again when you come back or select it. While you pan or zoom, every frame shows its snapshot and the running previews are held still behind them, so the canvas moves at the display's rate however heavy the frames are; when the view rests, the previews show again. A frame takes clicks, typing and scrolling once it is selected: the first click on a frame selects it. A frame nobody uses (not selected, not under the pointer) comes to rest after a few seconds: its animations pause where they are and run again when you point at it or select it, so animated frames cost nothing while the canvas is only looked at (a button in the bottom toolbar keeps them running in every frame). A snapshot is taken as sharp as the frame is looked at and laid out as the frame is, so the two look the same. Snapshots and measured sizes are kept in the browser (IndexedDB), each snapshot with a fingerprint of the files it was taken from, so a reopened canvas shows its frames at once and loads only the frames whose files changed since, and a save retakes only the snapshots of the frames that use the saved file; `moorp dev --no-snapshot-cache` keeps them only while the page is open. Frames load from `lane-0.localhost` to `lane-5.localhost` on the same dev server, so Chrome and Firefox run them in their own processes instead of on the canvas's main thread. If those names do not reach the server (HTTPS, a custom `server.host`), frames load from the canvas's own address as before; `?no-lanes` in the canvas address does the same.

## Privacy and security

Moorp collects nothing. It has no telemetry or analytics, no account, and no server of its own, and it makes no requests to outside services (its fonts ship inside the package). Canvases, prototypes and mock data are JSON files in your project's `.visual-canvas/` folder, and nothing leaves your machine.

Things to know before using it at work:

- **It is a development server.** `moorp dev` is your Vite dev server with Moorp added, and it has no login. It listens on `localhost` only, unless your Vite config sets `server.host`, which would let anyone on the network edit `.visual-canvas/` files. Requests that change files are refused unless they come from Moorp's own page, so other websites open in your browser cannot use it, and "open in editor" only opens files inside the project. Use Vite 6 or newer, which also refuses requests for unknown host names. Frames load from `lane-N.localhost` names, which the browser sends to your own machine without a DNS lookup.
- **Snapshots stay in your browser.** A snapshot is a picture of what a frame shows. They are kept in the browser's storage for the dev server's address (`localhost:<port>`), deleted with their canvas, and never sent anywhere. If your frames show real customer data, start with `moorp dev --no-snapshot-cache`: snapshots then last only while the page is open, and those kept before are deleted. An image your component loads from another site, and that the site does not allow to be copied, cannot be put into a snapshot: the canvas then loads that image from the same address and shows it over the snapshot. No address is requested that your frames did not already request.
- **Mock data is committed with your code.** `.visual-canvas/data/*.json` is meant to be checked in, so keep made-up data there, not real customer records.
- **AI tools are a separate choice.** Moorp does not talk to any AI service. When you ask Claude Code, Codex or another assistant to build a prototype, that tool reads your project under its own terms and your company's policy for it.
- **Older page frames with a URL are checked from your machine.** Page frames draw a .vue file, like component frames. A page frame saved with only a URL still embeds that URL: the dev server requests it once to see whether it allows embedding, and only for URLs on a canvas.

Moorp is MIT-licensed and `0.x`. To report a security problem, open a GitHub issue that says so without the details, and we will arrange a private channel.

## Packages

- `@moorp/core`: manifest types, validation and the preview protocol (no UI framework dependency).
- `@moorp/vue`: Vue adapter, the preview entry that mounts a component and talks to the shell.
- `@moorp/shell`: the canvas app (sidebar, canvas, properties panel), built to static files. Styled with the codeva design system ([docs/design-system.md](docs/design-system.md)); `#/__ui` in the app shows it.
- `moorp`: the CLI and Vite plugin.
- `playground/`: a sample project that runs on `moorp dev`.
- `examples/ledger/`: an invoicing app showing all three workspaces (Design, Prototype, Data).

Versions move together. Moorp is `0.x`: minor versions (0.2 → 0.3) may still change file formats or APIs, and the release notes in [docs/releasing.md](docs/releasing.md) say how. The `@moorp` npm organization is reserved. See [docs/releasing.md](docs/releasing.md) for how a release is checked and published.

## Development

```bash
pnpm build       # core, adapter, shell, then the CLI (in dependency order)
pnpm typecheck
pnpm test
pnpm release:check   # full pre-publish check: build, tests, tarballs, clean install, moorp dev
```

To try a change in a real project before it is released, build, then run `node scripts/dev-in-project.mjs /path/to/project [port]`. The project's own Vite, Vue and Vite config are used; the Moorp server, the canvas and the adapter come from this checkout, and nothing is installed in the project. Like `moorp dev`, it brings the guides in the project's `.visual-canvas/` up to this version.

## License

[MIT](LICENSE)
