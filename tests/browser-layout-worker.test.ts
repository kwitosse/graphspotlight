import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  IncrementalLayout,
  LAYOUT_WORKER_PROTOCOL,
  createLayoutInputFromWorkerDto,
  createLayoutWorkerInput,
  freezeLayoutGeometrySnapshot,
  serveLayoutWorker,
  type BrowserWorkerLike,
  type IncrementalLayoutOptions,
  type LayoutResult,
  type LayoutWorkerHandler
} from '@graphspotlight/layouts'
import {
  BrowserWorkerLayoutTransport,
  createBrowserWorkerIncrementalLayout,
  createBrowserWorkerLayout
} from '@graphspotlight/layouts/browser'

type Listener = (event: MessageEvent<unknown>) => void

/**
 * In-process stand-in for a module Worker. Every message is structured-cloned
 * like a real postMessage, so functions in transferred data throw
 * DataCloneError. Delivery is asynchronous; termination stops delivery.
 */
class InProcessWorker implements BrowserWorkerLike {
  terminated = false
  readonly posted: unknown[] = []
  readonly terminate = vi.fn(() => {
    this.terminated = true
    this.stopServing()
  })
  private readonly mainListeners = new Set<Listener>()
  private readonly scopeListeners = new Set<Listener>()
  private readonly stopServing: () => void

  constructor(handler: LayoutWorkerHandler) {
    this.stopServing = serveLayoutWorker(
      {
        postMessage: (message) => {
          const copy = structuredClone(message)
          setTimeout(() => {
            if (this.terminated) return
            for (const listener of this.mainListeners)
              listener({ data: copy } as MessageEvent<unknown>)
          }, 0)
        },
        addEventListener: (_type, listener) => {
          this.scopeListeners.add(listener)
        },
        removeEventListener: (_type, listener) => {
          this.scopeListeners.delete(listener)
        }
      },
      handler
    )
  }

  postMessage(message: unknown): void {
    if (this.terminated) throw new Error('Worker is terminated.')
    const copy = structuredClone(message)
    this.posted.push(copy)
    setTimeout(() => {
      if (this.terminated) return
      for (const listener of this.scopeListeners)
        listener({ data: copy } as MessageEvent<unknown>)
    }, 0)
  }

  addEventListener(type: string, listener: unknown): void {
    if (type === 'message') this.mainListeners.add(listener as Listener)
  }

  removeEventListener(type: string, listener: unknown): void {
    if (type === 'message') this.mainListeners.delete(listener as Listener)
  }
}

/** Same body as the package-owned incremental-worker entry. */
const incrementalHandler: LayoutWorkerHandler = (input, control) => {
  const layout = new IncrementalLayout(
    (input.options ?? {}) as IncrementalLayoutOptions
  )
  return layout
    .run(createLayoutInputFromWorkerDto(input.snapshot), {
      ...(input.geometry === undefined ? {} : { geometry: input.geometry }),
      signal: control.signal
    })
    .finally(() => layout.dispose())
}

/** App-owned custom layout: arranges nodes in lanes compiled on the main thread. */
const laneHandler: LayoutWorkerHandler = (input) => {
  const gap = (input.options as { gap: number }).gap
  const lanes = new Map<string, number>()
  const positions = input.snapshot.nodes.map((node) => {
    const lane = String(node.fields?.lane)
    const row = lanes.get(lane) ?? 0
    lanes.set(lane, row + 1)
    const column = [...lanes.keys()].indexOf(lane)
    return {
      id: node.id,
      key: node.key,
      position: { x: column * gap, y: row * gap }
    }
  })
  return { positions, bounds: null }
}

interface ServiceData {
  readonly lane: string
  readonly format: (value: number) => string
}

const businessGraph = {
  nodes: [
    { id: 'api', data: { lane: 'edge', format: (v: number) => `${v}` } },
    { id: 'db', data: { lane: 'store', format: (v: number) => `${v}` } },
    { id: 'cache', data: { lane: 'store', format: (v: number) => `${v}` } }
  ],
  edges: [{ id: 'api-db', source: 'api', target: 'db' }]
}

const incrementalGraph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 }, data: { render: () => 'a' } },
    { id: 'b', position: { x: 120, y: 0 }, data: { render: () => 'b' } },
    { id: 'c', data: { render: () => 'c' } }
  ],
  edges: [
    { id: 'ac', source: 'a', target: 'c' },
    { id: 'bc', source: 'b', target: 'c' }
  ]
}

afterEach(() => {
  vi.useRealTimers()
})

describe('generic layout Worker protocol', () => {
  it('compiles only identities, finite coordinates, topology and scalar fields', () => {
    const snapshot = createGraphStore<ServiceData>(businessGraph).snapshot()
    // Positive control: the raw snapshot is not structured-cloneable.
    expect(() => structuredClone(snapshot)).toThrow()
    const input = createLayoutWorkerInput(snapshot, undefined, {
      nodeFields: (node) => ({ lane: node.data!.lane }),
      options: { gap: 50, nested: [1, { ok: true }] }
    })
    expect(() => structuredClone(input)).not.toThrow()
    expect(input.snapshot.nodes[0]).toEqual({
      id: 'api',
      key: snapshot.nodes[0].key,
      position: null,
      needsLayout: true,
      fields: { lane: 'edge' }
    })
    expect(input.snapshot.edges[0]).not.toHaveProperty('data')
    expect(input.snapshot.edges[0]).not.toHaveProperty('attributes')
    expect(input.options).toEqual({ gap: 50, nested: [1, { ok: true }] })
  })

  it('rejects non-scalar fields and non-plain options before posting', () => {
    const snapshot = createGraphStore<ServiceData>(businessGraph).snapshot()
    expect(() =>
      createLayoutWorkerInput(snapshot, undefined, {
        nodeFields: (node) =>
          ({ format: node.data!.format }) as unknown as Record<string, string>
      })
    ).toThrow(/finite number, string, boolean or null/)
    expect(() =>
      createLayoutWorkerInput(snapshot, undefined, {
        nodeFields: () => ({ weight: Number.NaN })
      })
    ).toThrow(/finite number/)
    expect(() =>
      createBrowserWorkerLayout({
        createWorker: () => new InProcessWorker(laneHandler),
        options: { callback: () => 1 } as never
      })
    ).toThrow(/plain data/)
    expect(() =>
      createBrowserWorkerLayout({
        createWorker: () => new InProcessWorker(laneHandler),
        options: { at: new Date() } as never
      })
    ).toThrow(/plain data/)
  })

  it('copies validated geometry into a detached plain Worker input', () => {
    const snapshot = createGraphStore({ nodes: [{ id: 'service' }] }).snapshot()
    const geometry = freezeLayoutGeometrySnapshot({
      units: 'world',
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 1,
        metricsRevision: 1
      },
      nodes: [
        {
          id: 'service',
          key: 'service',
          size: { width: 30, height: 22 },
          padding: { top: 2, right: 2, bottom: 2, left: 2 }
        }
      ],
      labels: []
    })
    const input = createLayoutWorkerInput(snapshot, { geometry })
    expect(input.geometry).toEqual(geometry)
    expect(input.geometry).not.toBe(geometry)
    expect(input.geometry!.nodes[0]!.size).not.toBe(geometry.nodes[0]!.size)
    expect(Object.isFrozen(input.geometry!.nodes[0]!.size)).toBe(false)
    expect(structuredClone(input)).toEqual(input)
    const externallyFrozen = Object.freeze({
      ...geometry,
      nodes: [{ ...geometry.nodes[0]!, size: { width: NaN, height: 22 } }]
    })
    expect(() =>
      createLayoutWorkerInput(snapshot, { geometry: externallyFrozen })
    ).toThrow(/finite/)
  })

  it('never serializes the AbortSignal or geometry extras', () => {
    const snapshot = createGraphStore(incrementalGraph).snapshot()
    const controller = new AbortController()
    const input = createLayoutWorkerInput(snapshot, {
      signal: controller.signal,
      output: { edgeRoutes: 'ignore' }
    })
    expect(input).not.toHaveProperty('signal')
    expect(input.output).toEqual({ edgeRoutes: 'ignore' })
  })
})

describe('app-owned custom layout Worker', () => {
  it('runs a custom layout with function-holding business data without DataCloneError', async () => {
    const workers: InProcessWorker[] = []
    const layout = createBrowserWorkerLayout<ServiceData>({
      name: 'lanes',
      options: { gap: 40 },
      nodeFields: (node) => ({ lane: node.data!.lane }),
      createWorker: () => {
        const worker = new InProcessWorker(laneHandler)
        workers.push(worker)
        return worker
      }
    })
    const engine = createGraphEngine<ServiceData>({
      graph: businessGraph,
      layout
    })
    try {
      const report = await engine.runLayout()
      expect(report?.appliedNodeCount).toBe(3)
      expect(engine.store.getNode('api')?.position).toEqual({ x: 0, y: 0 })
      expect(engine.store.getNode('db')?.position).toEqual({ x: 40, y: 0 })
      expect(engine.store.getNode('cache')?.position).toEqual({ x: 40, y: 40 })
      expect(workers).toHaveLength(1)
      expect(workers[0].terminate).toHaveBeenCalledOnce()
      const request = workers[0].posted[0] as Record<string, unknown>
      expect(request).toMatchObject({
        protocol: LAYOUT_WORKER_PROTOCOL,
        type: 'run',
        layoutName: 'lanes'
      })
      expect(JSON.stringify(request)).not.toContain('format')
      expect(layout.transport.workerCount).toBe(0)
    } finally {
      engine.destroy()
      layout.dispose()
    }
  })

  it('rejects results that move unknown, duplicated or protected nodes', async () => {
    const snapshot = createGraphStore(incrementalGraph).snapshot()
    const key = (id: string) => snapshot.nodes.find((n) => n.id === id)!.key
    const cases: [LayoutResult, RegExp][] = [
      [
        {
          positions: [{ id: 'zz', key: 'zz', position: { x: 0, y: 0 } }],
          bounds: null
        },
        /unknown node/
      ],
      [
        {
          positions: [
            { id: 'c', key: key('c'), position: { x: 0, y: 0 } },
            { id: 'c', key: key('c'), position: { x: 1, y: 0 } }
          ],
          bounds: null
        },
        /twice/
      ],
      [
        {
          positions: [{ id: 'a', key: key('a'), position: { x: 9, y: 9 } }],
          bounds: null
        },
        /protected node/
      ]
    ]
    for (const [result, error] of cases) {
      const layout = createBrowserWorkerLayout({
        protectedNodeKeys: [key('a')],
        createWorker: () => new InProcessWorker(() => result)
      })
      await expect(layout.run(snapshot)).rejects.toThrow(error)
      layout.dispose()
    }
  })

  describe.each(['per-run', 'shared'] as const)(
    '%s setup ownership',
    (ownership) => {
      it.each(['cancel', 'dispose', 'abort'] as const)(
        'retires a Worker when its factory requests %s',
        async (operation) => {
          const controller = new AbortController()
          const worker = new InProcessWorker(laneHandler)
          const layout = createBrowserWorkerLayout({
            ownership,
            createWorker: () => {
              if (operation === 'abort') controller.abort()
              else layout[operation]()
              return worker
            }
          })
          const snapshot = createGraphStore(businessGraph).snapshot()
          const pending = layout.run(snapshot, { signal: controller.signal })
          const rejected = expect(pending).rejects.toThrow(
            /cancel|disposed|aborted/
          )
          expect(worker.posted).toEqual([])
          await rejected
          expect(worker.terminate).toHaveBeenCalledOnce()
          expect(layout.transport.workerCount).toBe(0)
          layout.dispose()
          expect(worker.terminate).toHaveBeenCalledOnce()
        }
      )

      it.each(['throw', 'error'] as const)(
        'cleans up Workers after a listener registration %s',
        async (operation) => {
          const worker = new InProcessWorker(laneHandler)
          const add = worker.addEventListener.bind(worker)
          vi.spyOn(worker, 'addEventListener').mockImplementation(
            (type, listener) => {
              if (type !== 'error') {
                add(type, listener)
                return
              }
              if (operation === 'throw')
                throw new Error('listener setup failed')
              ;(listener as (event: ErrorEvent) => void)({
                message: 'listener setup failed'
              } as ErrorEvent)
            }
          )
          const layout = createBrowserWorkerLayout({
            ownership,
            createWorker: () => worker
          })
          const pending = layout.run(createGraphStore(businessGraph).snapshot())
          const rejected = expect(pending).rejects.toThrow(
            'listener setup failed'
          )
          expect(worker.posted).toEqual([])
          await rejected
          expect(worker.terminate).toHaveBeenCalledOnce()
          expect(layout.transport.workerCount).toBe(0)
        }
      )
    }
  )

  it('keeps the shared Worker installed by a reentrant successor', async () => {
    const snapshot = createGraphStore(businessGraph).snapshot()
    const retired = new InProcessWorker(laneHandler)
    const successor = new InProcessWorker(laneHandler)
    let current: Promise<LayoutResult> | undefined
    let factoryCalls = 0
    const layout = createBrowserWorkerLayout({
      ownership: 'shared',
      options: { gap: 10 },
      createWorker: () => {
        if (++factoryCalls > 1) return successor
        current = layout.run(snapshot)
        return retired
      }
    })

    const previous = layout.run(snapshot)
    const oldRejected = expect(previous).rejects.toThrow(/canceled|superseded/)
    expect(retired.posted).toEqual([])
    await oldRejected
    await expect(current).resolves.toMatchObject({
      positions: expect.any(Array)
    })
    expect(successor.posted).toHaveLength(1)
    expect(retired.terminate).toHaveBeenCalledOnce()
    expect(successor.terminate).not.toHaveBeenCalled()
    expect(layout.transport.workerCount).toBe(1)
    layout.dispose()
    expect(successor.terminate).toHaveBeenCalledOnce()
  })

  it('reuses a caller-supplied run ID after canceling its prior run', async () => {
    const createWorker = vi.fn(() => new InProcessWorker(laneHandler))
    const transport = new BrowserWorkerLayoutTransport({
      createWorker,
      options: { gap: 10 }
    })
    const request = {
      runId: 7,
      layoutName: 'probe',
      snapshot: createGraphStore(businessGraph).snapshot()
    }

    const previous = transport.run(request)
    const oldRejected = expect(previous).rejects.toThrow(/canceled/)
    const current = transport.run(request)
    await oldRejected
    await expect(current).resolves.toMatchObject({
      positions: expect.any(Array)
    })
    expect(createWorker).toHaveBeenCalledTimes(2)
    expect(
      createWorker.mock.results.map(({ value }) => value.terminated)
    ).toEqual([true, true])
    transport.dispose()
  })

  it('terminates a per-run Worker on timeout and ignores its late reply', async () => {
    const workers: InProcessWorker[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const layout = createBrowserWorkerLayout({
      timeoutMs: 20,
      createWorker: () => {
        const worker = new InProcessWorker(async (input) => {
          await gate
          return laneHandler({ ...input, options: { gap: 1 } }, null as never)
        })
        workers.push(worker)
        return worker
      }
    })
    const snapshot = createGraphStore(businessGraph).snapshot()
    await expect(layout.run(snapshot)).rejects.toThrow(/timed out/)
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    release()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(layout.transport.workerCount).toBe(0)
    layout.dispose()
  })

  it('reuses one shared Worker, sends cancel and lets the handler stop cooperatively', async () => {
    const workers: InProcessWorker[] = []
    const observedAbort: number[] = []
    const layout = createBrowserWorkerLayout({
      ownership: 'shared',
      options: { gap: 10 },
      createWorker: () => {
        const worker = new InProcessWorker(async (input, control) => {
          for (let chunk = 0; chunk < 50; chunk++) {
            if (control.signal.aborted) {
              observedAbort.push(control.runId)
              throw new Error('stopped')
            }
            await new Promise((resolve) => setTimeout(resolve, 1))
          }
          return laneHandler(input, control)
        })
        workers.push(worker)
        return worker
      }
    })
    const snapshot = createGraphStore(businessGraph).snapshot()
    const first = layout.run(snapshot)
    const firstFailed = expect(first).rejects.toThrow(/canceled/)
    await new Promise((resolve) => setTimeout(resolve, 5))
    layout.cancel()
    await firstFailed
    const second = await layout.run(snapshot)
    expect(second.positions).toHaveLength(3)
    expect(workers).toHaveLength(1)
    expect(workers[0].terminate).not.toHaveBeenCalled()
    expect(observedAbort).toEqual([1])
    expect(
      workers[0].posted.map((message) => (message as { type: string }).type)
    ).toEqual(['run', 'cancel', 'run'])
    expect(layout.transport.workerCount).toBe(1)
    layout.dispose()
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    expect(layout.transport.workerCount).toBe(0)
    await expect(layout.run(snapshot)).rejects.toThrow(/disposed/)
  })

  it('reports Worker errors and replaces a failed shared Worker', async () => {
    let calls = 0
    const workers: InProcessWorker[] = []
    const layout = createBrowserWorkerLayout({
      ownership: 'shared',
      createWorker: () => {
        const worker = new InProcessWorker((input) => {
          calls++
          if (calls === 1) throw new Error('author bug')
          return laneHandler({ ...input, options: { gap: 2 } }, null as never)
        })
        workers.push(worker)
        return worker
      }
    })
    const snapshot = createGraphStore(businessGraph).snapshot()
    await expect(layout.run(snapshot)).rejects.toThrow('author bug')
    await expect(layout.run(snapshot)).resolves.toMatchObject({
      positions: expect.any(Array)
    })
    expect(workers).toHaveLength(1)
    layout.dispose()
  })
})

describe('incremental layout Worker slice', () => {
  const create = (
    options: Parameters<typeof createBrowserWorkerIncrementalLayout>[0] = {}
  ) => {
    const workers: InProcessWorker[] = []
    const layout = createBrowserWorkerIncrementalLayout({
      iterations: 24,
      ...options,
      createWorker: () => {
        const worker = new InProcessWorker(incrementalHandler)
        workers.push(worker)
        return worker
      }
    })
    return { layout, workers }
  }

  it('matches the main-thread IncrementalLayout and keeps fixed nodes exact', async () => {
    const snapshot = createGraphStore(incrementalGraph).snapshot()
    const { layout, workers } = create()
    const viaWorker = await layout.run(snapshot)
    const local = await new IncrementalLayout({ iterations: 24 }).run(snapshot)
    expect(viaWorker.positions).toEqual(local.positions)
    expect(viaWorker.positions.map((p) => p.id)).toEqual(['c'])
    expect(workers[0].terminate).toHaveBeenCalledOnce()
    layout.dispose()
  })

  it('applies through the engine and preserves held and controlled coordinates', async () => {
    const { layout } = create({ controlledNodeKeys: ['b'] })
    const engine = createGraphEngine({ graph: incrementalGraph, layout })
    try {
      const report = await engine.runLayout()
      expect(report?.appliedNodeCount).toBe(1)
      expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      expect(engine.store.getNode('b')?.position).toEqual({ x: 120, y: 0 })
      const c = engine.store.getNode('c')?.position
      expect(Number.isFinite(c?.x)).toBe(true)
      expect(Number.isFinite(c?.y)).toBe(true)
    } finally {
      engine.destroy()
      layout.dispose()
    }
  })

  it.each(['cancel', 'source', 'view', 'supersession', 'destroy'] as const)(
    'drops the result and terminates the Worker on %s',
    async (change) => {
      const { layout, workers } = create({ iterations: 400 })
      const engine = createGraphEngine({ graph: incrementalGraph, layout })
      try {
        const job = engine.startLayout(layout)
        const failed = expect(job.finished).rejects.toThrow()
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (change === 'cancel') job.cancel()
        if (change === 'source')
          engine.store.updateNodePosition('a', { x: 7, y: 8 })
        if (change === 'view')
          engine.setViewFilters([
            { id: 'hide', kind: 'node-filter', predicate: (n) => n.id !== 'b' }
          ])
        if (change === 'supersession')
          await engine.startLayout({
            name: 'empty',
            run: () => ({ positions: [], bounds: null })
          }).finished
        if (change === 'destroy') engine.destroy()
        await failed
        expect(workers[0].terminate).toHaveBeenCalled()
        expect(layout.transport.workerCount).toBe(0)
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(engine.store.getNode('c')?.position).toBeNull()
        expect(engine.store.getNode('a')?.position).toEqual(
          change === 'source' ? { x: 7, y: 8 } : { x: 0, y: 0 }
        )
      } finally {
        engine.destroy()
        layout.dispose()
      }
    }
  )

  it('validates incremental options on the caller thread', () => {
    expect(() =>
      createBrowserWorkerIncrementalLayout({
        iterations: 0,
        createWorker: () => new InProcessWorker(incrementalHandler)
      })
    ).toThrow(/iterations/)
  })
})
