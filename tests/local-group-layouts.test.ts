import { LocalInsertionLayout } from '@graphspotlight/layouts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createLocalGroupLayoutController,
  groupViewNodeId
} from '@graphspotlight/engine'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const c of cleanups.splice(0).reverse()) c()
  vi.restoreAllMocks()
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
  it.each(['unchanged', 'filter', 'delete'] as const)(
    'retains outstanding measured anchors across cooperative supersession (%s)',
    async (change) => {
      vi.useFakeTimers()
      const engine = createGraphEngine({
        graph: {
          nodes: [
            { id: 'a', position: { x: 0, y: 0 } },
            { id: 'b', position: { x: 160, y: 0 } },
            { id: 'c', position: { x: 800, y: 0 } },
            { id: 'd', position: { x: 960, y: 0 } }
          ]
        },
        viewGroups: {
          groups: [
            { id: 'left', nodeIds: ['a', 'b'] },
            { id: 'right', nodeIds: ['c', 'd'] }
          ]
        }
      })
      const controller = createLocalGroupLayoutController(engine, {
        groups: [
          {
            groupId: 'left',
            bounds: { minX: -400, minY: -300, maxX: 400, maxY: 300 },
            releaseNodeIds: ['a']
          },
          {
            groupId: 'right',
            bounds: { minX: 400, minY: -300, maxX: 1200, maxY: 300 },
            releaseNodeIds: ['d']
          }
        ],
        fixedNodeIds: ['b'],
        queueMs: 0,
        insertion: { maxLocalDisplacement: 100 }
      })
      cleanups.push(
        () => engine.destroy(),
        () => controller.dispose()
      )
      engine.updateNodeMeasurements(
        engine
          .snapshot()
          .nodes.map((n) => ({ id: n.id, width: 60, height: 40 }))
      )
      const actualRun = LocalInsertionLayout.prototype.run
      let entered = false,
        aborted = false
      vi.spyOn(LocalInsertionLayout.prototype, 'run').mockImplementationOnce(
        async function (snapshot, context) {
          entered = true
          // Hold an actual scoped solver invocation until its cooperative signal
          // retires it. The replacement runs the real measured solver below.
          await new Promise<void>((_resolve, reject) => {
            context!.signal!.addEventListener(
              'abort',
              () => {
                aborted = true
                reject(new Error('Held measurement computation aborted'))
              },
              { once: true }
            )
          })
          return actualRun.call(this, snapshot, context)
        }
      )
      controller.measurements.updateNodeMeasurements([
        { id: 'a', width: 300, height: 40 }
      ])
      await settle()
      expect(entered).toBe(true)
      if (change === 'filter')
        engine.setViewFilters([
          { id: 'hide-a', kind: 'node-filter', predicate: (n) => n.id !== 'a' }
        ])
      if (change === 'delete') engine.store.removeNode('a')
      const before = engine.snapshot()
      controller.measurements.updateNodeMeasurements([
        { id: 'c', width: 300, height: 40 }
      ])
      await settle()
      expect(aborted).toBe(true)
      const result = controller.getState()
      if (change === 'unchanged') {
        expect(result.status).toBe('conflict')
        expect(result.groupIds).toEqual(['right', 'left'])
        expect(result.report).toMatchObject({
          newCount: 2,
          authoritativeCount: 2
        })
        expect(result.report!.blockerPairs).toContainEqual(['a', 'b'])
        expect(engine.snapshot()).toEqual(before)
      } else {
        expect(result.status).toBe('applied')
        expect(result.groupIds).toEqual(['right'])
        expect(engine.viewSnapshot().nodes.some((n) => n.key === 'a')).toBe(
          false
        )
        expect(engine.store.getNode('b')!.position).toEqual({ x: 160, y: 0 })
      }
    }
  )
  it.each(['dispose', 'close'] as const)(
    'does not revive a batch retired by a public layout:started %s observer',
    async (action) => {
      vi.useFakeTimers()
      const { engine, controller } = setup()
      const states: string[] = []
      controller.subscribe((s) => states.push(s.status))
      const before = engine.snapshot()
      const off = engine.onLifecycle('layout:started', () => {
        if (action === 'dispose') controller.dispose()
        else controller.close('parent')
      })
      const job = controller.open('parent')
      await settle()
      off()
      expect((await job.finished).status).toBe('cancelled')
      expect(controller.getState().status).toBe(
        action === 'dispose' ? 'disposed' : 'cancelled'
      )
      expect(states).not.toContain('running')
      expect(engine.snapshot()).toEqual(before)
    }
  )
  it('does not overwrite a newer nested open installed by a real layout:started observer', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup()
    const running: string[][] = []
    controller.subscribe((s) => {
      if (s.status === 'running') running.push([...s.groupIds])
    })
    let newer: ReturnType<typeof controller.open> | undefined
    const off = engine.onLifecycle('layout:started', () => {
      if (newer) return
      off()
      newer = controller.open('child')
    })
    const original = controller.open('parent')
    await settle()
    expect((await original.finished).status).toBe('cancelled')
    expect((await newer!.finished).status).toBe('applied')
    expect(controller.getState()).toMatchObject({
      status: 'applied',
      groupIds: ['child']
    })
    expect(running).toEqual([['child']])
    expect(engine.store.getNode('new')!.position).not.toBeNull()
  })
  it.each(['open', 'close'] as const)(
    'keeps a newer child opening from a cancellation observer over obsolete outer %s',
    async (action) => {
      vi.useFakeTimers()
      const { engine, controller } = setup({ queueMs: 100 })
      engine.store.updateNodePositions([
        { id: 'new', position: { x: 80, y: 150 } }
      ])
      const source = engine.snapshot(),
        camera = engine.getViewport()
      let newer: ReturnType<typeof controller.open> | undefined
      controller.subscribe((state) => {
        if (state.status === 'cancelled' && !newer)
          newer = controller.open('child')
      })
      const first = controller.open('parent')
      const older =
        action === 'open'
          ? controller.open('parent')
          : controller.close('parent')
      expect(engine.getViewConfiguration().grouping!.collapsedGroupIds).toEqual(
        []
      )
      if (older)
        expect(await older.finished).toMatchObject({
          status: 'cancelled',
          groupIds: ['parent']
        })
      expect(controller.getState()).toMatchObject({
        status: 'pending',
        groupIds: ['child']
      })
      await settle()
      expect((await first.finished).status).toBe('cancelled')
      expect((await newer!.finished).status).toBe('no-op')
      expect(engine.snapshot()).toEqual(source)
      expect(engine.getViewport()).toEqual(camera)
    }
  )
  it('does not publish an obsolete open after its cancellation observer disposes the controller', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup({ queueMs: 100 })
    const first = controller.open('parent'),
      source = engine.snapshot(),
      view = engine.viewSnapshot(),
      camera = engine.getViewport()
    controller.subscribe((state) => {
      if (state.status === 'cancelled') controller.dispose()
    })
    let obsolete: ReturnType<typeof controller.open> | undefined
    expect(() => {
      obsolete = controller.open('parent')
    }).not.toThrow()
    expect(await obsolete!.finished).toMatchObject({
      status: 'cancelled',
      groupIds: ['parent']
    })
    expect((await first.finished).status).toBe('cancelled')
    expect(controller.getState().status).toBe('disposed')
    expect(engine.viewSnapshot()).toEqual(view)
    expect(engine.snapshot()).toEqual(source)
    expect(engine.getViewport()).toEqual(camera)
  })
  it.each(['view', 'source'] as const)(
    'preserves external %s changes made during cancellation without replaying captured grouping',
    async (change) => {
      vi.useFakeTimers()
      const { engine, controller } = setup({ queueMs: 100 })
      const first = controller.open('parent'),
        camera = engine.getViewport()
      let callbackView: ReturnType<typeof engine.viewSnapshot> | undefined
      let callbackSource: ReturnType<typeof engine.snapshot> | undefined
      let once = false
      controller.subscribe((state) => {
        if (state.status !== 'cancelled' || once) return
        once = true
        if (change === 'view')
          engine.setViewGroups({
            groups: [
              { id: 'parent', nodeIds: ['a', 'b'] },
              { id: 'child', parentId: 'parent', nodeIds: ['new'] }
            ],
            collapsedGroupIds: ['parent']
          })
        else
          engine.store.updateNodePositions([
            { id: 'b', position: { x: 210, y: 20 } }
          ])
        callbackView = engine.viewSnapshot()
        callbackSource = engine.snapshot()
      })
      const obsolete = controller.open('parent')
      expect(await obsolete.finished).toMatchObject({
        status: 'stale',
        groupIds: ['parent']
      })
      await settle()
      expect((await first.finished).status).toBe('cancelled')
      expect(engine.viewSnapshot()).toEqual(callbackView)
      expect(engine.snapshot()).toEqual(callbackSource)
      expect(engine.getViewport()).toEqual(camera)
    }
  )
  it('retires an open when a synchronous public view observer installs a newer close', async () => {
    vi.useFakeTimers()
    const { engine, controller } = setup({ queueMs: 100 })
    const source = engine.snapshot(),
      camera = engine.getViewport()
    const off = engine.onLifecycle('view:changed', () => {
      off()
      controller.close('parent')
    })
    const obsolete = controller.open('parent')
    expect(await obsolete.finished).toMatchObject({
      status: 'cancelled',
      groupIds: ['parent']
    })
    await settle()
    expect(engine.getViewConfiguration().grouping!.collapsedGroupIds).toContain(
      'parent'
    )
    expect(controller.getState().status).not.toBe('pending')
    expect(engine.snapshot()).toEqual(source)
    expect(engine.getViewport()).toEqual(camera)
  })
  it('returns the obsolete repair own terminal result when cancellation opens a newer group', async () => {
    vi.useFakeTimers()
    const { controller } = setup()
    vi.spyOn(LocalInsertionLayout.prototype, 'run').mockImplementationOnce(
      async (_snapshot, context) => {
        await new Promise<void>((_resolve, reject) =>
          context!.signal!.addEventListener(
            'abort',
            () => reject(new Error('cooperative held cancellation')),
            { once: true }
          )
        )
        throw new Error('Held work must be cancelled')
      }
    )
    const first = controller.open('parent')
    await settle()
    expect(controller.getState().status).toBe('running')
    let newer: ReturnType<typeof controller.open> | undefined
    controller.subscribe((state) => {
      if (state.status === 'cancelled' && !newer)
        newer = controller.open('child')
    })
    const obsolete = controller.repair('parent', ['a'])
    expect(await obsolete.finished).toMatchObject({
      status: 'cancelled',
      groupIds: ['parent']
    })
    expect(controller.getState()).toMatchObject({
      status: 'pending',
      groupIds: ['child']
    })
    await settle()
    expect((await first.finished).status).toBe('cancelled')
    expect((await newer!.finished).status).toBe('applied')
  })
})
