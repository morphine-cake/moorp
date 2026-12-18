import assert from 'node:assert/strict'
import type { IncomingMessage } from 'node:http'
import { describe, it } from 'node:test'
import { Readable } from 'node:stream'
import { HttpError, assertHost, hostAllowed, hostRulesOf, readJson, type HostRules } from './http.ts'

/** A request whose body arrives in these pieces. */
const request = (chunks: Buffer[]) => Readable.from(chunks) as unknown as IncomingMessage

describe('reading a request body', () => {
  it('reads JSON', async () => {
    assert.deepEqual(await readJson(request([Buffer.from('{"files":["src/Page.vue"]}')])), { files: ['src/Page.vue'] })
  })

  it('keeps a character whose bytes arrive in two pieces', async () => {
    const body = Buffer.from(JSON.stringify({ files: ['src/Düğme.vue', 'src/日本語.vue'], note: 'Açıklama: ölçü' }))
    // Every way of cutting the body in two, also in the middle of a character.
    for (let at = 1; at < body.length; at++) {
      assert.deepEqual(await readJson(request([body.subarray(0, at), body.subarray(at)])), { files: ['src/Düğme.vue', 'src/日本語.vue'], note: 'Açıklama: ölçü' }, `cut at ${at}`)
    }
  })

  it('is null for an empty body, and refuses what is not JSON or is too long', async () => {
    assert.equal(await readJson(request([])), null)
    await assert.rejects(readJson(request([Buffer.from('{"a":')])), (e) => e instanceof HttpError && e.status === 400)
    await assert.rejects(readJson(request([Buffer.alloc(600, 0x20), Buffer.alloc(600, 0x20)]), 1000), (e) => e instanceof HttpError && e.status === 413)
  })
})

describe('which names the server answers to', () => {
  /** A dev server with nothing set: what `vite` gives by default. */
  const plain: HostRules = { allowed: [], own: [], https: false }
  const yes = (host: string | undefined, rules = plain) => assert.equal(hostAllowed(host, rules), true, String(host))
  const no = (host: string | undefined, rules = plain) => assert.equal(hostAllowed(host, rules), false, String(host))

  it('refuses a name that was pointed at this computer', () => {
    // What a page sends once its own name resolves to 127.0.0.1.
    for (const host of ['evil.example', 'evil.example:5173', 'localhost.evil.example:5173', 'evil-localhost:5173', '127.0.0.1.evil.example', 'lane-0.localhost.evil.example:5173']) no(host)
    no(undefined)
    no('')
  })

  it('answers to localhost, the lanes and IP addresses, with or without a port', () => {
    for (const host of ['localhost', 'localhost:5173', 'LOCALHOST:5173', 'lane-0.localhost', 'lane-3.localhost:5173', 'a.b.localhost:5173']) yes(host)
    for (const host of ['127.0.0.1', '127.0.0.1:5173', '192.168.1.20:5173', '[::1]', '[::1]:5173', '[fe80::1]:5173']) yes(host)
    // What only looks like an address.
    for (const host of ['[::1', '[evil.example]:5173', '[]', '999.1.1.1:5173']) no(host)
  })

  it('answers to what `server.allowedHosts` lists', () => {
    const rules: HostRules = { allowed: ['app.test', '.example.com'], own: [], https: false }
    for (const host of ['app.test', 'app.test:5173', 'APP.test:5173', 'example.com', 'a.example.com:5173', 'a.b.example.com']) yes(host, rules)
    // A listed name does not bring the names under it, and a dotted one only those that end in it after a dot.
    for (const host of ['sub.app.test', 'app.test.evil.example', 'badexample.com', 'example.com.evil.example']) no(host, rules)
  })

  it('answers to the names the server is set up with', () => {
    const rules: HostRules = { allowed: [], own: ['devbox', 'hmr.test'], https: false }
    yes('devbox:5173', rules)
    yes('hmr.test', rules)
    no('other.test', rules)
  })

  it('answers to every name when all are allowed, or over https', () => {
    yes('evil.example:5173', { allowed: true, own: [], https: false })
    yes('evil.example:5173', { allowed: [], own: [], https: true })
    yes(undefined, { allowed: true, own: [], https: false })
  })

  it('reads the rules from the dev server\'s options', () => {
    assert.deepEqual(hostRulesOf({ server: {} }), plain)
    assert.deepEqual(hostRulesOf({}), plain)
    assert.deepEqual(hostRulesOf({ server: { host: 'DevBox', hmr: { host: 'hmr.test' }, origin: 'http://origin.test:8080', allowedHosts: ['.Example.com', 'app.test'] }, preview: { host: 'preview.test' } }), {
      allowed: ['.example.com', 'app.test'],
      own: ['devbox', 'hmr.test', 'preview.test', 'origin.test'],
      https: false,
    })
    // `host: true` is every address, not a name; an origin that is no URL gives none.
    assert.deepEqual(hostRulesOf({ server: { host: true, hmr: true, origin: 'not a url', allowedHosts: true, https: {} } }), { allowed: true, own: [], https: true })
  })

  it('refuses with a 403 that says how to allow the name', () => {
    const request = (host?: string) => ({ headers: host === undefined ? {} : { host } }) as unknown as IncomingMessage
    assert.doesNotThrow(() => assertHost(request('lane-2.localhost:5173'), plain))
    for (const host of ['evil.example:5173', undefined]) {
      assert.throws(
        () => assertHost(request(host), plain),
        (e) => e instanceof HttpError && e.status === 403 && e.message.includes('server.allowedHosts') && e.message.includes(JSON.stringify((host ?? '').replace(/:\d+$/, ''))),
      )
    }
  })
})
