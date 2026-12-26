import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  createGraphEngine,
  createLayoutUpdateController,
  type LayoutUpdateOptions,
  type LayoutUpdateController
} from '@graphspotlight/engine'
import { createNeighborLoader, type RawGraph } from '@graphspotlight/core'

const cleanups: Array<() => void> = []
beforeEach(() => vi.useFakeTimers())
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  await vi.runAllTimersAsync()
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
  vi.restoreAllMocks()
})
function setup(options: LayoutUpdateOptions = {}) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 200, y: 0 } }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    }
  })
  const start = vi.spyOn(engine, 'startLayout')
  const updates = createLayoutUpdateController(engine, options)
  cleanups.push(
    () => engine.destroy(),
    () => updates.dispose()
  )
  const add = (id = 'c', positioned = false) =>
    engine.store.applyBatch([
      {
        type: 'add-node',
        node: { id, ...(positioned ? { position: { x: 400, y: 0 } } : {}) }
      },
      { type: 'add-edge', edge: { id: `a-${id}`, source: 'a', target: id } }
    ])
  return { engine, start, updates, add }
}
const settle = () => vi.runAllTimersAsync()

describe('explicit bounded layout update policy', () => {
  it('loads both example fragments through public validation without erasing existing endpoint values', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          {
            id: 'gateway',
            label: 'Held gateway',
            position: { x: -180, y: -70 },
            attributes: { tier: 1, team: 'edge' },
            data: { role: 'gateway' }
          },
          {
            id: 'database',
            label: 'Controlled database',
            position: { x: 180, y: 70 },
            attributes: { critical: true }
          }
        ]
      }
    })
    const updates = createLayoutUpdateController(engine, {
      mode: 'new-nodes',
      fixedNodeIds: ['gateway'],
      controlledNodeIds: ['database', 'monitor']
    })
    let page = 1
    const loader = createNeighborLoader<{ role: string }>({
      store: engine.store,
      place: updates.place,
      maxResponseNodes: 4,
      maxResponseEdges: 5,
      transport: () =>
        JSON.parse(
          readFileSync(
            new URL(
              `../examples/shared/layout-update-page-${page++}.json`,
              import.meta.url
            ),
            'utf8'
          )
        ) as RawGraph<{ role: string }>
    })
    cleanups.push(
      () => engine.destroy(),
      () => updates.dispose(),
      () => loader.dispose()
    )
    const camera = engine.getViewport()
    for (let i = 0; i < 2; i++) {
      const load = loader.load('gateway')
      await settle()
      expect(await load).toMatchObject({
        status: 'success',
        dataCommitted: true
      })
      expect(updates.getState().status).toBe('applied')
    }
    expect(engine.snapshot().nodes).toHaveLength(6)
    expect(engine.store.getNode('gateway')).toMatchObject({
      label: 'Held gateway',
      position: { x: -180, y: -70 },
      data: { role: 'gateway' },
      attributes: { tier: 1, team: 'edge' }
    })
    expect(engine.store.getNode('database')).toMatchObject({
      label: 'Controlled database',
      position: { x: 180, y: 70 },
      attributes: { critical: true }
    })
    expect(engine.store.getNode('monitor')?.position).toEqual({
      x: 1000,
      y: 700
    })
    expect(engine.getViewport()).toEqual(camera)
  })
  it('returns limited for a valid oversized workload without disturbing admitted pending work', async () => {
    const { updates, engine, start, add } = setup()
    add()
    const valid = updates.request({ addedNodeIds: ['c'] })
    const source = engine.snapshot(),
      camera = engine.getViewport(),
      pending = updates.getState()
    const mutations = vi.fn()
    engine.onAny(mutations)
    const signal = new AbortController(),
      listen = vi.spyOn(signal.signal, 'addEventListener')
    const isCurrent = vi.fn(() => true)
    const tooLarge = updates.request({
      addedNodeIds: Array.from({ length: 257 }, (_, i) => `candidate-${i}`),
      signal: signal.signal,
      isCurrent
    })
    expect(await tooLarge.finished).toMatchObject({
      status: 'limited',
      reason: 'request-node-capacity',
      addedCount: 0,
      addedNodeIds: []
    })
    expect((await tooLarge.finished).message).toContain('257 requested IDs')
    expect(updates.getState()).toBe(pending)
    expect(engine.snapshot()).toEqual(source)
    expect(mutations).not.toHaveBeenCalled()
    expect(engine.getViewport()).toBe(camera)
    expect(listen).not.toHaveBeenCalled()
    expect(isCurrent).not.toHaveBeenCalled()
    await settle()
    expect((await valid.finished).status).toBe('applied')
    expect(start).toHaveBeenCalledTimes(1)
    expect(mutations).toHaveBeenCalled()
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    expect(engine.getViewport()).toEqual(camera)
  })
  it('does not access oversized array elements before the admission limit', async () => {
    const { updates, start } = setup()
    const values = new Array<string>(257)
    const read = vi.fn(() => {
      throw new Error('oversized element inspected')
    })
    Object.defineProperty(values, 0, { get: read })
    const job = updates.request({ addedNodeIds: values })
    expect(await job.finished).toMatchObject({
      status: 'limited',
      reason: 'request-node-capacity'
    })
    expect(read).not.toHaveBeenCalled()
    expect(start).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
  it.each(['', 0] as const)(
    'preserves Core-supported inserted ID %j through automatic and explicit placement',
    async (id) => {
      const anchor = id === '' ? 0 : ''
      const engine = createGraphEngine({
        graph: { nodes: [{ id: anchor, position: { x: 120, y: 40 } }] }
      })
      const updates = createLayoutUpdateController(engine, {
        mode: 'new-nodes',
        controlledNodeIds: [anchor],
        regions: [
          {
            nodeKeys: [String(anchor)],
            bounds: {
              minX: -1000,
              minY: -1000,
              maxX: 1000,
              maxY: 1000,
              width: 2000,
              height: 2000
            }
          }
        ]
      })
      cleanups.push(
        () => engine.destroy(),
        () => updates.dispose()
      )
      engine.store.applyBatch([
        { type: 'add-node', node: { id } },
        { type: 'add-edge', edge: { id: 'edge', source: anchor, target: id } }
      ])
      const job = updates.request({ addedNodeIds: [id], anchorNodeId: anchor })
      await settle()
      expect(await job.finished).toMatchObject({
        status: 'applied',
        addedNodeIds: [id],
        movedNodeIds: [id]
      })
      expect(Number.isFinite(engine.store.getNode(id)?.position?.x)).toBe(true)
      expect(engine.store.getNode(anchor)?.position).toEqual({ x: 120, y: 40 })
    }
  )
  it('keeps empty-ID pins and numeric-zero controls authoritative in local mode', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: '', position: { x: 0, y: 0 } },
          { id: 0, position: { x: 200, y: 0 } }
        ]
      }
    })
    const updates = createLayoutUpdateController(engine, {
      mode: 'local',
      fixedNodeIds: [''],
      controlledNodeIds: [0],
      releaseNodeIds: ['', 0],
      maxHops: 2
    })
    cleanups.push(
      () => engine.destroy(),
      () => updates.dispose()
    )
    engine.store.applyBatch([
      { type: 'add-node', node: { id: 'c' } },
      { type: 'add-edge', edge: { id: 'ec', source: '', target: 'c' } },
      { type: 'add-edge', edge: { id: 'c0', source: 'c', target: 0 } }
    ])
    await settle()
    expect(updates.getState()).toMatchObject({
      status: 'applied',
      movedNodeIds: ['c']
    })
    expect(engine.store.getNode('')?.position).toEqual({ x: 0, y: 0 })
    expect(engine.store.getNode(0)?.position).toEqual({ x: 200, y: 0 })
  })
  it('does not deliver an obsolete pending event after an earlier observer disposes', async () => {
    const { updates, add } = setup()
    add()
    updates.subscribe((event) => {
      if (event.status === 'pending') updates.dispose()
    })
    const later = vi.fn()
    updates.subscribe(later)
    const job = updates.request({ addedNodeIds: ['c'] })
    expect((await job.finished).status).toBe('cancelled')
    expect(later).not.toHaveBeenCalled()
    expect(updates.getState().status).toBe('disposed')
  })
  it('honors unsubscription during an in-progress listener snapshot', async () => {
    const { updates, add } = setup()
    add()
    let off = () => {}
    updates.subscribe(() => off())
    const later = vi.fn()
    off = updates.subscribe(later)
    const job = updates.request({ addedNodeIds: ['c'] })
    await settle()
    expect((await job.finished).status).toBe('applied')
    expect(later).not.toHaveBeenCalled()
  })
  it('separates policy/constraint stamps from state publications and preserves the old job stamp', async () => {
    const { updates, add } = setup()
    add()
    const before = updates.getState()
    expect(before.policyRevision).toBe(0)
    updates.setPolicy({ mode: 'manual' })
    expect(updates.getState()).toBe(before)
    const job = updates.request({ addedNodeIds: ['c'] })
    updates.setPolicy({ mode: 'new-nodes', fixedNodeIds: ['a'] })
    expect(await job.finished).toMatchObject({
      status: 'cancelled',
      mode: 'manual',
      policyRevision: 0
    })
    expect(updates.getState()).toMatchObject({
      mode: 'new-nodes',
      policyRevision: 1
    })
    updates.disable()
    updates.enable()
    expect(updates.getState().policyRevision).toBe(1)
    updates.setPolicy({ mode: 'new-nodes', fixedNodeIds: ['a'] })
    expect(updates.getState().policyRevision).toBe(1)
    updates.setPolicy({ mode: 'new-nodes', controlledNodeIds: ['b'] })
    expect(updates.getState().policyRevision).toBe(2)
  })
  it('does not deliver the older event after reentrant policy replacement', async () => {
    const { updates, add } = setup()
    add()
    let replaced = false
    updates.subscribe((event) => {
      if (event.status === 'pending' && !replaced) {
        replaced = true
        updates.setPolicy({ mode: 'new-nodes' })
      }
    })
    const later = vi.fn()
    updates.subscribe(later)
    const job = updates.request({ addedNodeIds: ['c'] })
    expect((await job.finished).policyRevision).toBe(0)
    expect(later).not.toHaveBeenCalled()
    expect(updates.getState()).toMatchObject({
      status: 'idle',
      policyRevision: 1
    })
  })
  it.each(['geometry', 'destroy', 'disable'] as const)(
    'settles an active job on %s and rejects late cooperative publication',
    async (kind) => {
      const { engine, updates, add } = setup({ mode: 'new-nodes' })
      add()
      const job = updates.request({ addedNodeIds: ['c'] })
      await vi.advanceTimersToNextTimerAsync()
      expect(engine.getDiagnostics().runtime.activeLayouts).toBe(1)
      if (kind === 'geometry')
        engine.updateNodeMeasurements([{ id: 'c', width: 100, height: 50 }])
      if (kind === 'destroy') engine.destroy()
      if (kind === 'disable') updates.disable()
      const terminal = await job.finished
      expect(['stale', 'cancelled']).toContain(terminal.status)
      await settle()
      expect(
        engine.snapshot().nodes.find((node) => node.id === 'c')?.position
      ).toBeNull()
      if (kind === 'destroy') expect(updates.getState().status).toBe('disposed')
    }
  )
  it('cancels with its owned deadline without claiming synchronous CPU interruption', async () => {
    const { updates, engine, add } = setup({ limits: { timeoutMs: 1 } })
    add()
    const job = updates.request({ addedNodeIds: ['c'] })
    await settle()
    expect(await job.finished).toMatchObject({
      status: 'cancelled',
      reason: 'timeout'
    })
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it('truthfully resolves applied when disposal arrives inside position publication', async () => {
    const { updates, engine, add } = setup()
    add()
    engine.on('graph:changed', (event) => {
      if (event.reason === 'position:update') updates.dispose()
    })
    const job = updates.request({ addedNodeIds: ['c'] })
    await settle()
    expect(await job.finished).toMatchObject({
      status: 'applied',
      movedCount: 1,
      reason: 'superseded-after-apply'
    })
    expect(Number.isFinite(engine.store.getNode('c')?.position?.x)).toBe(true)
    expect(updates.getState().status).toBe('disposed')
    expect(engine.getDiagnostics().extensions.installed).toBe(0)
  })
  it('keeps real loader cancellation separate from already committed data', async () => {
    const { updates, engine } = setup()
    const loader = createNeighborLoader({
      store: engine.store,
      transport: async () => ({
        nodes: [{ id: 'c' }],
        edges: [{ id: 'ac', source: 'a', target: 'c' }]
      }),
      place: updates.place
    })
    cleanups.push(() => loader.dispose())
    const load = loader.load('a')
    await vi.advanceTimersByTimeAsync(16)
    expect(updates.getState().status).toBe('running')
    loader.cancel('a')
    expect(await load).toMatchObject({
      status: 'cancelled',
      dataCommitted: true
    })
    await settle()
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it('does not turn a region solver failure into empty success', async () => {
    const { updates, engine, add } = setup({
      regions: [
        {
          nodeKeys: ['a'],
          bounds: {
            minX: -5,
            minY: -5,
            maxX: 5,
            maxY: 5,
            width: 10,
            height: 10
          }
        }
      ]
    })
    add()
    const job = updates.request({ addedNodeIds: ['c'] })
    await settle()
    await expect(job.finished).rejects.toThrow('region')
    expect(updates.getState()).toMatchObject({
      status: 'error',
      reason: 'placement-failed'
    })
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it('keeps defaults manual with no implicit jobs or timers', async () => {
    const { engine, updates, start, add } = setup()
    add()
    engine.setViewport({ zoom: 0.4 })
    engine.setInteractionState({
      ...engine.getInteractionState(),
      hoveredNodeId: 'a'
    })
    await settle()
    expect(start).not.toHaveBeenCalled()
    expect(updates.getState().mode).toBe('manual')
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it('coalesces insert bursts and never loops on its own atomic position event', async () => {
    const { engine, updates, start, add } = setup({ mode: 'new-nodes' })
    const a = engine.store.getNode('a')!.position,
      b = engine.store.getNode('b')!.position
    engine.setViewport({ center: { x: 30, y: 50 }, zoom: 0.5 })
    const camera = engine.getViewport()
    add('c')
    add('d')
    add('e')
    expect(start).not.toHaveBeenCalled()
    await settle()
    expect(start).toHaveBeenCalledTimes(1)
    for (const id of ['c', 'd', 'e'])
      expect(Number.isFinite(engine.store.getNode(id)?.position?.x)).toBe(true)
    expect(engine.store.getNode('a')?.position).toEqual(a)
    expect(engine.store.getNode('b')?.position).toEqual(b)
    expect(engine.getViewport()).toEqual(camera)
    expect(updates.getState()).toMatchObject({
      status: 'applied',
      addedCount: 3,
      movedCount: 3
    })
  })
  it('treats offered positions as authoritative and produces an explicit no-op', async () => {
    const { updates, engine, start, add } = setup({
      mode: 'local',
      releaseNodeIds: ['c', 'a']
    })
    add('c', true)
    // The explicit local allowlist can release old a, never the positioned addition c.
    await settle()
    expect(engine.store.getNode('c')?.position).toEqual({ x: 400, y: 0 })
    expect(updates.getState().authoritativeCount).toBe(1)
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('moves no positioned node outside the allowlist and fixed/controlled wins', async () => {
    const { updates, engine, add } = setup({
      mode: 'local',
      releaseNodeIds: ['a', 'b'],
      controlledNodeIds: ['a'],
      maxHops: 1
    })
    add()
    await settle()
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    expect(engine.store.getNode('b')?.position).toEqual({ x: 200, y: 0 }) // Two hops from c.
    expect(updates.getState().movedNodeIds).toEqual(['c'])
  })
  it.each([{}, { insertion: {} }])(
    'starts from one node without a position with %o',
    async (options) => {
      const engine = createGraphEngine({ graph: { nodes: [{ id: 'seed' }] } })
      const updates = createLayoutUpdateController(engine, {
        mode: 'new-nodes',
        ...options
      })
      const loader = createNeighborLoader({
        store: engine.store,
        place: updates.place,
        transport: ({ nodeId }) => ({
          nodes: [1, 2, 3].map((index) => ({ id: `${nodeId}-${index}` })),
          edges: [1, 2, 3].map((index) => ({
            id: `${nodeId}>${index}`,
            source: nodeId,
            target: `${nodeId}-${index}`
          }))
        })
      })
      cleanups.push(
        () => engine.destroy(),
        () => updates.dispose(),
        () => loader.dispose()
      )
      const load = async (id: string) => {
        const job = loader.load(id)
        await settle()
        expect(await job).toMatchObject({ status: 'success' })
        const positions = new Map(
          engine.snapshot().nodes.map(({ key, position }) => [key, position!])
        )
        expect([...positions.values()]).not.toContain(null)
        return positions
      }
      const first = await load('seed')
      const places = [...first.values()].map(({ x, y }) => `${x} ${y}`)
      expect(new Set(places).size).toBe(4)
      expect(first.get('seed')).toEqual({ x: 0, y: 0 })
      const second = await load('seed-1')
      for (const [key, position] of first)
        expect(second.get(key)).toEqual(position)
    }
  )
  it('names the nodes that keep an expansion from being placed', async () => {
    const { engine, updates } = setup({ mode: 'new-nodes' })
    engine.store.updateNodePosition('b', null)
    engine.store.applyBatch([{ type: 'add-node', node: { id: 'c' } }])
    const placing = updates.place({
      nodeId: 'a',
      addedNodeIds: ['c'],
      signal: new AbortController().signal,
      isCurrent: () => true
    } as never)
    const failed = expect(placing).rejects.toThrow(
      /unpositioned-protected\. .*"b"\. .*startInitialLayout/
    )
    await settle()
    await failed
  })
  it('does not silently invent protected missing coordinates', async () => {
    const { engine, updates, start, add } = setup({ mode: 'new-nodes' })
    engine.store.updateNodePosition('b', null)
    add()
    await settle()
    expect(updates.getState()).toMatchObject({
      status: 'conflict',
      reason: 'unpositioned-protected'
    })
    expect(start).not.toHaveBeenCalled()
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it('bounds the pending union rather than silently dropping additions', async () => {
    const { updates, engine, start, add } = setup({
      mode: 'new-nodes',
      limits: { pendingNodes: 2 }
    })
    add('c')
    add('d')
    add('e')
    await settle()
    expect(start).not.toHaveBeenCalled()
    expect(updates.getState()).toMatchObject({
      status: 'limited',
      reason: 'pending-capacity'
    })
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it('reports hidden additions without expanding or moving source members', async () => {
    const { updates, engine, start, add } = setup({ mode: 'new-nodes' })
    engine.setViewFilters([
      {
        id: 'only-a',
        kind: 'node-filter',
        predicate: (node) => node.id === 'a'
      }
    ])
    add()
    await settle()
    expect(updates.getState()).toMatchObject({
      status: 'no-op',
      hiddenCount: 1,
      reason: 'hidden-additions'
    })
    expect(start).not.toHaveBeenCalled()
    expect(engine.store.getNode('c')?.position).toBeNull()
  })
  it.each(['delete', 'filter', 'drag', 'position'] as const)(
    'invalidates queued work on %s without an implicit replacement job',
    async (kind) => {
      const { updates, engine, add } = setup({ mode: 'new-nodes' })
      add()
      const job = updates.request({ addedNodeIds: ['c'] })
      if (kind === 'delete') engine.store.removeNode('c')
      if (kind === 'filter')
        engine.setViewFilters([
          { id: 'all', kind: 'node-filter', predicate: () => true }
        ])
      if (kind === 'drag')
        engine.setInteractionState({
          ...engine.getInteractionState(),
          draggingNodeId: 'a'
        })
      if (kind === 'position')
        engine.store.updateNodePosition('a', { x: 60, y: 70 })
      await settle()
      expect((await job.finished).status).toBe('stale')
      if (kind !== 'delete')
        expect(engine.store.getNode('c')?.position).toBeNull()
    }
  )
  it.each([
    ['another node is removed', (engine) => engine.store.removeNode('b')],
    [
      'an edge is added',
      (engine) => {
        engine.store.addEdge({ id: 'bc', source: 'b', target: 'c' })
      }
    ],
    [
      'a node is updated',
      (engine) => {
        engine.store.updateNodeAttributes('a', { tier: 1 })
      }
    ]
  ] satisfies Array<
    [string, (engine: ReturnType<typeof setup>['engine']) => void]
  >)(
    'still places an added node when %s right after',
    async (_name, change) => {
      for (const running of [false, true]) {
        const { updates, engine, add } = setup({ mode: 'new-nodes' })
        add()
        if (running) {
          await vi.advanceTimersByTimeAsync(16)
          expect(updates.getState().status).toBe('running')
        }
        const job = updates.request({ addedNodeIds: ['c'] })
        change(engine)
        await settle()
        expect((await job.finished).status).toBe('stale')
        expect(updates.getState()).toMatchObject({
          status: 'applied',
          addedNodeIds: ['c']
        })
        expect(engine.store.getNode('c')?.position).not.toBeNull()
        expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      }
    }
  )
  it('places a node that one batch adds while removing another', async () => {
    const { updates, engine } = setup({ mode: 'new-nodes' })
    engine.store.applyBatch([
      { type: 'remove-node', id: 'b' },
      { type: 'add-node', node: { id: 'c' } }
    ])
    await settle()
    expect(updates.getState().status).toBe('applied')
    expect(engine.store.getNode('c')?.position).not.toBeNull()
  })
  it('does not carry additions over to a replaced graph', async () => {
    const { updates, engine, start, add } = setup({ mode: 'new-nodes' })
    add()
    engine.store.loadGraph({ nodes: [{ id: 'c' }] })
    await settle()
    expect(updates.getState()).toMatchObject({
      status: 'stale',
      reason: 'source-changed'
    })
    expect(start).not.toHaveBeenCalled()
  })
  it('joins automatic observation and the real loader placement hook into one job', async () => {
    const { updates, engine, start } = setup({ mode: 'new-nodes' })
    const loader = createNeighborLoader({
      store: engine.store,
      transport: async () => ({
        nodes: [{ id: 'c' }],
        edges: [{ id: 'ac', source: 'a', target: 'c' }]
      }),
      place: updates.place
    })
    cleanups.push(() => loader.dispose())
    const request = loader.load('a')
    await settle()
    expect(await request).toMatchObject({
      status: 'success',
      dataCommitted: true
    })
    expect(start).toHaveBeenCalledTimes(1)
    expect(Number.isFinite(engine.store.getNode('c')?.position?.x)).toBe(true)
  })
  it('cancels all coalesced request owners and removes their abort listeners', async () => {
    const { updates, add, start } = setup()
    add()
    const signal = new AbortController()
    const remove = vi.spyOn(signal.signal, 'removeEventListener')
    const a = updates.request({ addedNodeIds: ['c'], signal: signal.signal })
    const b = updates.request({ addedNodeIds: ['c'] })
    signal.abort()
    expect((await a.finished).status).toBe('cancelled')
    expect((await b.finished).status).toBe('cancelled')
    expect(remove).toHaveBeenCalledOnce()
    await settle()
    expect(start).not.toHaveBeenCalled()
  })
  it('classifies a valid context becoming false during acquisition as stale without applying', async () => {
    const { updates, engine, add } = setup()
    add()
    let current = true
    engine.onAnyLifecycle((event) => {
      if (event.type === 'layout:started') current = false
    })
    const camera = engine.getViewport()
    const job = updates.request({
      addedNodeIds: ['c'],
      isCurrent: () => current
    })
    await settle()
    expect(await job.finished).toMatchObject({
      status: 'stale',
      reason: 'placement-context-changed'
    })
    expect(engine.store.getNode('c')?.position).toBeNull()
    expect(engine.getViewport()).toBe(camera)
  })
  it('places an isolated addition finitely without moving held source nodes or the camera', async () => {
    const { updates, engine, start } = setup({ mode: 'new-nodes' })
    const held = engine
      .snapshot()
      .nodes.map((node) => ({ id: node.id, position: node.position }))
    const camera = engine.getViewport()
    engine.store.addNode({ id: 'isolated' })
    const job = updates.request({
      addedNodeIds: ['isolated'],
      anchorNodeId: 'a'
    })
    await settle()
    expect((await job.finished).status).toBe('applied')
    expect(Number.isFinite(engine.store.getNode('isolated')?.position?.x)).toBe(
      true
    )
    expect(Number.isFinite(engine.store.getNode('isolated')?.position?.y)).toBe(
      true
    )
    for (const node of held)
      expect(engine.store.getNode(node.id)?.position).toEqual(node.position)
    expect(engine.getViewport()).toEqual(camera)
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('preserves original placement callback failures including thrown undefined', async () => {
    const { updates, add } = setup()
    add()
    const failure = new Error('current callback failed')
    const first = updates.request({
      addedNodeIds: ['c'],
      isCurrent: () => {
        throw failure
      }
    })
    await settle()
    await expect(first.finished).rejects.toBe(failure)
    expect(updates.getState()).toMatchObject({
      status: 'error',
      message: failure.message
    })
    const second = updates.request({
      addedNodeIds: ['c'],
      isCurrent: () => {
        throw undefined
      }
    })
    await settle()
    await expect(second.finished).rejects.toBeUndefined()
  })
  it('keeps equal policy updates inert and validates replacements before cancellation', async () => {
    const { updates, start, add } = setup({ mode: 'new-nodes' })
    add()
    const request = updates.request({ addedNodeIds: ['c'] })
    updates.setPolicy({ mode: 'new-nodes' })
    expect(() =>
      updates.setPolicy({ limits: { iterations: Infinity } })
    ).toThrow()
    await settle()
    expect((await request.finished).status).toBe('applied')
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('settles pending callers and clears resources on disposal during notification', async () => {
    const { updates, engine, add, start } = setup()
    add()
    updates.subscribe((state) => {
      if (state.status === 'pending') updates.dispose()
    })
    const request = updates.request({ addedNodeIds: ['c'] })
    expect((await request.finished).status).toBe('cancelled')
    expect(updates.getState().status).toBe('disposed')
    await settle()
    expect(start).not.toHaveBeenCalled()
    expect(engine.getDiagnostics().extensions.installed).toBe(0)
    expect(() => updates.request({ addedNodeIds: ['c'] })).toThrow()
  })
  it('does not overwrite a newer pending state or terminal result during observer reentrancy', async () => {
    const { updates, add } = setup()
    add()
    let replacement: ReturnType<LayoutUpdateController['request']> | undefined
    updates.subscribe((state) => {
      if (state.status === 'cancelled' && !replacement)
        replacement = updates.request({ addedNodeIds: ['c'] })
    })
    const first = updates.request({ addedNodeIds: ['c'] })
    first.cancel()
    expect((await first.finished).status).toBe('cancelled')
    expect(updates.getState().status).toBe('pending')
    await settle()
    expect((await replacement!.finished).status).toBe('applied')
  })
  it('lets an explicit manual layout take queued ownership without auto relayout', async () => {
    const { updates, engine, add, start } = setup({ mode: 'new-nodes' })
    add()
    const pending = updates.request({ addedNodeIds: ['c'] })
    await engine.startLayout({
      name: 'manual',
      run: (snapshot) => ({
        positions: snapshot.nodes.map((node) => ({
          id: node.id,
          key: node.key,
          position: { x: 10, y: 20 }
        })),
        bounds: null
      })
    }).finished
    await settle()
    expect((await pending.finished).reason).toBe('manual-layout-started')
    expect(start).toHaveBeenCalledTimes(1)
    expect(engine.store.getNode('a')?.position).toEqual({ x: 10, y: 20 })
  })
})
