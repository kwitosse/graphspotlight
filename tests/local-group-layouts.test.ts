import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createLocalGroupLayoutController,
  groupViewNodeId
} from '@graphora/engine'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const c of cleanups.splice(0).reverse()) c()
  vi.useRealTimers()
})
function setup(extra: Record<string, unknown> = {}) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 160, y: 0 } },
        { id: 'outside', position: { x: 500, y: 0 } },
        { id: 'new' }
      ],
      edges: [{ id: 'external', source: 'a', target: 'outside' }]
    },
    viewGroups: {
      groups: [
        { id: 'parent', nodeIds: ['a', 'b'] },
        { id: 'child', parentId: 'parent', nodeIds: ['new'] }
      ],
      collapsedGroupIds: ['parent', 'child']
    }
  })
  const controller = createLocalGroupLayoutController(engine, {
    groups: [
      {
        groupId: 'parent',
        bounds: { minX: -300, minY: -300, maxX: 350, maxY: 300 },
        releaseNodeIds: ['a', 'b']
      },
      {
        groupId: 'child',
        bounds: { minX: -300, minY: -300, maxX: 350, maxY: 300 }
      }
    ],
    fixedNodeIds: ['a'],
    queueMs: 0,
    ...extra
  })
  cleanups.push(
    () => engine.destroy(),
    () => controller.dispose()
  )
  return { engine, controller }
}
async function settle() {
  await vi.runAllTimersAsync()
}

describe('explicit local world-space group regions', () => {
  it('preserves known source/view positions, nested membership, selection and camera on repeated opening', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('parent'), position: { x: 30, y: 40 } },
      { id: groupViewNodeId('child'), position: { x: 70, y: 80 } }
    ])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['a']
    })
    const camera = engine.getViewport(),
      source = engine.snapshot()
    for (let i = 0; i < 5; i++) {
      const job = controller.open('parent')
      await settle()
      expect((await job.finished).status).toBe('no-op')
      expect(
        engine
          .viewSnapshot()
          .nodes.some((n) => n.key === groupViewNodeId('child'))
      ).toBe(true)
      controller.close('parent')
    }
    expect(engine.snapshot()).toEqual(source)
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(
      engine
        .viewSnapshot()
        .nodes.find((n) => n.key === groupViewNodeId('parent'))?.position
    ).toEqual({ x: 30, y: 40 })
  })
  it('seeds a first unpositioned synthetic child near the group anchor without writing it to source', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('parent'), position: { x: 30, y: 40 } }
    ])
    const before = engine.snapshot(),
      camera = engine.getViewport()
    const job = controller.open('parent')
    await settle()
    const result = await job.finished
    expect(result.status, result.reason ?? '').toBe('applied')
    const point = engine
      .viewSnapshot()
      .nodes.find((n) => n.key === groupViewNodeId('child'))!.position!
    expect(Math.hypot(point.x - 30, point.y - 40)).toBeLessThan(300)
    expect(engine.snapshot()).toEqual(before)
    expect(engine.getViewport()).toEqual(camera)
    expect(
      engine.snapshot().nodes.some((n) => n.key === groupViewNodeId('child'))
    ).toBe(false)
  })
  it('opens nested unknown source members through the same engine path and preserves external edges', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    let job = controller.open('parent')
    await settle()
    await job.finished
    job = controller.open('child')
    await settle()
    expect(await job.finished).toMatchObject({ status: 'applied' })
    expect(engine.store.getNode('new')!.position).not.toBeNull()
    expect(engine.store.getNode('outside')!.position).toEqual({ x: 500, y: 0 })
    expect(engine.store.getNode('a')!.position).toEqual({ x: 0, y: 0 })
    expect(engine.snapshot().edges.map((e) => e.id)).toEqual(['external'])
  })
  it('rejects a queued first opening after a filter change or member deletion', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    const job = controller.open('parent')
    engine.setViewFilters([
      { id: 'filter', kind: 'node-filter', predicate: (n) => n.id !== 'new' }
    ])
    engine.store.applyBatch([{ type: 'remove-node', id: 'new' }])
    await settle()
    expect((await job.finished).status).toBe('stale')
    expect(engine.store.getNode('new')).toBeUndefined()
    expect(engine.store.getNode('a')!.position).toEqual({ x: 0, y: 0 })
  })
  it('coalesces measured changes and explains a card too large for its region without position writes', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup({ requireMeasurements: true })
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('child'), position: { x: 80, y: 100 } }
    ])
    const open = controller.open('parent')
    await settle()
    await open.finished
    const before = engine.snapshot(),
      start = vi.spyOn(engine, 'startLayout')
    const host = controller.measurements
    host.updateNodeMeasurements(
      engine
        .viewSnapshot()
        .nodes.map((n) => ({ id: n.id, width: 60, height: 40 }))
    )
    host.updateNodeMeasurements([{ id: 'b', width: 800, height: 40 }])
    await settle()
    expect(start).toHaveBeenCalledTimes(1)
    expect(controller.getState()).toMatchObject({
      status: 'conflict',
      reason: 'region-too-small'
    })
    expect(engine.snapshot()).toEqual(before)
    host.updateNodeMeasurements([{ id: 'b', width: 800, height: 40 }])
    await settle()
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('bounds resize repair of released siblings while fixed and controlled coordinates win', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup({
      controlledNodeIds: ['outside'],
      insertion: { maxLocalDisplacement: 100 }
    })
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('child'), position: { x: 80, y: 150 } }
    ])
    const opened = controller.open('parent')
    await settle()
    await opened.finished
    engine.updateNodeMeasurements(
      engine
        .viewSnapshot()
        .nodes.map((n) => ({ id: n.id, width: 60, height: 40 }))
    )
    engine.updateNodeMeasurements([{ id: 'a', width: 300, height: 40 }])
    const job = controller.repair('parent', ['a'])
    await settle()
    expect(await job.finished).toMatchObject({ status: 'applied' })
    expect(engine.store.getNode('a')!.position).toEqual({ x: 0, y: 0 })
    expect(engine.store.getNode('outside')!.position).toEqual({ x: 500, y: 0 })
    const b = engine.store.getNode('b')!.position!
    expect(Math.hypot(b.x - 160, b.y)).toBeLessThanOrEqual(100)
    expect(b).not.toEqual({ x: 160, y: 0 })
  })
  it('does not write after newer manual positioning, close or disposal while measuring', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup({
      requireMeasurements: true,
      measurementTimeoutMs: 40
    })
    const opening = controller.open('parent')
    engine.store.updateNodePositions([{ id: 'a', position: { x: 10, y: 10 } }])
    await settle()
    expect((await opening.finished).status).toBe('stale')
    const second = controller.open('parent')
    controller.close('parent')
    await settle()
    expect((await second.finished).status).toBe('cancelled')
    const third = controller.open('parent')
    controller.dispose()
    await settle()
    expect((await third.finished).status).toBe('cancelled')
    expect(
      controller.measurements.updateNodeMeasurements([
        { id: 'a', width: 20, height: 20 }
      ])
    ).toBe(false)
    expect(engine.store.getNode('a')!.position).toEqual({ x: 10, y: 10 })
  })
  it('rejects a late computed job after a filter changes while its result is held', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    const original = engine.startLayout.bind(engine)
    let release: (() => void) | undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let computed = false
    vi.spyOn(engine, 'startLayout').mockImplementation((layout, options) =>
      original(
        {
          name: layout.name,
          capabilities: layout.capabilities,
          async run(snapshot, context) {
            const candidate = await layout.run(snapshot, context)
            computed = true
            await gate
            return candidate
          }
        },
        options
      )
    )
    const before = engine.snapshot()
    const job = controller.open('parent')
    await settle()
    expect(computed).toBe(true)
    engine.setViewFilters([
      {
        id: 'late-filter',
        kind: 'node-filter',
        predicate: (n) => n.id !== 'new'
      }
    ])
    release!()
    await settle()
    expect((await job.finished).status).toBe('stale')
    expect(engine.snapshot()).toEqual(before)
  })
  it('rejects late measured dimensions from an older view and bounds missing measurement wait', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup({
      requireMeasurements: true,
      measurementTimeoutMs: 20
    })
    const job = controller.open('parent')
    const view = engine.viewSnapshot()
    engine.setViewFilters([
      {
        id: 'measurement-filter',
        kind: 'node-filter',
        predicate: (n) => n.id !== 'new'
      }
    ])
    expect(
      controller.measurements.updateNodeMeasurements(
        [{ id: 'a', width: 800, height: 800 }],
        {
          expectedSourceVersion: view.sourceVersion,
          expectedView: view.view ?? null
        }
      )
    ).toBe(false)
    await settle()
    expect((await job.finished).status).toBe('stale')
    engine.setViewFilters([])
    const second = controller.open('parent')
    await settle()
    expect(await second.finished).toMatchObject({
      status: 'conflict',
      reason: 'missing-measurement'
    })
    expect(engine.getNodeMeasurements()).toEqual([])
  })
  it('preserves new application coordinates written while members are hidden', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    engine.setSyntheticNodePositions([
      { id: groupViewNodeId('child'), position: { x: 80, y: 80 } }
    ])
    engine.store.updateNodePositions([{ id: 'b', position: { x: 42, y: 99 } }])
    const job = controller.open('parent')
    await settle()
    expect((await job.finished).status).toBe('no-op')
    expect(engine.store.getNode('b')!.position).toEqual({ x: 42, y: 99 })
  })
})
