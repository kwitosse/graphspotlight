// Highlights the files it is sent, one at a time. See source-viewer.mjs.
import { parentPort } from 'node:worker_threads'
import { createSourceHighlighter } from './source-viewer.mjs'

const highlight = await createSourceHighlighter()
parentPort.on('message', async (file) => {
  parentPort.postMessage(await highlight(file))
})
