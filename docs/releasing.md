# Releasing

All four packages are versioned together and published in dependency order, under the `latest` dist-tag (set in each package's `publishConfig`), so a plain `npm i -D moorp @moorp/vue` installs them. Moorp is `0.x`: a minor version (0.2 → 0.3) may change file formats or APIs, and its entry under History says what changed and how to migrate. Patch versions (0.2.0 → 0.2.1) are fixes only.

Until `0.1.0-alpha.1` the packages were published under the `alpha` tag while `moorp@latest` was a `0.0.0` name-reservation placeholder. `0.2.0` was the first release under `latest`.

## Before publishing

```bash
pnpm release:check
```

This builds, typechecks and tests everything, packs the four packages into `dist-release/`, inspects each tarball, installs them into a clean temporary project and runs `moorp init` and `moorp dev` against it, once next to Vite 6 and once next to the newest Vite, with no peer-dependency overrides (a fresh `npm install vite` must be able to sit next to `moorp`). Inspected for each tarball: the version, the MIT license field and file, `private` absent, `publishConfig` (public, latest tag), no leftover `workspace:` ranges, the entry file, only `dist`, `LICENSE`, `README.md` and `package.json` inside, and (for `moorp`) an executable bin.

CI (GitHub Actions) runs build, typecheck and tests on every push; it does not run the release check.

## Publishing

You need 2FA on the npm account and to be an owner of the `@moorp` organization. From the repository root:

```bash
pnpm release:publish
```

It publishes the tarballs the check left in `dist-release/`, in order: `@moorp/core`, `@moorp/vue`, `@moorp/shell`, `moorp`. Order matters: `@moorp/vue` and `@moorp/shell` depend on `@moorp/core`, and `moorp` depends on `@moorp/core` and `@moorp/shell`, all pinned to the exact version.

- It lists each package as published or to publish, and skips the published ones. `pnpm release:publish --dry-run` shows that list and stops.
- If you are not logged in, it runs `npm login` first. (An expired login otherwise makes `npm publish` fail with a misleading 404.)
- Each package asks you to approve in the browser: press Enter at "Press ENTER to open in the browser", approve straight away, and the script moves on to the next.
- If one fails, it stops and says why: the approval timed out, or npm did not accept the login. Run it again and it carries on from that package.
- It counts a package as published when the registry has the version, or when an earlier run published it (kept in `dist-release/published.json`, because the registry can take minutes to show a new version). A package npm refuses as already published is skipped.

By hand, the equivalent for one package is `npm publish ./dist-release/moorp-core-0.5.1.tgz --tag latest`. Publish the tarballs, not from a package folder: only `pnpm pack` rewrites `workspace:*` to real versions. The path must start with `./`, otherwise npm reads `dist-release/...` as a GitHub `owner/repo` and fails with "Repository not found". `--tag` is needed because npm ignores `publishConfig.tag` for a tarball; the script reads the tag from `moorp`'s `publishConfig`.

## After publishing

Check the registry, then install from it in a clean folder (a Vue 3 + Vite project):

```bash
npm view moorp version
npm i -D moorp @moorp/vue
npx moorp init && npx moorp dev
```

npm can take a few minutes to make a new version available. A version cannot be re-published once used, and unpublishing is limited, so fix problems by publishing the next patch version.

## Next version

Bump `version` in all four `package.json` files to the same value (`0.2.1` for fixes, `0.3.0` when something changes), run `pnpm install` (the lockfile follows), add an entry under History, run `pnpm release:check`, commit, and run `pnpm release:publish`. To try a version out first without moving `latest`, publish it as a prerelease (`0.3.0-beta.0`) with `--tag beta` and `publishConfig.tag` set to match.

## Troubleshooting

- `Repository not found` from `git ls-remote ssh://git@github.com/dist-release/...`: the path did not start with `./`, so npm read it as a GitHub `owner/repo`.
- `E404 ... /-/v1/done?authId=...` right after "Press ENTER to open in the browser": the browser approval was not completed in time (or another command was started meanwhile), and nothing was published for that package. Run `pnpm release:publish` again, press Enter and approve straight away.
- `E404 ... PUT https://registry.npmjs.org/@moorp%2fcore`, saying the package "could not be found or you do not have permission": npm did not accept the login (for `0.5.0` the session had expired; `npm whoami` said 401). `pnpm release:publish` checks the login first; by hand, run `npm login`.
- `You cannot publish over the previously published versions`: that package is already out. `pnpm release:publish` skips it.
- A new version can return 404 from `npm view` for a few minutes after `+ name@version`; wait and retry. For `alpha.1` the packages became visible about 5 to 15 minutes after publishing, and not at the same time: `@moorp/shell` (the largest) came last. `moorp` pins the shell, so install from the registry only once all four show the new version (`npm view <name> dist-tags`, or the raw `https://registry.npmjs.org/<name>` data to bypass npm's cache).
- Every package also lists a `0.0.0-stage` version that was not published by us; it appeared at the first publish of each package and can be ignored.
- Before `0.2.0`: npm set `latest` on each package's first publish even with `--tag alpha`, so the three `@moorp/*` packages had `latest` at `0.1.0-alpha.0`, while `moorp@latest` was `0.0.0`. Publishing `0.2.0` under `latest` moves all four; the `alpha` tag stays at `0.1.0-alpha.1`.

## History

- `0.1.0-alpha.0` (2026-11-03): first alpha. Published in the order vue, core, shell, moorp (the first core attempt hit the E404 above). Installed from the registry into a copy of a real Vue 3 + Vite 5 + Tailwind 3 project; `moorp init` and `moorp dev` worked, with light and dark design frames and a page frame of the app.
- `0.1.0-alpha.1`: fixes found by trying the published alpha in a fresh project. `moorp` now installs next to Vite 7 and 8 (the peer range was `^5 || ^6`, so a new project failed with `ERESOLVE`), `setup` in `.visual-canvas/preview.ts` receives `{ frameId, scenario, props }`, and design frames have a Scenario field. The release check now installs against the newest Vite too, so this cannot regress unnoticed.

  Published 2026-11-03 and verified from the registry: in a brand-new project on Vite 8.3.5 (`@vitejs/plugin-vue` 6.0.10), `npm i -D moorp@alpha @moorp/vue@alpha` installed with no flags, and `moorp init` and `moorp dev` worked with Pinia, vue-i18n and vue-router, a per-frame locale from the Scenario field, and independent store state per frame.
- `0.2.0`: the first release under `latest`, so `npm i -D moorp @moorp/vue` installs it without a tag.
  - **Prototype and Data workspaces**, from a Design / Prototype / Data menu at the top left of the shell. Prototypes live in `.visual-canvas/prototypes/<name>.json` (routes, layout, start route) and run as a working app with vue-router. Data edits the mock tables in `.visual-canvas/data/*.json`. `useTable()` in `@moorp/vue` lets a running prototype add, edit and delete rows without writing the files.
  - **`moorp init`** also writes `.visual-canvas/PROTOTYPING.md`, the guide Claude Code and Codex follow to turn designed screens into a prototype, and adds a pointer to it in `AGENTS.md` / `CLAUDE.md`.
  - **Canvas:** smoother panning and zooming, the wheel pans over frames (only the selected frame scrolls its content), smaller frame titles that shrink when zoomed out, selection shown on the title, rounded previews.
  - **Breaking:** the `prototype` frame type is gone, and canvases that still have one no longer validate. Move each such frame's `routes`, `source` (now `layout`) and `url` (now `start`) into a prototype file and delete the frame. The preview protocol's `init` message is for design frames only.
  - **Fixes:** outside edits to a canvas or table that match an earlier save are no longer ignored, Space for the hand tool no longer moves frames, opening a source falls back to installed editors when `code` is not on PATH.
- `0.3.0`: notes, a frame picker and frame types you can switch. Nothing breaks: 0.2 ignores the new `annotations` field, and canvases made with 0.2 open unchanged.
  - **Notes on frames:** press `C` and click a frame to pin a note, with replies, author (from `git config user.name`) and time. A note can be marked completed: it leaves the canvas and stays in the properties panel. Notes are saved as `annotations` in the canvas file, and `PROTOTYPING.md` tells AI assistants to treat open notes as requirements and reply when done.
  - **Frame picker (`+` or `F`):** the Component tab lists the project's `.vue` files by folder, with the components already on the canvas first, and searches them. The Page tab lists prototype screens and the app's own pages, read from its running vue-router. Both start with an empty frame. New frames go next to the selection instead of on top of other frames.
  - **Frame type:** a Type switch in the panel turns a frame into a component or page frame. A page frame can now have no URL yet.
  - **Frames:** a 1px outline shows the frame edge when the design background matches the canvas, in light and dark.
  - **Fix:** a frame's Background is no longer hidden behind the app's own `body` background (`@moorp/vue`).
  - **Server:** `GET /__moorp/api/sources` lists the project's `.vue` file names, skipping `node_modules`, build output and hidden folders; file contents are never read.
- `0.4.0`: prop controls, a theme switch, and page frames that draw a `.vue` file. Canvases made with 0.3 open unchanged. Going back is not guaranteed: 0.3 rejects a page frame without a `url`, which 0.4 saves for page frames that draw a file.
  - **Prop controls:** the Props section reads the component's prop types (`vue-component-meta`, new dependency of `moorp`) and shows a control per prop: a select for unions and booleans, text, number, or JSON. Edits apply live and are saved in the frame's `props`; the list follows edits to the component. Needs `typescript` in the project; without it the panel says how to add it. An icon in the Props header switches to editing the props as JSON. **Server:** `GET /__moorp/api/props?file=&export=` returns the controls; it only reads `.vue`, `.ts` and `.js` files inside the project.
  - **Theme switch:** a Light / Dark switch in Presentation sets `presentation.theme`. Dark puts `class="dark"` and `color-scheme: dark` on the preview's `<html>`, the convention projects follow for their dark styles. `setup` in `.visual-canvas/preview.ts` receives `context.theme` (`@moorp/vue`).
  - **Page frames draw a `.vue` file,** like component frames: a component frame fits its content, a page frame is laid out like a web page at a screen size, picked with Mobile 375, Tablet 768, Web 1440 or Web large 1920. Switching the type keeps the file, and both tabs of the frame picker list `.vue` files. `url` is no longer required; a page frame saved with only a URL still embeds it. The picker no longer reads the app's router pages or prototype screens.
  - **Panel:** help texts move into tooltips, a Canvas header with the frame count and Reset view, a Notes header button and an empty state, a code icon to open the source, and the frame id and width × height in the canvas title bar.
- `0.4.1`: prop controls work in every project. In 0.4.0 they failed with "internal error" when the project had TypeScript 7 (npm's `latest`, a native compiler with no JavaScript API), and needed TypeScript in the project at all. Moorp now reads props with its own TypeScript 5 (`typescript@^5.6`, shared with the project's when it is a matching 5.x), so neither matters. `vue-component-meta` is pinned to 3.4.1 together with `@vue/language-core`, whose checker Moorp now calls directly. Found by installing 0.4.0 from the registry into a fresh project.
- `0.5.0`: big canvases stay fast, and a guide to Moorp in every project. Canvases, data and prototypes made with 0.4 open unchanged, and 0.4 opens what 0.5 saves. Update `moorp` and `@moorp/vue` together: the shell now asks the preview for snapshots.
  - **Only what is on screen runs.** Frames on screen and in a margin around it load nearest first, a few at a time, at most 16 for the screen; the selected frame always runs. Zoomed out below 25% (back above 35%) and off screen, a frame shows a snapshot its preview took (`modern-screenshot`, new dependency of `@moorp/vue`). Frames without an up-to-date snapshot load in the background, take one and unload, also when more frames are on screen than can run.
  - **Frames in their own processes.** Frames load from `lane-0.localhost` to `lane-5.localhost` on the same dev server, so Chrome and Firefox run them out of process and the canvas stays responsive. When the lanes do not answer (HTTPS, a custom `server.host`), or with `?no-lanes`, frames load from the canvas's own address. **Server:** `GET /__moorp/api/lane`.
  - **No flicker.** A frame's snapshot covers it while it loads and settles (the preview sends a new `settled` message) and while the zoom changes, then fades out. Hug frames are measured out of sight instead of flashing at 2000 px.
  - **Snapshot cache.** Snapshots and measured sizes are kept in the browser (IndexedDB), so a reopened canvas shows its frames at once; they refresh when the code changes, deleted canvases lose theirs and renamed ones keep them. `moorp dev --no-snapshot-cache` (plugin option `snapshotCache: false`) keeps them only while the page is open and deletes those kept before.
  - **Faster start.** Vite pre-bundles the preview files and the adapter and warms them when the server starts. The server tells the shell when project files change (a `source` event), so snapshots of frames that are not running are retaken.
  - **Guides.** `moorp init` also writes `.visual-canvas/MOORP.md`: the files, the two kinds of frame, the canvas format, dark mode, mock data (by hand and with AI), prototypes and the Prototype tab, notes, `preview.ts`, colours, settings and troubleshooting, for people and AI assistants. The `AGENTS.md` / `CLAUDE.md` section points to it and to `PROTOTYPING.md`. `moorp dev` adds the guides to projects set up with an older Moorp and replaces the ones it wrote when they change, saying so in the terminal (`moorp: added …`, `moorp: updated …`); a file of the user's own with the same name is left alone.
  - **Shell look:** pure grey neutrals instead of zinc, and quieter dark-mode dividers (8% white, as in light mode).
  - **Note:** the published `moorp` 0.5.0 also carries `dist/prototyping-guide.js`, an unused leftover of the file `guides.js` replaced (tsc does not remove old output). Nothing imports it. Builds now empty `dist` first, so later releases ship only current files.
  - **Measured:** 30 heavy 1440×900 frames froze the canvas for up to 1.6 s and were all ready at about 3.8 s; now the first is ready in 193 ms and the canvas never waits. A 78-frame Ledger canvas has its first frame in 142 ms, and reopened shows all 78 at once.
- `0.5.1`: selecting a frame no longer freezes the dev server in a big project. Only `moorp` changed; the other three are republished at the same version, as always. Nothing to migrate.
  - **Props without the freeze.** To read a component's props, Moorp loaded every file in the project's tsconfig into one TypeScript program, on the dev server's only thread. In a project of about 4,500 files the server stopped responding for close to a minute and used 3.7 GB, and with Node's default memory limit it crashed. Now only the component asked about is loaded, with what it imports and the project's declaration files (global types such as `components.d.ts`). This runs in a worker thread with a 4 GB limit: running out of memory shows an error in the props panel instead of stopping the server. The worker gives its memory back after ten idle minutes. Measured on a generated project of 4,500 files: first read 2.3 s → 0.5 s, longest stall of the server 2.3 s → 3 ms, memory 1.27 GB → 0.41 GB.
  - **No leftover file:** `moorp` no longer carries the unused `dist/prototyping-guide.js` (see the note under 0.5.0).
  - **Releasing:** `pnpm release:publish` publishes what is not yet out, in order, and can be run again after a failed approval (see Publishing above).
