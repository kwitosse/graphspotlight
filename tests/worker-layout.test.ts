import { describe, expect, it, vi } from 'vitest'

import { createGraphStore } from '@graphspotlight/core'
import {
  createWorkerLayout,
  type LayoutResult,
  type WorkerLayoutTransport
} from '@graphspotlight/layouts'

function deferred<T>(): {
  readonly promise: Promise<T>
  resolve(value: T): void
} {
  let resolvePromise: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve
  })

  return {
    promise,
    resolve: resolvePromise
  }
}

function singleNodeResult(id = 'a', key = 'node:a'): LayoutResult {
  return {
    positions: [{ id, key, position: { x: 10, y: 20 } }],
    bounds: { minX: 10, minY: 20, maxX: 10, maxY: 20, width: 0, height: 0 }
  }
}

describe('worker layout adapter', () => {
  it('delegates snapshot layout work through the transport boundary', async () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const result = singleNodeResult(
      store.snapshot().nodes[0].id,
      store.snapshot().nodes[0].key
    )
    const transport: WorkerLayoutTransport = {
      run: vi.fn(async () => result)
    }
    const layout = createWorkerLayout({
      name: 'mock-worker',
      transport
    })

    await expect(layout.run(store.snapshot())).resolves.toBe(result)
    expect(transport.run).toHaveBeenCalledWith({
      runId: 1,
      layoutName: 'mock-worker',
      snapshot: store.snapshot()
    })
  })

  it('preserves structured-clone-safe geometry context in requests', async () => {
    const snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot()
    const context = {
      geometry: {
        units: 'world' as const,
        provenance: {
          graphVersion: snapshot.version,
          styleRevision: 'theme-1',
          metricsRevision: 2
        },
        nodes: [
          {
            id: 'a',
            key: snapshot.nodes[0].key,
            size: { width: 80, height: 40 },
            padding: { top: 2, right: 3, bottom: 4, left: 5 }
          }
        ],
        labels: []
      },
      output: { edgeRoutes: 'if-supported' as const }
    }
    const transport: WorkerLayoutTransport = {
      run: vi.fn(async () => singleNodeResult('a', snapshot.nodes[0].key))
    }
    const layout = createWorkerLayout({ transport })

    await layout.run(snapshot, context)
    const request = vi.mocked(transport.run).mock.calls[0][0]

    expect(structuredClone(request)).toEqual(request)
    expect(request.context).toEqual(context)
  })

  it('cancels the previous run and rejects late superseded results', async () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const first = deferred<LayoutResult>()
    const second = deferred<LayoutResult>()
    const transport: WorkerLayoutTransport = {
      run: vi
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise),
      cancel: vi.fn()
    }
    const layout = createWorkerLayout({ transport })

    const firstRun = layout.run(store.snapshot())
    const secondRun = layout.run(store.snapshot())

    expect(transport.cancel).toHaveBeenCalledWith(1)
    second.resolve(singleNodeResult())
    await expect(secondRun).resolves.toEqual(singleNodeResult())

    first.resolve(singleNodeResult())
    await expect(firstRun).rejects.toThrow('Worker layout run was superseded.')
    expect(transport.run).toHaveBeenCalledTimes(2)
  })

  it('times out active worker layout runs and cancels the transport', async () => {
    vi.useFakeTimers()

    try {
      const transport: WorkerLayoutTransport = {
        run: vi.fn(() => new Promise<LayoutResult>(() => {})),
        cancel: vi.fn()
      }
      const layout = createWorkerLayout({
        transport,
        timeoutMs: 25
      })

      const run = layout.run(createGraphStore({ nodes: [] }).snapshot())
      const expectation = expect(run).rejects.toThrow(
        'Worker layout run timed out after 25ms.'
      )

      await vi.advanceTimersByTimeAsync(25)
      await expectation
      expect(transport.cancel).toHaveBeenCalledWith(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('disposes transport resources after canceling active work', () => {
    const transport: WorkerLayoutTransport = {
      run: vi.fn(() => new Promise<LayoutResult>(() => {})),
      cancel: vi.fn(),
      dispose: vi.fn()
    }
    const layout = createWorkerLayout({ transport })

    void layout.run(createGraphStore({ nodes: [] }).snapshot())
    layout.dispose()

    expect(transport.cancel).toHaveBeenCalledWith(1)
    expect(transport.dispose).toHaveBeenCalledTimes(1)
  })

  it('validates worker layout options', () => {
    expect(() =>
      createWorkerLayout({
        name: '',
        transport: { run: vi.fn() }
      })
    ).toThrow('Worker layout name must not be empty.')
    expect(() =>
      createWorkerLayout({
        transport: null as never
      })
    ).toThrow('Worker layout transport must provide a run method.')
    expect(() =>
      createWorkerLayout({
        transport: { run: vi.fn() },
        timeoutMs: 0
      })
    ).toThrow('Worker layout timeout must be a positive number.')
  })
})
