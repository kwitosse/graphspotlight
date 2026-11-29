import { describe, expect, it, vi } from 'vitest'

import type { GraphSnapshot } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphEngineLayout,
  type GraphEngineLifecycleEvent,
  type GraphEngineRenderScheduler,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import type { LayoutResult } from '@graphspotlight/layouts'
import type { PickResult } from '@graphspotlight/renderer'

function testContainer(): HTMLElement {
  return {
    nodeType: 1,
    clientWidth: 640,
    clientHeight: 480,
    getBoundingClientRect: () => ({ width: 640, height: 480 })
  } as HTMLElement
}

function manualRenderScheduler(): {
  readonly scheduler: GraphEngineRenderScheduler
  flush(): void
  pendingCount(): number
} {
  let nextHandle = 1
  const callbacks = new Map<number, () => void>()

  return {
    scheduler: {
      schedule(callback) {
        const handle = nextHandle++
        callbacks.set(handle, callback)
        return handle
      },
      cancel(handle) {
        callbacks.delete(handle as number)
      }
    },
    flush() {
      const pending = [...callbacks.values()]
      callbacks.clear()
      for (const callback of pending) callback()
    },
    pendingCount: () => callbacks.size
  }
}

function testRenderer(render = vi.fn()): GraphEngineRenderer {
  return {
    mount: vi.fn(),
    unmount: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn(),
    render,
    pick: vi.fn((): PickResult | null => null)
  }
}

function positionedResult(snapshot: GraphSnapshot, x: number): LayoutResult {
  const node = snapshot.nodes[0]
  return {
    positions: [{ id: node.id, key: node.key, position: { x, y: 0 } }],
    bounds: { minX: x, minY: 0, maxX: x, maxY: 0, width: 0, height: 0 }
  }
}

function controlled<T>(): {
  readonly promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
} {
  let resolvePromise: (value: T) => void = () => {}
  let rejectPromise: (error: unknown) => void = () => {}
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve
    rejectPromise = reject
  })
  return { promise, resolve: resolvePromise, reject: rejectPromise }
}

describe('GraphEngine lifecycle events', () => {
  it('reports one coalesced scheduled render and lets immediate render consume it', () => {
    const scheduler = manualRenderScheduler()
    const renderer = testRenderer()
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    const events: GraphEngineLifecycleEvent[] = []
    engine.onAnyLifecycle((event) => events.push(event))

    engine.mount(testContainer())
    engine.store.addNode({ id: 'b' })
    engine.setViewport({ zoom: 2 })
    engine.setInteractionState({ hoveredNodeId: 'a' })

    expect(scheduler.pendingCount()).toBe(1)
    expect(events).toEqual([
      { type: 'render:scheduled', reason: 'mount', snapshotVersion: 1 }
    ])

    engine.render()
    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(1)
    expect(scheduler.pendingCount()).toBe(0)
    expect(events.slice(1)).toEqual([
      {
        type: 'render:before',
        mode: 'immediate',
        reasons: ['mount', 'graph', 'viewport', 'interaction', 'manual'],
        snapshotVersion: 2
      },
      {
        type: 'render:after',
        mode: 'immediate',
        reasons: ['mount', 'graph', 'viewport', 'interaction', 'manual'],
        snapshotVersion: 2
      }
    ])
  })

  it('absorbs reentrant render and coalesces mutations during rendering', () => {
    const scheduler = manualRenderScheduler()
    const renderer = testRenderer()
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    let beforeCount = 0
    engine.onLifecycle('render:before', () => {
      beforeCount += 1
      if (beforeCount === 1) {
        engine.render()
        engine.store.addNode({ id: 'during-render' })
      }
    })

    engine.mount(testContainer())
    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(1)
    expect(scheduler.pendingCount()).toBe(1)

    scheduler.flush()
    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(beforeCount).toBe(2)
    expect(scheduler.pendingCount()).toBe(0)
  })

  it('recovers when a custom render scheduler rejects a frame', () => {
    const renderer = testRenderer()
    const callbacks: Array<() => void> = []
    const schedulingError = new Error('scheduler failed')
    let attempts = 0
    const scheduler: GraphEngineRenderScheduler = {
      schedule(callback) {
        attempts += 1
        if (attempts === 1) throw schedulingError
        callbacks.push(callback)
        return attempts
      },
      cancel: vi.fn()
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler,
      resizeObserverFactory: null
    })
    const eventTypes: string[] = []
    engine.onAnyLifecycle((event) => eventTypes.push(event.type))

    expect(() => engine.mount(testContainer())).toThrow(schedulingError)
    expect(eventTypes).toEqual([])

    engine.invalidateRender()
    expect(callbacks).toHaveLength(1)
    callbacks[0]()

    expect(renderer.render).toHaveBeenCalledOnce()
    expect(eventTypes).toEqual([
      'render:scheduled',
      'render:before',
      'render:after'
    ])
  })

  it('skips drawing after reentrant unmount or destroy and ends at destroy', () => {
    const unmountScheduler = manualRenderScheduler()
    const unmountRenderer = testRenderer()
    const unmountEngine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer: unmountRenderer,
      renderScheduler: unmountScheduler.scheduler,
      resizeObserverFactory: null
    })
    unmountEngine.onLifecycle('render:before', () => unmountEngine.unmount())
    unmountEngine.mount(testContainer())
    unmountScheduler.flush()
    expect(unmountRenderer.render).not.toHaveBeenCalled()

    const destroyScheduler = manualRenderScheduler()
    const destroyRenderer = testRenderer()
    const destroyEngine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer: destroyRenderer,
      renderScheduler: destroyScheduler.scheduler,
      resizeObserverFactory: null
    })
    const firstBefore = vi.fn(() => destroyEngine.destroy())
    const secondBefore = vi.fn()
    const anyEvent = vi.fn()
    destroyEngine.onLifecycle('render:before', firstBefore)
    destroyEngine.onLifecycle('render:before', secondBefore)
    destroyEngine.onAnyLifecycle(anyEvent)
    destroyEngine.mount(testContainer())
    destroyScheduler.flush()

    expect(destroyRenderer.render).not.toHaveBeenCalled()
    expect(firstBefore).toHaveBeenCalledOnce()
    expect(secondBefore).not.toHaveBeenCalled()
    expect(anyEvent.mock.calls.map(([event]) => event.type)).toEqual([
      'render:scheduled',
      'engine:destroyed'
    ])
  })

  it('publishes positions before completion without overwriting reentrant state', async () => {
    const layout: GraphEngineLayout = {
      name: 'observable',
      run: (snapshot) => positionedResult(snapshot as GraphSnapshot, 30)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout
    })
    const order: string[] = []
    engine.on('node:positions-updated', (event) => {
      order.push(`${event.type}:${event.version}`)
      engine.setViewport({ center: { x: 90, y: 80 }, zoom: 2 })
      engine.store.addNode({ id: 'later' })
    })
    engine.on('graph:changed', (event) => {
      order.push(`${event.type}:${event.version}`)
    })
    engine.onLifecycle('layout:completed', (event) => {
      order.push(`${event.type}:${event.appliedVersion}`)
    })

    const application = await engine.runLayout({ fitToView: true })

    expect(application).toMatchObject({
      appliedVersion: 2,
      appliedNodeCount: 1,
      viewport: { center: { x: 90, y: 80 }, zoom: 2 }
    })
    expect(engine.snapshot()).toMatchObject({
      version: 3,
      nodes: [
        { id: 'a', position: { x: 30, y: 0 } },
        { id: 'later', position: null }
      ]
    })
    expect(order).toEqual([
      'node:positions-updated:2',
      'graph:changed:3',
      'graph:changed:2',
      'layout:completed:2'
    ])
  })

  it('makes the newest reentrant layout run the only applicable run', async () => {
    const controls: ReturnType<typeof controlled<LayoutResult>>[] = []
    const snapshots: GraphSnapshot[] = []
    const runLayout = vi.fn((snapshot: GraphSnapshot) => {
      snapshots.push(snapshot)
      const control = controlled<LayoutResult>()
      controls.push(control)
      return control.promise
    })
    const layout: GraphEngineLayout = {
      name: 'reentrant-supersession',
      run: runLayout
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout
    })
    const events: GraphEngineLifecycleEvent[] = []
    let reentrantRun: Promise<unknown> | undefined
    engine.onAnyLifecycle((event) => events.push(event))
    engine.onLifecycle('layout:cancelled', (event) => {
      if (event.runId === 1) reentrantRun = engine.runLayout()
    })

    const firstRun = engine.runLayout()
    const firstRejection = expect(firstRun).rejects.toThrow(
      'Layout run was superseded by a newer layout run.'
    )
    const secondRun = engine.runLayout()
    const secondRejection = expect(secondRun).rejects.toThrow(
      'Layout run was superseded by a newer layout run.'
    )

    await firstRejection
    await secondRejection
    expect(runLayout).toHaveBeenCalledTimes(3)
    expect(controls).toHaveLength(3)
    expect(reentrantRun).toBeDefined()

    controls[2].resolve(positionedResult(snapshots[2], 60))
    await expect(reentrantRun).resolves.toMatchObject({ appliedNodeCount: 1 })
    controls[0].reject(new Error('late canceled failure'))
    controls[1].reject(new Error('second late canceled failure'))
    await Promise.resolve()

    expect(engine.snapshot().nodes[0].position).toEqual({ x: 60, y: 0 })
    expect(
      events
        .filter((event) => event.type.startsWith('layout:'))
        .map((event) => `${event.type}:${event.runId}`)
    ).toEqual([
      'layout:started:1',
      'layout:started:2',
      'layout:cancelled:1',
      'layout:started:3',
      'layout:cancelled:2',
      'layout:completed:3'
    ])
  })

  it('marks graph-invalidated work stale before late layout rejection', async () => {
    const control = controlled<LayoutResult>()
    const layout: GraphEngineLayout = {
      name: 'stale',
      run: () => control.promise
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout
    })
    const events: GraphEngineLifecycleEvent[] = []
    engine.onAnyLifecycle((event) => events.push(event))

    const run = engine.runLayout()
    const rejection = expect(run).rejects.toThrow(
      'Layout run was superseded by a graph change.'
    )
    engine.store.addNode({ id: 'b' })
    await rejection
    control.reject(new Error('late stale failure'))
    await Promise.resolve()

    expect(
      events
        .filter((event) => event.type.startsWith('layout:'))
        .map((event) => event.type)
    ).toEqual(['layout:started', 'layout:stale'])
  })

  it('does not invoke layout after a start observer invalidates its snapshot', async () => {
    const runLayout = vi.fn(() => ({ positions: [], bounds: null }))
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout: { name: 'invalidated-at-start', run: runLayout }
    })
    const eventTypes: string[] = []
    engine.onAnyLifecycle((event) => eventTypes.push(event.type))
    engine.onLifecycle('layout:started', () => {
      engine.store.addNode({ id: 'b' })
    })

    await expect(engine.runLayout()).rejects.toThrow(
      'Layout run was superseded by a graph change.'
    )
    expect(runLayout).not.toHaveBeenCalled()
    expect(eventTypes).toEqual(['layout:started', 'layout:stale'])
  })

  it('emits one layout error for sync, async, and application failures', async () => {
    const synchronousError = new Error('sync layout failure')
    const asynchronousError = new Error('async layout failure')
    const cases: Array<{
      name: string
      run: GraphEngineLayout['run']
      message: string
    }> = [
      {
        name: 'sync-error',
        run: () => {
          throw synchronousError
        },
        message: synchronousError.message
      },
      {
        name: 'async-error',
        run: () => Promise.reject(asynchronousError),
        message: asynchronousError.message
      },
      {
        name: 'invalid-application',
        run: () => ({
          positions: [
            {
              id: 'missing',
              key: 'node:missing',
              position: { x: 1, y: 2 }
            }
          ],
          bounds: null
        }),
        message: 'Layout result references unknown node "missing".'
      }
    ]

    for (const testCase of cases) {
      const engine = createGraphEngine({
        graph: { nodes: [{ id: 'a' }] },
        layout: { name: testCase.name, run: testCase.run }
      })
      const events: GraphEngineLifecycleEvent[] = []
      engine.onAnyLifecycle((event) => events.push(event))

      const rejection = await engine.runLayout().catch((error) => error)

      expect(rejection).toBeInstanceOf(Error)
      expect((rejection as Error).message).toBe(testCase.message)
      expect(events.map((event) => event.type)).toEqual([
        'layout:started',
        'layout:error'
      ])
      expect(events[1]).toMatchObject({
        type: 'layout:error',
        runId: 1,
        layoutName: testCase.name,
        snapshotVersion: 1,
        error: rejection
      })
    }
  })

  it('cancels active work on destroy and consumes a late rejection', async () => {
    const control = controlled<LayoutResult>()
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout: { name: 'destroyed', run: () => control.promise }
    })
    const eventTypes: string[] = []
    engine.onAnyLifecycle((event) => eventTypes.push(event.type))

    const run = engine.runLayout()
    const rejection = expect(run).rejects.toThrow(
      'GraphEngine has been destroyed.'
    )
    engine.destroy()
    engine.destroy()
    await rejection
    control.reject(new Error('late destroyed failure'))
    await Promise.resolve()

    expect(eventTypes).toEqual([
      'layout:started',
      'layout:cancelled',
      'engine:destroyed'
    ])
  })

  it('isolates observer and observer-error-handler failures', () => {
    const scheduler = manualRenderScheduler()
    const renderer = testRenderer()
    const observerError = new Error('observer failed')
    const errorHandlerError = new Error('error handler failed')
    const reportError = vi.fn()
    vi.stubGlobal('reportError', reportError)

    try {
      const lifecycleObserverErrorHandler = vi.fn(() => {
        throw errorHandlerError
      })
      const engine = createGraphEngine({
        graph: { nodes: [{ id: 'a' }] },
        renderer,
        renderScheduler: scheduler.scheduler,
        resizeObserverFactory: null,
        lifecycleObserverErrorHandler
      })
      engine.onLifecycle('render:scheduled', () => {
        throw observerError
      })

      expect(() => engine.mount(testContainer())).not.toThrow()
      expect(scheduler.pendingCount()).toBe(1)
      expect(lifecycleObserverErrorHandler).toHaveBeenCalledWith(
        observerError,
        expect.objectContaining({ type: 'render:scheduled' })
      )
      expect(reportError).toHaveBeenCalledWith(errorHandlerError)

      scheduler.flush()
      expect(renderer.render).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reports renderer and render-snapshot failures', () => {
    const rendererError = new Error('renderer failed')
    const renderer = testRenderer(
      vi.fn(() => {
        throw rendererError
      })
    )
    const renderEngine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer
    })
    const renderEvents: GraphEngineLifecycleEvent[] = []
    renderEngine.onAnyLifecycle((event) => renderEvents.push(event))

    expect(() => renderEngine.render()).toThrow(rendererError)
    expect(renderEvents.map((event) => event.type)).toEqual([
      'render:before',
      'render:error'
    ])
    expect(renderEvents[1]).toMatchObject({
      type: 'render:error',
      mode: 'immediate',
      reasons: ['manual'],
      snapshotVersion: 1,
      error: rendererError
    })

    const snapshotEngine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer: testRenderer()
    })
    const baseline = snapshotEngine.snapshot()
    const snapshotError = new Error('snapshot failed')
    vi.spyOn(snapshotEngine.store, 'snapshot')
      .mockReturnValueOnce(baseline)
      .mockImplementationOnce(() => {
        throw snapshotError
      })
    const snapshotEvents: GraphEngineLifecycleEvent[] = []
    snapshotEngine.onAnyLifecycle((event) => snapshotEvents.push(event))

    expect(() => snapshotEngine.render()).toThrow(snapshotError)
    expect(snapshotEvents).toEqual([
      {
        type: 'render:error',
        mode: 'immediate',
        reasons: ['manual'],
        snapshotVersion: 1,
        error: snapshotError
      }
    ])
  })

  it('finishes teardown and reports failures from renderer cleanup', async () => {
    const scheduler = manualRenderScheduler()
    const unmountError = new Error('unmount failed')
    const destroyError = new Error('destroy failed')
    const renderer: GraphEngineRenderer = {
      ...testRenderer(),
      unmount: vi.fn(() => {
        throw unmountError
      }),
      destroy: vi.fn(() => {
        throw destroyError
      })
    }
    const control = controlled<LayoutResult>()
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      layout: { name: 'teardown', run: () => control.promise },
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    const eventTypes: string[] = []
    engine.onAnyLifecycle((event) => eventTypes.push(event.type))
    engine.mount(testContainer())
    const run = engine.runLayout()
    const rejection = expect(run).rejects.toThrow(
      'GraphEngine has been destroyed.'
    )

    let teardownError: unknown
    try {
      engine.destroy()
    } catch (error) {
      teardownError = error
    }

    expect(teardownError).toBeInstanceOf(AggregateError)
    expect((teardownError as AggregateError).errors).toEqual([
      unmountError,
      destroyError
    ])
    await rejection
    control.resolve(positionedResult(engine.snapshot(), 100))
    await Promise.resolve()
    scheduler.flush()
    expect(renderer.render).not.toHaveBeenCalled()
    expect(eventTypes).toEqual([
      'render:scheduled',
      'layout:started',
      'layout:cancelled',
      'engine:destroyed'
    ])
    expect(() => engine.destroy()).not.toThrow()
  })

  it('does not run layout for graph, viewport, interaction, or resize work', () => {
    const scheduler = manualRenderScheduler()
    const layout: GraphEngineLayout = {
      name: 'explicit-only',
      run: vi.fn(() => ({ positions: [], bounds: null }))
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout,
      renderer: testRenderer(),
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })

    engine.mount(testContainer())
    scheduler.flush()
    engine.store.addNode({ id: 'b' })
    engine.setViewport({ zoom: 2 })
    engine.setInteractionState({ hoveredNodeId: 'a' })
    engine.resize({ width: 800, height: 600 })
    scheduler.flush()

    expect(layout.run).not.toHaveBeenCalled()
  })
})

it('reuses frozen world items for camera changes and refreshes changed graph/style/views', () => {
  const scheduler = manualRenderScheduler()
  const render = vi.fn()
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b' }] },
    renderer: testRenderer(render),
    renderScheduler: scheduler.scheduler,
    resizeObserverFactory: null
  })
  engine.mount(testContainer())
  scheduler.flush()
  const initial = render.mock.calls.at(-1)![0]
  engine.setViewport({ zoom: 2 })
  scheduler.flush()
  const zoomed = render.mock.calls.at(-1)![0]
  expect(zoomed.viewport.zoom).toBe(2)
  expect(zoomed.nodes).toBe(initial.nodes)
  expect(Object.isFrozen(zoomed.nodes[0].position)).toBe(true)
  engine.store.updateNodePosition('a', { x: 20, y: 30 })
  engine.store.updateNodeAttributes('a', { 'graphora:style': { radius: 33 } })
  scheduler.flush()
  const moved = render.mock.calls.at(-1)![0]
  expect(moved.nodes[0]).toMatchObject({
    position: { x: 20, y: 30 },
    radius: 33
  })
  expect(initial.nodes[0].position).toEqual({ x: 0, y: 0 })
  engine.setViewFilters([
    { id: 'hide', kind: 'node-filter', predicate: (node) => node.id !== 'a' }
  ])
  scheduler.flush()
  expect(
    render.mock.calls.at(-1)![0].nodes.map((node: { id: string }) => node.id)
  ).toEqual(['b'])
  engine.destroy()
})

it('retires duplicate subscriptions together without affecting a later subscription', () => {
  const engine = createGraphEngine()
  const listener = vi.fn()
  const first = engine.onLifecycle('engine:destroyed', listener)
  const duplicate = engine.onLifecycle('engine:destroyed', listener)
  first()
  engine.onLifecycle('engine:destroyed', listener)
  duplicate()

  engine.destroy()

  expect(listener).toHaveBeenCalledOnce()
})
