import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngineLifecycleEvent
} from '@graphspotlight/engine'
import {
  createForceLayout,
  createForceSimulation,
  ForceAccessorError,
  type ForceAccessors,
  type SimulationSession,
  type SimulationFrame,
  type SimulationWorkerLike,
  type GraphLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import {
  createBrowserWorkerForceLayout,
  createBrowserWorkerForceSimulation,
  BrowserWorkerForceLayoutTransport
} from '@graphspotlight/layouts/browser'
import {
  compileForceProfile,
  normalizeForceAccessors,
  type CompiledForceProfile
} from '../packages/layouts/src/force-accessors.js'
import { runWithCompiledForces } from '../packages/layouts/src/force.js'
import type { BrowserForceLayoutWireRequest } from '../packages/layouts/src/browser-worker.js'
import type { ForceSimulationWorkerWireRequest } from '../packages/layouts/src/browser-simulation.js'
import { createForceSimulationWithProfile } from '../packages/layouts/src/force-simulation.js'
import {
  createServiceForceGraph,
  SERVICE_FORCE_DEFAULT_GOLDEN
} from '../examples/shared/force-accessor-fixture.js'

// Replayed from the original pre-accessor solver at 118927ac on Linux ARM64
// with Node 22 and d3-force 3.0.0. Keep exact comparisons on both platforms.
// Verified on the unmodified legacy SDK with Node 22 on macOS ARM64.
const SERVICE_FORCE_MAC_ARM64_GOLDEN = [
  { id: 'gateway', x: -25.192714048799704, y: -2.1972856240752754 },
  { id: 'auth', x: 12.432892891853324, y: -74.72316326101652 },
  { id: 'billing', x: 22.186714107570534, y: -21.84527230858505 },
  { id: 'search', x: 46.25470471373564, y: 24.63001476153676 },
  { id: 'orders', x: 33.68724687980496, y: 62.2271811047044 },
  { id: 'inventory', x: -39.35353524141771, y: 53.96306199181031 },
  { id: 'email', x: -64.88237594376338, y: -24.330945094856236 }
]

const SERVICE_FORCE_LINUX_ARM64_GOLDEN = [
  { id: 'gateway', x: -25.192714048799704, y: -2.1972856240752754 },
  { id: 'auth', x: 12.432892891853324, y: -74.72316326101652 },
  { id: 'billing', x: 22.186714107570534, y: -21.84527230858505 },
  { id: 'search', x: 46.25470471373564, y: 24.63001476153676 },
  { id: 'orders', x: 33.68724687980496, y: 62.2271811047044 },
  { id: 'inventory', x: -39.35353524141771, y: 53.96306199181031 },
  { id: 'email', x: -64.88237594376338, y: -24.330945094856236 }
]

const allocations = vi.hoisted(() => ({ solvers: 0 }))
vi.mock(
  '../packages/layouts/node_modules/d3-force/dist/d3-force.mjs',
  async (importOriginal) => {
    const actual = await importOriginal<typeof import('d3-force')>()
    return {
      ...actual,
      forceSimulation: (...args: Parameters<typeof actual.forceSimulation>) => {
        allocations.solvers++
        return actual.forceSimulation(...args)
      }
    }
  }
)
beforeEach(() => {
  allocations.solvers = 0
})
afterEach(() => vi.unstubAllGlobals())
const flush = async () => {
  for (let count = 0; count < 8; count++) await Promise.resolve()
}
function fixture() {
  return createGraphStore({
    nodes: [
      { id: 0, position: { x: -100, y: 0 } },
      { id: '', position: { x: 0, y: 80 } },
      { id: 'hub', position: { x: 100, y: 0 } },
      { id: 'isolated', position: { x: 300, y: 0 } }
    ],
    edges: [
      { id: 'a', source: '0', target: '', directed: true },
      { id: 'b', source: 0, target: '', directed: true },
      { id: 'self', source: 0, target: 0, directed: true },
      { id: 'u', source: '', target: 'hub', directed: false },
      { id: 'uself', source: 'hub', target: 'hub', directed: false }
    ]
  }).snapshot()
}
const simple = () =>
  createGraphStore({
    nodes: [
      { id: 'a', position: { x: -80, y: 0 } },
      { id: 'b', position: { x: 80, y: 0 } }
    ],
    edges: [{ id: 'e', source: 'a', target: 'b' }]
  }).snapshot()
class WorkerMock implements SimulationWorkerLike {
  readonly postMessage = vi.fn((message: unknown) => {
    structuredClone(message)
  })
  readonly terminate = vi.fn()
  private readonly listeners = new Map<string, Set<EventListener>>()
  addEventListener(
    type: 'message' | 'error' | 'messageerror',
    callback:
      ((event: MessageEvent<unknown>) => void) | ((event: ErrorEvent) => void)
  ): void {
    const list = this.listeners.get(type) ?? new Set<EventListener>()
    list.add(callback as EventListener)
    this.listeners.set(type, list)
  }
  removeEventListener(
    type: 'message' | 'error' | 'messageerror',
    callback: EventListener
  ): void {
    this.listeners.get(type)?.delete(callback)
  }
  respond(data: unknown): void {
    for (const callback of [...(this.listeners.get('message') ?? [])])
      callback({ data } as MessageEvent)
  }
  listenerCount(): number {
    return [...this.listeners.values()].reduce(
      (count, list) => count + list.size,
      0
    )
  }
}
function respond(worker: WorkerMock): LayoutResult {
  const message = worker.postMessage.mock
    .calls[0][0] as BrowserForceLayoutWireRequest
  const result = message.forceProfile
    ? runWithCompiledForces(
        message.snapshot,
        message.options,
        message.forceProfile
      )
    : createForceLayout(message.options).run(message.snapshot)
  worker.respond({ type: 'result', runId: message.runId, result })
  return result
}
function respondSimulation(worker: WorkerMock): SimulationSession {
  const message = worker.postMessage.mock
    .calls[0][0] as ForceSimulationWorkerWireRequest
  if (message.type !== 'init' || !message.forceProfile)
    throw new Error('Expected a profiled init message.')
  const kernel = createForceSimulationWithProfile(
    message.options,
    message.forceProfile
  ).createSession(message.snapshot, message.context) as SimulationSession
  worker.respond({ type: 'frame', sequence: 0, frame: kernel.initialFrame })
  return kernel
}

describe('structural force accessor compilation', () => {
  it('has a live positive-control probe for actual numerical solver allocation', () => {
    createForceLayout().run(simple())
    expect(allocations.solvers).toBe(1)
  })
  it('preserves the pre-accessor default golden coordinates exactly', () => {
    const result = createForceLayout().run(
      createGraphStore(createServiceForceGraph()).snapshot()
    )
    expect(
      result.positions.map((node) => ({
        id: node.id,
        x: node.position.x,
        y: node.position.y
      }))
    ).toEqual(
      process.platform === 'linux' && process.arch === 'arm64'
        ? SERVICE_FORCE_LINUX_ARM64_GOLDEN
        : process.platform === 'darwin' && process.arch === 'arm64'
          ? SERVICE_FORCE_MAC_ARM64_GOLDEN
          : SERVICE_FORCE_DEFAULT_GOLDEN
    )
  })
  it('visits each entry once in fixed order with precise directed/multigraph contexts and Core aliases', () => {
    const snapshot = fixture(),
      calls: string[] = [],
      topology: unknown[] = []
    const layout = createForceLayout({
      iterations: 0,
      accessors: {
        nodeCharge(node, context) {
          calls.push(`charge:${node.key}`)
          topology.push([node.id, context])
          expect(Object.isFrozen(context)).toBe(true)
          return -20
        },
        nodeCollisionRadius(node) {
          calls.push(`radius:${node.key}`)
          return 0
        },
        nodeCenterStrength(node) {
          calls.push(`center:${node.key}`)
          return 0
        },
        linkDistance(edge, context) {
          calls.push(`distance:${edge.key}`)
          expect(context.source).toBe(
            snapshot.nodes.find((node) => node.key === edge.sourceKey)
          )
          expect(Object.isFrozen(context)).toBe(true)
          return 80
        },
        linkStrength(edge) {
          calls.push(`strength:${edge.key}`)
          return 0
        }
      }
    })
    expect(layout.run(snapshot).positions.map((node) => node.id)).toEqual([
      0,
      '',
      'hub',
      'isolated'
    ])
    expect(calls).toEqual([
      ...snapshot.nodes.flatMap((node) => [
        `charge:${node.key}`,
        `radius:${node.key}`,
        `center:${node.key}`
      ]),
      ...snapshot.edges.flatMap((edge) => [
        `distance:${edge.key}`,
        `strength:${edge.key}`
      ])
    ])
    expect(topology).toEqual([
      [0, { degree: 4, inDegree: 1, outDegree: 3, undirectedDegree: 0 }],
      ['', { degree: 3, inDegree: 2, outDegree: 0, undirectedDegree: 1 }],
      ['hub', { degree: 3, inDegree: 0, outDegree: 0, undirectedDegree: 3 }],
      [
        'isolated',
        { degree: 0, inDegree: 0, outDegree: 0, undirectedDegree: 0 }
      ]
    ])
  })
  it('copies callback configuration defensively without changing the scalar options surface', () => {
    const callback = vi.fn(() => 0),
      accessors: ForceAccessors = { nodeCharge: callback, maxNodes: 10 }
    const layout = createForceLayout({
      accessors,
      centerStrength: 0,
      iterations: 0
    })
    Object.assign(accessors, { nodeCharge: () => Infinity, maxNodes: 0 })
    expect(layout.run(simple()).positions).toHaveLength(2)
    expect(callback).toHaveBeenCalledTimes(2)
    expect('accessors' in layout.options).toBe(false)
    expect(layout.capabilities?.abortSignal).toBe(true)
    expect(createForceLayout().capabilities).toEqual({
      nodeGeometry: 'optional',
      measuresNodes: 'sized'
    })
  })
  it('integrates a single accessor node normally, including centerStrength zero, while preserving legacy centering', () => {
    const snapshot = createGraphStore({
        nodes: [{ id: 0, position: { x: 90, y: 20 } }]
      }).snapshot(),
      callback = vi.fn(() => 0)
    const result = createForceLayout({
      centerStrength: 0,
      accessors: { nodeCenterStrength: callback },
      iterations: 10
    }).run(snapshot)
    expect(result.positions[0].position).toEqual({ x: 90, y: 20 })
    expect(callback).toHaveBeenCalledTimes(1)
    expect(
      createForceLayout({ centerStrength: 0 }).run(snapshot).positions[0]
        .position
    ).toEqual({ x: 0, y: 0 })
    const moved = createForceLayout({
      iterations: 1,
      accessors: { nodeCenterStrength: () => 0.1 }
    }).run(snapshot)
    expect(moved.positions[0].position.x).toBeLessThan(90)
    expect(moved.positions[0].position.x).toBeGreaterThan(0)
  })
  it('validates empty graphs without evaluating callbacks or allocating solvers', () => {
    const callback = vi.fn(() => 0)
    expect(
      createForceLayout({ accessors: { nodeCharge: callback } }).run(
        createGraphStore().snapshot()
      )
    ).toEqual({ positions: [], bounds: null })
    expect(callback).not.toHaveBeenCalled()
    expect(allocations.solvers).toBe(0)
  })
  it.each([NaN, Infinity, -Infinity, 1e9 + 1, Promise.resolve(0)])(
    'rejects invalid charge values before numerical allocation: %s',
    (value) => {
      const layout = createForceLayout({
        accessors: { nodeCharge: () => value as number }
      })
      try {
        layout.run(simple())
        throw new Error('Expected accessor error')
      } catch (error) {
        expect(error).toBeInstanceOf(ForceAccessorError)
        expect(error).toMatchObject({ accessor: 'nodeCharge', itemKey: 'a' })
      }
      expect(allocations.solvers).toBe(0)
    }
  )
  it.each([
    'nodeCollisionRadius',
    'nodeCenterStrength',
    'linkDistance',
    'linkStrength'
  ] as const)('rejects negative %s before allocation', (field) => {
    expect(() =>
      createForceLayout({ accessors: { [field]: () => -1 } }).run(simple())
    ).toThrow(ForceAccessorError)
    expect(allocations.solvers).toBe(0)
  })
  it('rejects budgets, malformed Core IDs, unknown endpoints and unbounded starts before callbacks', () => {
    const callback = vi.fn(() => -10),
      snapshot = simple()
    expect(() =>
      createForceLayout({
        accessors: { maxNodes: 1, nodeCharge: callback }
      }).run(snapshot)
    ).toThrow(/budget/)
    expect(() => createForceLayout({ accessors: { maxNodes: 20001 } })).toThrow(
      /budget/
    )
    expect(() =>
      createForceLayout({ iterations: 10001, accessors: {} })
    ).toThrow(/iterations/)
    for (const bad of [
      {
        ...snapshot,
        nodes: [{ ...snapshot.nodes[0], key: 'wrong' }, snapshot.nodes[1]]
      },
      {
        ...snapshot,
        nodes: [
          { ...snapshot.nodes[0], position: { x: Infinity, y: 0 } },
          snapshot.nodes[1]
        ]
      },
      {
        ...snapshot,
        edges: [
          { ...snapshot.edges[0], targetKey: 'missing', target: 'missing' }
        ]
      }
    ])
      expect(() =>
        createForceLayout({ accessors: { nodeCharge: callback } }).run(bad)
      ).toThrow()
    expect(callback).not.toHaveBeenCalled()
    expect(allocations.solvers).toBe(0)
  })
  it('rejects position, source/view and numeric profile tampering before allocation', () => {
    const snapshot = simple(),
      profile = compileForceProfile(
        snapshot,
        normalizeForceAccessors({ nodeCharge: () => -20 })!,
        () => true
      )
    const variants: CompiledForceProfile[] = [
      { ...profile, graphVersion: profile.graphVersion + 1 },
      { ...profile, view: { id: 'other', version: 1 } },
      {
        ...profile,
        nodes: [
          { ...profile.nodes[0], position: { x: 999, y: 0 } },
          profile.nodes[1]
        ]
      },
      { ...profile, edges: [{ ...profile.edges[0], sourceKey: 'b' }] },
      { ...profile, values: { nodeCharge: [NaN, -20] } },
      { ...profile, values: { nodeCharge: [] } }
    ]
    for (const variant of variants)
      expect(() =>
        runWithCompiledForces(snapshot, createForceLayout().options, variant)
      ).toThrow()
    expect(allocations.solvers).toBe(0)
  })
  it('does not allocate the older solver after a reentrant run or its exception', () => {
    let reentered = false,
      newer: LayoutResult | undefined
    const snapshot = simple(),
      layout = createForceLayout({
        accessors: {
          nodeCharge() {
            if (!reentered) {
              reentered = true
              newer = layout.run(snapshot)
              throw new Error('older callback failure')
            }
            return -20
          }
        }
      })
    expect(() => layout.run(snapshot)).toThrow(/superseded|cancelled/)
    expect(newer?.positions).toHaveLength(2)
    expect(allocations.solvers).toBe(1)
  })
})

describe('force accessor Worker ownership', () => {
  it('evaluates only on the caller, strips opaque functions and signals, and resolves exact numerical bindings', async () => {
    const worker = new WorkerMock(),
      callback = vi.fn(() => -40),
      abort = new AbortController()
    const snapshot = createGraphStore({
      nodes: [
        { id: 0, data: { callback: () => 1 }, position: { x: -80, y: 0 } },
        { id: '', position: { x: 80, y: 0 } }
      ],
      edges: [{ id: '', source: 0, target: '' }]
    }).snapshot()
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker,
      accessors: { nodeCharge: callback }
    })
    const pending = layout.run(snapshot, { signal: abort.signal })
    const message = worker.postMessage.mock
      .calls[0][0] as BrowserForceLayoutWireRequest
    expect(callback).toHaveBeenCalledTimes(2)
    expect(message.snapshot.nodes[0].data).toBeUndefined()
    expect(message.context).not.toHaveProperty('signal')
    const expected = respond(worker)
    expect(await pending).toEqual(expected)
    expect(callback).toHaveBeenCalledTimes(2)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(worker.listenerCount()).toBe(0)
    abort.abort()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
  it('aborts a Worker and releases listeners before a late response', async () => {
    const worker = new WorkerMock(),
      abort = new AbortController()
    const layout = createBrowserWorkerForceLayout({
      workerFactory: () => worker,
      accessors: {}
    })
    const pending = layout.run(simple(), { signal: abort.signal }),
      assertion = expect(pending).rejects.toThrow(/abort/)
    abort.abort()
    await assertion
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(worker.listenerCount()).toBe(0)
    worker.respond({ type: 'result', runId: 1, result: {} })
    layout.dispose()
  })
  it('allocates no older Worker after a callback starts a newer job', async () => {
    const workers: WorkerMock[] = [],
      factory = vi.fn(() => {
        const worker = new WorkerMock()
        workers.push(worker)
        return worker
      })
    let reentered = false,
      newer: Promise<LayoutResult> | undefined
    const snapshot = simple(),
      transport = new BrowserWorkerForceLayoutTransport({
        workerFactory: factory,
        accessors: {
          nodeCharge() {
            if (!reentered) {
              reentered = true
              newer = transport.run({ runId: 2, layoutName: 'newer', snapshot })
            }
            return -20
          }
        }
      })
    await expect(
      transport.run({ runId: 1, layoutName: 'older', snapshot })
    ).rejects.toThrow(/superseded|cancelled/)
    expect(factory).toHaveBeenCalledTimes(1)
    expect(allocations.solvers).toBe(0)
    respond(workers[0])
    await expect(newer).resolves.toHaveProperty('positions')
    transport.dispose()
  })
  it('allocates nothing if a callback aborts and throws', async () => {
    const abort = new AbortController(),
      factory = vi.fn(() => new WorkerMock())
    const layout = createBrowserWorkerForceLayout({
      workerFactory: factory,
      accessors: {
        nodeCharge() {
          abort.abort()
          throw new Error('application error')
        }
      }
    })
    await expect(
      layout.run(simple(), { signal: abort.signal })
    ).rejects.toThrow(/superseded|cancelled/)
    expect(factory).not.toHaveBeenCalled()
    expect(allocations.solvers).toBe(0)
    layout.dispose()
  })
  it('releases timeout and signal listeners on an opt-in Worker timeout', async () => {
    vi.useFakeTimers()
    try {
      const worker = new WorkerMock(),
        abort = new AbortController(),
        layout = createBrowserWorkerForceLayout({
          workerFactory: () => worker,
          timeoutMs: 10,
          accessors: {}
        })
      const pending = layout.run(simple(), { signal: abort.signal }),
        assertion = expect(pending).rejects.toThrow(/timed out/)
      await vi.advanceTimersByTimeAsync(11)
      await assertion
      expect(worker.terminate).toHaveBeenCalledTimes(1)
      expect(worker.listenerCount()).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
      abort.abort()
      layout.dispose()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('opt-in engine cancellation signal', () => {
  it('allocates no controller or signal context for legacy layouts', async () => {
    const Native = globalThis.AbortController,
      allocated = vi.fn()
    vi.stubGlobal(
      'AbortController',
      class extends Native {
        constructor() {
          super()
          allocated()
        }
      }
    )
    let context: unknown
    const layout = createForceLayout()
    const engine: ReturnType<typeof createGraphEngine> = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout: {
        name: 'legacy',
        run(snapshot, received) {
          context = received
          return layout.run(snapshot)
        }
      }
    })
    await engine.runLayout()
    expect(allocated).not.toHaveBeenCalled()
    expect(context).not.toHaveProperty('signal')
    engine.destroy()
  })
  it.each(['cpu', 'worker'] as const)(
    'binds a controller before Started and destroys before any %s allocation',
    async (backend) => {
      const events: GraphEngineLifecycleEvent[] = [],
        Native = globalThis.AbortController,
        signals: AbortSignal[] = []
      vi.stubGlobal(
        'AbortController',
        class extends Native {
          constructor() {
            super()
            signals.push(this.signal)
          }
        }
      )
      const factory = vi.fn(() => new WorkerMock())
      const engine = createGraphEngine({
        graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
        layout:
          backend === 'cpu'
            ? createForceLayout({ accessors: {} })
            : createBrowserWorkerForceLayout({
                accessors: {},
                workerFactory: factory
              })
      })
      engine.onAnyLifecycle((event) => events.push(event))
      engine.onLifecycle('layout:started', () => {
        expect(signals).toHaveLength(1)
        expect(signals[0].aborted).toBe(false)
        engine.destroy()
      })
      await expect(engine.runLayout()).rejects.toThrow(/destroy/)
      expect(signals[0].aborted).toBe(true)
      expect(allocations.solvers).toBe(0)
      expect(factory).not.toHaveBeenCalled()
      expect(
        events.filter((event) => event.type === 'layout:cancelled')
      ).toHaveLength(1)
      expect(events.at(-1)?.type).toBe('engine:destroyed')
    }
  )
  it('aborts on Core mutation inside an accessor before allocation, preserving the foreign write', async () => {
    let changed = false
    const events: GraphEngineLifecycleEvent[] = [],
      layout = createForceLayout({
        accessors: {
          nodeCharge() {
            if (!changed) {
              changed = true
              engine.store.updateNodePosition('a', { x: 999, y: 5 })
            }
            return -20
          }
        }
      })
    const engine: ReturnType<typeof createGraphEngine> = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout
    })
    engine.onAnyLifecycle((event) => events.push(event))
    await expect(engine.runLayout()).rejects.toThrow(
      /superseded|cancelled|graph/
    )
    expect(allocations.solvers).toBe(0)
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 999, y: 5 })
    expect(
      events.filter((event) => event.type === 'layout:stale')
    ).toHaveLength(1)
    expect(
      events.filter((event) => event.type === 'layout:error')
    ).toHaveLength(0)
    engine.destroy()
  })
  it('allocates zero Workers when an accessor advances Core inside engine.runLayout', async () => {
    let changed = false
    const factory = vi.fn(() => new WorkerMock()),
      layout = createBrowserWorkerForceLayout({
        workerFactory: factory,
        accessors: {
          nodeCharge() {
            if (!changed) {
              changed = true
              engine.store.updateNodePosition('a', { x: 999, y: 5 })
            }
            return -20
          }
        }
      })
    const engine: ReturnType<typeof createGraphEngine> = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout
    })
    await expect(engine.runLayout()).rejects.toThrow(
      /superseded|cancelled|graph/
    )
    expect(factory).not.toHaveBeenCalled()
    expect(allocations.solvers).toBe(0)
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 999, y: 5 })
    engine.destroy()
    layout.dispose()
  })
  it('preserves the newer engine run when a callback starts it reentrantly', async () => {
    let reentered = false,
      newer: Promise<unknown> | undefined
    const events: GraphEngineLifecycleEvent[] = [],
      force = createForceLayout({
        accessors: {
          nodeCharge() {
            if (!reentered) {
              reentered = true
              newer = engine.runLayout()
            }
            return -20
          }
        }
      })
    const engine: ReturnType<typeof createGraphEngine> = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout: force
    })
    engine.onAnyLifecycle((event) => events.push(event))
    await expect(engine.runLayout()).rejects.toThrow(/superseded|cancelled/)
    await expect(newer).resolves.toHaveProperty('appliedVersion')
    expect(allocations.solvers).toBe(1)
    expect(
      events.filter((event) => event.type === 'layout:cancelled')
    ).toHaveLength(1)
    expect(
      events.filter((event) => event.type === 'layout:completed')
    ).toHaveLength(1)
    engine.destroy()
  })
  it('claims terminal ownership before an abort listener destroys reentrantly', async () => {
    let changed = false
    const events: GraphEngineLifecycleEvent[] = [],
      force = createForceLayout({
        accessors: {
          nodeCharge() {
            if (!changed) {
              changed = true
              engine.store.updateNodePosition('a', { x: 9, y: 5 })
            }
            return -20
          }
        }
      })
    const layout: GraphLayout = {
      name: 'abort-reentrancy',
      capabilities: force.capabilities,
      run(snapshot, context) {
        context!.signal!.addEventListener('abort', () => engine.destroy(), {
          once: true
        })
        return force.run(snapshot, context)
      }
    }
    const engine: ReturnType<typeof createGraphEngine> = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout
    })
    engine.onAnyLifecycle((event) => events.push(event))
    await expect(engine.runLayout()).rejects.toThrow(
      /superseded|cancelled|graph/
    )
    expect(allocations.solvers).toBe(0)
    expect(
      events.filter((event) => event.type === 'layout:stale')
    ).toHaveLength(1)
    expect(events.at(-1)?.type).toBe('engine:destroyed')
  })
})

describe('continuous force accessor sessions', () => {
  it('allocates only the newer Worker when an init callback reenters the same source', async () => {
    const workers: WorkerMock[] = [],
      factory = vi.fn(() => {
        const worker = new WorkerMock()
        workers.push(worker)
        return worker
      })
    let reentered = false,
      newer: Promise<SimulationSession> | undefined
    const snapshot = simple(),
      source = createBrowserWorkerForceSimulation({
        workerFactory: factory,
        accessors: {
          nodeCharge() {
            if (!reentered) {
              reentered = true
              newer = Promise.resolve(
                source.createSession(snapshot, { fixedNodes: [] })
              )
            }
            return -20
          }
        }
      })
    await expect(
      source.createSession(snapshot, { fixedNodes: [] })
    ).rejects.toThrow(/superseded|cancelled/)
    expect(factory).toHaveBeenCalledTimes(1)
    expect(allocations.solvers).toBe(0)
    const kernel = respondSimulation(workers[0]),
      session = await newer!
    expect(session.initialFrame.positions).toHaveLength(2)
    session.dispose()
    kernel.dispose()
    expect(workers[0].listenerCount()).toBe(0)
  })
  it('cancels older pending init while preserving independently initialized sessions', async () => {
    const workers: WorkerMock[] = [],
      source = createBrowserWorkerForceSimulation({
        workerFactory: () => {
          const worker = new WorkerMock()
          workers.push(worker)
          return worker
        },
        accessors: {}
      })
    const older = Promise.resolve(
        source.createSession(simple(), { fixedNodes: [] })
      ),
      assertion = expect(older).rejects.toThrow(/disposed/)
    const newer = Promise.resolve(
      source.createSession(simple(), { fixedNodes: [] })
    )
    await assertion
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
    const kernel = respondSimulation(workers[1]),
      session = await newer
    const abort = new AbortController(),
      third = Promise.resolve(
        source.createSession(simple(), { fixedNodes: [], signal: abort.signal })
      )
    expect(workers[1].terminate).not.toHaveBeenCalled()
    const thirdAssertion = expect(third).rejects.toThrow(/disposed/)
    abort.abort()
    await thirdAssertion
    expect(workers[1].terminate).not.toHaveBeenCalled()
    session.dispose()
    kernel.dispose()
    expect(workers[1].terminate).toHaveBeenCalledTimes(1)
    expect(workers.every((worker) => worker.listenerCount() === 0)).toBe(true)
  })
  it('compiles once per session, preserves measured bodies and fixed pins through reheat', () => {
    const snapshot = createGraphStore({
        nodes: [
          { id: 0, position: { x: 0, y: 0 } },
          { id: '', position: { x: 0, y: 0 } }
        ]
      }).snapshot(),
      callback = vi.fn(() => 0)
    const fixedNodes = [{ id: 0, key: '0', position: { x: 0, y: 0 } }]
    const geometry = {
      units: 'world' as const,
      provenance: {
        graphVersion: snapshot.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: snapshot.nodes.map((node) => ({
        id: node.id,
        key: node.key,
        size: { width: 100, height: 20 },
        padding: { top: 2, right: 2, bottom: 2, left: 2 }
      })),
      labels: []
    }
    const session = createForceSimulation({
      measuredCollision: true,
      chargeStrength: 0,
      centerStrength: 0,
      accessors: { nodeCollisionRadius: callback }
    }).createSession(snapshot, { geometry, fixedNodes }) as SimulationSession
    const first = session.step({
      sequence: 1,
      ticks: 40,
      pins: fixedNodes,
      positionUpdates: []
    }) as SimulationFrame
    const second = session.step({
      sequence: 2,
      ticks: 40,
      pins: fixedNodes,
      positionUpdates: [],
      alpha: 1
    }) as SimulationFrame
    expect(first.positions[0].position).toEqual({ x: 0, y: 0 })
    expect(second.positions[0].position).toEqual({ x: 0, y: 0 })
    expect(
      Math.hypot(second.positions[1].position.x, second.positions[1].position.y)
    ).toBeGreaterThan(90)
    expect(callback).toHaveBeenCalledTimes(2)
    session.dispose()
  })
  it('allocates no older CPU session when an initializer callback creates a newer one', () => {
    const snapshot = simple()
    let reentered = false,
      newer: SimulationSession | undefined
    const source = createForceSimulation({
      accessors: {
        nodeCharge() {
          if (!reentered) {
            reentered = true
            newer = source.createSession(snapshot, {
              fixedNodes: []
            }) as SimulationSession
          }
          return -20
        }
      }
    })
    expect(() => source.createSession(snapshot, { fixedNodes: [] })).toThrow(
      /superseded|cancelled/
    )
    expect(allocations.solvers).toBe(1)
    newer?.dispose()
  })
  it('allocates no Worker if a session callback aborts initialization', async () => {
    const abort = new AbortController(),
      factory = vi.fn(() => new WorkerMock())
    const source = createBrowserWorkerForceSimulation({
      workerFactory: factory,
      accessors: {
        nodeCharge() {
          abort.abort()
          return -20
        }
      }
    })
    await expect(
      source.createSession(simple(), { fixedNodes: [], signal: abort.signal })
    ).rejects.toThrow(/superseded|cancelled/)
    expect(factory).not.toHaveBeenCalled()
    expect(allocations.solvers).toBe(0)
  })
  it('does not allocate an old simulation kernel after a callback starts a newer engine simulation', async () => {
    let reentered = false
    const events: GraphEngineLifecycleEvent[] = [],
      source = createForceSimulation({
        accessors: {
          nodeCharge() {
            if (!reentered) {
              reentered = true
              engine.startSimulation(createForceSimulation(), {
                preview: false
              })
            }
            return -20
          }
        }
      })
    const engine: ReturnType<typeof createGraphEngine> = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] }
    })
    engine.onAnyLifecycle((event) => events.push(event))
    const old = engine.startSimulation(source, { preview: false })
    expect(await old.finished).toMatchObject({
      status: 'cancelled',
      reason: 'superseded',
      committed: false
    })
    await flush()
    expect(allocations.solvers).toBe(1)
    expect(
      events.filter((event) => event.type === 'simulation:started')
    ).toHaveLength(2)
    engine.destroy()
  })
})
