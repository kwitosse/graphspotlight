import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNeighborLoader, type RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createLayoutUpdateController,
  type LayoutUpdatePolicy
} from '@graphspotlight/engine'
import {
  IncrementalLayout,
  LocalInsertionLayout,
  DEFAULT_LOCAL_INSERTION_LIMITS
} from '@graphspotlight/layouts'

const cleanups: Array<() => void> = []
beforeEach(() => vi.useFakeTimers())
afterEach(async () => {
  cleanups
    .splice(0)
    .reverse()
    .forEach((cleanup) => cleanup())
  await vi.runAllTimersAsync()
  expect(vi.getTimerCount()).toBe(0)
  vi.useRealTimers()
  vi.restoreAllMocks()
})
function setup(
  policy: LayoutUpdatePolicy = {},
  graph: RawGraph = {
    nodes: [
      {
        id: 'old',
        label: 'Keep this complete source record',
        data: { role: 'gateway' },
        attributes: { team: 'edge' },
        position: { x: 0, y: 0 }
      },
      { id: 'new', position: { x: 0, y: 0 } }
    ],
    edges: [{ source: 'old', target: 'new' }]
  }
) {
  const engine = createGraphEngine({ graph }),
    updates = createLayoutUpdateController(engine, policy),
    positions = vi.fn(),
    start = vi.spyOn(engine, 'startLayout')
  engine.on('node:positions-updated', positions)
  cleanups.push(
    () => engine.destroy(),
    () => updates.dispose()
  )
  return { engine, updates, positions, start }
}
describe('opt-in bounded insertion controller', () => {
  it('reuses copied asymmetric measurement padding in the scoped geometry producer', async () => {
    const padding = { top: 3, right: 17, bottom: 5, left: 11 },
      { updates, engine } = setup(
        { insertion: {}, measureNodes: { padding } },
        {
          nodes: [
            { id: 'old', position: { x: 0, y: 0 } },
            { id: 'new', position: { x: 300, y: 200 } }
          ]
        }
      )
    padding.right = 999
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect((await job.finished).status).toBe('no-op')
    expect(
      engine
        .getLayoutGeometry()!
        .nodes.every(
          (node) =>
            JSON.stringify(node.padding) ===
            JSON.stringify({ top: 3, right: 17, bottom: 5, left: 11 })
        )
    ).toBe(true)
  })
  it('keeps equivalent default padding inert and validates invalid padding before policy replacement', async () => {
    const { updates } = setup({ insertion: {} })
    const job = updates.request({ addedNodeIds: ['new'] }),
      pending = updates.getState()
    updates.setPolicy({ insertion: {}, measureNodes: { padding: 8 } })
    expect(updates.getState()).toBe(pending)
    expect(() =>
      updates.setPolicy({ insertion: {}, measureNodes: { padding: -1 } })
    ).toThrow()
    expect(() =>
      updates.setPolicy({
        insertion: {},
        measureNodes: { padding: (() => 8) as never }
      })
    ).toThrow()
    expect(updates.getState()).toBe(pending)
    await vi.runAllTimersAsync()
    expect((await job.finished).status).toBe('conflict')
    updates.setPolicy({
      insertion: {},
      measureNodes: { padding: { top: 8, right: 20, bottom: 12, left: 4 } }
    })
    expect(updates.getState().policyRevision).toBe(1)
  })
  it('keeps the legacy offered-position shortcut and zero insertion work by default', async () => {
    const insertion = vi.spyOn(LocalInsertionLayout.prototype, 'run'),
      { updates, start } = setup()
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({ status: 'no-op' })
    expect(updates.getState().insertion).toBeUndefined()
    expect(start).not.toHaveBeenCalled()
    expect(insertion).not.toHaveBeenCalled()
  })
  it('checks an offered-only new collision rather than falsely taking the no-movable shortcut', async () => {
    const { updates, engine, positions } = setup({ insertion: {} }),
      before = structuredClone(engine.snapshot()),
      camera = engine.getViewport()
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'conflict',
      authoritativeCount: 1,
      insertion: {
        status: 'conflict',
        authoritativeCount: 1,
        affectedVerification: 'unknown'
      }
    })
    expect(engine.snapshot()).toEqual(before)
    expect(engine.getViewport()).toBe(camera)
    expect(positions).not.toHaveBeenCalled()
  })
  it('verifies an offered-only clear addition and truthfully resolves no-op', async () => {
    const { updates, positions, start } = setup(
      { insertion: {} },
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 300, y: 200 } }
        ]
      }
    )
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'no-op',
      reason: 'verified-no-movement',
      authoritativeCount: 1,
      insertion: {
        status: 'no-op',
        affectedVerification: 'complete',
        affectedOverlaps: 0
      }
    })
    expect(start).toHaveBeenCalledTimes(1)
    expect(positions).not.toHaveBeenCalled()
  })
  it('releases only the permitted local neighbor and preserves metadata/camera', async () => {
    const { updates, engine, positions, start } = setup({
        mode: 'local',
        releaseNodeIds: ['old'],
        insertion: { maxLocalDisplacement: 100 }
      }),
      camera = engine.getViewport()
    const job = updates.request({ addedNodeIds: ['new'], anchorNodeId: 'old' })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'applied',
      movedCount: 1,
      movedNodeIds: ['old'],
      insertion: {
        status: 'space-created',
        movedOldKeys: ['old'],
        stage: 2,
        affectedOverlaps: 0
      }
    })
    expect(positions).toHaveBeenCalledTimes(1)
    expect(start).toHaveBeenCalledTimes(1)
    expect(engine.store.getNode('new')?.position).toEqual({ x: 0, y: 0 })
    expect(engine.store.getNode('old')).toMatchObject({
      label: 'Keep this complete source record',
      data: { role: 'gateway' },
      attributes: { team: 'edge' }
    })
    expect(engine.getViewport()).toBe(camera)
  })
  it.each(['pin', 'controlled', 'outside-hop'] as const)(
    'does not silently free %s obstacles',
    async (kind) => {
      const { updates, engine, positions } = setup({
        mode: 'local',
        releaseNodeIds: ['old'],
        fixedNodeIds: kind === 'pin' ? ['old'] : [],
        controlledNodeIds: kind === 'controlled' ? ['old'] : [],
        maxHops: kind === 'outside-hop' ? 0 : 1,
        insertion: { maxLocalDisplacement: 100 }
      })
      const job = updates.request({ addedNodeIds: ['new'] })
      await vi.runAllTimersAsync()
      expect((await job.finished).status).toBe('conflict')
      expect(engine.store.getNode('old')?.position).toEqual({ x: 0, y: 0 })
      expect(positions).not.toHaveBeenCalled()
    }
  )
  it('keeps hidden-only source additions as an explicit no-op without solver work', async () => {
    const insertion = vi.spyOn(LocalInsertionLayout.prototype, 'run'),
      { updates, engine, start } = setup({ insertion: {} })
    engine.setViewFilters([
      {
        id: 'held-only',
        kind: 'node-filter',
        predicate: (node) => node.key === 'old'
      }
    ])
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'no-op',
      hiddenCount: 1,
      reason: 'hidden-additions'
    })
    expect(start).not.toHaveBeenCalled()
    expect(insertion).not.toHaveBeenCalled()
  })
  it('maps exact work exhaustion to limited with no position publication', async () => {
    const { updates, positions } = setup(
      { insertion: { limits: { pairChecks: 0 } } },
      {
        nodes: [
          { id: 'old', position: { x: 0, y: 0 } },
          { id: 'new', position: { x: 300, y: 200 } }
        ]
      }
    )
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'limited',
      reason: 'pair-budget',
      insertion: {
        status: 'limited',
        affectedVerification: 'unknown',
        pairChecks: 0
      }
    })
    expect(positions).not.toHaveBeenCalled()
  })
  it('preserves real loader data commit while explaining insertion failure in placement', async () => {
    const { updates, engine, positions } = setup(
      { insertion: {} },
      { nodes: [{ id: 'old', label: 'Anchor', position: { x: 0, y: 0 } }] }
    )
    const loader = createNeighborLoader({
      store: engine.store,
      place: updates.place,
      transport: async () => ({
        nodes: [{ id: 'new', position: { x: 0, y: 0 } }],
        edges: [{ id: 'loaded-edge', source: 'old', target: 'new' }]
      })
    })
    cleanups.push(() => loader.dispose())
    const request = loader.load('old')
    await vi.runAllTimersAsync()
    expect(await request).toMatchObject({
      status: 'error',
      phase: 'placement',
      dataCommitted: true
    })
    expect(engine.snapshot().nodes).toHaveLength(2)
    expect(engine.store.getNode('old')?.label).toBe('Anchor')
    expect(updates.getState()).toMatchObject({
      status: 'conflict',
      insertion: { status: 'conflict' }
    })
    expect(positions).not.toHaveBeenCalled()
  })
  it('preserves unexpected seed errors instead of turning them into conflict/empty success', async () => {
    const failure = new Error('original seed failure')
    vi.spyOn(IncrementalLayout.prototype, 'run').mockRejectedValue(failure)
    const { updates, positions } = setup(
      { insertion: {} },
      { nodes: [{ id: 'new' }] }
    )
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    await expect(job.finished).rejects.toBe(failure)
    expect(updates.getState()).toMatchObject({
      status: 'error',
      insertion: { status: 'error' }
    })
    expect(positions).not.toHaveBeenCalled()
  })
  it('normalizes equal insertion settings and validates changes before cancelling admitted work', async () => {
    const settings = { maxLocalDisplacement: 20, limits: { pairChecks: 99 } },
      { updates } = setup({ insertion: settings })
    const job = updates.request({ addedNodeIds: ['new'] }),
      pending = updates.getState()
    updates.setPolicy({
      insertion: {
        maxLocalDisplacement: 20,
        candidateStep: 32,
        limits: { ...DEFAULT_LOCAL_INSERTION_LIMITS, pairChecks: 99 }
      }
    })
    expect(updates.getState()).toBe(pending)
    expect(() =>
      updates.setPolicy({ insertion: { candidateStep: 0 } })
    ).toThrow()
    expect(updates.getState()).toBe(pending)
    settings.maxLocalDisplacement = 1000
    settings.limits.pairChecks = 0
    await vi.runAllTimersAsync()
    expect((await job.finished).status).toBe('conflict')
    expect(updates.getState().policyRevision).toBe(0)
    updates.setPolicy({ insertion: { maxLocalDisplacement: 100 } })
    expect(updates.getState().policyRevision).toBe(1)
  })
  it('an insertion key limit rejects before Engine ownership and leaves the source intact', async () => {
    const { updates, engine, start } = setup({
        insertion: { limits: { movableNodes: 0 } }
      }),
      before = structuredClone(engine.snapshot())
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'limited',
      insertion: { status: 'limited' }
    })
    expect(start).not.toHaveBeenCalled()
    expect(engine.snapshot()).toEqual(before)
  })
  it('empty insertion requests do not move released old nodes or launch numerical jobs', async () => {
    const seed = vi.spyOn(IncrementalLayout.prototype, 'run'),
      { updates, engine, positions, start } = setup({
        mode: 'local',
        releaseNodeIds: ['old'],
        insertion: { maxLocalDisplacement: 100 }
      })
    const before = structuredClone(engine.snapshot()),
      job = updates.request({ addedNodeIds: [], anchorNodeId: 'old' })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'no-op',
      reason: 'no-additions'
    })
    expect(updates.getState().insertion).toBeUndefined()
    expect(start).not.toHaveBeenCalled()
    expect(seed).not.toHaveBeenCalled()
    expect(positions).not.toHaveBeenCalled()
    expect(engine.snapshot()).toEqual(before)
  })
  it('a policy change during acquisition settles the old job without replacing the newer idle policy', async () => {
    const { updates, engine, positions } = setup(
      { insertion: {} },
      { nodes: [{ id: 'new' }] }
    )
    engine.onAnyLifecycle((event) => {
      if (event.type === 'layout:started')
        updates.setPolicy({
          mode: 'new-nodes',
          insertion: { maxLocalDisplacement: 100 }
        })
    })
    const job = updates.request({ addedNodeIds: ['new'] })
    await vi.runAllTimersAsync()
    expect(await job.finished).toMatchObject({
      status: 'cancelled',
      policyRevision: 0,
      mode: 'manual'
    })
    expect(updates.getState()).toMatchObject({
      status: 'idle',
      policyRevision: 1,
      mode: 'new-nodes'
    })
    expect(positions).not.toHaveBeenCalled()
  })
})
