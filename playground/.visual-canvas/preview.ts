import type { App } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { PreviewContext } from '@moorp/vue'
import '../src/global.css'

// Provider context every frame gets (router, theme CSS, ...).
export function setup(app: App, context: PreviewContext) {
  // Prototype frames come with their own router (their routes); design frames get a stub one.
  if (context.frameType !== 'prototype') {
    app.use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] }))
  }
}
