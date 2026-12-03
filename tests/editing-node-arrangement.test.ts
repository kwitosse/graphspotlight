import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createForceSimulation } from '@graphspotlight/layouts'
import {
  commitNodeArrangement,
  createEditHistory,
  planNodeArrangement,
  type NodeArrangementRequest
} from '@graphspotlight/editing'

function fixture() {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 0, position: { x: -150, y: -50 } },
        { id: 'api', position: { x: -70, y: 8 } },
        { id: 'cache', position: { x: 60, y: -50 } },
        {
          id: 'store',
          position: { x: 170, y: 56 },
          attributes: { 'graphora:nodeSize': { width: 40, height: 36 } }
        },
        { id: 'outside', position: { x: -50, y: -52 } },
        { id: 'unplaced' }
      ],
      edges: []
    }
  })
  engine.updateNodeMeasurements([
    { id: 0, width: 60, height: 34 },
    { id: 'api', width: 40, height: 30 },
    { id: 'cache', width: 80, height: 52 },
    { id: 'store', width: 200, height: 200 }
  ])
  return engine
}

const distribute = {
  kind: 'distribute',
  axis: 'x',
  nodeIds: ['store', 'cache', 'api', '0', 0],
  fixedNodeIds: ['cache', 'outside']
} satisfies NodeArrangementRequest

const align = {
  ...distribute,
  kind: 'align',
  axis: 'y',
  align: 'start',
  anchorId: 0
} satisfies NodeArrangementRequest

function planned(
  engine: ReturnType<typeof fixture>,
  request: NodeArrangementRequest
) {
  const result = planNodeArrangement(engine, request)
  if (!result.ok) throw new Error(result.message)
  return result.plan
}

describe('public node arrangement', () => {
  it('aligns measured edges at a fixed numeric anchor, independently of camera zoom and pan', () => {
    const engine = fixture()
    const initial = engine.snapshot()
    const initialPlan = planNodeArrangement(engine, align)
    expect(initialPlan).toMatchObject({
      ok: true,
      plan: {
        baseVersion: initial.version,
        guide: { kind: 'align', axis: 'y', coordinate: -67 }
      }
    })
    if (!initialPlan.ok) throw new Error(initialPlan.message)
    const one = initialPlan.plan
    expect(one.guide).toEqual({ kind: 'align', axis: 'y', coordinate: -67 })
    expect(one.operations).toEqual([
      {
        type: 'update-node-position',
        id: 'store',
        position: { x: 170, y: -49 }
      },
      { type: 'update-node-position', id: 'api', position: { x: -70, y: -52 } }
    ])
    engine.setViewport({ zoom: 2.5, center: { x: 110, y: -90 } })
    expect(planned(engine, align)).toEqual(one)
    expect(engine.snapshot()).toEqual(initial)

    const publications: unknown[] = []
    engine.store.on('graph:batch-applied', (event) => publications.push(event))
    expect(commitNodeArrangement(engine.store, one)).toMatchObject({
      ok: true,
      result: { operationCount: 2, affectedNodeIds: ['store', 'api'] }
    })
    expect(publications).toHaveLength(1)
    expect(engine.store.getNode(0)?.position).toEqual({ x: -150, y: -50 })
    expect(engine.store.getNode('cache')?.position).toEqual({ x: 60, y: -50 })
    expect(engine.store.getNode('outside')?.position).toEqual({
      x: -50,
      y: -52
    })
    expect(planned(engine, align).operations).toEqual([])
    engine.destroy()
  })

  it('supports left edges and both center axes, and rejects intersecting moved bodies', () => {
    const engine = fixture()
    const left = { ...align, axis: 'x', nodeIds: [0, 'api'] } as const
    expect(planned(engine, left).operations[0]?.position).toEqual({
      x: -160,
      y: 8
    })
    expect(
      planned(engine, { ...left, align: 'center' }).operations[0]?.position
    ).toEqual({ x: -150, y: 8 })
    expect(
      planned(engine, { ...align, align: 'center' }).operations.map(
        ({ position }) => position?.y
      )
    ).toEqual([-50, -50])
    engine.store.updateNodePosition('api', { x: -70, y: -50 })
    const before = engine.snapshot()
    expect(planNodeArrangement(engine, left)).toMatchObject({
      ok: false,
      reason: 'overlap'
    })
    expect(engine.snapshot()).toEqual(before)
    // The projected intervals touch at y=-33 and are allowed.
    engine.store.updateNodePosition('api', { x: -70, y: -18 })
    expect(planNodeArrangement(engine, left).ok).toBe(true)
    engine.destroy()
  })

  it('equalizes edge gaps with unequal widths and a compatible interior pin in one undoable edit', () => {
    const engine = fixture()
    const history = createEditHistory(engine.store)
    const before = engine.snapshot().nodes
    const plan = planned(engine, distribute)
    expect(plan.guide).toEqual({ kind: 'distribute', axis: 'x', gap: 50 })
    expect(plan.operations).toEqual([
      { type: 'update-node-position', id: 'api', position: { x: -50, y: 8 } }
    ])
    expect(history.commitNodeArrangement(plan)).toMatchObject({
      ok: true,
      result: { operationCount: 1 }
    })
    expect(history.getState()).toMatchObject({
      undoCount: 1,
      undoLabel: 'Distribute nodes'
    })
    const after = engine.snapshot().nodes
    const noChange = planned(engine, distribute)
    const version = engine.store.getVersion()
    expect(history.commitNodeArrangement(noChange)).toMatchObject({
      ok: true,
      result: { operationCount: 0 }
    })
    expect(engine.store.getVersion()).toBe(version)
    expect(history.getState().undoCount).toBe(1)
    expect(history.undo().ok).toBe(true)
    expect(engine.snapshot().nodes).toEqual(before)
    expect(history.redo().ok).toBe(true)
    expect(engine.snapshot().nodes).toEqual(after)
    history.dispose()
    engine.destroy()
  })

  it('distributes vertically and refuses insufficient space or incompatible pins', () => {
    const engine = fixture()
    const vertical = {
      ...distribute,
      axis: 'y',
      nodeIds: [0, 'api', 'store']
    } as const
    const plan = planned(engine, vertical)
    expect(plan.guide).toEqual({ kind: 'distribute', axis: 'y', gap: 20.5 })
    expect(plan.operations[0]?.position).toEqual({ x: -70, y: 2.5 })
    engine.store.updateNodePosition('cache', { x: 61, y: -50 })
    expect(planNodeArrangement(engine, distribute)).toMatchObject({
      ok: false,
      reason: 'fixed-spacing'
    })
    expect(
      planNodeArrangement(engine, { ...distribute, axis: 'y' })
    ).toMatchObject({
      ok: false,
      reason: 'overlap'
    })
    expect(
      planNodeArrangement(engine, { ...align, nodeIds: [0, 'unplaced'] })
    ).toMatchObject({
      ok: false,
      reason: 'missing-geometry'
    })
    expect(
      planNodeArrangement(engine, { ...align, anchorId: 'outside' })
    ).toMatchObject({
      ok: false,
      reason: 'invalid-anchor'
    })
    expect(
      planNodeArrangement(engine, { ...distribute, nodeIds: [0, '0', 'api'] })
    ).toMatchObject({
      ok: false,
      reason: 'insufficient-selection'
    })
    engine.destroy()
  })

  it('refuses a foreign store, stale measurements, a concurrent edit and an undo conflict', () => {
    const engine = fixture()
    const other = fixture()
    const history = createEditHistory(engine.store)
    const before = planned(engine, align)
    expect(commitNodeArrangement(other.store, before)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    other.destroy()

    const open = history.begin('Drag')
    expect(history.commitNodeArrangement(before)).toMatchObject({
      ok: false,
      reason: 'busy'
    })
    open.end()
    engine.updateNodeMeasurements([{ id: 'api', width: 40, height: 32 }])
    expect(history.commitNodeArrangement(before)).toMatchObject({
      ok: false,
      reason: 'stale'
    })

    const beforeMove = planned(engine, align)
    engine.store.updateNodePosition('api', { x: -72, y: 9 })
    expect(commitNodeArrangement(engine.store, beforeMove)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    expect(history.getState().undoCount).toBe(0)
    expect(engine.store.getNode('store')?.position).toEqual({ x: 170, y: 56 })

    expect(history.commitNodeArrangement(planned(engine, align)).ok).toBe(true)
    engine.store.applyBatch([
      { type: 'update-node-label', id: 'api', label: 'Edited outside history' }
    ])
    const edited = engine.snapshot()
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(engine.snapshot()).toEqual(edited)
    history.dispose()
    engine.destroy()
  })

  it('allows fractional projected edges to touch and refuses positive overlap', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'anchor', position: { x: 120.2, y: -70 } },
          { id: 'moving', position: { x: 110, y: 0 } },
          { id: 'pinned', position: { x: 160.6, y: 0 } }
        ],
        edges: []
      }
    })
    engine.updateNodeMeasurements(
      ['anchor', 'moving', 'pinned'].map((id) => ({
        id,
        width: 40.4,
        height: 40.4
      }))
    )
    const request = {
      kind: 'align',
      align: 'center',
      axis: 'x',
      nodeIds: ['anchor', 'moving', 'pinned'],
      anchorId: 'anchor',
      fixedNodeIds: ['pinned']
    } as const
    const touching = planned(engine, request)
    expect(touching.operations[0]?.position).toEqual({ x: 120.2, y: 0 })
    engine.store.updateNodePosition('pinned', { x: 160.59, y: 0 })
    expect(planNodeArrangement(engine, request)).toMatchObject({
      ok: false,
      reason: 'overlap'
    })
    engine.destroy()
  })

  it('distributes representable gaps identically near zero and at a translated origin', () => {
    for (const origin of [0, 2 ** 50, -(2 ** 50)]) {
      const engine = createGraphEngine({
        graph: {
          nodes: [
            { id: 'first', position: { x: origin, y: 0 } },
            { id: 'middle', position: { x: origin + 24.25, y: 0 } },
            { id: 'last', position: { x: origin + 50, y: 0 } }
          ],
          edges: []
        }
      })
      engine.updateNodeMeasurements([
        { id: 'first', width: 10.125, height: 10 },
        { id: 'middle', width: 9.875, height: 10 },
        { id: 'last', width: 10.125, height: 10 }
      ])
      const request = {
        kind: 'distribute',
        axis: 'x',
        nodeIds: ['first', 'middle', 'last']
      } as const
      expect(
        planNodeArrangement(engine, { ...request, fixedNodeIds: ['middle'] })
      ).toMatchObject({
        ok: false,
        reason: 'fixed-spacing'
      })
      const plan = planned(engine, request)
      expect(plan.guide).toEqual({ kind: 'distribute', axis: 'x', gap: 15 })
      expect(commitNodeArrangement(engine.store, plan)).toMatchObject({
        ok: true,
        result: { operationCount: 1 }
      })
      const middle = engine.store.getNode('middle')!.position!.x
      expect([middle - origin - 10, origin + 50 - middle - 10]).toEqual([
        15, 15
      ])
      expect(planned(engine, request).operations).toEqual([])
      engine.destroy()
    }
  })

  it('rejects plans made before a simulation pin is released without a source write', async () => {
    const engine = fixture()
    const history = createEditHistory(engine.store)
    const simulation = engine.startSimulation(createForceSimulation(), {
      fixedNodeIds: ['api'],
      preview: false
    })
    expect(engine.canDragNode('api')).toBe(false)
    const pinned = planned(engine, align)
    expect(pinned.operations.map(({ id }) => id)).toEqual(['store'])
    simulation.cancel()
    await simulation.finished
    expect(engine.canDragNode('api')).toBe(true)
    expect(engine.store.getVersion()).toBe(pinned.baseVersion)
    expect(commitNodeArrangement(engine.store, pinned)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    expect(history.commitNodeArrangement(pinned)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
    const updated = planned(engine, align)
    expect(updated.operations.map(({ id }) => id)).toEqual(['store', 'api'])
    expect(history.commitNodeArrangement(updated).ok).toBe(true)
    history.dispose()
    engine.destroy()
  })

  it('keeps synchronous listener updates outside arrangement undo and redo', () => {
    const engine = fixture()
    const { store } = engine
    const history = createEditHistory(store)
    const foreign = { x: 555, y: 777 }
    const unlisten = store.on('graph:batch-applied', () => {
      unlisten()
      expect(history.undo()).toMatchObject({ ok: false, reason: 'busy' })
      store.updateNodePosition('outside', foreign)
    })
    expect(history.commitNodeArrangement(planned(engine, align)).ok).toBe(true)
    expect(history.undo().ok).toBe(true)
    expect(store.getNode('api')?.position).toEqual({ x: -70, y: 8 })
    expect(store.getNode('outside')?.position).toEqual(foreign)
    expect(history.redo().ok).toBe(true)
    expect(store.getNode('api')?.position).toEqual({ x: -70, y: -52 })
    expect(store.getNode('outside')?.position).toEqual(foreign)
    history.dispose()
    engine.destroy()
  })

  it('refuses undo when a batch listener modifies an arranged node after publication', () => {
    const engine = fixture()
    const { store } = engine
    const history = createEditHistory(store)
    const unlisten = store.on('graph:batch-applied', () => {
      unlisten()
      store.applyBatch([
        { type: 'update-node-label', id: 'api', label: 'Listener edit' }
      ])
      store.updateNodePosition('outside', { x: 555, y: 777 })
    })
    expect(history.commitNodeArrangement(planned(engine, align)).ok).toBe(true)
    const after = store.snapshot()
    expect(history.undo()).toMatchObject({ ok: false, reason: 'conflict' })
    expect(store.snapshot()).toEqual(after)
    history.dispose()
    engine.destroy()
  })

  it('records published arrangement positions even when a batch listener throws', () => {
    const engine = fixture()
    const { store } = engine
    const history = createEditHistory(store)
    const failure = new Error('Batch listener failed')
    const unlisten = store.on('graph:batch-applied', () => {
      unlisten()
      throw failure
    })
    const plan = planned(engine, align)
    let thrown: unknown
    try {
      history.commitNodeArrangement(plan)
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBe(failure)
    expect(store.getVersion()).toBe(plan.baseVersion + 1)
    expect(store.getNode('api')?.position).toEqual({ x: -70, y: -52 })
    expect(history.getState()).toMatchObject({ recording: false, undoCount: 1 })
    expect(history.undo().ok).toBe(true)
    expect(store.getNode('api')?.position).toEqual({ x: -70, y: 8 })
    expect(history.redo().ok).toBe(true)
    expect(store.getNode('api')?.position).toEqual({ x: -70, y: -52 })
    history.dispose()
    engine.destroy()
  })
  it('accepts a pinned interior node at the exact world position produced by distribution', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [1000, 1020, 1060, 1100].map((x, index) => ({
          id: index,
          position: { x, y: 0 }
        })),
        edges: []
      }
    })
    engine.updateNodeMeasurements(
      [0, 1, 2, 3].map((id) => ({ id, width: 10, height: 10 }))
    )
    const request = {
      kind: 'distribute',
      axis: 'x',
      nodeIds: [0, 1, 2, 3]
    } as const
    expect(
      commitNodeArrangement(engine.store, planned(engine, request)).ok
    ).toBe(true)
    expect(engine.store.getNode(1)?.position?.x).toBe(1033.3333333333333)

    const pinnedRequest = { ...request, fixedNodeIds: [1] }
    expect(planned(engine, pinnedRequest).operations).toEqual([])
    engine.store.updateNodePosition(2, { x: 1060, y: 0 })
    expect(
      planned(engine, pinnedRequest).operations.map(({ id }) => id)
    ).toEqual([2])

    engine.store.updateNodePosition(1, { x: 1033.3333333333335, y: 0 })
    expect(planNodeArrangement(engine, pinnedRequest)).toMatchObject({
      ok: false,
      reason: 'fixed-spacing'
    })
    engine.destroy()
  })

  it('detects a 0.125 world-unit overlap on either axis at translated origins', () => {
    for (const origin of [0, 2 ** 50, -(2 ** 50)]) {
      for (const axis of ['x', 'y'] as const) {
        const point = (x: number, y: number) =>
          axis === 'x'
            ? { x: origin + x, y: origin + y }
            : { x: origin + y, y: origin + x }
        const engine = createGraphEngine({
          graph: {
            nodes: [
              { id: 'anchor', position: point(0, -90) },
              { id: 'moving', position: point(-60, 0) },
              { id: 'pinned', position: point(40, 0) }
            ],
            edges: []
          }
        })
        engine.updateNodeMeasurements(
          ['anchor', 'moving', 'pinned'].map((id) => ({
            id,
            width: 40.125,
            height: 40.125
          }))
        )
        const request = {
          kind: 'align',
          align: 'center',
          axis,
          nodeIds: ['anchor', 'moving', 'pinned'],
          anchorId: 'anchor',
          fixedNodeIds: ['pinned']
        } as const
        expect(planNodeArrangement(engine, request)).toMatchObject({
          ok: false,
          reason: 'overlap'
        })
        // Put the overlap on the sweep axis as well.
        engine.store.updateNodePosition('pinned', point(0, 40))
        expect(planNodeArrangement(engine, request)).toMatchObject({
          ok: false,
          reason: 'overlap'
        })
        engine.destroy()
      }
    }
  })
})
