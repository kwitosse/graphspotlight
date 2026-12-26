import { describe, expect, it, vi } from 'vitest'
import {
  createGraphStore,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphAnimationScheduler,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import { onLayoutFit } from '@graphspotlight/engine/internal'
import {
  createGraphInputController,
  startNodeDrag,
  updateNodeDrag,
  zoomViewportByWheel
} from '@graphspotlight/interactions'
import {
  createViewport,
  screenToWorld,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

function clock() {
  let now = 0,
    next = 0
  const callbacks = new Map<number, (time: number) => void>()
  const scheduler: GraphAnimationScheduler = {
    now: () => now,
    requestFrame(callback) {
      const id = ++next
      callbacks.set(id, callback)
      return id
    },
    cancelFrame(handle) {
      callbacks.delete(handle as number)
    }
  }
  return {
    scheduler,
    pending: () => callbacks.size,
    advance(ms: number) {
      now += ms
      const batch = [...callbacks.values()]
      callbacks.clear()
      batch.forEach((callback) => callback(now))
    }
  }
}
function renderer() {
  let painted: RenderSnapshot | null = null
  const renderer: GraphEngineRenderer = {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render(snapshot) {
      painted = snapshot
    },
    pick(point, snapshot = painted ?? undefined) {
      if (snapshot === undefined) return null
      const world = screenToWorld(snapshot.viewport, point)
      const node = snapshot.nodes.find(
        (n) =>
          Math.hypot(n.position.x - world.x, n.position.y - world.y) <= n.radius
      )
      return node === undefined
        ? { type: 'miss', worldPoint: world, screenPoint: point }
        : {
            type: 'node',
            nodeId: node.id,
            node,
            worldPoint: world,
            screenPoint: point
          }
    }
  }
  return { renderer, painted: () => painted! }
}
const graph = {
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 200, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const target = {
  positions: [{ id: 'a', key: 'a', position: { x: 100, y: 100 } }],
  bounds: null
}
const container = { clientWidth: 600, clientHeight: 400 } as HTMLElement
function setup(source: RawGraph = graph) {
  const drawing = renderer()
  const engine = createGraphEngine({
    graph: source,
    renderer: drawing.renderer,
    viewport: createViewport({ width: 600, height: 400 }),
    resizeObserverFactory: null,
    renderScheduler: { schedule: () => 1, cancel: () => {} }
  })
  engine.mount(container)
  engine.render()
  return { engine, drawing }
}

describe('engine layout and camera animation', () => {
  it.each([
    {
      change: 'paint',
      appearance: { node: { fill: '#cc3344' }, label: { fill: '#123456' } },
      status: 'completed'
    },
    {
      change: 'node radius',
      appearance: { node: { radius: 60 } },
      status: 'cancelled'
    },
    {
      change: 'label font size',
      appearance: { label: { fontSize: 24 } },
      status: 'cancelled'
    }
  ])(
    'keeps the layout animation contract on a $change update',
    async ({ appearance, status }) => {
      const { engine, drawing } = setup()
      const time = clock()
      const animation = engine.animateLayoutResult(target, {
        durationMs: 100,
        easing: 'linear',
        scheduler: time.scheduler
      })
      time.advance(25)
      engine.render()
      expect(drawing.painted().nodes[0].position).toEqual({ x: 25, y: 25 })
      engine.setStyleRules({ nodes: [{ id: 'during-animation', appearance }] })
      engine.render()
      if (status === 'completed') {
        expect(drawing.painted().nodes[0].position).toEqual({ x: 25, y: 25 })
        expect(drawing.painted().nodes[0].style.fill).toBe('#cc3344')
      }
      time.advance(75)
      expect(await animation.finished).toEqual({ status })
      expect(engine.store.getNode('a')?.position).toEqual(
        status === 'completed' ? { x: 100, y: 100 } : { x: 0, y: 0 }
      )
      engine.destroy()
    }
  )

  it.each(['wheel', 'clamped wheel', 'fit', 'pan', 'resize'] as const)(
    'keeps the default layout interruption for %s',
    async (change) => {
      const { engine, drawing } = setup()
      if (change === 'clamped wheel')
        engine.setViewport({ zoom: engine.getViewport().maxZoom })
      const time = clock()
      const positionsUpdated = vi.fn()
      engine.on('node:positions-updated', positionsUpdated)
      const animation = engine.animateLayoutResult(target, {
        durationMs: 100,
        easing: 'linear',
        scheduler: time.scheduler
      })
      time.advance(25)
      expect(drawing.painted().nodes[0].position).toEqual({ x: 25, y: 25 })
      if (change === 'wheel' || change === 'clamped wheel') {
        const before = engine.getViewport()
        const { viewport } = zoomViewportByWheel(before, {
          screenPoint: { x: 300, y: 200 },
          deltaY: -100
        })
        if (change === 'clamped wheel') expect(viewport.zoom).toBe(before.zoom)
        else expect(viewport.zoom).toBeGreaterThan(before.zoom)
        engine.setViewport(viewport)
      } else if (change === 'fit') {
        expect(engine.fitToView().zoom).not.toBe(1)
      } else if (change === 'resize') {
        engine.resize({ width: 640, height: 420 })
      } else {
        engine.setViewport({ center: { x: 4, y: 3 } })
      }
      const camera = engine.getViewport()
      time.advance(75)
      expect(await animation.finished).toEqual({ status: 'cancelled' })
      expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      expect(engine.getViewport()).toBe(camera)
      expect(positionsUpdated).not.toHaveBeenCalled()
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  )

  it('keeps the existing layout behavior when node measurements change', async () => {
    const { engine, drawing } = setup()
    const time = clock()
    const positionsUpdated = vi.fn()
    engine.on('node:positions-updated', positionsUpdated)
    const animation = engine.animateLayoutResult(target, {
      durationMs: 100,
      easing: 'linear',
      scheduler: time.scheduler
    })
    time.advance(25)
    expect(drawing.painted().nodes[0].position).toEqual({ x: 25, y: 25 })
    engine.updateNodeMeasurements([{ id: 'a', width: 50, height: 20 }])
    time.advance(75)
    expect(await animation.finished).toEqual({ status: 'completed' })
    expect(engine.store.getNode('a')?.position).toEqual({ x: 100, y: 100 })
    expect(positionsUpdated).toHaveBeenCalledTimes(1)
    engine.destroy()
  })

  it.each([
    'api zoom',
    'wheel',
    'clamped wheel',
    'fit',
    'fit at the same zoom',
    'zoom rectangle'
  ] as const)(
    'lets opted-in %s take over the camera while layout completes once',
    async (change) => {
      const { engine, drawing } = setup()
      if (change === 'clamped wheel' || change === 'fit at the same zoom')
        engine.setViewport({ minZoom: 1, maxZoom: 1 })
      const input = createGraphInputController(engine, drawing.renderer)
      const time = clock()
      const publications = vi.fn()
      engine.on('node:positions-updated', publications)
      const animation = engine.animateLayoutResult(
        {
          ...target,
          bounds: {
            minX: 100,
            minY: 0,
            maxX: 200,
            maxY: 100,
            width: 100,
            height: 100
          }
        },
        {
          cameraUpdates: 'continue-layout',
          fitToView: true,
          durationMs: 100,
          easing: 'linear',
          scheduler: time.scheduler
        }
      )
      time.advance(25)
      const previous = engine.getViewport()
      expect(drawing.painted().nodes[0].position).toEqual({ x: 25, y: 25 })
      if (change === 'wheel' || change === 'clamped wheel') {
        expect(input.wheel({ x: 300, y: 200 }, -100)).toBe(true)
        if (change === 'clamped wheel')
          expect(engine.getViewport().zoom).toBe(previous.zoom)
        else expect(engine.getViewport().zoom).toBeGreaterThan(previous.zoom)
      } else if (change === 'zoom rectangle') {
        engine.zoomToRectangle({ minX: 20, minY: 30, maxX: 140, maxY: 120 })
      } else if (change === 'fit' || change === 'fit at the same zoom') {
        engine.fitToView()
        if (change === 'fit at the same zoom')
          expect(engine.getViewport().zoom).toBe(previous.zoom)
      } else {
        engine.setViewport({ zoom: 1.4, center: { x: 7, y: 8 } })
      }
      const camera = engine.getViewport()
      time.advance(25)
      expect(engine.getViewport()).toEqual(camera)
      expect(drawing.painted().nodes[0].position).toEqual({ x: 50, y: 50 })
      expect(publications).not.toHaveBeenCalled()
      time.advance(50)
      expect(await animation.finished).toEqual({ status: 'completed' })
      expect(engine.getViewport()).toEqual(camera)
      expect(engine.store.getNode('a')?.position).toEqual({ x: 100, y: 100 })
      expect(publications).toHaveBeenCalledTimes(1)
      input.dispose()
      engine.destroy()
    }
  )

  it.each([
    'pan',
    'resize',
    'measurement',
    'style geometry',
    'source data',
    'new positions',
    'new layout',
    'new camera animation'
  ] as const)(
    'cancels opted-in layout on %s after camera takeover',
    async (change) => {
      const { engine } = setup()
      const time = clock()
      const animation = engine.animateLayoutResult(target, {
        cameraUpdates: 'continue-layout',
        durationMs: 100,
        scheduler: time.scheduler
      })
      time.advance(25)
      engine.setZoomViewport({ zoom: 1.5 })
      if (change === 'pan') engine.setViewport({ center: { x: 15, y: 25 } })
      else if (change === 'resize') engine.resize({ width: 601, height: 400 })
      else if (change === 'measurement')
        engine.updateNodeMeasurements([{ id: 'a', width: 50, height: 20 }])
      else if (change === 'style geometry')
        engine.setStyleRules({
          nodes: [{ id: 'new-radius', appearance: { node: { radius: 25 } } }]
        })
      else if (change === 'source data')
        engine.store.updateNodeData('a', { status: 'changed' })
      else if (change === 'new positions')
        engine.updateNodePosition('a', { x: 9, y: 10 })
      else if (change === 'new layout')
        engine.applyLayoutResult({
          positions: [{ id: 'a', key: 'a', position: { x: 9, y: 10 } }],
          bounds: null
        })
      else
        engine.animateViewport(
          { zoom: 2 },
          { scheduler: time.scheduler, reducedMotion: true }
        )
      const events = vi.fn()
      engine.onAny(events)
      time.advance(75)
      expect(await animation.finished).toEqual({ status: 'cancelled' })
      expect(engine.store.getNode('a')?.position).toEqual(
        change === 'new positions' || change === 'new layout'
          ? { x: 9, y: 10 }
          : { x: 0, y: 0 }
      )
      expect(events).not.toHaveBeenCalled()
      engine.destroy()
    }
  )

  it('declines to publish if a render-scheduled observer claims positions during completion cleanup', async () => {
    const { engine } = setup()
    const time = clock()
    const animation = engine.animateLayoutResult(target, {
      cameraUpdates: 'continue-layout',
      durationMs: 100,
      scheduler: time.scheduler
    })
    time.advance(25)
    engine.setZoomViewport({ zoom: 1.5 })
    const cleanupMutation = vi.fn(() =>
      engine.updateNodePosition('a', { x: 9, y: 10 })
    )
    const off = engine.onLifecycle('render:scheduled', ({ reason }) => {
      if (reason !== 'manual') return
      off()
      cleanupMutation()
    })
    time.advance(75)
    expect(cleanupMutation).toHaveBeenCalledTimes(1)
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    expect(engine.store.getNode('a')?.position).toEqual({ x: 9, y: 10 })
    engine.destroy()
  })

  it.each(['unmount', 'cancel', 'radius', 'font size'] as const)(
    'does not publish the final layout or camera after reentrant %s',
    async (change) => {
      const { engine } = setup()
      const time = clock()
      const publication = vi.fn()
      engine.on('node:positions-updated', publication)
      const animation = engine.animateLayoutResult(
        {
          ...target,
          bounds: {
            minX: 0,
            minY: 0,
            maxX: 200,
            maxY: 100,
            width: 200,
            height: 100
          }
        },
        {
          cameraUpdates: 'continue-layout',
          durationMs: 100,
          fitToView: true,
          scheduler: time.scheduler
        }
      )
      time.advance(25)
      const unfinishedCamera = engine.getViewport()
      const invalidate = vi.fn(() => {
        if (change === 'unmount') engine.unmount()
        else if (change === 'cancel') animation.cancel()
        else
          engine.setStyleRules({
            nodes: [
              {
                id: 'geometry',
                appearance:
                  change === 'radius'
                    ? { node: { radius: 29 } }
                    : { label: { fontSize: 25 } }
              }
            ]
          })
      })
      const off = engine.onLifecycle('render:scheduled', ({ reason }) => {
        if (reason !== 'manual') return
        off()
        invalidate()
        expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      })
      time.advance(75)
      expect(invalidate).toHaveBeenCalledTimes(1)
      expect(await animation.finished).toEqual({ status: 'cancelled' })
      expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      expect(engine.getViewport()).toEqual(unfinishedCamera)
      expect(publication).not.toHaveBeenCalled()
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  )

  it('keeps paint-only rules and unchanged measurements during an opted-in layout', async () => {
    const { engine, drawing } = setup()
    const time = clock()
    const measurements = [{ id: 'a', width: 50, height: 20 }]
    engine.updateNodeMeasurements(measurements)
    const animation = engine.animateLayoutResult(target, {
      cameraUpdates: 'continue-layout',
      durationMs: 100,
      easing: 'linear',
      scheduler: time.scheduler
    })
    time.advance(25)
    engine.setZoomViewport({ zoom: 1.5 })
    engine.updateNodeMeasurements(measurements)
    engine.setStyleRules({
      nodes: [{ id: 'paint', appearance: { node: { fill: '#012345' } } }]
    })
    time.advance(25)
    expect(drawing.painted().nodes[0]).toMatchObject({
      position: { x: 50, y: 50 },
      style: { fill: '#012345' }
    })
    time.advance(50)
    expect(await animation.finished).toEqual({ status: 'completed' })
    expect(engine.store.getNode('a')?.position).toEqual({ x: 100, y: 100 })
    engine.destroy()
  })

  it.each(['cancel', 'continue-layout'] as const)(
    'keeps history undo authoritative with the %s policy',
    async (cameraUpdates) => {
      const { engine, drawing } = setup()
      const history = createEditHistory(engine.store)
      const edit = history.begin('Move node')
      engine.store.updateNodePosition('a', { x: 20, y: 0 })
      edit.end()
      const time = clock()
      const animation = engine.animateLayoutResult(target, {
        cameraUpdates,
        durationMs: 100,
        easing: 'linear',
        scheduler: time.scheduler
      })
      time.advance(25)
      expect(drawing.painted().nodes[0].position).toEqual({ x: 40, y: 25 })
      if (cameraUpdates === 'continue-layout')
        engine.setZoomViewport({ zoom: 1.5 })
      const events = vi.fn()
      engine.onAny(events)
      expect(history.undo().ok).toBe(true)
      const publishedEvents = events.mock.calls.length
      expect(publishedEvents).toBeGreaterThan(0)
      time.advance(75)
      expect(await animation.finished).toEqual({ status: 'cancelled' })
      expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
      expect(events).toHaveBeenCalledTimes(publishedEvents)
      history.dispose()
      engine.destroy()
    }
  )

  it('keeps a camera animation through equivalent reloads and clearing absent groups', async () => {
    const { engine } = setup(),
      time = clock()
    const version = engine.snapshot().version
    const animation = engine.animateViewport(
      { zoom: 2 },
      { durationMs: 100, scheduler: time.scheduler }
    )
    engine.loadGraph({
      nodes: graph.nodes.map((node) => ({ ...node })),
      edges: [...graph.edges]
    })
    expect(engine.snapshot().version).toBe(version)
    expect(engine.setViewGroups(undefined).ok).toBe(true)
    engine.updateNodePosition('a', { x: 0, y: 0 })
    time.advance(100)
    expect(await animation.finished).toEqual({ status: 'completed' })
    expect(engine.getViewport().zoom).toBe(2)
    engine.destroy()
  })

  it('finishes a camera animation when node sizes, the theme or labels change', async () => {
    const { engine } = setup(),
      time = clock()
    const animation = engine.animateViewport(
      { center: { x: 50, y: 0 }, zoom: 2 },
      { durationMs: 100, scheduler: time.scheduler }
    )
    // An app marks the node it moves to in the same click.
    engine.setStyleRules({
      nodes: [{ id: 'marked', appearance: { node: { radius: 40 } } }]
    })
    time.advance(40)
    engine.setTheme({ node: { radius: 20 } })
    engine.setAdditionalLabels([
      { id: 'note', ownerType: 'node', ownerId: 'a', text: 'Note' }
    ])
    time.advance(60)
    expect(await animation.finished).toEqual({ status: 'completed' })
    expect(engine.getViewport()).toMatchObject({
      center: { x: 50, y: 0 },
      zoom: 2
    })
    engine.destroy()
  })

  it.each(['manual', 'observed'] as const)(
    'ignores an unchanged %s size during camera animation but still acts on a real resize',
    async (source) => {
      const resize = vi.fn()
      const render = vi.fn()
      const schedule = vi.fn(() => 1)
      let notifySize: (size: {
        width: number
        height: number
      }) => void = () => {
        throw new Error('Resize observer was not installed.')
      }
      const engine = createGraphEngine({
        graph,
        viewport: createViewport({ width: 600, height: 400 }),
        renderer: { ...renderer().renderer, resize, render },
        resizeObserverFactory(notify) {
          notifySize = notify
          return { observe() {}, disconnect() {} }
        },
        renderScheduler: { schedule, cancel: () => {} }
      })
      const report = (size: { width: number; height: number }) => {
        if (source === 'manual') engine.resize(size)
        else notifySize(size)
      }
      engine.mount(container)
      engine.render()
      expect(resize).toHaveBeenCalledWith({ width: 600, height: 400 })
      const time = clock()
      const animation = engine.animateViewport(
        { zoom: 2 },
        {
          durationMs: 100,
          graphUpdates: 'continue',
          easing: 'linear',
          scheduler: time.scheduler
        }
      )
      time.advance(25)
      const before = engine.getViewport()
      resize.mockClear()
      schedule.mockClear()
      report({ width: 600, height: 400 })
      expect(engine.getViewport()).toEqual(before)
      expect(schedule).not.toHaveBeenCalled()
      time.advance(75)
      await expect(animation.finished).resolves.toEqual({ status: 'completed' })
      expect(engine.getViewport().zoom).toBe(2)
      expect(resize).not.toHaveBeenCalled()

      const interrupted = engine.animateViewport(
        { zoom: 3 },
        { durationMs: 100, scheduler: time.scheduler }
      )
      time.advance(25)
      report({ width: 601, height: 400 })
      await expect(interrupted.finished).resolves.toEqual({
        status: 'cancelled'
      })
      expect(resize).toHaveBeenLastCalledWith({ width: 601, height: 400 })
      expect(engine.getViewport()).toMatchObject({ width: 601, height: 400 })
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  )

  it.each([true, false])(
    'publishes an edge identity source change during camera motion (generated=%s)',
    async (generated) => {
      const implicit = {
        nodes: graph.nodes,
        edges: [{ source: 'a', target: 'b' }]
      }
      const explicit = snapshotToRawGraph(createGraphStore(implicit).snapshot())
      const initial = generated ? implicit : explicit
      const incoming = generated ? explicit : implicit
      const engine = createGraphEngine({ graph: initial })
      const previous = engine.snapshot()
      const animation = engine.animateViewport(
        { zoom: 2 },
        { durationMs: 100, scheduler: clock().scheduler }
      )

      expect(engine.loadGraph({ ...initial }).version).toBe(previous.version)
      expect(engine.loadGraph(incoming).version).toBe(previous.version + 1)
      expect(engine.snapshot().edges[0]).toMatchObject({
        id: previous.edges[0].id,
        key: previous.edges[0].key,
        generatedId: !generated
      })
      expect(await animation.finished).toMatchObject({ status: 'cancelled' })
      engine.destroy()
    }
  )

  it('still publishes an explicit equivalent reload when no camera animation owns it', () => {
    const { engine } = setup()
    const version = engine.snapshot().version
    expect(engine.loadGraph(graph).version).toBe(version + 1)
    engine.destroy()
  })

  it('continues a camera-only animation through valid data, position, group and removal updates when enabled', async () => {
    const { engine } = setup(),
      time = clock()
    const animation = engine.animateViewport(
      { zoom: 2 },
      {
        graphUpdates: 'continue',
        durationMs: 100,
        easing: 'linear',
        scheduler: time.scheduler
      }
    )
    time.advance(25)
    engine.store.updateNodeData('a', { status: 'changed' })
    engine.updateNodePosition('a', { x: 10, y: 20 })
    time.advance(25)
    expect(engine.getViewport().zoom).toBeCloseTo(1.5)
    expect(
      engine.setViewGroups({
        groups: [{ id: 'g', nodeIds: ['a', 'b'] }],
        collapsedGroupIds: []
      }).ok
    ).toBe(true)
    engine.store.removeNode('b')
    time.advance(50)
    expect(await animation.finished).toEqual({ status: 'completed' })
    expect(engine.getViewport().zoom).toBe(2)
    engine.destroy()
  })

  it('continues to interrupt camera animation on user pan and respects reduced motion', async () => {
    const { engine, drawing } = setup(),
      time = clock()
    const input = createGraphInputController(engine, drawing.renderer)
    const animation = engine.animateViewport(
      { zoom: 2 },
      {
        graphUpdates: 'continue',
        durationMs: 100,
        easing: 'linear',
        scheduler: time.scheduler
      }
    )
    time.advance(25)
    input.pointerDown({ pointerId: 1, point: { x: 30, y: 30 } })
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    input.pointerUp({ pointerId: 1, point: { x: 30, y: 30 } })
    expect(
      await engine.animateViewport(
        { zoom: 3 },
        {
          graphUpdates: 'continue',
          reducedMotion: true,
          scheduler: time.scheduler
        }
      ).finished
    ).toEqual({ status: 'completed' })
    expect(engine.getViewport().zoom).toBe(3)
    expect(time.pending()).toBe(0)
    input.dispose()
    engine.destroy()
  })

  it.each([
    'throwing clock',
    'nonfinite clock',
    'throwing request',
    'synchronous frame'
  ])('settles and releases an animation after a %s', async (failure) => {
    const { engine } = setup()
    const scheduler: GraphAnimationScheduler = {
      now() {
        if (failure === 'throwing clock') throw new Error('bad clock')
        return failure === 'nonfinite clock' ? NaN : 0
      },
      requestFrame(callback) {
        if (failure === 'throwing request') throw new Error('bad request')
        if (failure === 'synchronous frame') callback(1)
        return null
      },
      cancelFrame() {}
    }
    const animation = engine.animateLayoutResult(target, { scheduler })
    await expect(animation.finished).rejects.toThrow(
      /clock|finite|request|asynchronous/
    )
    expect(engine.store.getNode('a')?.position).toEqual({ x: 0, y: 0 })
    await expect(
      engine.animateLayoutResult(target, { reducedMotion: true }).finished
    ).resolves.toEqual({ status: 'completed' })
    engine.destroy()
  })

  it.each([null, undefined])(
    'cancels valid %s frame handles and clears intermediate geometry',
    async (handle) => {
      const { engine, drawing } = setup()
      let frame!: (time: number) => void
      const cancelFrame = vi.fn()
      const animation = engine.animateLayoutResult(target, {
        durationMs: 100,
        easing: 'linear',
        scheduler: {
          now: () => 0,
          requestFrame(callback) {
            frame = callback
            return handle
          },
          cancelFrame
        }
      })
      frame(50)
      expect(drawing.painted().nodes[0].position).toEqual({ x: 50, y: 50 })
      animation.cancel()
      await expect(animation.finished).resolves.toEqual({ status: 'cancelled' })
      expect(cancelFrame).toHaveBeenCalledTimes(1)
      expect(cancelFrame).toHaveBeenCalledWith(handle)
      engine.render()
      expect(drawing.painted().nodes[0].position).toEqual({ x: 0, y: 0 })
      engine.destroy()
    }
  )

  it('still clears overlays and settles when the custom cancel method throws', async () => {
    const { engine, drawing } = setup()
    let frame!: (time: number) => void
    const animation = engine.animateLayoutResult(target, {
      durationMs: 100,
      scheduler: {
        now: () => 0,
        requestFrame(callback) {
          frame = callback
          return 1
        },
        cancelFrame() {
          throw new Error('cancel failed')
        }
      }
    })
    frame(50)
    expect(() => animation.cancel()).not.toThrow()
    await expect(animation.finished).rejects.toThrow('cancel failed')
    engine.render()
    expect(drawing.painted().nodes[0].position).toEqual({ x: 0, y: 0 })
    engine.destroy()
  })

  it('rejects nonfinite frame timestamps without publishing invalid positions', async () => {
    const { engine, drawing } = setup()
    const time = clock()
    const animation = engine.animateLayoutResult(target, {
      scheduler: time.scheduler
    })
    time.advance(NaN)
    await expect(animation.finished).rejects.toThrow('finite')
    expect(time.pending()).toBe(0)
    engine.render()
    expect(drawing.painted().nodes[0].position).toEqual({ x: 0, y: 0 })
    engine.destroy()
  })
  it('does not paint an old animation frame after a render observer mutates source', async () => {
    const { engine, drawing } = setup(),
      time = clock()
    const before = drawing.painted()
    const unsubscribe = engine.onLifecycle('render:before', () => {
      engine.store.updateNodePosition('a', { x: 7, y: 8 })
    })
    const animation = engine.animateLayoutResult(target, {
      durationMs: 100,
      scheduler: time.scheduler
    })
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    expect(drawing.painted()).toBe(before)
    unsubscribe()
    engine.render()
    expect(drawing.painted().nodes[0].position).toEqual({ x: 7, y: 8 })
    expect(time.pending()).toBe(0)
    engine.destroy()
  })
  it('suppresses old routes during movement and restores them after explicit cancel', async () => {
    const { engine, drawing } = setup(),
      time = clock()
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    engine.applyLayoutResult({
      positions: [],
      bounds: engine.snapshot().bounds,
      provenance: engine.getLayoutGeometry()!.provenance,
      edgeRoutes: {
        mode: 'replace',
        items: [
          {
            id: 'ab',
            key: 'ab',
            kind: 'polyline',
            points: [
              { x: 0, y: 0 },
              { x: 0, y: 100 },
              { x: 200, y: 0 }
            ]
          }
        ]
      }
    })
    engine.render()
    expect(drawing.painted().edges[0].route).toHaveLength(3)
    const animation = engine.animateLayoutResult(target, {
      durationMs: 100,
      scheduler: time.scheduler
    })
    time.advance(50)
    expect(drawing.painted().edges[0].route).toBeUndefined()
    expect(drawing.painted().edges[0].sourcePoint).toEqual({ x: 50, y: 50 })
    animation.cancel()
    engine.render()
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    expect(drawing.painted().edges[0].route).toHaveLength(3)
    engine.destroy()
  })
  it('applies an animated layout at once when the browser asks for reduced motion', () => {
    const { engine, drawing } = setup()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    try {
      const applied = engine.applyLayoutResult(target, { animate: true })
      expect(applied.animation).toBe(undefined)
      engine.render()
      expect(drawing.painted().nodes[0].position).toEqual({ x: 100, y: 100 })
    } finally {
      vi.unstubAllGlobals()
      engine.destroy()
    }
  })

  it('honors browser Reduced Motion and a newer animation cancels the old target', async () => {
    const { engine } = setup(),
      time = clock()
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true }))
    )
    try {
      expect(
        await engine.animateLayoutResult(target, { scheduler: time.scheduler })
          .finished
      ).toEqual({ status: 'completed' })
      expect(time.pending()).toBe(0)
      const old = engine.animateLayoutResult(
        {
          positions: [{ id: 'a', key: 'a', position: { x: 999, y: 999 } }],
          bounds: null
        },
        { reducedMotion: false, durationMs: 100, scheduler: time.scheduler }
      )
      const newer = engine.animateViewport(
        { zoom: 2 },
        { durationMs: 100, reducedMotion: false, scheduler: time.scheduler }
      )
      expect(await old.finished).toEqual({ status: 'cancelled' })
      time.advance(100)
      await newer.finished
      expect(engine.store.getNode('a')!.position).toEqual({ x: 100, y: 100 })
    } finally {
      vi.unstubAllGlobals()
      engine.destroy()
    }
  })
  it('renders/picks intermediate geometry without source writes and commits exactly once', async () => {
    const { engine, drawing } = setup(),
      time = clock(),
      version = engine.snapshot().version
    const mutation = vi.fn()
    engine.on('node:positions-updated', mutation)
    const animation = engine.animateLayoutResult(target, {
      durationMs: 100,
      easing: 'linear',
      scheduler: time.scheduler
    })
    time.advance(50)
    expect(engine.snapshot().version).toBe(version)
    expect(engine.store.getNode('a')!.position).toEqual({ x: 0, y: 0 })
    expect(drawing.painted().nodes[0].position).toEqual({ x: 50, y: 50 })
    expect(drawing.painted().edges[0].sourcePoint).toEqual({ x: 50, y: 50 })
    const picked = engine.pick(
      worldToScreen(engine.getViewport(), { x: 50, y: 50 })
    )
    expect(picked?.type).toBe('node')
    if (picked?.type === 'node')
      expect(picked.node.position).toEqual({ x: 50, y: 50 })
    time.advance(50)
    expect(await animation.finished).toEqual({ status: 'completed' })
    expect(engine.store.getNode('a')!.position).toEqual({ x: 100, y: 100 })
    expect(engine.snapshot().version).toBe(version + 1)
    expect(mutation).toHaveBeenCalledOnce()
    expect(time.pending()).toBe(0)
    engine.destroy()
  })
  it('explicit cancel restores source positions and camera freezes at its current frame', async () => {
    const { engine, drawing } = setup(),
      time = clock()
    const layout = engine.animateLayoutResult(target, {
      durationMs: 100,
      scheduler: time.scheduler
    })
    time.advance(50)
    layout.cancel()
    engine.render()
    expect(await layout.finished).toEqual({ status: 'cancelled' })
    expect(drawing.painted().nodes[0].position).toEqual({ x: 0, y: 0 })
    const camera = engine.animateViewport(
      { center: { x: 100, y: 60 }, zoom: 3 },
      { durationMs: 100, easing: 'linear', scheduler: time.scheduler }
    )
    time.advance(50)
    camera.cancel()
    expect(engine.getViewport().center).toEqual({ x: 50, y: 30 })
    expect(engine.getViewport().zoom).toBe(2)
    expect(await camera.finished).toEqual({ status: 'cancelled' })
    expect(time.pending()).toBe(0)
    engine.destroy()
  })
  it('commits the interpolated grab point once before a drag, with no snap to old coordinates', async () => {
    const { engine } = setup(),
      time = clock()
    const animation = engine.animateLayoutResult(target, {
      durationMs: 100,
      easing: 'linear',
      scheduler: time.scheduler
    })
    time.advance(50)
    const grabbed = engine.pick(
      worldToScreen(engine.getViewport(), { x: 50, y: 50 })
    )
    expect(grabbed?.type).toBe('node')
    if (grabbed?.type !== 'node') throw new Error('Expected interpolated node.')
    const start = worldToScreen(engine.getViewport(), grabbed.node.position)
    const drag = startNodeDrag({
      nodeId: grabbed.nodeId,
      nodePosition: grabbed.node.position,
      screenPoint: start,
      viewport: engine.getViewport(),
      pointerId: 1
    }).state
    engine.setInteractionState({ draggingNodeId: grabbed.nodeId })
    expect(engine.store.getNode('a')!.position).toEqual({ x: 50, y: 50 })
    const moved = updateNodeDrag(drag, {
      screenPoint: { x: start.x + 10, y: start.y },
      viewport: engine.getViewport(),
      pointerId: 1
    }).state
    engine.store.updateNodePosition('a', moved.currentNodePosition!)
    time.advance(100)
    expect(await animation.finished).toEqual({ status: 'cancelled' })
    expect(engine.store.getNode('a')!.position).toEqual({ x: 60, y: 50 })
    engine.destroy()
  })
  it('never overwrites source changes, filter changes or newer layouts with an old target', async () => {
    for (const change of ['source', 'filter', 'layout'] as const) {
      const { engine } = setup(),
        time = clock()
      const animation = engine.animateLayoutResult(target, {
        durationMs: 100,
        scheduler: time.scheduler
      })
      time.advance(20)
      const events = vi.fn()
      engine.onAny(events)
      if (change === 'source')
        engine.store.updateNodePosition('a', { x: 7, y: 8 })
      else if (change === 'filter')
        engine.setViewFilters([
          { id: 'hide', kind: 'node-filter', predicate: (n) => n.id !== 'a' }
        ])
      else
        engine.applyLayoutResult({
          positions: [{ id: 'a', key: 'a', position: { x: 9, y: 10 } }],
          bounds: null
        })
      const publishedEvents = events.mock.calls.length
      if (change !== 'filter') expect(publishedEvents).toBeGreaterThan(0)
      time.advance(200)
      expect(await animation.finished).toEqual({ status: 'cancelled' })
      expect(engine.store.getNode('a')!.position).toEqual(
        change === 'source'
          ? { x: 7, y: 8 }
          : change === 'layout'
            ? { x: 9, y: 10 }
            : { x: 0, y: 0 }
      )
      expect(events).toHaveBeenCalledTimes(publishedEvents)
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  })
  it('supports Reduced Motion, zero duration and target defensive copying', async () => {
    const { engine } = setup(),
      time = clock()
    const immediate = engine.animateLayoutResult(target, {
      reducedMotion: true,
      scheduler: time.scheduler
    })
    expect(await immediate.finished).toEqual({ status: 'completed' })
    expect(time.pending()).toBe(0)
    const mutable = {
      positions: [{ id: 'a', key: 'a', position: { x: 10, y: 20 } }],
      bounds: null
    }
    const delayed = engine.animateLayoutResult(mutable, {
      durationMs: 100,
      scheduler: time.scheduler
    })
    mutable.positions[0].position.x = 999
    time.advance(100)
    await delayed.finished
    expect(engine.store.getNode('a')!.position).toEqual({ x: 10, y: 20 })
    const camera = engine.animateViewport(
      { zoom: 2 },
      { durationMs: 0, scheduler: time.scheduler }
    )
    expect(await camera.finished).toEqual({ status: 'completed' })
    expect(engine.getViewport().zoom).toBe(2)
    engine.destroy()
  })
  it('cancels on unmount/destroy and ignores callbacks from a cancelled clock', async () => {
    for (const operation of ['unmount', 'destroy'] as const) {
      const { engine } = setup(),
        time = clock(),
        version = engine.snapshot().version
      const animation = engine.animateLayoutResult(target, {
        scheduler: time.scheduler
      })
      engine[operation]()
      time.advance(1000)
      expect(await animation.finished).toEqual({ status: 'cancelled' })
      expect(time.pending()).toBe(0)
      expect(engine.store.getVersion()).toBe(version)
      engine.destroy()
    }
  })
  it('animates newly expanded members from their group center and keeps synthetic positions view-owned', async () => {
    const time = clock(),
      groups = [{ id: 'team', nodeIds: ['a', 'b'] }]
    const drawing = renderer()
    const engine = createGraphEngine({
      graph,
      renderer: drawing.renderer,
      resizeObserverFactory: null,
      renderScheduler: { schedule: () => 1, cancel: () => {} },
      viewGroups: { groups, collapsedGroupIds: ['team'] }
    })
    engine.mount(container)
    const key = groupViewNodeId('team'),
      version = engine.snapshot().version
    const groupAnimation = engine.animateLayoutResult(
      {
        positions: [{ id: key, key, position: { x: 300, y: 300 } }],
        bounds: null
      },
      { durationMs: 100, scheduler: time.scheduler }
    )
    time.advance(100)
    await groupAnimation.finished
    expect(engine.snapshot().version).toBe(version)
    expect(engine.viewSnapshot().nodes[0].position).toEqual({ x: 300, y: 300 })
    engine.setViewGroups({ groups, collapsedGroupIds: [] })
    const expanded = engine.animateLayoutResult(target, {
      fromPositions: [{ id: 'a', key: 'a', position: { x: 300, y: 300 } }],
      durationMs: 100,
      scheduler: time.scheduler
    })
    expect(
      drawing.painted().nodes.find((n) => n.key === 'a')!.position
    ).toEqual({ x: 300, y: 300 })
    time.advance(50)
    expect(
      drawing.painted().nodes.find((n) => n.key === 'a')!.position
    ).toEqual({ x: 200, y: 200 })
    time.advance(50)
    await expanded.finished
    expect(engine.store.getNode('a')!.position).toEqual({ x: 100, y: 100 })
    engine.destroy()
  })
})

describe('a layout run that animates', () => {
  const layout = {
    name: 'fixed',
    run: () => ({
      positions: [
        { id: 'a', key: 'a', position: { x: 100, y: 100 } },
        { id: 'b', key: 'b', position: { x: 300, y: 100 } }
      ],
      bounds: {
        minX: 100,
        minY: 100,
        maxX: 300,
        maxY: 100,
        width: 200,
        height: 0
      }
    })
  }
  const drawnAt = (drawing: ReturnType<typeof renderer>) =>
    drawing.painted().nodes.map(({ position }) => position.x)

  it('glides from the old places to the new ones with the camera', async () => {
    const { engine, drawing } = setup()
    const time = clock()
    engine.setLayout(layout)
    await engine.runLayout({
      animate: { durationMs: 100, easing: 'linear', scheduler: time.scheduler },
      fitToView: { padding: 40 }
    })
    // The graph already holds the result, the picture is on its way.
    expect(engine.store.getNode('b')?.position).toEqual({ x: 300, y: 100 })
    expect(drawnAt(drawing)).toEqual([0, 200])
    const { zoom } = engine.getViewport()
    time.advance(50)
    expect(drawnAt(drawing)).toEqual([50, 250])
    time.advance(50)
    engine.render()
    expect(drawnAt(drawing)).toEqual([100, 300])
    expect(engine.getViewport().center).toEqual({ x: 200, y: 100 })
    expect(engine.getViewport().zoom).toBeGreaterThan(zoom)
    expect(engine.store.getNode('b')?.position).toEqual({ x: 300, y: 100 })
    engine.destroy()
  })

  it('reports the final camera at once, and leaves the camera to a person who moves it', async () => {
    for (const isMoved of [false, true]) {
      const { engine } = setup()
      const time = clock()
      const fits: number[] = []
      onLayoutFit(engine, ({ center }) => fits.push(center.x))
      engine.setLayout(layout)
      await engine.runLayout({
        animate: { durationMs: 100, scheduler: time.scheduler },
        fitToView: true
      })
      expect(fits).toEqual([200])
      time.advance(50)
      if (isMoved) engine.setViewport({ center: { x: 7, y: 7 } })
      time.advance(50)
      await Promise.resolve()
      expect(fits).toEqual([200])
      expect(engine.getViewport().center.x).toBe(isMoved ? 7 : 200)
      engine.destroy()
    }
  })

  it('jumps for reduced motion, without animate and for a first layout', async () => {
    const time = clock()
    for (const [places, animate] of [
      [graph.nodes, { reducedMotion: true, scheduler: time.scheduler }],
      [graph.nodes, undefined],
      [[{ id: 'a' }, { id: 'b' }], { scheduler: time.scheduler }]
    ] as const) {
      const { engine, drawing } = setup({ nodes: places, edges: graph.edges })
      engine.setLayout(layout)
      await engine.runLayout({ animate })
      engine.render()
      expect(drawnAt(drawing)).toEqual([100, 300])
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  })

  it('stops for a newer layout', async () => {
    const { engine, drawing } = setup()
    const time = clock()
    engine.setLayout(layout)
    const animate = { durationMs: 100, scheduler: time.scheduler }
    await engine.runLayout({ animate })
    time.advance(30)
    engine.setLayout({ ...layout, run: () => target })
    await engine.runLayout()
    engine.render()
    expect(drawnAt(drawing)[0]).toBe(100)
    expect(time.pending()).toBe(0)
    engine.destroy()
  })
})
