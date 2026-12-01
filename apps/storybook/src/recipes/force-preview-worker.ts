import {
  createForceSimulation,
  type ForceSimulationWorkerRequest,
  type ForceSimulationWorkerResponse,
  type SimulationSession
} from '@graphspotlight/layouts'

let session: SimulationSession | undefined
self.addEventListener(
  'message',
  (event: MessageEvent<ForceSimulationWorkerRequest>) => {
    const request = event.data
    void run(request).catch((error: unknown) => {
      session?.dispose()
      session = undefined
      const result: ForceSimulationWorkerResponse = {
        type: 'error',
        sequence: request.sequence,
        message: error instanceof Error ? error.message : String(error)
      }
      self.postMessage(result)
    })
  }
)

async function run(request: ForceSimulationWorkerRequest) {
  if (request.type === 'init') {
    if (session) throw new Error('This worker already owns a simulation.')
    session = await createForceSimulation(request.options).createSession(
      request.snapshot,
      request.context
    )
  } else if (!session) throw new Error('Start a simulation before stepping it.')
  const response: ForceSimulationWorkerResponse = {
    type: 'frame',
    sequence: request.sequence,
    frame:
      request.type === 'init'
        ? session.initialFrame
        : await session.step(request.request)
  }
  self.postMessage(response)
}
