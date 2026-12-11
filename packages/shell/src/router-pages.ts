// The app's own pages, read from its router while it runs: Moorp opens the app's home page in a hidden frame (same dev
// server, same origin) and asks the Vue app's vue-router for its routes and the file each one shows. Nothing is guessed
// from folder or file names; an app without vue-router simply has no pages here.

export interface RouterPage {
  /** The route path, e.g. "/invoices/:id". */
  path: string
  /** The address to open in a page frame (with the router's base or "#" for hash history). */
  url: string
  /** The .vue file the route shows, from the project root, when Vue reports it (dev mode). */
  file?: string
  /** The path has parameters (":id") to fill in before opening. */
  needsParam: boolean
}

/** A file Vue reports (absolute in dev) as a path from the project root, matched against the project's .vue files. */
export function toProjectPath(file: string | undefined, sources: readonly string[]): string | undefined {
  if (!file) return undefined
  const norm = file.replace(/\\/g, '/')
  return sources.filter((s) => norm === s || norm.endsWith('/' + s)).sort((a, b) => b.length - a.length)[0]
}

/**
 * What goes before a route path in a page frame URL: the router's href for "/" made absolute against the app's address
 * ("#/" from hash history becomes "/#", a "/app/" base stays "/app"), without the trailing slash.
 */
export function absolutePrefix(homeHref: string, appLocation: string): string {
  const u = new URL(homeHref, appLocation)
  return (u.pathname + u.search + u.hash).replace(/\/$/, '')
}

/** Routes worth listing: real pages, not redirects or catch-alls. */
export function isListable(path: string, hasComponent: boolean): boolean {
  return hasComponent && !path.includes('(.*)') && !path.includes(':pathMatch')
}

type AnyRecord = { path: string; components?: Record<string, unknown> | null; redirect?: unknown }
type AnyRouter = { getRoutes(): AnyRecord[]; resolve(to: string): { href: string } }

async function fileOf(component: unknown): Promise<string | undefined> {
  if (!component) return undefined
  if (typeof component === 'function' && !('__file' in component) && !('setup' in component) && !('render' in component)) {
    // A lazy route: () => import('./Page.vue')
    try {
      const mod = (await (component as () => Promise<{ default?: { __file?: string } }>)()) as { default?: { __file?: string } }
      return mod?.default?.__file
    } catch {
      return undefined
    }
  }
  return (component as { __file?: string }).__file
}

function findRouter(doc: Document): AnyRouter | null {
  for (const el of doc.querySelectorAll<HTMLElement>('[data-v-app], #app, body > *')) {
    const app = (el as unknown as { __vue_app__?: { config: { globalProperties: { $router?: AnyRouter } } } }).__vue_app__
    const router = app?.config.globalProperties.$router
    if (router && typeof router.getRoutes === 'function') return router
  }
  return null
}

/** Opens `/` in a hidden frame and reads its router. Resolves to [] when there is no app or no router. */
export async function readRouterPages(sources: readonly string[], { timeout = 6000 } = {}): Promise<RouterPage[]> {
  const head = await fetch('/', { method: 'HEAD' }).catch(() => null)
  if (!head?.ok || !(head.headers.get('content-type') ?? '').includes('html')) return []
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1280px;height:800px;border:0;visibility:hidden;pointer-events:none'
  frame.src = '/'
  document.body.appendChild(frame)
  try {
    const started = Date.now()
    let router: AnyRouter | null = null
    while (!router && Date.now() - started < timeout) {
      await new Promise((r) => setTimeout(r, 150))
      try {
        if (frame.contentDocument?.readyState !== 'loading') router = findRouter(frame.contentDocument!)
      } catch {
        return [] // not same-origin (should not happen on the dev server)
      }
    }
    if (!router) return []
    const prefix = absolutePrefix(router.resolve('/').href, frame.contentWindow!.location.href)
    const pages: RouterPage[] = []
    for (const r of router.getRoutes()) {
      const component = r.components?.default
      if (!isListable(r.path, !!component)) continue
      pages.push({ path: r.path, url: prefix + r.path, file: toProjectPath(await fileOf(component), sources), needsParam: r.path.includes(':') })
    }
    return pages.sort((a, b) => a.path.localeCompare(b.path))
  } finally {
    frame.remove()
  }
}
