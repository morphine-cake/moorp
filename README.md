# Moorp

A local-first, open-source visual workspace for code-driven frontend design: an infinite canvas of live Page and Design frames. Code stays the source of truth; Claude Code, Codex or a developer edits real source files and frames update through HMR.

Status: early. Phase 0 (technical spike) is done and the Phase 1 shell and CLI work for Vue + Vite projects. See [docs/phase-0-spike.md](docs/phase-0-spike.md), [docs/phase-1-shell.md](docs/phase-1-shell.md) and [docs/real-project-trial.md](docs/real-project-trial.md).

## Try it

```bash
pnpm install
pnpm build
pnpm --filter @moorp/playground dev
```

Then open http://localhost:5173/__moorp/. The playground is a small Vue + Vite project with a few components and canvases. For a fuller example (design canvases, mock data and a working prototype), run `pnpm --filter @moorp/example-ledger dev` and open http://localhost:5174/__moorp/.

In your own Vue 3 + Vite project, install it and run:

```bash
npm i -D moorp @moorp/vue
npx moorp init   # creates .visual-canvas/ with a preview setup, a sample canvas and the prototyping guide
npx moorp dev    # starts your Vite dev server with the canvas at /__moorp/
```

Prototypes also need `vue-router` in your project. Then import your global CSS in `.visual-canvas/preview.ts` (the generated file shows where), and add frames in the canvas or by editing `.visual-canvas/canvases/*.canvas.json`.

A frame's Theme switch shows it light or dark. Moorp follows one convention for dark: `class="dark"` and `color-scheme: dark` on the frame's `<html>`. Write your dark styles under `.dark` (Tailwind's `dark:` in class mode and shadcn already do) and they show in dark frames. Styles under `@media (prefers-color-scheme: dark)` follow the computer's setting instead, in every frame; to switch them per frame, move them under `.dark`, or read `context.theme` in `.visual-canvas/preview.ts` if your app switches themes another way.

## Privacy and security

Moorp collects nothing. It has no telemetry or analytics, no account, and no server of its own, and it makes no requests to outside services (its fonts ship inside the package). Canvases, prototypes and mock data are JSON files in your project's `.visual-canvas/` folder, and nothing leaves your machine.

Things to know before using it at work:

- **It is a development server.** `moorp dev` is your Vite dev server with Moorp added, and it has no login. It listens on `localhost` only, unless your Vite config sets `server.host`, which would let anyone on the network edit `.visual-canvas/` files. Requests that change files are refused unless they come from Moorp's own page, so other websites open in your browser cannot use it, and "open in editor" only opens files inside the project. Use Vite 6 or newer, which also refuses requests for unknown host names.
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

## License

[MIT](LICENSE)
