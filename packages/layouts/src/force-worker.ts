/// <reference lib="webworker" />

import { createForceLayout } from './force.js'
import type {
  BrowserForceLayoutRequest,
  BrowserForceLayoutResponse
} from './browser-worker.js'

const workerScope = self as DedicatedWorkerGlobalScope

workerScope.addEventListener(
  'message',
  (event: MessageEvent<BrowserForceLayoutRequest>) => {
    const request = event.data

    try {
      const result = createForceLayout(request.options).run(request.snapshot)
      const response: BrowserForceLayoutResponse = {
        type: 'result',
        runId: request.runId,
        result
      }
      workerScope.postMessage(response)
    } catch (error) {
      const response: BrowserForceLayoutResponse = {
        type: 'error',
        runId: request.runId,
        message: error instanceof Error ? error.message : String(error)
      }
      workerScope.postMessage(response)
    }
  }
)
