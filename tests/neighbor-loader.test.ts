import { describe, expect, it, vi } from 'vitest'
import {
  createGraphStore,
  createNeighborLoader,
  GraphError,
  type RawGraph,
  type NeighborPlacementContext
} from '@graphspotlight/core'

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const tick = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}
const fixture = () => createGraphStore({ nodes: [{ id: 1 }, { id: 'other' }] })
const response: RawGraph = {
  nodes: [{ id: 'new' }],
  edges: [{ id: 'edge', source: 1, target: 'new' }]
}

describe('bounded neighbor loader', () => {
  it('keeps loading through root dragging and atomic layout updates without losing current positions', async () => {
    const store = fixture(),
      task = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: () => task.promise
    })
    const pending = loader.load(1)
    await tick()
    store.updateNodePosition(1, { x: 10, y: 20 })
    store.updateNodePositions([{ id: 1, position: { x: 20, y: 30 } }])
    store.applyBatch([
      { type: 'update-node-position', id: 1, position: { x: 40, y: 50 } }
    ])
    expect(loader.getState(1)?.status).toBe('loading')
    task.resolve(response)
    expect(await pending).toMatchObject({ status: 'success' })
    expect(store.getNode(1)?.position).toEqual({ x: 40, y: 50 })
    expect(store.getNode('new')).toBeDefined()
    loader.dispose()
  })

  it('still rejects data changes after a valid position-only anchor update', async () => {
    const store = fixture(),
      task = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: () => task.promise
    })
    const pending = loader.load(1)
    await tick()
    store.updateNodePosition(1, { x: 10, y: 20 })
    store.updateNodeData(1, { changed: true })
    expect(await pending).toMatchObject({
      status: 'cancelled',
      reason: 'source-changed'
    })
    task.resolve(response)
    await tick()
    expect(store.getNode('new')).toBeUndefined()
    loader.dispose()
  })
  it('invalidates another request whose root is changed by a completed neighbor upsert', async () => {
    const store = fixture(),
      late = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: ({ nodeId }) =>
        nodeId === 1
          ? { nodes: [{ id: 'other', label: 'Refreshed' }] }
          : late.promise
    })
    const first = loader.load(1),
      second = loader.load('other')
    expect(await first).toMatchObject({ status: 'success' })
    expect(await second).toMatchObject({
      status: 'cancelled',
      reason: 'source-changed'
    })
    late.resolve({ nodes: [{ id: 'stale' }] })
    await tick()
    expect(store.getNode('stale')).toBeUndefined()
    expect(store.getNode('other')?.label).toBe('Refreshed')
    loader.dispose()
  })
  it('releases a cancelled queued slot before starting a different root', async () => {
    const store = fixture()
    const transport = vi.fn(() => ({ nodes: [{ id: 'fresh' }] }))
    const loader = createNeighborLoader({ store, transport, maxConcurrent: 1 })
    try {
      const cancelled = loader.load(1)
      expect(loader.getPendingCount()).toBe(1)
      expect(loader.cancel(1)).toBe(true)
      expect(loader.getPendingCount()).toBe(0)

      const next = loader.load('other')
      expect(await cancelled).toMatchObject({
        status: 'cancelled',
        reason: 'cancelled',
        dataCommitted: false
      })
      expect(await next).toMatchObject({
        status: 'success',
        dataCommitted: true
      })
      expect(transport).toHaveBeenCalledTimes(1)
      expect(transport).toHaveBeenCalledWith(
        expect.objectContaining({ nodeId: 'other' })
      )
      expect(store.getNode('fresh')).toBeDefined()
      expect(loader.getPendingCount()).toBe(0)
    } finally {
      loader.dispose()
    }
  })
  it('backpressures retries until the superseded physical transport settles', async () => {
    const store = fixture(),
      task = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: () => task.promise,
      maxConcurrent: 1
    })
    const promise = loader.load(1)
    await tick()
    expect(() => loader.retry(1)).toThrow(GraphError)
    expect(await promise).toMatchObject({
      status: 'cancelled',
      reason: 'superseded'
    })
    expect(loader.getPendingCount()).toBe(1)
    task.resolve(response)
    await tick()
    expect(loader.getPendingCount()).toBe(0)
    expect(store.getNode('new')).toBeUndefined()
    loader.dispose()
  })
  it('deduplicates normalized roots, publishes one atomic upsert and reports immutable state', async () => {
    const store = fixture(),
      task = deferred<RawGraph>(),
      transport = vi.fn(() => task.promise)
    const loader = createNeighborLoader({ store, transport })
    const pending = loader.load('1')
    expect(loader.load(1)).toBe(pending)
    expect(loader.getState(1)).toMatchObject({
      status: 'loading',
      nodeId: 1,
      dataCommitted: false
    })
    await tick()
    expect(transport).toHaveBeenCalledTimes(1)
    const version = store.snapshot().version
    task.resolve(response)
    const state = await pending
    expect(state).toMatchObject({
      status: 'success',
      dataCommitted: true,
      result: { addedNodeIds: ['new'], addedEdgeIds: ['edge'] }
    })
    expect(store.snapshot().version).toBe(version + 1)
    expect(Object.isFrozen(state)).toBe(true)
    expect(loader.getPendingCount()).toBe(0)
    loader.dispose()
  })
  it('resolves cancel immediately but retains physical admission until ignored abort settles', async () => {
    const store = fixture(),
      task = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: () => task.promise,
      maxConcurrent: 1
    })
    const promise = loader.load(1)
    await tick()
    expect(loader.cancel('1')).toBe(true)
    expect(await promise).toMatchObject({
      status: 'cancelled',
      reason: 'cancelled',
      dataCommitted: false
    })
    expect(loader.getPendingCount()).toBe(1)
    expect(() => loader.load('other')).toThrow(GraphError)
    task.resolve(response)
    await tick()
    expect(store.getNode('new')).toBeUndefined()
    expect(loader.getPendingCount()).toBe(0)
    loader.dispose()
  })
  it('supersedes requests and rejects a stale response even when transport ignores abort', async () => {
    const store = fixture(),
      old = deferred<RawGraph>(),
      fresh = deferred<RawGraph>()
    let call = 0
    const loader = createNeighborLoader({
      store,
      transport: () => (++call === 1 ? old.promise : fresh.promise)
    })
    const first = loader.load(1)
    await tick()
    const second = loader.retry('1')
    expect(await first).toMatchObject({
      status: 'cancelled',
      reason: 'superseded'
    })
    await tick()
    fresh.resolve({ nodes: [{ id: 'fresh' }] })
    expect((await second).status).toBe('success')
    old.resolve(response)
    await tick()
    expect(store.getNode('new')).toBeUndefined()
    expect(store.getNode('fresh')).toBeDefined()
    expect(loader.getState(1)?.requestId).toBe(2)
    loader.dispose()
  })
  it('invalidates pending responses after deletion/re-add of the same root', async () => {
    const store = fixture(),
      task = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: () => task.promise
    })
    const promise = loader.load(1)
    await tick()
    store.applyBatch([
      { type: 'remove-node', id: 1 },
      { type: 'add-node', node: { id: '1' } }
    ])
    expect(await promise).toMatchObject({
      status: 'cancelled',
      reason: 'source-changed'
    })
    task.resolve(response)
    await tick()
    expect(store.getNode('new')).toBeUndefined()
    loader.dispose()
  })
  it('reports transport errors and lets the caller retry explicitly', async () => {
    const store = fixture(),
      error = new Error('network unavailable')
    let call = 0
    const loader = createNeighborLoader({
      store,
      transport: () => {
        if (++call === 1) throw error
        return response
      }
    })
    expect(await loader.load(1)).toMatchObject({
      status: 'error',
      phase: 'transport',
      error,
      dataCommitted: false
    })
    expect(await loader.retry(1)).toMatchObject({ status: 'success' })
    loader.dispose()
  })
  it.each([
    { input: response, maxResponseNodes: 0, maxResponseEdges: 10 },
    { input: response, maxResponseNodes: 10, maxResponseEdges: 0 },
    {
      input: {
        nodes: [],
        edges: [{ id: 'bad', source: 1, target: 'missing' }]
      },
      maxResponseNodes: 10,
      maxResponseEdges: 10
    }
  ])(
    'rejects oversized/invalid responses before any mutation %s',
    async ({ input, ...limits }) => {
      const store = fixture(),
        before = store.snapshot()
      const loader = createNeighborLoader({
        store,
        transport: () => input,
        ...limits
      })
      expect(await loader.load(1)).toMatchObject({
        status: 'error',
        phase: 'validation',
        dataCommitted: false
      })
      expect(store.snapshot().nodes).toBe(before.nodes)
      expect(store.snapshot().version).toBe(before.version)
      loader.dispose()
    }
  )
  it('places newly added IDs through an app callback after atomic upsert', async () => {
    const store = fixture()
    const place = vi.fn((context: NeighborPlacementContext) => {
      expect(context.isCurrent()).toBe(true)
      expect(context.addedNodeIds).toEqual(['new'])
      store.updateNodePosition('new', { x: 30, y: 40 })
    })
    const loader = createNeighborLoader({
      store,
      transport: () => response,
      place
    })
    expect(await loader.load(1)).toMatchObject({
      status: 'success',
      dataCommitted: true
    })
    expect(place).toHaveBeenCalledTimes(1)
    expect(store.getNode('new')?.position).toEqual({ x: 30, y: 40 })
    loader.dispose()
  })
  it('does not self-invalidate when its own response updates the root', async () => {
    const store = fixture()
    const loader = createNeighborLoader({
      store,
      transport: () => ({ nodes: [{ id: 1, label: 'Loaded root' }] })
    })
    expect(await loader.load(1)).toMatchObject({ status: 'success' })
    expect(store.getNode(1)?.label).toBe('Loaded root')
    loader.dispose()
  })
  it('reports placement failures as already committed data', async () => {
    const store = fixture(),
      error = new Error('placement failed')
    const loader = createNeighborLoader({
      store,
      transport: () => response,
      place: () => {
        throw error
      }
    })
    expect(await loader.load(1)).toMatchObject({
      status: 'error',
      phase: 'placement',
      dataCommitted: true,
      error
    })
    expect(store.getNode('new')).toBeDefined()
    loader.dispose()
  })
  it('cancels during pending placement and exposes a false current guard', async () => {
    const store = fixture(),
      placement = deferred<void>()
    let context: NeighborPlacementContext | undefined
    const loader = createNeighborLoader({
      store,
      transport: () => response,
      place: (received) => {
        context = received
        return placement.promise
      }
    })
    const promise = loader.load(1)
    await tick()
    expect(context?.isCurrent()).toBe(true)
    loader.cancel(1)
    expect(await promise).toMatchObject({
      status: 'cancelled',
      dataCommitted: true
    })
    expect(context?.isCurrent()).toBe(false)
    expect(context?.signal.aborted).toBe(true)
    placement.resolve()
    await tick()
    expect(loader.getPendingCount()).toBe(0)
    loader.dispose()
  })
  it('reports committed data on reentrant cancellation from a publication observer', async () => {
    const store = fixture()
    const loader = createNeighborLoader({ store, transport: () => response })
    const unsubscribe = store.on('graph:changed', () => loader.cancel(1))
    expect(await loader.load(1)).toMatchObject({
      status: 'cancelled',
      dataCommitted: true
    })
    expect(store.getNode('new')).toBeDefined()
    unsubscribe()
    loader.dispose()
  })
  it('reports post-publication observer errors without claiming rollback', async () => {
    const store = fixture(),
      error = new Error('observer failed')
    const loader = createNeighborLoader({ store, transport: () => response })
    const unsubscribe = store.on('graph:changed', () => {
      throw error
    })
    expect(await loader.load(1)).toMatchObject({
      status: 'error',
      phase: 'commit',
      dataCommitted: true,
      error
    })
    expect(store.getNode('new')).toBeDefined()
    unsubscribe()
    loader.dispose()
  })
  it('bounds retained states and evicts only completed roots', async () => {
    const store = fixture()
    store.addNode({ id: 'third' })
    const loader = createNeighborLoader({
      store,
      transport: () => ({ nodes: [] }),
      maxConcurrent: 1,
      maxStates: 2
    })
    await loader.load(1)
    await loader.load('other')
    await loader.load('third')
    expect(loader.getState(1)).toBeUndefined()
    expect(loader.getState('other')?.status).toBe('success')
    expect(loader.getState('third')?.status).toBe('success')
    loader.dispose()
  })
  it('disposes subscriptions and never commits ignored-abort responses', async () => {
    const store = fixture(),
      task = deferred<RawGraph>()
    const loader = createNeighborLoader({
      store,
      transport: () => task.promise
    })
    const promise = loader.load(1)
    await tick()
    loader.dispose()
    loader.dispose()
    expect(await promise).toMatchObject({
      status: 'cancelled',
      reason: 'disposed'
    })
    expect(loader.getState(1)).toBeUndefined()
    expect(() => loader.load(1)).toThrow(GraphError)
    task.resolve(response)
    await tick()
    expect(store.getNode('new')).toBeUndefined()
    expect(loader.getPendingCount()).toBe(0)
  })
  it('rejects unknown roots and releases a pre-transport cancelled slot', async () => {
    const store = fixture(),
      transport = vi.fn(() => response)
    const loader = createNeighborLoader({ store, transport })
    expect(() => loader.load('missing')).toThrow(GraphError)
    const promise = loader.load(1)
    loader.cancel(1)
    await promise
    await tick()
    expect(transport).not.toHaveBeenCalled()
    expect(loader.getPendingCount()).toBe(0)
    loader.dispose()
  })
  it.each([
    { maxConcurrent: 0 },
    { maxConcurrent: 2, maxStates: 1 },
    { maxStates: Infinity },
    { maxResponseNodes: -1 },
    { maxResponseEdges: 1.5 }
  ])('rejects invalid limits %s', (limits) => {
    expect(() =>
      createNeighborLoader({
        store: fixture(),
        transport: () => response,
        ...limits
      })
    ).toThrow(GraphError)
  })
})
