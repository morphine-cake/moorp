import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createEmptyCanvas, nextFrameId } from '@moorp/core'
import { AGENT_POINTER, PROTOTYPING_MD } from './prototyping-guide.ts'

export type InitResult = {
  framework: 'vue'
  created: string[]
  skipped: string[]
  notes: string[]
}

const PREVIEW_TS = `import type { App } from 'vue'

// Runs for every design frame and every prototype. Load global CSS and fonts here, and install
// the plugins and providers your components expect (store, i18n, ...). Prototypes bring their
// own router (their routes), so install a router only when context.frameType is 'design'.
// import '../src/styles.css'
// import { createPinia } from 'pinia'

// context.scenario is the frame's "scenario" (a name you choose in the properties panel), for
// example a locale or a store preset: app.use(createI18n({ locale: context.scenario ?? 'en' })).
// Dark frames get class="dark" on <html>, so styles under .dark (Tailwind's dark: in class mode)
// just work. Another theme switch can read context.theme ('light' or 'dark').
export function setup(app: App, context: { frameId: string; scenario?: string; props: Record<string, unknown>; frameType: 'design' | 'prototype'; theme: 'light' | 'dark' }) {
  // app.use(createPinia())
}
`

/** Creates `.visual-canvas/` (preview setup and a sample canvas) in a Vue + Vite project. Existing files are kept unless `force`. */
export function runInit(root: string, { force = false }: { force?: boolean } = {}): InitResult {
  const pkgFile = path.join(root, 'package.json')
  if (!existsSync(pkgFile)) throw new Error(`No package.json found in ${root}. Run this in your project's root folder.`)
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }

  if (deps.react && !deps.vue) throw new Error('This looks like a React project. The React adapter is not available yet; Moorp currently supports Vue + Vite.')
  if (!deps.vue) throw new Error('No "vue" dependency found in package.json. Moorp currently supports Vue + Vite projects.')

  const result: InitResult = { framework: 'vue', created: [], skipped: [], notes: [] }
  const write = (rel: string, content: string) => {
    const file = path.join(root, rel)
    if (existsSync(file) && !force) return void result.skipped.push(rel)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
    result.created.push(rel)
  }

  write('.visual-canvas/preview.ts', PREVIEW_TS)
  const canvas = createEmptyCanvas()
  canvas.frames.push({ id: nextFrameId(canvas), name: 'Component', type: 'design', source: null, x: 0, y: 0, width: 'hug', height: 'hug' })
  write('.visual-canvas/canvases/Welcome.canvas.json', JSON.stringify(canvas, null, 2) + '\n')
  write('.visual-canvas/PROTOTYPING.md', PROTOTYPING_MD)

  // Point Claude Code (CLAUDE.md) and Codex (AGENTS.md) at the guide, once.
  const agentFiles = ['AGENTS.md', 'CLAUDE.md'].filter((f) => existsSync(path.join(root, f)))
  if (!agentFiles.length) agentFiles.push('AGENTS.md')
  for (const rel of agentFiles) {
    const file = path.join(root, rel)
    if (existsSync(file) && readFileSync(file, 'utf8').includes('<!-- moorp -->')) continue
    const isNew = !existsSync(file)
    appendFileSync(file, isNew ? AGENT_POINTER.trimStart() : AGENT_POINTER)
    result.created.push(isNew ? rel : `${rel} (Moorp section)`)
  }

  if (!deps['@moorp/vue']) result.notes.push('Install the Vue adapter: `npm i -D @moorp/vue` (or pnpm/yarn add -D).')
  if (!deps['vue-router']) result.notes.push('Prototypes run on vue-router: `npm i vue-router` to use the Prototype tab.')
  if (!deps.vite) result.notes.push('No "vite" dependency found: Moorp runs on your Vite dev server.')
  if (!deps['@vitejs/plugin-vue']) result.notes.push('No "@vitejs/plugin-vue" found: Vue components will not compile in previews.')
  return result
}
