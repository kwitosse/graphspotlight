import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createLayoutUpdateController,
  type LayoutUpdateOptions,
  type LayoutUpdateController
} from '@graphora/engine'
import { createNeighborLoader } from '@graphora/core'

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
