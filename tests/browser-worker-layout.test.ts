import { describe, expect, it, vi } from 'vitest'

import { createGraphStore } from '@graphora/core'
import { createGraphEngine } from '@graphora/engine'
import {
  BrowserWorkerForceLayoutTransport,
  createBrowserWorkerForceLayout,
  type BrowserForceLayoutResponse,
  type BrowserWorkerLike
} from '@graphora/layouts'

class MockWorker implements BrowserWorkerLike {
  readonly postMessage = vi.fn()
  readonly terminate = vi.fn()
  private messageListener?: (event: MessageEvent<unknown>) => void
  private errorListener?: (event: ErrorEvent) => void

  addEventListener(
    type: 'message' | 'error' | 'messageerror',
    listener:
      ((event: MessageEvent<unknown>) => void) | ((event: ErrorEvent) => void)
  ): void {
    if (type === 'message') {
      this.messageListener = listener as (event: MessageEvent<unknown>) => void
    } else if (type === 'error') {
      this.errorListener = listener as (event: ErrorEvent) => void
    }
  }

  respond(data: BrowserForceLayoutResponse): void {
    this.messageListener?.({ data } as MessageEvent<unknown>)
  }

  respondMalformed(data: unknown): void {
    this.messageListener?.({ data } as MessageEvent<unknown>)
  }

  fail(message: string): void {
    this.errorListener?.({ message } as ErrorEvent)
  }
}

describe('browser Worker force layout', () => {
  it('posts the snapshot and terminates the Worker after a result', async () => {
    const worker = new MockWorker()
    const snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const layout = createBrowserWorkerForceLayout({
      iterations: 4,
      seed: 9,
      workerFactory: () => worker
    })
    const pending = layout.run(snapshot)
    const request = worker.postMessage.mock.calls[0]?.[0]

    expect(request).toMatchObject({
      runId: 1,
      layoutName: 'force-worker',
      options: { iterations: 4, seed: 9 },
      snapshot
    })
    worker.respond({
      type: 'result',
      runId: 1,
      result: {
        positions: [
          { id: 'a', key: snapshot.nodes[0].key, position: { x: 0, y: 0 } }
        ],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
      }
    })

    await expect(pending).resolves.toMatchObject({ positions: [{ id: 'a' }] })
    expect(worker.terminate).toHaveBeenCalledOnce()
  })

  it('structured-clones a filtered view snapshot for Worker transport', async () => {
    const worker = new MockWorker()
    worker.postMessage.mockImplementation((message) => structuredClone(message))
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      viewFilters: [
        {
          id: 'only-a',
          kind: 'node-filter',
          predicate: (node) => node.id === 'a'
        }
      ]
    })
    const snapshot = engine.viewSnapshot()
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker
    })
    const pending = layout.run(snapshot)
    const clonedRequest = structuredClone(worker.postMessage.mock.calls[0]?.[0])

    expect(clonedRequest.snapshot).toMatchObject({
      sourceVersion: snapshot.sourceVersion,
      view: snapshot.view,
      nodes: [{ id: 'a' }],
      edges: [],
      viewAdjacency: {
        outgoing: [{ nodeKey: 'a', edgeKeys: [] }]
      },
      provenance: {
        nodes: [{ visibleKey: 'a', sourceNodeKeys: ['a'] }]
      }
    })
    worker.respond({
      type: 'result',
      runId: 1,
      result: { positions: [], bounds: null }
    })
    await expect(pending).resolves.toEqual({ positions: [], bounds: null })
  })

  it('preserves geometry provenance and artifact schema across the Worker boundary', async () => {
    const worker = new MockWorker()
    const snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker
    })
    const context = {
      geometry: {
        units: 'world' as const,
        provenance: {
          graphVersion: snapshot.version,
          styleRevision: 'base-theme',
          metricsRevision: 4
        },
        nodes: [
          {
            id: 'a',
            key: snapshot.nodes[0].key,
            size: { width: 48, height: 48 },
            padding: { top: 4, right: 4, bottom: 4, left: 4 }
          }
        ],
        labels: []
      },
      output: {
        edgeRoutes: 'if-supported' as const,
        labelPlacements: 'if-supported' as const
      }
    }
    const pending = layout.run(snapshot, context)
    const request = worker.postMessage.mock.calls[0]?.[0]

    expect(structuredClone(request)).toEqual(request)
    expect(request).toMatchObject({ context })
    worker.respond({
      type: 'result',
      runId: 1,
      result: {
        positions: [
          { id: 'a', key: snapshot.nodes[0].key, position: { x: 0, y: 0 } }
        ],
        bounds: {
          minX: -28,
          minY: -28,
          maxX: 28,
          maxY: 28,
          width: 56,
          height: 56
        },
        provenance: context.geometry.provenance,
        edgeRoutes: { mode: 'replace', items: [] },
        labelPlacements: { mode: 'clear' }
      }
    })

    const result = await pending
    expect(result).toMatchObject({
      provenance: context.geometry.provenance,
      edgeRoutes: { mode: 'replace', items: [] },
      labelPlacements: { mode: 'clear' }
    })
    expect(Object.isFrozen(result.provenance)).toBe(true)
    expect(Object.isFrozen(result.edgeRoutes)).toBe(true)
    expect(
      Object.isFrozen(
        result.edgeRoutes?.mode === 'replace' && result.edgeRoutes.items
      )
    ).toBe(true)
  })

  it('terminates superseded Workers and rejects their pending run', async () => {
    const workers = [new MockWorker(), new MockWorker()]
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => workers.shift() as MockWorker
    })
    const snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const firstWorker = workers[0]
    const secondWorker = workers[1]
    const first = layout.run(snapshot)
    const second = layout.run(snapshot)

    await expect(first).rejects.toThrow(
      'Browser Worker layout run was canceled.'
    )
    expect(firstWorker.terminate).toHaveBeenCalledOnce()

    secondWorker.fail('worker exploded')
    await expect(second).rejects.toThrow('worker exploded')
    expect(secondWorker.terminate).toHaveBeenCalledOnce()
  })

  it('terminates active work on transport disposal', async () => {
    const worker = new MockWorker()
    const transport = new BrowserWorkerForceLayoutTransport({
      workerFactory: () => worker
    })
    const snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const pending = transport.run({
      runId: 7,
      layoutName: 'force-worker',
      snapshot
    })

    transport.dispose()

    await expect(pending).rejects.toThrow(
      'Browser Worker layout run was canceled.'
    )
    expect(worker.terminate).toHaveBeenCalledOnce()
    await expect(
      transport.run({ runId: 8, layoutName: 'force-worker', snapshot })
    ).rejects.toThrow('Browser Worker layout is disposed.')
  })

  it('terminates the Worker when postMessage cannot clone a request', async () => {
    const worker = new MockWorker()
    worker.postMessage.mockImplementation(() => {
      throw new DOMException('cannot clone', 'DataCloneError')
    })
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker
    })

    await expect(
      layout.run(
        createGraphStore({ nodes: [{ id: 'a', data: () => 1 }] }).snapshot()
      )
    ).rejects.toThrow('cannot clone')
    expect(worker.terminate).toHaveBeenCalledOnce()
  })

  it('rejects malformed responses and terminates the Worker', async () => {
    const worker = new MockWorker()
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker
    })
    const pending = layout.run(
      createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    )

    worker.respondMalformed(null)

    await expect(pending).rejects.toThrow(
      'Browser Worker layout returned an invalid response.'
    )
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
})
