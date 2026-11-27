/// <reference lib="webworker" />

const scope = self as unknown as DedicatedWorkerGlobalScope
let stored: unknown

scope.addEventListener('message', (event: MessageEvent) => {
  const data = event.data as { type: string; payload?: unknown }
  if (data.type === 'ping') {
    scope.postMessage({ type: 'pong' })
  } else if (data.type === 'request') {
    void data.payload
    scope.postMessage({
      type: 'received',
      receivedAt: performance.timeOrigin + performance.now()
    })
  } else if (data.type === 'store') {
    stored = data.payload
    scope.postMessage({ type: 'stored' })
  } else if (data.type === 'send') {
    scope.postMessage({
      type: 'result',
      sentAt: performance.timeOrigin + performance.now(),
      payload: stored
    })
  }
})
