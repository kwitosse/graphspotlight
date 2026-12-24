import type { ElkJsonNode, ElkLayoutEngine } from './elk-layout.js'

/** Structural Worker surface; a DOM `Worker` satisfies it. */
export interface ElkWorkerPort {
  postMessage(message: unknown): void
  addEventListener(
    type: 'message',
    listener: (event: { readonly data: unknown }) => void
  ): void
  removeEventListener(
    type: 'message',
    listener: (event: { readonly data: unknown }) => void
  ): void
}

/** Structural worker global scope; a `DedicatedWorkerGlobalScope` satisfies it. */
export type ElkWorkerScope = ElkWorkerPort

const PROTOCOL = 'graphora-elk-layout/1'

interface ElkWorkerRequest {
  readonly protocol: typeof PROTOCOL
  readonly id: number
  readonly graph: ElkJsonNode
}

interface ElkWorkerResponse {
  readonly protocol: typeof PROTOCOL
  readonly id: number
  readonly graph?: ElkJsonNode
  readonly error?: string
}

export interface ElkWorkerEngine extends ElkLayoutEngine {
  /** Reject pending requests and stop listening; the app owns `worker.terminate()`. */
  dispose(): void
}

/**
 * Main-thread side: an `ElkLayoutEngine` that sends plain ELK JSON graphs to a
 * Worker running {@link serveElkLayoutRequests}. Only structured-clone data
 * crosses the boundary.
 */
export function createElkWorkerEngine(worker: ElkWorkerPort): ElkWorkerEngine {
  let sequence = 0
  let disposed = false
  let answered = false
  let startError: Error | undefined
  const pending = new Map<
    number,
    {
      readonly resolve: (graph: ElkJsonNode) => void
      readonly reject: (error: Error) => void
    }
  >()
  const onMessage = (event: { readonly data: unknown }) => {
    const data = event.data as Partial<ElkWorkerResponse> | null
    if (!data || data.protocol !== PROTOCOL || typeof data.id !== 'number')
      return
    answered = true
    startError = undefined
    const entry = pending.get(data.id)
    if (entry === undefined) return
    pending.delete(data.id)
    if (typeof data.error === 'string' || data.graph === undefined) {
      entry.reject(new Error(data.error ?? 'ELK worker returned no graph.'))
    } else {
      entry.resolve(data.graph)
    }
  }
  // A worker whose script cannot load only reports an error event and never
  // answers. Later errors do not stop a worker that already answered.
  const onError = (event: { readonly type?: string; message?: string }) => {
    if (event.type !== 'error' || answered) return
    startError = new Error(
      `ELK worker failed to start${event.message ? `: ${event.message}` : '.'}`
    )
    for (const entry of pending.values()) entry.reject(startError)
    pending.clear()
  }
  const errors = worker as unknown as {
    addEventListener(type: 'error', listener: typeof onError): void
    removeEventListener(type: 'error', listener: typeof onError): void
  }
  worker.addEventListener('message', onMessage)
  errors.addEventListener('error', onError)
  return {
    layout(graph) {
      if (disposed)
        return Promise.reject(new Error('ELK worker engine was disposed.'))
      if (startError !== undefined) return Promise.reject(startError)
      const id = ++sequence
      return new Promise<ElkJsonNode>((resolve, reject) => {
        pending.set(id, { resolve, reject })
        worker.postMessage({
          protocol: PROTOCOL,
          id,
          graph
        } satisfies ElkWorkerRequest)
      })
    },
    dispose() {
      if (disposed) return
      disposed = true
      worker.removeEventListener('message', onMessage)
      errors.removeEventListener('error', onError)
      for (const entry of pending.values())
        entry.reject(new Error('ELK worker engine was disposed.'))
      pending.clear()
    }
  }
}

/**
 * Worker side: answer layout requests with an application-supplied elkjs
 * instance (for example `new ELK()` from `elkjs/lib/elk.bundled.js`).
 * Returns a function that stops serving.
 */
export function serveElkLayoutRequests(
  scope: ElkWorkerScope,
  elk: ElkLayoutEngine
): () => void {
  const onMessage = (event: { readonly data: unknown }) => {
    const data = event.data as Partial<ElkWorkerRequest> | null
    if (!data || data.protocol !== PROTOCOL || typeof data.id !== 'number')
      return
    const id = data.id
    Promise.resolve()
      .then(() => elk.layout(data.graph as ElkJsonNode))
      .then(
        (graph) =>
          scope.postMessage({
            protocol: PROTOCOL,
            id,
            graph
          } satisfies ElkWorkerResponse),
        (error: unknown) =>
          scope.postMessage({
            protocol: PROTOCOL,
            id,
            error: error instanceof Error ? error.message : String(error)
          } satisfies ElkWorkerResponse)
      )
  }
  scope.addEventListener('message', onMessage)
  return () => scope.removeEventListener('message', onMessage)
}
