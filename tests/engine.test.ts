import { describe, expect, it, vi } from 'vitest'

import {
  createGraphStore,
  type GraphEvent,
  type GraphEventType,
  type GraphSnapshot,
  type RawGraph
} from '@graphspotlight/core'
import {
  GraphEngine,
  createGraphEngine,
  type GraphEngineLayout,
  type GraphEngineRenderScheduler,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createCircularLayout,
  type LayoutResult
} from '@graphspotlight/layouts'
import type {
  PickResult,
  RenderSnapshot,
  ViewportSize
} from '@graphspotlight/renderer'

function testContainer(size?: ViewportSize): HTMLElement {
  return {
    nodeType: 1,
    clientWidth: size?.width,
    clientHeight: size?.height,
    getBoundingClientRect: () => ({
      width: size?.width ?? 0,
      height: size?.height ?? 0
    })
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
        const handle = nextHandle
        nextHandle += 1
        callbacks.set(handle, callback)

        return handle
      },
      cancel(handle) {
        callbacks.delete(handle as number)
      }
    },
    flush() {
      const pendingCallbacks = [...callbacks.values()]
      callbacks.clear()

      for (const callback of pendingCallbacks) {
        callback()
      }
    },
    pendingCount() {
      return callbacks.size
    }
  }
}

function resizeObserverHarness(): {
  readonly factory: (callback: (size: ViewportSize) => void) => {
    observe(container: HTMLElement): void
    disconnect(): void
  }
  readonly observe: ReturnType<typeof vi.fn>
  readonly disconnect: ReturnType<typeof vi.fn>
  resize(size: ViewportSize): void
} {
  let callback: ((size: ViewportSize) => void) | null = null
  const observe = vi.fn()
  const disconnect = vi.fn()

  return {
    factory(nextCallback) {
      callback = nextCallback

      return {
        observe,
        disconnect
      }
    },
    observe,
    disconnect,
    resize(size) {
      callback?.(size)
    }
  }
}

function eventTypes(events: readonly GraphEvent[]): readonly GraphEventType[] {
  return events.map((event) => event.type)
}

function layoutResult(
  positions: LayoutResult['positions'],
  bounds: LayoutResult['bounds']
): LayoutResult {
  return {
    positions,
    bounds
  }
}

function deferred<T>(): {
  readonly promise: Promise<T>
  resolve(value: T): void
} {
  let resolvePromise: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve
  })

  return {
    promise,
    resolve: resolvePromise
  }
}

describe('GraphEngine', () => {
  it('constructs with raw graph input and exposes snapshots', () => {
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'a', position: { x: 1, y: 2 } }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      }
    })

    expect(engine).toBeInstanceOf(GraphEngine)
    expect(engine.snapshot()).toMatchObject({
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    })
  })

  it('allows a rendered focus anchor on a clip boundary and rejects points beyond it', () => {
    let anchorX = 400
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: () => null,
      getItemAnchor: (item) =>
        item.type === 'edge'
          ? {
              type: 'edge',
              source: { x: 398, y: 230 },
              target: { x: 398, y: 235 },
              midpoint: { x: anchorX, y: 240 }
            }
          : undefined
    }
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'box', position: { x: 0, y: 0 } },
          { id: 'off', position: { x: 200, y: 120 } }
        ],
        edges: [{ id: 'loop', source: 'off', target: 'off' }]
      },
      renderer,
      resizeObserverFactory: null
    })
    engine.mount(testContainer({ width: 400, height: 240 }))
    engine.setInteractionState({ focusedEdgeId: 'loop' })
    const fallback = { type: 'node' as const, id: 'box' }
    expect(engine.pickFocused(fallback, true)).toMatchObject({
      type: 'edge',
      edgeId: 'loop',
      screenPoint: { x: 400, y: 240 }
    })
    expect(engine.pickFocused(fallback)).toMatchObject({
      type: 'node',
      nodeId: 'box'
    })
    anchorX = 400.000000001
    expect(engine.pickFocused(fallback, true)).toMatchObject({
      type: 'node',
      nodeId: 'box'
    })
    engine.destroy()
  })

  it('skips known hidden focus and keeps the logical fallback for unknown visibility', () => {
    let status: 'hidden' | 'unknown' | 'visible' = 'hidden'
    const edgeAnchor = {
      type: 'edge' as const,
      source: { x: 150, y: 120 },
      target: { x: 200, y: 120 },
      midpoint: { x: 175, y: 120 }
    }
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: () => null,
      getItemAnchorResult: (item) => {
        if (item.id === 'box') return { status: 'unknown' }
        return status === 'visible'
          ? { status, anchor: edgeAnchor }
          : { status }
      }
    }
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'box', position: { x: -60, y: 0 } },
          { id: 'ring', position: { x: 0, y: 0 } }
        ],
        edges: [{ id: 'edge', source: 'box', target: 'ring' }]
      },
      renderer,
      resizeObserverFactory: null
    })
    engine.mount(testContainer({ width: 400, height: 240 }))
    const fallback = { type: 'node' as const, id: 'box' }
    engine.setInteractionState({ focusedNodeId: 'ring' })
    expect(engine.pickFocused(fallback, true)).toMatchObject({ nodeId: 'box' })
    expect(engine.pickFocused(undefined, true)).toBeNull()
    expect(engine.pickFocused(fallback)).toMatchObject({ nodeId: 'ring' })
    status = 'unknown'
    expect(engine.pickFocused(fallback, true)).toMatchObject({ nodeId: 'ring' })

    engine.setInteractionState({ focusedNodeId: null, focusedEdgeId: 'edge' })
    status = 'hidden'
    expect(engine.pickFocused(fallback, true)).toMatchObject({ nodeId: 'box' })
    status = 'unknown'
    expect(engine.pickFocused(fallback, true)).toMatchObject({ edgeId: 'edge' })
    status = 'visible'
    expect(engine.pickFocused(fallback, true)).toMatchObject({
      edgeId: 'edge',
      screenPoint: { x: 175, y: 120 }
    })
    renderer.getItemAnchor = (item) =>
      item.type === 'edge'
        ? {
            ...edgeAnchor,
            midpoint: { x: 185, y: 120 }
          }
        : undefined
    expect(engine.pickFocused(fallback, true)).toMatchObject({
      edgeId: 'edge',
      screenPoint: { x: 175, y: 120 }
    })
    status = 'unknown'
    expect(engine.pickFocused(fallback, true)).toMatchObject({
      edgeId: 'edge',
      screenPoint: { x: 185, y: 120 }
    })
    status = 'hidden'
    expect(engine.pickFocused(fallback, true)).toMatchObject({ nodeId: 'box' })
    engine.destroy()
  })

  it('constructs with an existing GraphStore', () => {
    const store = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ source: 1, target: 2 }]
    })
    const engine = createGraphEngine({ store })

    expect(engine.store).toBe(store)
    expect(engine.snapshot()).toEqual(store.snapshot())
  })

  it('loads graph data through the core store update flow', () => {
    const store = createGraphStore({ nodes: [{ id: 'old' }] })
    const engine = createGraphEngine({ store })
    const events: GraphEvent[] = []

    engine.onAny((event) => events.push(event))

    expect(
      engine.loadGraph({
        nodes: [{ id: 'next' }, { id: 'other' }],
        edges: [{ id: 'next-other', source: 'next', target: 'other' }]
      })
    ).toEqual({ ok: true, version: 2 })

    expect(store.getNode('old')).toBeUndefined()
    expect(store.getEdge('next-other')).toBeDefined()
    expect(eventTypes(events)).toEqual(['graph:loaded', 'graph:changed'])
  })

  it('forwards core graph events without changing event order', () => {
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    const events: GraphEvent[] = []

    engine.onAny((event) => events.push(event))
    engine.store.addNode({ id: 'b' })

    expect(eventTypes(events)).toEqual(['node:added', 'graph:changed'])
  })

  it('invalidates one render for a batch without running layout', () => {
    const scheduler = manualRenderScheduler()
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const layout: GraphEngineLayout = {
      name: 'unused',
      run: vi.fn()
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      layout,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    engine.mount(testContainer({ width: 100, height: 100 }))
    scheduler.flush()
    vi.mocked(renderer.render).mockClear()

    engine.store.applyBatch([
      { type: 'add-node', node: { id: 'b' } },
      { type: 'add-edge', edge: { id: 'ab', source: 'a', target: 'b' } },
      { type: 'update-node-position', id: 'b', position: { x: 10, y: 5 } }
    ])

    expect(scheduler.pendingCount()).toBe(1)
    expect(layout.run).not.toHaveBeenCalled()
    scheduler.flush()
    expect(renderer.render).toHaveBeenCalledTimes(1)
  })

  it('retires source subscriptions when an engine leaves a shared store', async () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const pending = deferred<LayoutResult>()
    const engine = createGraphEngine({
      store,
      layout: { name: 'pending', run: () => pending.promise }
    })
    const sourceObserver = vi.fn()
    const lifecycle: string[] = []
    engine.onAny(sourceObserver)
    engine.onAnyLifecycle((event) => lifecycle.push(event.type))

    const run = engine.runLayout()
    const stale = expect(run).rejects.toThrow('graph change')
    const before = engine.getPositionRevision()
    store.applyBatch([
      { type: 'add-node', node: { id: 'b' } },
      { type: 'update-node-position', id: 'a', position: { x: 10, y: 5 } }
    ])
    await stale
    expect(engine.getPositionRevision()).toBe(before + 1)
    expect(engine.viewSnapshot().nodes.map((node) => node.id)).toEqual([
      'a',
      'b'
    ])
    expect(sourceObserver).toHaveBeenCalledTimes(2)
    engine.destroy()

    sourceObserver.mockClear()
    const retired = engine.getPositionRevision()
    store.applyBatch([
      { type: 'update-node-position', id: 'a', position: { x: 20, y: 5 } }
    ])
    pending.resolve({ positions: [], bounds: null })
    await Promise.resolve()

    expect(engine.snapshot().nodes[0].position).toEqual({ x: 20, y: 5 })
    expect(engine.getPositionRevision()).toBe(retired)
    expect(sourceObserver).not.toHaveBeenCalled()
    expect(lifecycle).toEqual([
      'layout:started',
      'layout:stale',
      'engine:destroyed'
    ])
  })

  it('mounts a renderer and renders the current snapshot', () => {
    const scheduler = manualRenderScheduler()
    const renderSnapshots: RenderSnapshot[] = []
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn((snapshot) => renderSnapshots.push(snapshot)),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'a', label: 'Alpha', position: { x: 10, y: 20 } }]
      },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    const container = testContainer({ width: 640, height: 480 })

    engine.mount(container)

    expect(renderer.mount).toHaveBeenCalledWith(container)
    expect(renderer.resize).toHaveBeenCalledWith({ width: 640, height: 480 })
    expect(renderer.render).not.toHaveBeenCalled()
    expect(scheduler.pendingCount()).toBe(1)

    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(1)
    expect(renderSnapshots[0]).toMatchObject({
      version: 1,
      viewport: { width: 640, height: 480, center: { x: 0, y: 0 }, zoom: 1 },
      nodes: [
        {
          id: 'a',
          position: { x: 10, y: 20 },
          label: 'Alpha',
          needsLayout: false
        }
      ],
      edges: [],
      labels: [{ ownerType: 'node', ownerId: 'a', text: 'Alpha' }],
      theme: { backgroundColor: '#ffffff' },
      interaction: { hoveredNodeId: null, selectedNodeIds: [] }
    })
  })

  it('resolves theme, style attributes, and interaction overlays in render snapshots', () => {
    const renderSnapshots: RenderSnapshot[] = []
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn((snapshot) => renderSnapshots.push(snapshot)),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: {
        nodes: [
          {
            id: 'a',
            label: 'Alpha',
            position: { x: 0, y: 0 },
            attributes: {
              'graphora:style': {
                fill: '#16a34a',
                radius: 24,
                label: { visible: false }
              }
            }
          },
          { id: 'b', position: { x: 40, y: 0 } }
        ],
        edges: [
          {
            id: 'ab',
            source: 'a',
            target: 'b',
            label: 'connects',
            attributes: {
              'graphora:style': {
                strokeWidth: 4,
                arrow: { end: false }
              }
            }
          }
        ]
      },
      renderer,
      theme: {
        backgroundColor: '#f8fafc',
        node: { fill: '#94a3b8', stroke: '#334155', radius: 18 },
        edge: { stroke: '#475569' }
      },
      interaction: {
        hoveredNodeId: 'a',
        selectedNodeIds: ['a'],
        selectedEdgeIds: ['ab']
      },
      interactionStyles: {
        hover: { node: { fill: '#38bdf8', stroke: '#0ea5e9' } },
        selection: {
          node: { stroke: '#7c3aed', strokeWidth: 3 },
          edge: { stroke: '#7c3aed' }
        }
      }
    })

    engine.render()

    expect(renderSnapshots[0]).toMatchObject({
      theme: { backgroundColor: '#f8fafc' },
      interaction: {
        hoveredNodeId: 'a',
        selectedNodeIds: ['a'],
        selectedEdgeIds: ['ab']
      },
      nodes: [
        {
          id: 'a',
          radius: 24,
          size: { width: 48, height: 48 },
          style: {
            fill: '#38bdf8',
            stroke: '#7c3aed',
            strokeWidth: 3,
            radius: 24
          }
        },
        {
          id: 'b',
          radius: 18,
          style: { fill: '#94a3b8', stroke: '#334155' }
        }
      ],
      edges: [
        {
          id: 'ab',
          style: {
            stroke: '#7c3aed',
            strokeWidth: 4,
            arrow: { end: false }
          }
        }
      ],
      labels: [{ ownerType: 'edge', ownerId: 'ab', text: 'connects' }]
    })
    expect(renderSnapshots[0].labels).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ ownerId: 'a' })])
    )
  })

  it('updates interaction state and schedules a redraw when mounted', () => {
    const scheduler = manualRenderScheduler()
    const renderSnapshots: RenderSnapshot[] = []
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn((snapshot) => renderSnapshots.push(snapshot)),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null,
      interactionStyles: {
        hover: { node: { fill: '#38bdf8' } }
      }
    })

    engine.mount(testContainer({ width: 100, height: 100 }))
    scheduler.flush()

    expect(engine.setInteractionState({ hoveredNodeId: 'a' })).toMatchObject({
      hoveredNodeId: 'a',
      selectedNodeIds: []
    })
    expect(scheduler.pendingCount()).toBe(1)

    scheduler.flush()

    expect(renderSnapshots.at(-1)?.nodes[0]).toMatchObject({
      id: 'a',
      style: { fill: '#38bdf8' }
    })
  })

  it('applies complete runtime palettes with merge, replace and startup reset', () => {
    const scheduler = manualRenderScheduler()
    const draws: RenderSnapshot[] = []
    const engine = createGraphEngine({
      graph: {
        nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b' }],
        edges: [{ id: 'ab', source: 'a', target: 'b', label: 'Link' }]
      },
      interaction: { selectedNodeIds: ['a'], selectedEdgeIds: ['ab'] },
      interactionStyles: {
        selection: { edge: { stroke: '#723', strokeWidth: 7 } }
      },
      theme: { edge: { stroke: '#246', strokeWidth: 1 } },
      renderer: {
        mount: vi.fn(),
        unmount: vi.fn(),
        resize: vi.fn(),
        render: (snapshot) => draws.push(snapshot),
        pick: () => null
      },
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    engine.mount(testContainer({ width: 200, height: 120 }))
    scheduler.flush()
    const startup = engine.getInteractionStyles()
    const interaction = engine.getInteractionState()
    const source = engine.snapshot()
    expect(draws.at(-1)?.edges[0].style.strokeWidth).toBe(7)

    const dash = [4, 2]
    engine.setInteractionStyles({
      selection: {
        edge: { stroke: '#972', strokeDash: dash },
        label: { visible: false }
      }
    })
    dash[0] = 30
    expect(scheduler.pendingCount()).toBe(1)
    scheduler.flush()
    expect(draws.at(-1)?.edges[0].style).toMatchObject({
      stroke: '#972',
      strokeWidth: 2.5,
      strokeDash: [4, 2]
    })
    expect(draws.at(-1)?.labels).toHaveLength(0)
    expect(
      Object.isFrozen(engine.getInteractionStyles().selection.edge?.strokeDash)
    ).toBe(true)

    engine.setInteractionStyles(
      { selection: { node: { stroke: '#321' } } },
      'replace'
    )
    scheduler.flush()
    expect(draws.at(-1)?.edges[0].style).toMatchObject({
      stroke: '#246',
      strokeWidth: 1
    })
    expect(draws.at(-1)?.labels).toHaveLength(2)
    expect(engine.getInteractionStyles().hover).toEqual({})
    engine.setInteractionStyles({})
    scheduler.flush()
    expect(draws.at(-1)?.edges[0].style).toMatchObject({
      stroke: '#6d28d9',
      strokeWidth: 2.5
    })

    engine.resetInteractionStyles()
    scheduler.flush()
    expect(draws.at(-1)?.edges[0].style).toMatchObject({
      stroke: '#723',
      strokeWidth: 7
    })
    expect(engine.getInteractionStyles()).toBe(startup)
    expect(engine.getInteractionState()).toBe(interaction)
    expect(engine.snapshot()).toEqual(source)
    const otherEngine = createGraphEngine()
    expect(otherEngine.getInteractionStyles().selection.edge?.strokeWidth).toBe(
      2.5
    )
    otherEngine.destroy()
    engine.destroy()
  })

  it('rejects invalid runtime interaction palettes before publication', () => {
    const scheduler = manualRenderScheduler()
    const engine = createGraphEngine({
      renderer: {
        mount: vi.fn(),
        unmount: vi.fn(),
        resize: vi.fn(),
        render: vi.fn(),
        pick: () => null
      },
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })
    engine.mount(testContainer({ width: 200, height: 120 }))
    scheduler.flush()
    const before = engine.getInteractionStyles()
    const read = vi.fn(() => '#f00')
    const dash = [3, 2]
    Object.defineProperty(dash, '0', { get: read })
    const invalid = [
      () => engine.setInteractionStyles({ hover: { node: { radius: NaN } } }),
      () => engine.setInteractionStyles({ hover: { label: { fontSize: 0 } } }),
      () =>
        engine.setInteractionStyles({ hover: { edge: { strokeDash: dash } } }),
      () =>
        engine.setInteractionStyles({
          hover: {
            node: {
              get stroke() {
                return read()
              }
            }
          }
        }),
      () =>
        engine.setInteractionStyles({
          selection: { node: { stroke: '#fff' } },
          highlight: { edge: { strokeWidth: -1 } }
        }),
      // @ts-expect-error JavaScript callers can supply an unsupported mode.
      () => engine.setInteractionStyles({}, 'append')
    ]
    for (const apply of invalid) expect(apply).toThrow(TypeError)
    expect(read).not.toHaveBeenCalled()
    expect(engine.getInteractionStyles()).toBe(before)
    expect(scheduler.pendingCount()).toBe(0)
    engine.destroy()
  })

  it('runs the configured public layout and applies positions through core mutations', async () => {
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const layout = createCircularLayout({ radius: 50 })
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout,
      renderer
    })
    const events: GraphEvent[] = []

    engine.onAny((event) => events.push(event))
    const application = await engine.runLayout()

    expect(application).toMatchObject({
      layoutName: 'circular',
      appliedNodeCount: 2,
      // With the default circles, which have a radius of 16.
      bounds: { minX: -66, maxX: 66 }
    })
    const positionedSnapshot = engine.snapshot()

    expect(positionedSnapshot).toMatchObject({
      version: 2,
      nodes: [
        { id: 'a', needsLayout: false },
        { id: 'b', needsLayout: false }
      ]
    })
    expect(positionedSnapshot.nodes[0].position?.x).toBeCloseTo(50)
    expect(positionedSnapshot.nodes[0].position?.y).toBeCloseTo(0)
    expect(positionedSnapshot.nodes[1].position?.x).toBeCloseTo(-50)
    expect(positionedSnapshot.nodes[1].position?.y).toBeCloseTo(0)
    expect(eventTypes(events)).toEqual([
      'node:positions-updated',
      'graph:changed'
    ])
    expect(
      events
        .filter((event) => event.type === 'graph:changed')
        .map((event) => event.reason)
    ).toEqual(['position:update'])
    expect(renderer.render).not.toHaveBeenCalled()
  })

  it('supports async layouts and fit-to-view options', async () => {
    const layout: GraphEngineLayout = {
      name: 'async-test',
      async run(snapshot: GraphSnapshot): Promise<LayoutResult> {
        const [first, second] = snapshot.nodes

        return layoutResult(
          [
            { id: first.id, key: first.key, position: { x: -100, y: -50 } },
            { id: second.id, key: second.key, position: { x: 100, y: 50 } }
          ],
          {
            minX: -100,
            minY: -50,
            maxX: 100,
            maxY: 50,
            width: 200,
            height: 100
          }
        )
      }
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout,
      viewport: {
        width: 800,
        height: 600,
        center: { x: 20, y: 30 },
        zoom: 1,
        minZoom: 0.5,
        maxZoom: 10
      }
    })

    const application = await engine.runLayout({
      fitToView: {
        padding: { left: 100, right: 100, top: 100, bottom: 100 },
        maxZoom: 10
      }
    })

    expect(application).toMatchObject({
      layoutName: 'async-test',
      appliedNodeCount: 2,
      viewport: { center: { x: 0, y: 0 }, zoom: 3 }
    })
    expect(engine.getViewport()).toMatchObject({
      center: { x: 0, y: 0 },
      zoom: 3
    })
  })

  it('rejects superseded async layout runs before applying stale positions', async () => {
    const runs: Array<{
      readonly snapshot: GraphSnapshot
      readonly result: ReturnType<typeof deferred<LayoutResult>>
    }> = []
    const layout: GraphEngineLayout = {
      name: 'superseded-test',
      run(snapshot: GraphSnapshot): Promise<LayoutResult> {
        const result = deferred<LayoutResult>()
        runs.push({ snapshot, result })

        return result.promise
      }
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout
    })

    const firstRun = engine.runLayout()
    const secondRun = engine.runLayout()

    runs[1].result.resolve(
      layoutResult(
        runs[1].snapshot.nodes.map((node, index) => ({
          id: node.id,
          key: node.key,
          position: { x: index * 20, y: index * 10 }
        })),
        { minX: 0, minY: 0, maxX: 20, maxY: 10, width: 20, height: 10 }
      )
    )

    await expect(secondRun).resolves.toMatchObject({
      layoutName: 'superseded-test',
      appliedNodeCount: 2
    })

    runs[0].result.resolve(
      layoutResult(
        runs[0].snapshot.nodes.map((node, index) => ({
          id: node.id,
          key: node.key,
          position: { x: -100 - index, y: -200 - index }
        })),
        {
          minX: -101,
          minY: -201,
          maxX: -100,
          maxY: -200,
          width: 1,
          height: 1
        }
      )
    )

    await expect(firstRun).rejects.toThrow(
      'Layout run was superseded by a newer layout run.'
    )
    expect(engine.snapshot().nodes.map((node) => node.position)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 10 }
    ])
  })

  it('rejects async layout results when graph state changed during the run', async () => {
    const pending = deferred<LayoutResult>()
    let runSnapshot: GraphSnapshot | null = null
    const layout: GraphEngineLayout = {
      name: 'graph-change-test',
      run(snapshot: GraphSnapshot): Promise<LayoutResult> {
        runSnapshot = snapshot

        return pending.promise
      }
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      layout
    })

    const run = engine.runLayout()
    engine.loadGraph({ nodes: [{ id: 'replacement' }] })

    pending.resolve(
      layoutResult(
        runSnapshot?.nodes.map((node, index) => ({
          id: node.id,
          key: node.key,
          position: { x: index * 100, y: index * 100 }
        })) ?? [],
        { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 }
      )
    )

    await expect(run).rejects.toThrow(
      'Layout run was superseded by a graph change.'
    )
    expect(engine.snapshot().nodes).toMatchObject([
      { id: 'replacement', position: null }
    ])
  })

  it('fits empty, single-node, and multi-node layout results through viewport utilities', () => {
    const baseViewport = {
      width: 800,
      height: 600,
      center: { x: 10, y: -10 },
      zoom: 1,
      minZoom: 0.5,
      maxZoom: 4
    }
    const emptyEngine = createGraphEngine({
      graph: { nodes: [] },
      viewport: baseViewport
    })
    const singleEngine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      viewport: baseViewport
    })
    const multiEngine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }] },
      viewport: baseViewport
    })
    const [singleNode] = singleEngine.snapshot().nodes
    const [firstNode, secondNode] = multiEngine.snapshot().nodes

    expect(
      emptyEngine.applyLayoutResult(layoutResult([], null), {
        fitToView: true
      }).viewport
    ).toEqual(baseViewport)
    expect(
      singleEngine.applyLayoutResult(
        layoutResult(
          [
            {
              id: singleNode.id,
              key: singleNode.key,
              position: { x: 25, y: -10 }
            }
          ],
          { minX: 25, minY: -10, maxX: 25, maxY: -10, width: 0, height: 0 }
        ),
        { fitToView: true }
      ).viewport
    ).toMatchObject({ center: { x: 25, y: -10 }, zoom: 1.25 })
    expect(
      multiEngine.applyLayoutResult(
        layoutResult(
          [
            {
              id: firstNode.id,
              key: firstNode.key,
              position: { x: -100, y: -50 }
            },
            {
              id: secondNode.id,
              key: secondNode.key,
              position: { x: 100, y: 50 }
            }
          ],
          {
            minX: -100,
            minY: -50,
            maxX: 100,
            maxY: 50,
            width: 200,
            height: 100
          }
        ),
        { fitToView: true }
      ).viewport
    ).toMatchObject({ center: { x: 0, y: 0 }, zoom: 1.25 })
  })

  it('renders once after layout application with updated positions and viewport', () => {
    const scheduler = manualRenderScheduler()
    const renderSnapshots: RenderSnapshot[] = []
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn((snapshot) => renderSnapshots.push(snapshot)),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: {
        nodes: [
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Beta' }
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b' }]
      },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null,
      viewport: {
        width: 800,
        height: 600,
        center: { x: 0, y: 0 },
        zoom: 1,
        minZoom: 0.5,
        maxZoom: 8
      }
    })
    const [firstNode, secondNode] = engine.snapshot().nodes

    engine.mount(testContainer())
    scheduler.flush()
    engine.applyLayoutResult(
      layoutResult(
        [
          { id: firstNode.id, key: firstNode.key, position: { x: -100, y: 0 } },
          { id: secondNode.id, key: secondNode.key, position: { x: 100, y: 0 } }
        ],
        { minX: -100, minY: 0, maxX: 100, maxY: 0, width: 200, height: 0 }
      ),
      { fitToView: { padding: 100, maxZoom: 8 } }
    )

    expect(renderer.render).toHaveBeenCalledTimes(1)
    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(renderSnapshots.at(-1)).toMatchObject({
      version: 2,
      viewport: { center: { x: 0, y: 0 }, zoom: 3 },
      nodes: [
        { id: 'a', position: { x: -100, y: 0 }, needsLayout: false },
        { id: 'b', position: { x: 100, y: 0 }, needsLayout: false }
      ],
      edges: [
        {
          id: 'ab',
          sourcePoint: { x: -100, y: 0 },
          targetPoint: { x: 100, y: 0 }
        }
      ]
    })
  })

  it('rejects unknown layout result nodes before mutating the store', () => {
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    const beforeSnapshot = engine.snapshot()

    expect(() =>
      engine.applyLayoutResult(
        layoutResult(
          [{ id: 'missing', key: 'missing', position: { x: 1, y: 2 } }],
          { minX: 1, minY: 2, maxX: 1, maxY: 2, width: 0, height: 0 }
        )
      )
    ).toThrow('Layout result references unknown node "missing".')
    expect(engine.snapshot()).toEqual(beforeSnapshot)
  })

  it('exposes viewport accessors and redraws mounted renderers after viewport updates', () => {
    const scheduler = manualRenderScheduler()
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })

    engine.mount(testContainer())
    scheduler.flush()
    expect(engine.setViewport({ center: { x: 10, y: 20 }, zoom: 2 })).toEqual(
      engine.getViewport()
    )

    expect(engine.getViewport()).toMatchObject({
      center: { x: 10, y: 20 },
      zoom: 2
    })
    expect(renderer.render).toHaveBeenCalledTimes(1)
    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(2)
  })

  it('unmounts renderer resources idempotently without clearing graph state', () => {
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer
    })

    engine.mount(testContainer())
    engine.unmount()
    engine.unmount()

    expect(renderer.unmount).toHaveBeenCalledTimes(1)
    expect(engine.snapshot().nodes.map((node) => node.id)).toEqual(['a'])
  })

  it('coalesces repeated graph changes into one scheduled render', () => {
    const scheduler = manualRenderScheduler()
    const renderSnapshots: RenderSnapshot[] = []
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn((snapshot) => renderSnapshots.push(snapshot)),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })

    engine.mount(testContainer())
    scheduler.flush()
    engine.store.addNode({ id: 'b' })
    engine.store.addNode({ id: 'c' })

    expect(scheduler.pendingCount()).toBe(1)
    expect(renderer.render).toHaveBeenCalledTimes(1)

    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(renderSnapshots.at(-1)).toMatchObject({
      version: 3,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    })
  })

  it('resizes renderer and viewport through manual and observed resize paths', () => {
    const scheduler = manualRenderScheduler()
    const resizeObserver = resizeObserverHarness()
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: resizeObserver.factory
    })
    const container = testContainer({ width: 320, height: 240 })

    engine.mount(container)

    expect(resizeObserver.observe).toHaveBeenCalledWith(container)
    expect(renderer.resize).toHaveBeenCalledWith({ width: 320, height: 240 })
    expect(engine.getViewport()).toMatchObject({ width: 320, height: 240 })

    scheduler.flush()
    expect(engine.resize({ width: 640, height: 480 })).toMatchObject({
      width: 640,
      height: 480
    })
    resizeObserver.resize({ width: 800, height: 600 })

    expect(renderer.resize).toHaveBeenLastCalledWith({
      width: 800,
      height: 600
    })
    expect(engine.getViewport()).toMatchObject({ width: 800, height: 600 })
    expect(scheduler.pendingCount()).toBe(1)

    scheduler.flush()
    expect(renderer.render).toHaveBeenCalledTimes(2)

    engine.unmount()
    expect(resizeObserver.disconnect).toHaveBeenCalledTimes(1)
  })

  it('cancels pending scheduled renders on unmount and destroy', () => {
    const scheduler = manualRenderScheduler()
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      destroy: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })

    engine.mount(testContainer())
    expect(scheduler.pendingCount()).toBe(1)

    engine.unmount()
    scheduler.flush()

    expect(renderer.render).not.toHaveBeenCalled()

    engine.mount(testContainer())
    expect(scheduler.pendingCount()).toBe(1)

    engine.destroy()
    scheduler.flush()

    expect(renderer.render).not.toHaveBeenCalled()
    expect(renderer.destroy).toHaveBeenCalledTimes(1)
  })

  it('destroys renderer resources and user subscriptions idempotently', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const events: GraphEvent[] = []
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      destroy: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({ store, renderer })

    engine.mount(testContainer())
    engine.onAny((event) => events.push(event))
    engine.destroy()
    engine.destroy()
    store.addNode({ id: 'b' })

    expect(renderer.unmount).toHaveBeenCalledTimes(1)
    expect(renderer.destroy).toHaveBeenCalledTimes(1)
    expect(events).toEqual([])
  })

  it('does not render after destroy when an external store changes', () => {
    const scheduler = manualRenderScheduler()
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      store,
      renderer,
      renderScheduler: scheduler.scheduler,
      resizeObserverFactory: null
    })

    engine.mount(testContainer())
    scheduler.flush()
    expect(renderer.render).toHaveBeenCalledTimes(1)

    engine.destroy()
    store.addNode({ id: 'b' })
    scheduler.flush()

    expect(renderer.render).toHaveBeenCalledTimes(1)
  })

  it('rejects engine updates after destroy', () => {
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    const graph: RawGraph = { nodes: [{ id: 'b' }] }

    engine.destroy()

    expect(() => engine.loadGraph(graph)).toThrow(
      'GraphEngine has been destroyed.'
    )
  })

  it('rejects layout application after destroy', async () => {
    const layout: GraphEngineLayout = {
      name: 'destroyed-test',
      run: vi.fn(() => layoutResult([], null))
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout
    })

    engine.destroy()

    expect(() => engine.applyLayoutResult(layoutResult([], null))).toThrow(
      'GraphEngine has been destroyed.'
    )
    await expect(engine.runLayout()).rejects.toThrow(
      'GraphEngine has been destroyed.'
    )
  })
})

it('updates display detail atomically, uses view counts and retains camera world arrays', () => {
  const scheduling = manualRenderScheduler()
  const render = vi.fn()
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] },
    renderer: {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render,
      pick: () => null
    },
    renderScheduler: scheduling.scheduler,
    displayDetail: { mode: 'auto', nodeCountThreshold: 2 }
  })
  engine.mount(testContainer({ width: 400, height: 300 }))
  scheduling.flush()
  expect(render.mock.lastCall![0].displayDetail.nodeLabels).toBe('important')
  engine.setViewFilters([
    { id: 'one', kind: 'node-filter', predicate: (node) => node.id === 'a' }
  ])
  scheduling.flush()
  const visible = render.mock.lastCall![0] as RenderSnapshot
  expect(visible.nodes).toHaveLength(1)
  expect(engine.snapshot().nodes).toHaveLength(2)
  expect(visible.displayDetail?.nodeLabels).toBe('all')
  engine.setViewport({ zoom: 0.4 })
  scheduling.flush()
  expect(render.mock.lastCall![0].nodes).toBe(visible.nodes)
  expect(render.mock.lastCall![0].displayDetail.nodeLabels).toBe('important')
  engine.setViewport({ zoom: 0.55 })
  scheduling.flush()
  expect(render.mock.lastCall![0].displayDetail.nodeLabels).toBe('important')
  const before = engine.getDisplayDetail()
  expect(() => engine.setDisplayDetail({ nodeCountThreshold: NaN })).toThrow()
  expect(engine.getDisplayDetail()).toBe(before)
  expect(scheduling.pendingCount()).toBe(0)
  engine.setDisplayDetail({ mode: 'off' })
  expect(scheduling.pendingCount()).toBe(1)
  scheduling.flush()
  expect(render.mock.lastCall![0].displayDetail.nodeLabels).toBe('all')
  expect(Object.isFrozen(render.mock.lastCall![0].displayDetail)).toBe(true)
  engine.destroy()
  expect(() => engine.setDisplayDetail({})).toThrow()
})

it('releases subscriptions if renderer invalidation setup fails', () => {
  const store = createGraphStore()
  const unsubscribe = vi.fn()
  const subscribe = vi.spyOn(store, 'on').mockReturnValue(unsubscribe)
  const destroy = vi.fn()
  const hook = vi.fn((handler: (() => void) | null) => {
    if (handler !== null) throw new Error('hook setup failed')
  })
  expect(() =>
    createGraphEngine({
      store,
      renderer: {
        mount: vi.fn(),
        unmount: vi.fn(),
        resize: vi.fn(),
        render: vi.fn(),
        pick: () => null,
        destroy,
        setInvalidationHandler: hook
      }
    })
  ).toThrow('hook setup failed')
  expect(subscribe).toHaveBeenCalled()
  expect(unsubscribe).toHaveBeenCalledTimes(subscribe.mock.calls.length)
  expect(destroy).toHaveBeenCalledOnce()
  expect(hook).toHaveBeenLastCalledWith(null)
})

describe('runLayout without a layout', () => {
  it('says once why nothing happens', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const engine = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    await expect(engine.runLayout()).resolves.toBeNull()
    await engine.runLayout()
    await vi.dynamicImportSettled()
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]![0]).toContain('startInitialLayout(engine')
    engine.setLayout(createCircularLayout())
    await expect(engine.runLayout()).resolves.not.toBeNull()
    engine.destroy()
    warn.mockRestore()
  })
})
