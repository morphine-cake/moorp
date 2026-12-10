import type { App } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import type { PreviewContext } from '@moorp/vue'
import '../src/global.css'

// Runs for every design frame and the prototype. Prototypes bring their own router (their routes);
// design frames get a stub one, so screens with links render on the canvas too.
export function setup(app: App, context: PreviewContext) {
  if (context.frameType !== 'prototype') {
    app.use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { render: () => null } }] }))
  }
}
