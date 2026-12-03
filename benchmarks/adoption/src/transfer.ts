export interface CapturedWorkerExchange {
  readonly request: unknown
  readonly response: unknown
}

export interface WorkerTransferTiming {
  /** Main-thread time spent inside postMessage (structured-clone serialize). */
  readonly requestPostMessageMs: number
  /** Post the captured request and await the Worker's small acknowledgement. */
  readonly requestReplayRoundTripMs: number
  /** Post a small command and await the stored, full response payload. */
  readonly resultReplayRoundTripMs: number
}

type EchoReply =
  | { readonly type: 'pong' | 'received' | 'stored' }
  | { readonly type: 'result'; readonly payload: unknown }

/**
 * Replays the exact captured request and result payloads through an echo
 * Worker. Each round trip starts and ends on the main thread's monotonic
 * clock. The warm-up and the response preload are outside both intervals.
 */
export async function measureWorkerTransfer(
  exchange: CapturedWorkerExchange
): Promise<WorkerTransferTiming> {
  const worker = new Worker(new URL('./echo-worker.ts', import.meta.url), {
    type: 'module',
    name: 'adoption-transfer-echo'
  })
  try {
    // Warm the Worker so module startup is not part of the transfer.
    await roundTrip(worker, { type: 'ping' })
    const replyPromise = nextReply(worker)
    const postStartedAt = performance.now()
    worker.postMessage({ type: 'request', payload: exchange.request })
    const requestPostMessageMs = performance.now() - postStartedAt
    const received = await replyPromise
    const requestReplayRoundTripMs = performance.now() - postStartedAt
    if (received.type !== 'received')
      throw new Error('Echo Worker did not acknowledge the request.')

    await roundTrip(worker, { type: 'store', payload: exchange.response })
    const resultPromise = nextReply(worker)
    const sendStartedAt = performance.now()
    worker.postMessage({ type: 'send' })
    const result = await resultPromise
    const resultReplayRoundTripMs = performance.now() - sendStartedAt
    if (result.type !== 'result')
      throw new Error('Echo Worker did not return the stored result.')

    return {
      requestPostMessageMs,
      requestReplayRoundTripMs,
      resultReplayRoundTripMs
    }
  } finally {
    worker.terminate()
  }
}

function nextReply(worker: Worker): Promise<EchoReply> {
  return new Promise((resolve, reject) => {
    worker.addEventListener(
      'message',
      (event: MessageEvent<EchoReply>) => {
        // Reading data forces deserialization before the timestamp.
        const data = event.data
        if (data.type === 'result') void data.payload
        resolve(data)
      },
      { once: true }
    )
    worker.addEventListener(
      'error',
      (event) => reject(new Error(event.message)),
      { once: true }
    )
  })
}

async function roundTrip(worker: Worker, message: unknown): Promise<void> {
  const reply = nextReply(worker)
  worker.postMessage(message)
  await reply
}
