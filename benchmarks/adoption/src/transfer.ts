export interface CapturedWorkerExchange {
  readonly request: unknown
  readonly response: unknown
}

export interface WorkerTransferTiming {
  /** Main-thread time spent inside postMessage (structured-clone serialize). */
  readonly requestPostMessageMs: number
  /** Before postMessage on main until the echo Worker has read event.data. */
  readonly requestTransferMs: number
  /** Echo Worker postMessage until main has read event.data. */
  readonly resultTransferMs: number
}

type EchoReply =
  | { readonly type: 'received'; readonly receivedAt: number }
  | { readonly type: 'stored' }
  | {
      readonly type: 'result'
      readonly sentAt: number
      readonly payload: unknown
    }

/**
 * Replays the exact captured request and result payloads through an echo
 * Worker. Both sides use performance.timeOrigin + performance.now(), so the
 * cross-thread intervals share one clock.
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
    const beforePost = now()
    const replyPromise = nextReply(worker)
    const postStartedAt = performance.now()
    worker.postMessage({ type: 'request', payload: exchange.request })
    const requestPostMessageMs = performance.now() - postStartedAt
    const received = await replyPromise
    if (received.type !== 'received')
      throw new Error('Echo Worker did not acknowledge the request.')

    await roundTrip(worker, { type: 'store', payload: exchange.response })
    const resultPromise = nextReply(worker)
    worker.postMessage({ type: 'send' })
    const result = await resultPromise
    const resultReadAt = now()
    if (result.type !== 'result')
      throw new Error('Echo Worker did not return the stored result.')

    return {
      requestPostMessageMs,
      requestTransferMs: received.receivedAt - beforePost,
      resultTransferMs: resultReadAt - result.sentAt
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
        if (data.type === 'result') void (data.payload as object | undefined)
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

function now(): number {
  return performance.timeOrigin + performance.now()
}
