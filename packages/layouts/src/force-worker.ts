/// <reference lib="webworker" />

import { createForceLayout, runWithCompiledForces } from './force.js'
import type {
  BrowserForceLayoutWireRequest,
  BrowserForceLayoutResponse
} from './browser-worker.js'

const workerScope = self as DedicatedWorkerGlobalScope

workerScope.addEventListener(
  'message',
  (event: MessageEvent<BrowserForceLayoutWireRequest>) => {
    const request = event.data

    try {
      const result =
        request.forceProfile === undefined
          ? createForceLayout(request.options).run(request.snapshot)
          : runWithCompiledForces(
              request.snapshot,
              createForceLayout(request.options).options,
              request.forceProfile
            )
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
