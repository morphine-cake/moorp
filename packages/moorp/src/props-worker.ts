// The prop reader's worker thread: see createPropReader in props.ts.
import { parentPort, workerData } from 'node:worker_threads'
import { createPropChecker } from './props.ts'

type Message = { type: 'read'; id: number; file: string; exportName?: string } | { type: 'changed'; file: string } | { type: 'reload' }

const checker = createPropChecker((workerData as { root: string }).root)
// Messages are handled in order, so an edit reaches the checker before a read sent after it.
parentPort?.on('message', async (m: Message) => {
  if (m.type === 'read') parentPort?.postMessage({ id: m.id, result: await checker.read(m.file, m.exportName) })
  else if (m.type === 'changed') checker.changed(m.file)
  else checker.reload()
})
