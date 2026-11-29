import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createNeighborLoader } from '@graphspotlight/core'
import {
  createGraphEngine,
  createLayoutUpdateController,
  createLocalGroupLayoutController
} from '@graphspotlight/engine'
import {
  createStableIncrementalLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import { createViewport } from '@graphspotlight/renderer'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

// Functional profile: 2 components, 5 final nodes, 4 directed edges before
// deletion. Existing positions have an exact-zero drift allowance except for
// the explicit drag. Preview jobs cannot move the camera or publish stale data.
it('preserves authority through neighbor loading, drag, groups, resize, removal and a late layout', async () => {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'pin', position: { x: -180, y: 0 } },
        { id: 'drag', position: { x: -30, y: 0 } },
        { id: 'other', position: { x: 260, y: 0 } }
      ],
      edges: [{ id: 'pin-drag', source: 'pin', target: 'drag', directed: true }]
    },
    viewport: createViewport({
      width: 640,
      height: 470,
      zoom: 0.8,
      center: { x: 20, y: -11 }
    })
  })
  let batch = 0
  const updates = createLayoutUpdateController(engine, {
    mode: 'new-nodes',
    fixedNodeIds: ['pin']
  })
  const loader = createNeighborLoader({
    store: engine.store,
    place: updates.place,
    transport: () =>
      ++batch === 1
        ? {
            nodes: [{ id: 'new' }],
            edges: [
              { id: 'drag-new', source: 'drag', target: 'new', directed: true }
            ]
          }
        : {
            nodes: [{ id: 'bridge' }],
            edges: [
              {
                id: 'new-bridge',
                source: 'new',
                target: 'bridge',
                directed: true
              },
              {
                id: 'bridge-other',
                source: 'bridge',
                target: 'other',
                directed: true
              }
            ]
          }
  })
  const groups = createLocalGroupLayoutController(engine, {
    groups: [
      {
        groupId: 'team',
        bounds: { minX: -320, minY: -220, maxX: 180, maxY: 220 }
      }
    ],
    fixedNodeIds: ['pin', 'drag'],
    queueMs: 0
  })
  const camera = engine.getViewport()
  const initial = engine.store.getNode('pin')!.position
  const other = engine.store.getNode('other')!.position
  try {
    engine.setInteractionState({ selectedNodeIds: ['drag'] })
    const first = loader.load('drag')
    await vi.runAllTimersAsync()
    expect(await first).toMatchObject({
      status: 'success',
      dataCommitted: true
    })
    expect(engine.store.getNode('new')?.position).toEqual({
      x: expect.any(Number),
      y: expect.any(Number)
    })

    // The user drag owns its write. Protect the new position as well.
    engine.setInteractionState({
      selectedNodeIds: ['drag'],
      draggingNodeId: 'drag'
    })
    engine.updateNodePosition('drag', { x: -45, y: 18 })
    engine.setInteractionState({ selectedNodeIds: ['drag'] })
    updates.setPolicy({ mode: 'new-nodes', fixedNodeIds: ['pin', 'drag'] })

    engine.setViewGroups({
      groups: [{ id: 'team', nodeIds: ['pin', 'drag'] }],
      collapsedGroupIds: ['team']
    })
    const opened = groups.open('team')
    await vi.runAllTimersAsync()
    expect((await opened.finished).status).toBe('no-op')
    expect(engine.viewSnapshot().nodes.some((node) => node.id === 'drag')).toBe(
      true
    )
    groups.close('team')
    expect(engine.viewSnapshot().nodes.some((node) => node.id === 'drag')).toBe(
      false
    )
    const reopened = groups.open('team')
    await vi.runAllTimersAsync()
    expect((await reopened.finished).status).toBe('no-op')
    groups.measurements.updateNodeMeasurements([
      { id: 'pin', width: 100, height: 65 }
    ])
    await vi.runAllTimersAsync()

    const placed = engine.store.getNode('new')!.position
    const joined = loader.load('other')
    await vi.runAllTimersAsync()
    expect(await joined).toMatchObject({
      status: 'success',
      dataCommitted: true
    })
    expect(engine.store.getNode('bridge')?.position).toEqual({
      x: expect.any(Number),
      y: expect.any(Number)
    })
    expect(engine.store.getNode('new')?.position).toEqual(placed)
    expect(engine.snapshot().edges.map((edge) => edge.id)).toEqual([
      'pin-drag',
      'drag-new',
      'new-bridge',
      'bridge-other'
    ])

    let deliver!: (candidate: LayoutResult) => void
    const pending = new Promise<LayoutResult>((resolve) => {
      deliver = resolve
    })
    const run = vi.fn(() => pending)
    const late = engine.startLayoutPreview({
      name: 'delayed test delivery',
      run
    })
    expect(run).toHaveBeenCalledTimes(1)
    const terminal = expect(late.finished).rejects.toThrow()
    engine.setViewFilters([
      {
        id: 'other-only',
        kind: 'node-filter',
        predicate: (node) => node.id === 'other'
      }
    ])
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([
      'other'
    ])
    engine.store.applyBatch([
      { type: 'remove-node', id: 'new' },
      { type: 'remove-node', id: 'bridge' }
    ])
    engine.setViewFilters([])
    const afterDeletion = engine.snapshot()
    deliver({
      positions: [
        { id: 'pin', key: 'pin', position: { x: 999, y: 999 } },
        { id: 'bridge', key: 'bridge', position: { x: 999, y: 999 } }
      ],
      bounds: null
    })
    await terminal
    await vi.runAllTimersAsync()
    expect(late.getState().status).toBe('stale')
    expect(engine.snapshot()).toEqual(afterDeletion)
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.store.getNode('pin')?.position).toEqual(initial)
    expect(engine.store.getNode('other')?.position).toEqual(other)
    expect(engine.store.getNode('drag')?.position).toEqual({ x: -45, y: 18 })
    expect(loader.getPendingCount()).toBe(0)
  } finally {
    loader.dispose()
    updates.dispose()
    groups.dispose()
    engine.destroy()
    await vi.runAllTimersAsync()
    expect(vi.getTimerCount()).toBe(0)
  }
})

it('reports a movable-capacity limit without presenting or committing a partial patch', async () => {
  const engine = createGraphEngine({
    graph: {
      nodes: [{ id: 'protected', position: { x: 0, y: 0 } }, { id: 'new' }]
    }
  })
  const before = engine.snapshot()
  const layout = createStableIncrementalLayout({ limits: { movableNodes: 0 } })
  try {
    const job = engine.startLayoutPreview(layout)
    await expect(job.ready).rejects.toThrow(/movable-capacity/)
    await expect(job.finished).rejects.toThrow(/movable-capacity/)
    expect(layout.getReport()).toMatchObject({
      status: 'limited',
      reason: 'movable-capacity'
    })
    expect(job.getState().positions).toEqual([])
    expect(engine.snapshot()).toEqual(before)
  } finally {
    layout.dispose()
    engine.destroy()
    await vi.runAllTimersAsync()
    expect(vi.getTimerCount()).toBe(0)
  }
})
