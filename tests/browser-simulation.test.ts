import { describe, expect, it, vi } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createForceSimulation,
  type BrowserWorkerLike,
  type ForceSimulationWorkerRequest,
  type ForceSimulationWorkerResponse,
  type SimulationSession
} from '@graphspotlight/layouts'
import { createBrowserWorkerForceSimulation } from '@graphspotlight/layouts/browser'

class WorkerMock implements BrowserWorkerLike {
  readonly postMessage = vi.fn((message: ForceSimulationWorkerRequest) => {
    structuredClone(message)
  })
  readonly terminate = vi.fn()
  readonly removeEventListener = vi.fn()
  private listener?: (event: MessageEvent<unknown>) => void
  private error?: (event: ErrorEvent) => void
  addEventListener(
    type: 'message' | 'error' | 'messageerror',
    callback:
      ((event: MessageEvent<unknown>) => void) | ((event: ErrorEvent) => void)
  ): void {
    if (type === 'message')
      this.listener = callback as (event: MessageEvent<unknown>) => void
    if (type === 'error') this.error = callback as (event: ErrorEvent) => void
  }
  respond(message: ForceSimulationWorkerResponse): void {
    this.listener?.({ data: message } as MessageEvent)
  }
  fail(): void {
    this.error?.({ message: 'worker failure' } as ErrorEvent)
  }
}
const snapshot = () =>
  createGraphStore({
    nodes: [
      { id: 'a', position: { x: 0, y: 0 }, data: { nonCloneable: () => 1 } },
      { id: 'b', position: { x: 100, y: 0 } }
    ],
    edges: [{ id: 'e', source: 'a', target: 'b' }]
  }).snapshot()

describe('persistent simulation Worker transport', () => {
  it('strips app data, keeps one Worker across steps, guards sequence and disposes pending work once', async () => {
    const worker = new WorkerMock(),
      input = snapshot(),
      abort = new AbortController()
    const source = createBrowserWorkerForceSimulation({
        workerFactory: () => worker
      }),
      pending = source.createSession(input, {
        fixedNodes: [],
        signal: abort.signal
      })
    const init = worker.postMessage.mock.calls[0][0]
    expect(init).toMatchObject({
      type: 'init',
      sequence: 0,
      snapshot: { nodes: [{ id: 'a', data: undefined }, { id: 'b' }] }
    })
    const kernel = createForceSimulation().createSession(input, {
      fixedNodes: []
    }) as SimulationSession
    worker.respond({ type: 'frame', sequence: 0, frame: kernel.initialFrame })
    const session = await pending
    const request = { sequence: 1, ticks: 2, pins: [], positionUpdates: [] }
    const step = session.step(request)
    expect(worker.terminate).not.toHaveBeenCalled()
    worker.respond({
      type: 'frame',
      sequence: 1,
      frame: kernel.step(request) as typeof kernel.initialFrame
    })
    expect(await step).toMatchObject({ sequence: 1, tick: 2 })
    const stale = session.step({ ...request, sequence: 2 })
    worker.respond({ type: 'frame', sequence: 1, frame: kernel.initialFrame })
    await expect(stale).rejects.toThrow(/sequence/)
    session.dispose()
    abort.abort()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    kernel.dispose()
  })
  it('aborts initialization immediately and never leaves a pending promise', async () => {
    const worker = new WorkerMock(),
      abort = new AbortController()
    const pending = createBrowserWorkerForceSimulation({
      workerFactory: () => worker
    }).createSession(snapshot(), { fixedNodes: [], signal: abort.signal })
    abort.abort()
    await expect(pending).rejects.toThrow(/disposed/)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
  it.each(['timeout', 'error', 'post'] as const)(
    'cleans initialization after %s',
    async (kind) => {
      vi.useFakeTimers()
      try {
        const worker = new WorkerMock()
        if (kind === 'post')
          worker.postMessage.mockImplementation(() => {
            throw new Error('post failure')
          })
        const pending = createBrowserWorkerForceSimulation({
          workerFactory: () => worker,
          timeoutMs: 10
        }).createSession(snapshot(), { fixedNodes: [] })
        const assertion = expect(pending).rejects.toThrow()
        if (kind === 'timeout') await vi.advanceTimersByTimeAsync(11)
        if (kind === 'error') worker.fail()
        await assertion
        expect(worker.terminate).toHaveBeenCalledTimes(1)
        expect(vi.getTimerCount()).toBe(0)
      } finally {
        vi.useRealTimers()
      }
    }
  )
})
