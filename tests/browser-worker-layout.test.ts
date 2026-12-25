import { describe, expect, it, vi } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  applyMeasuredNoOverlap,
  createForceLayout,
  type BrowserForceLayoutResponse,
  type BrowserWorkerLike,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'
import {
  BrowserWorkerForceLayoutTransport,
  createBrowserWorkerForceLayout
} from '@graphspotlight/layouts/browser'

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

function measuredCards() {
  const snapshot = createGraphStore({
    nodes: Array.from({ length: 40 }, (_, index) => ({ id: `n${index}` })),
    edges: Array.from({ length: 39 }, (_, index) => ({
      source: `n${index >> 2}`,
      target: `n${index + 1}`
    }))
  }).snapshot()
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 2
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: { width: 160, height: 40 },
      padding: { top: 8, right: 8, bottom: 8, left: 8 }
    })),
    labels: []
  }
  return { snapshot, geometry }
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

  it.each(['cancel', 'dispose', 'abort'] as const)(
    'retires the Force Worker when its factory requests %s without accessors',
    async (operation) => {
      const worker = new MockWorker()
      const controller = new AbortController()
      const layout = createBrowserWorkerForceLayout({
        workerFactory: () => {
          if (operation === 'abort') controller.abort()
          else layout[operation]()
          return worker
        }
      })

      const snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
      const pending = layout.run(snapshot, { signal: controller.signal })
      const rejected = expect(pending).rejects.toThrow(
        /superseded|cancel|disposed|aborted/
      )
      expect(worker.postMessage).not.toHaveBeenCalled()
      await rejected
      expect(worker.terminate).toHaveBeenCalledOnce()
      layout.dispose()
      expect(worker.terminate).toHaveBeenCalledOnce()
    }
  )

  it('posts only force solver inputs to the built-in Worker', async () => {
    const worker = new MockWorker()
    vi.stubGlobal('Worker', function () {
      return worker
    })
    try {
      worker.postMessage.mockImplementation((message) =>
        structuredClone(message)
      )
      const snapshot = createGraphStore({
        nodes: [
          { id: 'a', data: { getWeight: () => 1 }, position: { x: 3, y: 4 } },
          { id: 'b' }
        ],
        edges: [{ source: 'a', target: 'b', label: 'Unused by force' }]
      }).snapshot()
      const layout = createBrowserWorkerForceLayout()
      const pending = layout.run(snapshot)
      expect(worker.postMessage).toHaveBeenCalledWith({
        runId: 1,
        options: expect.any(Object),
        snapshot: {
          nodes: [
            { id: 'a', key: snapshot.nodes[0].key, position: { x: 3, y: 4 } },
            { id: 'b', key: snapshot.nodes[1].key, position: null }
          ],
          edges: [
            {
              sourceKey: snapshot.nodes[0].key,
              targetKey: snapshot.nodes[1].key
            }
          ]
        }
      })
      worker.respond({
        type: 'result',
        runId: 1,
        result: { positions: [], bounds: null }
      })
      await pending
      expect(worker.terminate).toHaveBeenCalledOnce()
      layout.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sends measured nodes to the built-in Worker and returns its result', async () => {
    const { snapshot, geometry } = measuredCards()
    let handle: (event: { data: unknown }) => void = () => {}
    let reply: (event: { data: unknown }) => void = () => {}
    vi.stubGlobal('self', {
      addEventListener: (_type: string, listener: typeof handle) => {
        handle = listener
      },
      postMessage: (data: unknown) => reply({ data: structuredClone(data) })
    })
    vi.stubGlobal('Worker', function () {
      return {
        terminate() {},
        addEventListener(type: string, listener: typeof reply) {
          if (type === 'message') reply = listener
        },
        postMessage: (data: unknown) => handle({ data: structuredClone(data) })
      }
    })
    try {
      await import('../packages/layouts/src/force-worker.js')
      const layout = createBrowserWorkerForceLayout()
      const result = await layout.run(snapshot, { geometry })
      expect(result).toEqual(createForceLayout().run(snapshot, { geometry }))
      expect(result.provenance).toEqual(geometry.provenance)
      expect(await layout.run(snapshot)).toEqual(
        createForceLayout().run(snapshot)
      )
      layout.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('separates the nodes of a custom Worker that ignores measurements', async () => {
    const { snapshot, geometry } = measuredCards()
    const worker = new MockWorker()
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker
    })
    const pending = layout.run(snapshot, { geometry })
    worker.respond({
      type: 'result',
      runId: 1,
      result: createForceLayout().run(snapshot)
    })
    const result = await pending
    expect(result.provenance).toEqual(geometry.provenance)
    expect(
      applyMeasuredNoOverlap(snapshot, result, geometry, { maxIterations: 0 })
        .diagnostics.status
    ).toBe('separated')
    layout.dispose()
  })

  it.each(['source', 'view', 'supersession', 'destroy'] as const)(
    'terminates the owned Worker on engine %s and ignores its late response',
    async (change) => {
      const worker = new MockWorker()
      const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
      const layout = createBrowserWorkerForceLayout({
        workerFactory: () => worker
      })
      try {
        const job = engine.startLayout(layout)
        const failed = expect(job.finished).rejects.toThrow()
        expect(worker.postMessage).toHaveBeenCalledOnce()
        expect(worker.postMessage.mock.calls[0][0].context).not.toHaveProperty(
          'signal'
        )
        if (change === 'source') engine.store.addNode({ id: 'b' })
        if (change === 'view')
          engine.setViewFilters([
            { id: 'hide', kind: 'node-filter', predicate: () => false }
          ])
        if (change === 'supersession')
          await engine.startLayout({
            name: 'empty',
            run: () => ({ positions: [], bounds: null })
          }).finished
        if (change === 'destroy') engine.destroy()
        expect(worker.terminate).toHaveBeenCalledOnce()
        worker.respond({
          type: 'result',
          runId: 1,
          result: {
            positions: [{ id: 'a', key: 'a', position: { x: 99, y: 99 } }],
            bounds: null
          }
        })
        await failed
        expect(engine.store.getNode('a')?.position).toBeNull()
      } finally {
        engine.destroy()
        layout.dispose()
      }
      expect(worker.terminate).toHaveBeenCalledOnce()
    }
  )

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
