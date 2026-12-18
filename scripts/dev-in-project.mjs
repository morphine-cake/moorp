#!/usr/bin/env node
// Runs this checkout's build of Moorp in another project, without installing anything there:
//
//   pnpm build
//   node scripts/dev-in-project.mjs /path/to/project [port]
//
// For trying a change in a real project before it is released. The project's own Vite, Vue and Vite config are used;
// the Moorp server, the shell and the adapter come from this repository's dist folders. The project keeps its
// installed Moorp (`moorp dev` there still runs that one, on its own port), and this run has a dependency cache of
// its own. Like `moorp dev`, it brings the guides in the project's .visual-canvas/ up to this version.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const [project, portArg] = process.argv.slice(2)
if (!project) {
  console.error('Usage: node scripts/dev-in-project.mjs /path/to/project [port]')
  process.exit(1)
}
const root = path.resolve(project)
const port = Number(portArg ?? 5181)
const adapter = path.join(repo, 'packages/vue/dist/index.js')
const plugin = path.join(repo, 'packages/moorp/dist/index.js')
for (const file of [adapter, plugin, path.join(repo, 'packages/shell/dist/index.html')]) {
  if (!existsSync(file)) {
    console.error(`Not built yet: ${path.relative(repo, file)} is missing. Run \`pnpm build\` first.`)
    process.exit(1)
  }
}

process.chdir(root)
const fromProject = createRequire(path.join(root, 'package.json'))
const viteDir = path.dirname(fromProject.resolve('vite/package.json'))
const { createServer } = await import(pathToFileURL(path.join(viteDir, 'dist/node/index.js')).href)
const { moorp } = await import(pathToFileURL(plugin).href)

// Vite bundles the adapter with the project's dependencies and does not see this checkout's build change: bundle
// again when the adapter was rebuilt since the last run. (Only then: bundling again rewrites every dependency, and
// with them every snapshot's fingerprint.)
const cacheDir = path.join(root, 'node_modules/.vite-moorp-local')
const stamp = path.join(cacheDir, 'moorp-adapter')
const built = String(statSync(adapter).mtimeMs)
const rebuilt = !existsSync(stamp) || readFileSync(stamp, 'utf8') !== built

const server = await createServer({
  root,
  cacheDir,
  plugins: [moorp({ snapshotCache: !process.argv.includes('--no-snapshot-cache') })],
  resolve: {
    // This checkout's adapter instead of the installed one, with the project's own copy of Vue.
    alias: [{ find: /^@moorp\/vue$/, replacement: adapter }],
    dedupe: ['vue'],
  },
  optimizeDeps: { force: rebuilt },
  server: { port, strictPort: true, fs: { allow: [root, repo] } },
})
await server.listen()
mkdirSync(cacheDir, { recursive: true })
writeFileSync(stamp, built)
server.printUrls()
console.log(`\n  Moorp (this checkout): http://localhost:${port}/__moorp/\n`)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void server.close().then(() => process.exit(0)))
