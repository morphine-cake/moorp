import { scanColorTokens } from './color-tokens.ts'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import os from 'node:os'
import type { ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { Plugin } from 'vite'
import { createCanvasStore } from './canvas-store.ts'
import { createDataStore } from './data-store.ts'
import { createPrototypeStore } from './prototype-store.ts'
import { checkFrame } from './frame-check.ts'
import { createFrameDeps, type Fetched } from './frame-deps.ts'
import { HttpError, assertHost, assertSameOrigin, assertSameOriginJson, hostRulesOf, readJson, send } from './http.ts'
import { openInEditor } from './open-source.ts'
import { serveStatic } from './static.ts'
import { listSources } from './sources.ts'
import { createPropReader } from './props.ts'
import { previewDeps, previewFiles } from './warmup.ts'
import { syncGuides } from './guides.ts'
import { createBrand } from './brand.ts'

/** The name notes are signed with: the project's `git config user.name`, else the OS user. Read once per server. */
function authorName(root: string): string {
  try {
    const name = execFileSync('git', ['config', 'user.name'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }).trim()
    if (name) return name
  } catch {
    /* not a git repository, or git is missing */
  }
  try {
    return os.userInfo().username
  } catch {
    return ''
  }
}

export type MoorpOptions = {
  /** Framework adapter package that provides `startPreview`. */
  adapter?: string
  /**
   * Keep frame snapshots in the browser (IndexedDB) between visits, so a canvas opens with its frames drawn. On by
   * default. `false` keeps them only while the page is open, and deletes what was kept before.
   */
  snapshotCache?: boolean
}

const PREVIEW_ID = 'virtual:moorp-preview'
const PREVIEW_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Moorp preview</title>
    <style>body { margin: 0 }</style>
    <!-- Before anything loads: the preview reports what it fetched (frame-deps.ts), and the browser forgets all but
         the first 250 requests of a page unless told otherwise. -->
    <script>performance.setResourceTimingBufferSize(20000); window.__moorpFetched = true</script>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/@id/__x00__${PREVIEW_ID}"></script>
  </body>
</html>
`

function shellDir(): string | null {
  try {
    const pkg = createRequire(import.meta.url).resolve('@moorp/shell/package.json')
    const dist = path.join(path.dirname(pkg), 'dist')
    return existsSync(path.join(dist, 'index.html')) ? dist : null
  } catch {
    return null
  }
}

/** Whether the project can import `name` (an optional peer, such as vue-router for prototype frames). */
function hasPackage(root: string, name: string): boolean {
  try {
    createRequire(path.join(root, 'package.json')).resolve(`${name}/package.json`)
    return true
  } catch {
    return false
  }
}

/** Vite plugin: serves the Moorp shell at /__moorp/, the canvas API, and the per-frame preview entry. */
export function moorp(options: MoorpOptions = {}): Plugin {
  const adapter = options.adapter ?? '@moorp/vue'
  let root = process.cwd()
  let user: string | undefined
  const previewSetup = () => ['preview.ts', 'preview.js'].map((f) => path.join(root, '.visual-canvas', f)).find((f) => existsSync(f))

  return {
    name: 'moorp',
    apply: 'serve',
    // Make the first frames fast and avoid reloads: see warmup.ts.
    config(user) {
      const r = path.resolve(user.root ?? process.cwd())
      const files = previewFiles(r)
      // Vite scans `**/*.html` (or the build inputs) by default; setting entries replaces that, so keep it.
      const input = user.build?.rollupOptions?.input
      const defaults = typeof input === 'string' ? [input] : Array.isArray(input) ? input : input ? Object.values(input) : ['**/*.html']
      return {
        optimizeDeps: {
          include: previewDeps(r, adapter),
          ...(user.optimizeDeps?.entries === undefined ? { entries: [...defaults, ...files] } : {}),
        },
        server: { warmup: { clientFiles: files } },
      }
    },
    configResolved(config) {
      root = config.root
    },
    resolveId(id) {
      if (id === PREVIEW_ID) return '\0' + PREVIEW_ID
    },
    load(id) {
      if (id !== '\0' + PREVIEW_ID) return
      const setup = previewSetup()
      const router = hasPackage(root, 'vue-router')
      return `import { startPreview } from ${JSON.stringify(adapter)}
${setup ? `import { setup } from ${JSON.stringify('/' + path.relative(root, setup).split(path.sep).join('/'))}` : 'const setup = undefined'}

startPreview({
  root: document.getElementById('root'),
  setup,
  ${router ? "loadRouter: () => import('vue-router')," : ''}
  onHotUpdate: (callback) => import.meta.hot?.on('vite:afterUpdate', callback),
  onHotUpdateStart: (callback) => import.meta.hot?.on('vite:beforeUpdate', callback),
  async load(file, exportName = 'default') {
    // Only from this server: '/host/x.js' would make '//host/x.js', another site's code, run here as the project's
    // own. (The adapter lets nothing but a plain path through; this holds whatever the adapter is.)
    if (new URL('/' + file, location.href).origin !== location.origin) throw new Error('Not a file of this project: ' + JSON.stringify(file))
    // Dev-server URL import: no glob, so adding a component file does not invalidate this module.
    const mod = await import(/* @vite-ignore */ '/' + file)
    const component = mod[exportName]
    if (!component) throw new Error(file + ' has no export "' + exportName + '"')
    return component
  },
})
`
    },
    configureServer(server) {
      // The guides in .visual-canvas/ follow this Moorp version (a project set up with an older one gets the new ones).
      if (existsSync(path.join(root, '.visual-canvas'))) {
        try {
          const g = syncGuides(root)
          for (const f of g.created) server.config.logger.info(`  moorp: added ${f}`)
          for (const f of g.updated) server.config.logger.info(`  moorp: updated ${f}`)
        } catch {
          /* read-only project: the guides stay as they are */
        }
      }
      const store = createCanvasStore(root)
      const data = createDataStore(root)
      const prototypes = createPrototypeStore(root)
      const propReader = createPropReader(root)
      // The logo or name at the top of the sidebar (.visual-canvas/brand.json). Problems are said once per change.
      const brand = createBrand(root)
      let brandReport = ''
      const reportBrand = () => {
        const { errors } = brand.read()
        const report = errors.join('; ')
        if (report && report !== brandReport) server.config.logger.warn(`[moorp] .visual-canvas/brand.json: ${report}. The sidebar shows Moorp's logo instead.`)
        brandReport = report
      }
      reportBrand()
      const sse = new Set<ServerResponse>()
      // Which files a frame's picture was taken from (frame-deps.ts).
      const STYLE = /\.(css|scss|sass|less|styl|stylus|pcss|postcss|sss)$/i
      const frameDeps = createFrameDeps({
        root,
        base: server.config.base,
        publicDir: server.config.publicDir || null,
        allow: server.config.server.fs.allow,
        deny: server.config.server.fs.deny,
        // What the dev server recorded when it compiled the file's styles. Only style files are followed: a Tailwind
        // stylesheet also lists every source file it scanned for class names.
        styleDeps(file) {
          const found = new Set<string>()
          const walk = (mod: { importedModules: Set<{ file: string | null; importedModules: Set<any> }> }) => {
            for (const dep of mod.importedModules) {
              if (!dep.file || found.has(dep.file) || !STYLE.test(dep.file)) continue
              found.add(dep.file)
              walk(dep)
            }
          }
          try {
            for (const mod of server.moduleGraph.getModulesByFile(file.split(path.sep).join('/')) ?? []) walk(mod)
          } catch {
            /* a dev server without this module graph: only what the preview fetched counts */
          }
          return [...found]
        },
      })

      // The shell's own build: when it changes (working on Moorp itself), open shells reload.
      const shellDist = shellDir()
      const shellIndex = shellDist ? path.join(shellDist, 'index.html') : null
      server.watcher.add([store.dir, data.dir, prototypes.dir, path.dirname(brand.file), ...(shellIndex ? [shellIndex] : [])])
      const emit = (event: object) => sse.forEach((c) => c.write(`data: ${JSON.stringify(event)}\n\n`))
      const changed = (file: string) => {
        const p = store.pathOf(file)
        if (p) emit({ type: 'canvas', path: p })
        const name = data.nameOf(file)
        if (name) emit({ type: 'data', path: name })
        const proto = prototypes.nameOf(file)
        if (proto) emit({ type: 'prototype', path: proto })
        if (file === shellIndex) emit({ type: 'shell', path: '' })
        if (brand.concerns(file)) {
          reportBrand()
          emit({ type: 'brand', path: '' })
        }
      }
      server.watcher.on('add', changed).on('change', changed).on('unlink', changed)
      // Code edits can change a component's props: open panels read them again (once per burst of saves).
      let codeTimer: ReturnType<typeof setTimeout> | undefined
      const codeChanged = () => {
        clearTimeout(codeTimer)
        codeTimer = setTimeout(() => emit({ type: 'code', path: '' }), 300)
      }
      // Any project file (not Moorp's own files): pictures of frames that do not run may be out of date.
      let sourceTimer: ReturnType<typeof setTimeout> | undefined
      const sourceChanged = (file: string) => {
        const rel = path.relative(root, file)
        if (rel.startsWith('..') || path.isAbsolute(rel) || /^(node_modules|\.git)([\\/]|$)/.test(rel) || file === shellIndex) return
        // In .visual-canvas, frames show the mock data and run preview.ts; the canvases, prototypes and guides are Moorp's.
        if (/^\.visual-canvas([\\/]|$)/.test(rel) && (store.pathOf(file) || prototypes.nameOf(file) || !/^\.visual-canvas[\\/](data[\\/]|preview\.)/.test(rel))) return
        clearTimeout(sourceTimer)
        sourceTimer = setTimeout(() => emit({ type: 'source', path: '' }), 300)
      }
      server.watcher.on('change', sourceChanged).on('add', sourceChanged).on('unlink', sourceChanged)
      server.watcher
        .on('change', (f) => propReader.changed(f) && codeChanged())
        .on('add', (f) => propReader.reload(f))
        .on('unlink', (f) => propReader.reload(f))
      // The preview entry itself is a virtual module: warm it (and what it imports) once the server listens.
      server.httpServer?.once('listening', () => {
        void server.warmupRequest?.(PREVIEW_ID).catch(() => {}) // resolved by `resolveId` above, like an import
      })
      const heartbeat = setInterval(() => sse.forEach((c) => c.write(': keep-alive\n\n')), 25_000)
      heartbeat.unref()
      server.httpServer?.on('close', () => (clearInterval(heartbeat), propReader.close()))

      // Which names this server may be asked for. A plugin's routes are reached before Vite's own check of that
      // (`server.allowedHosts`), so everything under /__moorp makes the same check itself (http.ts).
      const hosts = hostRulesOf(server.config)
      server.middlewares.use('/__moorp', async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://x')
        const route = url.pathname
        try {
          assertHost(req, hosts)
          if (route.startsWith('/api/')) return await api(route, url, req, res)
          if (route === '/preview.html') {
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            return void res.end(await server.transformIndexHtml('/__moorp/preview.html', PREVIEW_HTML))
          }
          const dist = shellDir()
          if (!dist) return void send(res, 503, { error: 'The Moorp shell is not built. Run `pnpm build` in the moorp repository.' })
          if (!serveStatic(dist, route, req, res)) next()
        } catch (e) {
          if (e instanceof HttpError) return void send(res, e.status, { error: e.message })
          console.error('[moorp]', e)
          send(res, 500, { error: 'internal error' })
        }
      })

      async function api(route: string, url: URL, req: import('node:http').IncomingMessage, res: ServerResponse) {
        const method = req.method ?? 'GET'
        const p = url.searchParams.get('path')
        if (route === '/api/info' && method === 'GET') return send(res, 200, { root: path.basename(root), adapter, hasPreviewSetup: !!previewSetup(), user: (user ??= authorName(root)), snapshotCache: options.snapshotCache !== false, brand: brand.info('/__moorp/api/brand-logo') })
        // The project's logo for the sidebar, or its favicon. An SVG is shown through <img> or as an icon (no scripts
        // run there); opened by itself, the policy below keeps it from running any either.
        if (route === '/api/brand-logo' && method === 'GET') {
          const dark = url.searchParams.get('theme') === 'dark'
          const image = brand.image(url.searchParams.get('kind') === 'favicon' ? (dark ? 'faviconDark' : 'favicon') : dark ? 'dark' : 'light')
          if (!image) return send(res, 404, { error: 'No such image is set in .visual-canvas/brand.json.' })
          res.statusCode = 200
          res.setHeader('Content-Type', image.type)
          res.setHeader('Cache-Control', 'no-cache')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
          return void res.end(image.body)
        }
        // The shell checks that `lane-N.localhost` reaches this server before it loads frames from there.
        if (route === '/api/lane' && method === 'GET') {
          res.setHeader('Access-Control-Allow-Origin', '*')
          return send(res, 200, { lane: true })
        }
        if (route === '/api/canvases' && method === 'GET') return send(res, 200, { canvases: store.list(), folders: store.folders() })
        if (route === '/api/sources' && method === 'GET') return send(res, 200, { sources: listSources(root) })
        if (route === '/api/props' && method === 'GET') return send(res, 200, await propReader.read(url.searchParams.get('file') ?? '', url.searchParams.get('export') ?? undefined))
        if (route === '/api/outline' && method === 'GET') return send(res, 200, { outline: store.outline() })
        if (route === '/api/color-tokens' && method === 'GET') return send(res, 200, { tokens: scanColorTokens(root) })
        if (route === '/api/frame-check' && method === 'GET') {
          const ownOrigin = `http://${req.headers.host}`
          return send(res, 200, await checkFrame(url.searchParams.get('url') ?? '', ownOrigin))
        }
        if (route === '/api/frame-deps' && method === 'POST') {
          assertSameOriginJson(req)
          const body = (await readJson(req, 8_000_000)) as { deps?: unknown; now?: unknown } | null
          const deps = Array.isArray(body?.deps) ? body.deps.filter((d): d is Fetched => Array.isArray(d) && typeof d[0] === 'string' && typeof d[1] === 'number') : []
          // The fetch times are by the browser's clock: `now` is that clock as the request left.
          return send(res, 200, frameDeps.resolve(deps, typeof body?.now === 'number' ? Date.now() - body.now : 0))
        }
        if (route === '/api/frame-hashes' && method === 'POST') {
          assertSameOriginJson(req)
          const body = (await readJson(req, 8_000_000)) as { files?: unknown; frames?: unknown } | null
          const files = Array.isArray(body?.files) ? body.files.map(String) : []
          const frames: Record<string, number[]> = {}
          if (body?.frames && typeof body.frames === 'object') for (const [id, at] of Object.entries(body.frames)) if (Array.isArray(at)) frames[id] = at.map(Number)
          return send(res, 200, { hashes: frameDeps.hashes(files, frames) })
        }
        if (route === '/api/events' && method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
          res.write(': connected\n\n')
          sse.add(res)
          req.on('close', () => sse.delete(res))
          return
        }
        if (route === '/api/canvas') {
          if (method === 'GET') return send(res, 200, store.read(p as string))
          if (method === 'DELETE') return (assertSameOrigin(req), store.remove(p as string), send(res, 200, { ok: true }))
          if (method === 'PUT' || method === 'POST') {
            assertSameOriginJson(req)
            if (method === 'PUT') store.write(p as string, await readJson(req))
            else store.create(p as string)
            return send(res, 200, { ok: true })
          }
        }
        if (route === '/api/data/tables' && method === 'GET') return send(res, 200, { tables: data.list() })
        if (route === '/api/data') {
          if (method === 'GET') return send(res, 200, data.read(p as string))
          if (method === 'DELETE') return (assertSameOrigin(req), data.remove(p as string), send(res, 200, { ok: true }))
          if (method === 'PUT' || method === 'POST') {
            assertSameOriginJson(req)
            if (method === 'PUT') data.write(p as string, await readJson(req))
            else data.create(p as string)
            return send(res, 200, { ok: true })
          }
        }
        if (route === '/api/prototypes' && method === 'GET') return send(res, 200, { prototypes: prototypes.list() })
        if (route === '/api/prototype') {
          if (method === 'GET') return send(res, 200, prototypes.read(p as string))
          if (method === 'DELETE') return (assertSameOrigin(req), prototypes.remove(p as string), send(res, 200, { ok: true }))
          if (method === 'PUT' || method === 'POST') {
            assertSameOriginJson(req)
            if (method === 'PUT') prototypes.write(p as string, await readJson(req))
            else prototypes.create(p as string)
            return send(res, 200, { ok: true })
          }
        }
        if (route === '/api/prototype/rename' && method === 'POST') {
          assertSameOriginJson(req)
          const body = (await readJson(req)) as { from?: string; to?: string } | null
          prototypes.rename(body?.from as string, body?.to as string)
          return send(res, 200, { ok: true })
        }
        if (route === '/api/folder' && method === 'POST') {
          assertSameOriginJson(req)
          store.createFolder(p)
          return send(res, 200, { ok: true })
        }
        if (route === '/api/folder/rename' && method === 'POST') {
          assertSameOriginJson(req)
          const body = (await readJson(req)) as { from?: string; to?: string } | null
          store.moveFolder(body?.from, body?.to)
          return send(res, 200, { ok: true })
        }
        if (route === '/api/folder' && method === 'DELETE') {
          assertSameOrigin(req)
          return send(res, 200, { ok: true, removed: store.removeFolder(p) })
        }
        if (route === '/api/canvas/rename' && method === 'POST') {
          assertSameOriginJson(req)
          const body = (await readJson(req)) as { from?: string; to?: string } | null
          store.rename(body?.from as string, body?.to as string)
          return send(res, 200, { ok: true })
        }
        if (route === '/api/open-source' && method === 'POST') {
          assertSameOriginJson(req)
          const body = (await readJson(req)) as { file?: unknown } | null
          return send(res, 200, await openInEditor(root, body?.file))
        }
        throw new HttpError(route.startsWith('/api/') ? 404 : 405, 'not found')
      }
    },
  }
}

