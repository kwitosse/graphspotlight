/// <reference lib="webworker" />

import {
  createForceLayout,
  runForceKernel,
  runWithCompiledForces
} from './force.js'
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
      const options = createForceLayout(request.options).options
      const geometry = request.context?.geometry
      const result =
        request.forceProfile === undefined
          ? runForceKernel(
              request.snapshot,
              options,
              undefined,
              undefined,
              geometry
            )
          : runWithCompiledForces(
              request.snapshot,
              options,
              request.forceProfile,
              undefined,
              geometry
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
