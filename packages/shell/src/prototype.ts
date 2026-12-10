// The prototype workspace's running app, shared by its view (which owns the iframe) and its panel (route list).
import { reactive } from 'vue'
import { PROTOCOL } from '@moorp/core'

export const prototypeRoute = reactive({ path: '/', canBack: false, canForward: false })

let target: (() => { window: Window | null | undefined; frameId: string | undefined }) | null = null

/** The view registers how to reach its iframe. */
export function bindPrototype(get: typeof target) {
  target = get
}

export function navigatePrototype(action: 'push' | 'back' | 'forward', path?: string) {
  const t = target?.()
  t?.window?.postMessage({ protocol: PROTOCOL, type: 'navigate', frameId: t.frameId, action, path }, '*')
}
