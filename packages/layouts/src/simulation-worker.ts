/// <reference lib="webworker" />
import {
  createForceSimulation,
  createForceSimulationWithProfile
} from './force-simulation.js'
import type { SimulationSession } from './simulation.js'
import type {
  ForceSimulationWorkerWireRequest,
  ForceSimulationWorkerResponse
} from './browser-simulation.js'

const scope = self as DedicatedWorkerGlobalScope
let session: SimulationSession | null = null
scope.addEventListener(
  'message',
  (event: MessageEvent<ForceSimulationWorkerWireRequest>) => {
    const message = event.data
    try {
      if (message.type === 'init') {
        if (session)
          throw new Error('Simulation Worker is already initialized.')
        const created = (
          message.forceProfile === undefined
            ? createForceSimulation(message.options)
            : createForceSimulationWithProfile(
                message.options,
                message.forceProfile
              )
        ).createSession(message.snapshot, message.context)
        if (created instanceof Promise)
          throw new Error(
            'Force simulation kernel must initialize synchronously.'
          )
        session = created
        scope.postMessage({
          type: 'frame',
          sequence: 0,
          frame: session.initialFrame
        } satisfies ForceSimulationWorkerResponse)
      } else {
        if (!session) throw new Error('Simulation Worker is not initialized.')
        const frame = session.step(message.request)
        if (frame instanceof Promise)
          throw new Error('Force simulation kernel must step synchronously.')
        scope.postMessage({
          type: 'frame',
          sequence: message.sequence,
          frame
        } satisfies ForceSimulationWorkerResponse)
      }
    } catch (error) {
      session?.dispose()
      session = null
      scope.postMessage({
        type: 'error',
        sequence: message.sequence,
        message: error instanceof Error ? error.message : String(error)
      } satisfies ForceSimulationWorkerResponse)
    }
  }
)
