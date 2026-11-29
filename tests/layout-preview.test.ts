import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createLayoutUpdateController,
  groupViewNodeId,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import { createGraphInputController } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  screenToWorld,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import type { GraphLayout, LayoutResult } from '@graphspotlight/layouts'

const graph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 200, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const candidate: LayoutResult = {
  positions: [
    { id: 'a', key: 'a', position: { x: 100, y: 100 } },
    { id: 'b', key: 'b', position: { x: 300, y: 100 } }
  ],
  bounds: null
}
const layout: GraphLayout = { name: 'candidate', run: () => candidate }
function setup() {
  let painted: RenderSnapshot | undefined
  const renderer: GraphEngineRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      painted = snapshot
    },
    pick(point, snapshot = painted) {
      if (!snapshot) return null
      const world = screenToWorld(snapshot.viewport, point)
      const node = snapshot.nodes.find(
        (n) =>
          Math.hypot(n.position.x - world.x, n.position.y - world.y) <= n.radius
      )
      return node
        ? {
            type: 'node',
            nodeId: node.id,
            node,
            worldPoint: world,
            screenPoint: point
          }
        : { type: 'miss', worldPoint: world, screenPoint: point }
    }
  }
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({ width: 600, height: 400 }),
    resizeObserverFactory: null,
    renderScheduler: { schedule: () => 1, cancel() {} }
  })
  engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
  return { engine, renderer, painted: () => painted! }
}
describe('explicit held layout previews', () => {
  it('keeps canonical positions and camera/focus while rendering and picking the candidate; commits once and restores positions only', async () => {
    const { engine, painted } = setup()
    engine.setInteractionState({ focusedNodeId: 'a', selectedNodeIds: ['b'] })
    const camera = engine.getViewport(),
      interaction = engine.getInteractionState(),
      source = engine.snapshot()
    const writes = vi.fn()
    engine.on('graph:changed', writes)
    const job = engine.startLayoutPreview(layout)
    await job.ready
    engine.render()
    expect(engine.snapshot()).toEqual(source)
    expect(painted().nodes[0].position).toEqual({ x: 100, y: 100 })
    expect(
      engine.pick(worldToScreen(camera, { x: 100, y: 100 }))
    ).toMatchObject({ type: 'node', nodeId: 'a' })
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.getInteractionState()).toEqual(interaction)
    expect(writes).not.toHaveBeenCalled()
    const applied = job.apply()
    expect(job.apply()).toBe(applied)
    await applied
    expect(writes).toHaveBeenCalledTimes(1)
    expect(engine.store.getNode('a')?.position).toEqual({ x: 100, y: 100 })
    job.restore()
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    expect(() => job.restore()).toThrow(/No applied/)
    expect(engine.getViewport()).toEqual(camera)
    engine.destroy()
  })
  it('discards without source publications', async () => {
    const { engine, painted } = setup()
    const source = engine.snapshot()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    job.discard()
    await expect(job.finished).rejects.toThrow()
    engine.render()
    expect(job.getState().status).toBe('discarded')
    expect(engine.snapshot()).toEqual(source)
    expect(painted().nodes[0].position).toEqual({ x: 0, y: 0 })
    await expect(job.apply()).rejects.toThrow()
    engine.destroy()
  })
  it.each([
    'source',
    'controlled',
    'view',
    'geometry',
    'newer',
    'pins',
    'unmount',
    'cancel'
  ] as const)('rejects stale apply after %s', async (kind) => {
    const { engine } = setup()
    const updates = createLayoutUpdateController(engine)
    const job = engine.startLayoutPreview(layout)
    await job.ready
    if (kind === 'source')
      engine.store.updateNodeAttributes('a', { label: 'new data' })
    if (kind === 'controlled') engine.updateNodePosition('a', { x: 9, y: 9 })
    if (kind === 'view')
      engine.setViewFilters([
        {
          id: 'hide',
          kind: 'node-filter',
          predicate: (node) => node.id !== 'b'
        }
      ])
    if (kind === 'geometry')
      engine.updateNodeMeasurements([{ id: 'a', width: 70, height: 40 }])
    if (kind === 'newer') {
      const next = engine.startLayoutPreview(layout)
      await next.ready
      next.discard()
    }
    if (kind === 'pins') updates.setPolicy({ fixedNodeIds: ['a'] })
    if (kind === 'unmount') engine.unmount()
    if (kind === 'cancel') engine.cancelPositionWork()
    await expect(job.finished).rejects.toThrow()
    await expect(job.apply()).rejects.toThrow()
    expect(engine.store.getNode('a')?.position).toEqual(
      kind === 'controlled' ? { x: 9, y: 9 } : { x: 0, y: 0 }
    )
    updates.dispose()
    engine.destroy()
  })
  it('defeats an Apply already queued before a controlled write', async () => {
    const { engine } = setup()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    const apply = job.apply()
    engine.updateNodePosition('a', { x: 17, y: 19 })
    await expect(apply).rejects.toThrow()
    expect(engine.store.getNode('a')?.position).toEqual({ x: 17, y: 19 })
    engine.destroy()
  })
  it('settles both promises on cancellation during deferred computation', async () => {
    const { engine } = setup()
    let resolve!: (result: LayoutResult) => void
    const job = engine.startLayoutPreview({
      name: 'late',
      run: () =>
        new Promise((r) => {
          resolve = r
        })
    })
    job.discard()
    await expect(job.ready).rejects.toThrow()
    await expect(job.finished).rejects.toThrow()
    resolve(candidate)
    await Promise.resolve()
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    engine.destroy()
  })
  it('rejects restore after intervening source data even when positions match', async () => {
    const { engine } = setup()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    await job.apply()
    engine.store.updateNodeAttributes('a', { label: 'keep this' })
    expect(() => job.restore()).toThrow(/source, view/)
    expect(engine.store.getNode('a')?.attributes.label).toBe('keep this')
    engine.destroy()
  })
  it('does not restore over a reentrant source write during atomic Apply', async () => {
    const { engine } = setup()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    let nested = false
    engine.on('graph:changed', () => {
      if (!nested) {
        nested = true
        engine.store.updateNodeAttributes('a', { label: 'reentrant' })
      }
    })
    await job.apply()
    expect(() => job.restore()).toThrow(/source, view/)
    engine.destroy()
  })
  it('explains restore refusal for previously unpositioned moved nodes', async () => {
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    const job = engine.startLayoutPreview({
      name: 'one',
      run: () => ({ positions: [candidate.positions[0]], bounds: null })
    })
    await job.ready
    await job.apply()
    expect(() => job.restore()).toThrow(/no previous position/)
    engine.destroy()
  })
  it('preserves plain pointer clicks and zero movement; real dragging starts at the visible preview', async () => {
    const { engine, renderer } = setup()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    const source = engine.snapshot()
    const clicks = vi.fn()
    const input = createGraphInputController(engine, renderer, {
      onClick: clicks
    })
    const point = worldToScreen(engine.getViewport(), { x: 100, y: 100 })
    const pointer = {
      pointerId: 1,
      pointerType: 'mouse' as const,
      point,
      button: 0
    }
    input.pointerDown(pointer)
    input.pointerMove(pointer)
    input.pointerUp(pointer)
    expect(clicks).toHaveBeenCalled()
    expect(engine.snapshot()).toEqual(source)
    expect(job.getState().status).toBe('preview')
    input.pointerDown(pointer)
    input.pointerMove({ ...pointer, point: { x: point.x + 20, y: point.y } })
    await expect(job.finished).rejects.toThrow()
    expect(engine.store.getNode('a')?.position).toEqual({ x: 120, y: 100 })
    input.pointerUp({ ...pointer, point: { x: point.x + 20, y: point.y } })
    input.dispose()
    engine.destroy()
  })
  it.each([0, 4])(
    'keeps selected-group click/subthreshold/zero delta canonical-silent at threshold %s',
    async (threshold) => {
      const { engine, renderer } = setup()
      engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
      const job = engine.startLayoutPreview(layout)
      await job.ready
      const source = engine.snapshot()
      const input = createGraphInputController(engine, renderer, {
        policy: { dragSelectedNodes: true, dragThresholdPx: threshold }
      })
      const point = worldToScreen(engine.getViewport(), { x: 100, y: 100 }),
        pointer = { pointerId: 1, point }
      input.pointerDown(pointer)
      input.pointerMove(pointer)
      input.pointerUp(pointer)
      expect(engine.snapshot()).toEqual(source)
      expect(job.getState().status).toBe('preview')
      engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
      input.pointerDown(pointer)
      input.pointerMove({ ...pointer, point: { x: point.x + 20, y: point.y } })
      await expect(job.finished).rejects.toThrow()
      expect(engine.store.getNode('a')?.position).toEqual({ x: 120, y: 100 })
      expect(engine.store.getNode('b')?.position).toEqual({ x: 320, y: 100 })
      input.pointerUp({ ...pointer, point: { x: point.x + 20, y: point.y } })
      input.dispose()
      engine.destroy()
    }
  )
  it('keeps a preview across non-pin policy changes and equivalent pin order/type', async () => {
    const { engine } = setup()
    const updates = createLayoutUpdateController(engine, {
      fixedNodeIds: ['a', 1]
    })
    const job = engine.startLayoutPreview(layout)
    await job.ready
    updates.setPolicy({ fixedNodeIds: ['1', 'a'], mode: 'new-nodes' })
    expect(job.getState().status).toBe('preview')
    job.discard()
    await expect(job.finished).rejects.toThrow()
    updates.dispose()
    engine.destroy()
  })
  it('retiring an old handle cannot clear its successor overlay', async () => {
    const { engine, painted } = setup()
    const old = engine.startLayoutPreview(layout)
    await old.ready
    const next = engine.startLayoutPreview({
      name: 'next',
      run: () => ({
        positions: [{ id: 'a', key: 'a', position: { x: 999, y: 99 } }],
        bounds: null
      })
    })
    await next.ready
    await expect(old.finished).rejects.toThrow()
    old.discard()
    await expect(old.apply()).rejects.toThrow()
    engine.render()
    expect(painted().nodes[0].position).toEqual({ x: 999, y: 99 })
    next.discard()
    engine.destroy()
  })
  it('holds a reentrant successor started by an Apply source observer', async () => {
    const { engine, painted } = setup()
    const old = engine.startLayoutPreview(layout)
    await old.ready
    let next: ReturnType<typeof engine.startLayoutPreview> | undefined
    const off = engine.on('graph:changed', () => {
      off()
      next = engine.startLayoutPreview({
        name: 'observer-next',
        run: () => ({
          positions: [{ id: 'a', key: 'a', position: { x: 999, y: 99 } }],
          bounds: null
        })
      })
    })
    await old.apply()
    await next!.ready
    engine.render()
    expect(painted().nodes[0].position).toEqual({ x: 999, y: 99 })
    expect(() => old.restore()).toThrow(/owner changed/)
    next!.discard()
    engine.destroy()
  })
  it.each(['unmount', 'animation', 'apply', 'style'] as const)(
    'settles pending compute immediately on %s',
    async (kind) => {
      const { engine } = setup()
      let resolve!: (r: LayoutResult) => void
      const job = engine.startLayoutPreview({
        name: 'pending',
        run: () =>
          new Promise((r) => {
            resolve = r
          })
      })
      if (kind === 'unmount') engine.unmount()
      if (kind === 'animation')
        engine.animateLayoutResult(candidate, { reducedMotion: true })
      if (kind === 'apply')
        engine.applyLayoutResult({ positions: [], bounds: null })
      if (kind === 'style')
        engine.setStyleRules({
          nodes: [{ id: 'body', appearance: { node: { radius: 45 } } }]
        })
      await expect(job.ready).rejects.toThrow()
      await expect(job.finished).rejects.toThrow()
      resolve(candidate)
      engine.destroy()
    }
  )
  it.each(['computing', 'ready'] as const)(
    'preserves %s preview and restore through explicit camera animation',
    async (phase) => {
      const { engine } = setup()
      let resolve!: (result: LayoutResult) => void
      const job = engine.startLayoutPreview(
        phase === 'ready'
          ? layout
          : {
              name: 'pending-camera',
              run: () =>
                new Promise((r) => {
                  resolve = r
                })
            }
      )
      if (phase === 'ready') await job.ready
      const owner = engine.getPositionRevision(),
        version = engine.snapshot().version
      let frame!: (time: number) => void
      const camera = engine.animateViewport(
        { center: { x: 40, y: 60 }, zoom: 1.5 },
        {
          reducedMotion: false,
          durationMs: 100,
          scheduler: {
            now: () => 0,
            requestFrame(callback) {
              frame = callback
              return 1
            },
            cancelFrame() {}
          }
        }
      )
      frame(50)
      expect(engine.getPositionRevision()).toBe(owner)
      expect(engine.snapshot().version).toBe(version)
      if (phase === 'computing') resolve(candidate)
      await job.ready
      expect(job.getState().status).toBe('preview')
      frame(100)
      expect(await camera.finished).toEqual({ status: 'completed' })
      await job.apply()
      await engine.animateViewport(
        { center: { x: 80, y: 90 } },
        { reducedMotion: true }
      ).finished
      job.restore()
      expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      expect(engine.getViewport().center).toEqual({ x: 80, y: 90 })
      engine.destroy()
    }
  )
  it('keeps a newer user camera when an old animation frame is reentered during motion acquisition', async () => {
    const { engine } = setup()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    let callback!: (time: number) => void
    const animation = engine.animateViewport(
      { center: { x: 200, y: 200 } },
      {
        reducedMotion: false,
        durationMs: 100,
        scheduler: {
          now: () => 0,
          requestFrame(cb) {
            callback = cb
            return 1
          },
          cancelFrame() {}
        }
      }
    )
    engine.render() // release the initial pending render slot
    const off = engine.onLifecycle('render:scheduled', () => {
      off()
      engine.setViewport({ center: { x: 17, y: 23 } })
    })
    callback(50)
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    expect(engine.getViewport().center).toEqual({ x: 17, y: 23 })
    expect(job.getState().status).toBe('preview')
    expect(engine.getDiagnostics().runtime.motionOwners).toBe(0)
    callback(100)
    expect(engine.getViewport().center).toEqual({ x: 17, y: 23 })
    await job.apply()
    job.restore()
    engine.destroy()
  })
  it('keeps subthreshold pointer motion canonical-silent', async () => {
    const { engine, renderer } = setup()
    const job = engine.startLayoutPreview(layout)
    await job.ready
    const source = engine.snapshot()
    const input = createGraphInputController(engine, renderer)
    const point = worldToScreen(engine.getViewport(), { x: 100, y: 100 }),
      pointer = { pointerId: 1, point }
    input.pointerDown(pointer)
    input.pointerMove({ ...pointer, point: { x: point.x + 2, y: point.y } })
    input.pointerUp({ ...pointer, point: { x: point.x + 2, y: point.y } })
    expect(engine.snapshot()).toEqual(source)
    expect(job.getState().status).toBe('preview')
    input.dispose()
    job.discard()
    engine.destroy()
  })
  it('exports the actual held Canvas snapshot and keeps real picking on the candidate', async () => {
    const context = new Proxy(
      {
        measureText: (text: string) => ({
          width: text.length * 8,
          actualBoundingBoxAscent: 9,
          actualBoundingBoxDescent: 3
        })
      } as unknown as CanvasRenderingContext2D,
      {
        get(target, key) {
          return key in target ? Reflect.get(target, key) : () => {}
        }
      }
    )
    const container = {
      clientWidth: 600,
      clientHeight: 400,
      style: {},
      appendChild() {},
      removeChild() {},
      ownerDocument: {
        createElement() {
          return {
            width: 0,
            height: 0,
            style: {},
            parentNode: null,
            setAttribute() {},
            getContext: () => context
          }
        }
      }
    } as unknown as HTMLElement
    const renderer = new CanvasGraphRenderer({ pixelRatio: () => 1 })
    const engine = createGraphEngine({
      graph,
      renderer,
      viewport: createViewport({ width: 600, height: 400 }),
      resizeObserverFactory: null,
      renderScheduler: { schedule: () => 1, cancel() {} }
    })
    engine.mount(container)
    engine.render()
    const before = renderer.exportSvg({ scope: 'viewport' }).svg
    const job = engine.startLayoutPreview(layout)
    await job.ready
    engine.render()
    const shown = renderer.exportSvg({ scope: 'viewport' }).svg
    expect(shown).not.toBe(before)
    expect(
      engine.pick(worldToScreen(engine.getViewport(), { x: 100, y: 100 }))
    ).toMatchObject({
      type: 'node',
      nodeId: 'a',
      node: { position: { x: 100, y: 100 } }
    })
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 0, y: 0 })
    job.discard()
    await expect(job.finished).rejects.toThrow()
    engine.render()
    expect(renderer.exportSvg({ scope: 'viewport' }).svg).toBe(before)
    engine.destroy()
  })
  it('applies/restores synthetic positions without writing their ids to source', async () => {
    const engine = createGraphEngine({
      graph,
      viewGroups: {
        groups: [{ id: 'pair', nodeIds: ['a', 'b'] }],
        collapsedGroupIds: ['pair']
      }
    })
    const id = groupViewNodeId('pair')
    const node = engine.viewSnapshot().nodes.find((n) => n.id === id)!
    const source = engine.snapshot()
    const job = engine.startLayoutPreview({
      name: 'group',
      run: () => ({
        positions: [{ id, key: node.key, position: { x: 77, y: 88 } }],
        bounds: null
      })
    })
    await job.ready
    await job.apply()
    expect(engine.snapshot()).toEqual(source)
    expect(engine.store.getNode(id)).toBeUndefined()
    job.restore()
    expect(engine.snapshot()).toEqual(source)
    engine.destroy()
  })
})
