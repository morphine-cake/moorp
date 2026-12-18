import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIP } from 'node:net'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

/** The names the dev server goes by: what Vite's `server` options say (see `hostRulesOf`). */
export type HostRules = {
  /** `server.allowedHosts`: `true` allows every name. */
  allowed: true | readonly string[]
  /** The names the server is set up with itself: `server.host`, `server.hmr.host`, the host of `server.origin`. */
  own: readonly string[]
  /** Served over https: no check (a page cannot pass for this server there, its certificate would not match). */
  https: boolean
}

type ServerOptions = { allowedHosts?: unknown; host?: unknown; hmr?: unknown; origin?: unknown; https?: unknown }

/** The rules of this dev server, from Vite's resolved config. */
export function hostRulesOf(config: { server?: ServerOptions; preview?: { host?: unknown } }): HostRules {
  const server = config.server ?? {}
  const own: string[] = []
  const add = (name: unknown) => typeof name === 'string' && name && own.push(name.toLowerCase())
  add(server.host)
  if (server.hmr && typeof server.hmr === 'object') add((server.hmr as { host?: unknown }).host)
  add(config.preview?.host)
  if (typeof server.origin === 'string') {
    try {
      add(new URL(server.origin).hostname)
    } catch {
      /* not a URL: no name to take from it */
    }
  }
  const { allowedHosts } = server
  const allowed = allowedHosts === true ? true : Array.isArray(allowedHosts) ? allowedHosts.filter((h): h is string => typeof h === 'string').map((h) => h.toLowerCase()) : []
  return { allowed, own, https: !!server.https }
}

/**
 * May a request with this Host header be answered?
 *
 * Any web page can send requests to a server on this computer, but it only gets to read the answers, and to pass
 * for the canvas, when the browser takes the server for the page's own site. A page gets there by pointing its own
 * name at 127.0.0.1 once it has loaded (DNS rebinding): its requests then arrive here, same-origin as far as the
 * browser can tell, with the page's name in the Host header. So a request is answered only when it asks for a name
 * this server goes by. Vite has this rule for its own routes (`server.allowedHosts`), but a plugin's routes are
 * reached before it: this is the same rule, for Moorp's.
 *
 * Allowed, as in Vite: an IP address (no name can be pointed at it), `localhost` and every name under it (they
 * always mean this computer; Moorp's lanes are `lane-N.localhost`), the names the server is set up with, and what
 * `server.allowedHosts` lists (`.example.com` allows that name and every name under it).
 */
export function hostAllowed(header: string | undefined, rules: HostRules): boolean {
  if (rules.https || rules.allowed === true) return true
  if (!header) return false
  // Not a network name at all (a page of an app or a browser extension): Vite lets these through too.
  if (/^(?:file|.+-extension):/i.test(header)) return true
  const host = header.trim()
  // An IPv6 address is in brackets, with or without a port.
  if (host[0] === '[') {
    const end = host.indexOf(']')
    return end > 0 && isIP(host.slice(1, end)) === 6
  }
  const colon = host.indexOf(':')
  const name = (colon < 0 ? host : host.slice(0, colon)).toLowerCase()
  if (isIP(name) === 4) return true
  if (name === 'localhost' || name.endsWith('.localhost')) return true
  if (rules.own.includes(name)) return true
  return rules.allowed.some((entry) => entry === name || (entry[0] === '.' && (entry.slice(1) === name || name.endsWith(entry))))
}

/** Every request Moorp answers itself: only for a name this server goes by (see `hostAllowed`). */
export function assertHost(req: IncomingMessage, rules: HostRules) {
  if (hostAllowed(req.headers.host, rules)) return
  const name = JSON.stringify((req.headers.host ?? '').replace(/:\d+$/, ''))
  throw new HttpError(403, `Blocked request. This host (${name}) is not allowed. To allow it, add ${name} to \`server.allowedHosts\` in the Vite config.`)
}

/** Mutating endpoints: any web page can send requests to localhost, so require our own origin... */
export function assertSameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin
  let originHost: string | null = null
  try {
    originHost = origin ? new URL(origin).host : null
  } catch {
    originHost = null
  }
  if (!originHost || originHost !== req.headers.host) throw new HttpError(403, 'cross-origin request refused')
}

/** ...and, for requests with a body, a JSON content type (which a plain HTML form cannot send). */
export function assertSameOriginJson(req: IncomingMessage) {
  assertSameOrigin(req)
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new HttpError(415, 'JSON only')
}

export function readJson(req: IncomingMessage, limit = 1_000_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // Kept as bytes and decoded once, whole: a character of several bytes (ü, 日) can arrive split between two
    // chunks, and decoding each chunk on its own put U+FFFD in its place.
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer | string) => {
      const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += bytes.length
      if (size > limit) {
        reject(new HttpError(413, 'body too large'))
        req.destroy()
        return
      }
      chunks.push(bytes)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'))
      } catch {
        reject(new HttpError(400, 'invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}
