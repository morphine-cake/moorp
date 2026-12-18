# moorp

A local-first visual workspace for code-driven frontend design: an infinite canvas of live Page and Design frames, where code stays the source of truth.

For Vue 3 + Vite projects. Three workspaces: Design (a canvas of live components and pages), Prototype (your screens wired into a working app) and Data (mock data tables).

```bash
npm i -D moorp @moorp/vue
npx moorp init           # creates .visual-canvas/ with a preview.ts, a sample canvas and the prototyping guide
npx moorp dev              # starts your Vite dev server with the canvas at http://localhost:9006/__moorp/
```

Import your global CSS in `.visual-canvas/preview.ts`. Prototypes need `vue-router` in your project. Moorp is `0.x`: a minor version may still change file formats.

Moorp collects no data and makes no outside requests: everything stays in your project's `.visual-canvas/` folder. It is a development server without a login, so keep it on `localhost`. More in the repository's "Privacy and security" section.

Repository, docs and issues: https://github.com/morphine-cake/moorp
