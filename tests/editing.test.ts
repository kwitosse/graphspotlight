import { describe, expect, it, vi } from 'vitest'
import {
  createGraphStore,
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  type GraphEvent,
  type GraphAttributeValue,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  resolveEdgeGeometries,
  screenToWorld,
  worldToScreen,
  type CanvasGraphLayer,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  commitEdgeEdit,
  countPortConnections,
  createEdgeEditing,
  createPortAnchorResolver,
  createPortModel,
  planCreateEdge,
  planDeleteEdges,
  planReconnect,
  portPosition,
  validateConnection,
  type EdgeEditProposal,
  type PortOwner
} from '@graphspotlight/editing'

const ports: readonly GraphAttributeValue[] = [
  { id: 'in-a', side: 'left', offset: 0.25, direction: 'in' },
  {
    id: 'in-b',
    side: 'left',
    offset: 0.75,
    direction: 'in',
    maxConnections: 1
  },
  { id: 'out', side: 'right', direction: 'out' }
]

function fixture(): RawGraph {
  return {
    nodes: [
      { id: 'a', position: { x: 0, y: 0 }, attributes: { ports } },
      { id: 'b', position: { x: 200, y: 0 }, attributes: { ports } },
      { id: 'c', position: { x: 200, y: 150 }, attributes: { ports } },
      { id: 'plain', position: { x: 0, y: 150 } }
    ],
    edges: [
      {
        id: 'ab',
        source: 'a',
        target: 'b',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'in-a', weight: 3 }
      },
      {
        id: 'cb',
        source: 'c',
        target: 'b',
        directed: true,
        attributes: { sourcePort: 'out', targetPort: 'in-b' }
      }
    ]
  }
}

describe('port model', () => {
  it('reads valid ports with defaults and skips malformed or duplicate entries', () => {
    const model = createPortModel()
    const node: PortOwner = {
      id: 'n',
      attributes: {
        ports: [
          { id: 'p', side: 'top' },
          { id: 'p', side: 'left' },
          { id: 'bad-side', side: 'middle' },
          { id: 'bad-offset', side: 'top', offset: 2 },
          { id: 'bad-capacity', side: 'top', maxConnections: 1.5 },
          'not-an-object',
          { id: 'q', side: 'bottom', offset: 0, direction: 'out', label: 'Q' }
        ]
      }
    }
    expect(model.getPorts(node)).toEqual([
      {
        id: 'p',
        side: 'top',
        offset: 0.5,
        direction: 'both',
        maxConnections: Infinity
      },
      {
        id: 'q',
        side: 'bottom',
        offset: 0,
        direction: 'out',
        maxConnections: Infinity,
        label: 'Q'
      }
    ])
    // Results are cached per immutable attribute object.
    expect(model.getPorts(node)).toBe(model.getPorts(node))
    expect(model.getEdgePorts({ attributes: { sourcePort: 'p' } })).toEqual({
      source: 'p'
    })
    expect(() =>
      createPortModel({ sourceAttribute: 'x', targetAttribute: 'x' })
    ).toThrow('differ')
  })

  it('places ports on rectangular sides and on circle quarter arcs', () => {
    const rect = {
      id: 'r',
      key: 'r',
      position: { x: 10, y: 20 },
      radius: 30,
      size: { width: 60, height: 40 },
      boundary: 'rectangle' as const,
      attributes: {},
      needsLayout: false,
      style: { fill: '#000' }
    } as never
    const model = createPortModel()
    const port = (side: string, offset = 0.5) =>
      model.getPorts({
        id: 'x',
        attributes: { ports: [{ id: 'p', side, offset }] }
      })[0]
    expect(portPosition(rect, port('left', 0))).toEqual({ x: -20, y: 0 })
    expect(portPosition(rect, port('right', 1))).toEqual({ x: 40, y: 40 })
    expect(portPosition(rect, port('top', 0.5))).toEqual({ x: 10, y: 0 })
    const round = {
      ...(rect as object),
      boundary: undefined,
      radius: 10,
      size: { width: 20, height: 20 }
    } as never
    const right = portPosition(round, port('right'))
    expect(right.x).toBeCloseTo(20)
    expect(right.y).toBeCloseTo(20)
    const top = portPosition(round, port('top'))
    expect(top.x).toBeCloseTo(10)
    expect(top.y).toBeCloseTo(10)
  })

  it('round-trips port declarations and assignments through JSON', () => {
    const store = createGraphStore(fixture())
    const json = serializeRawGraph(snapshotToRawGraph(store.snapshot()))
    const restored = createGraphStore(parseRawGraphJson(json))
    const model = createPortModel()
    expect(model.getPorts(restored.getNode('a')!).map((p) => p.id)).toEqual([
      'in-a',
      'in-b',
      'out'
    ])
    expect(model.getEdgePorts(restored.getEdge('ab')!)).toEqual({
      source: 'out',
      target: 'in-a'
    })
  })
})

describe('engine edge anchors', () => {
  function capture() {
    const renderer = new CanvasGraphRenderer()
    let snapshot: RenderSnapshot | undefined
    const pick = renderer.pick.bind(renderer)
    renderer.pick = (point, value) => {
      snapshot = value
      return pick(point, value)
    }
    const engine = createGraphEngine({
      renderer,
      graph: fixture(),
      theme: { node: { shape: 'square', radius: 20 } },
      viewport: createViewport({
        width: 400,
        height: 300,
        center: { x: 100, y: 75 },
        zoom: 1
      })
    })
    return { engine, latest: () => snapshot! }
  }

  it('attaches edges at their ports for drawing, picking and export geometry', () => {
    const { engine, latest } = capture()
    engine.pick({ x: 0, y: 0 })
    expect(latest().edges[0].sourceAnchor).toBeUndefined()
    engine.setEdgeAnchors(createPortAnchorResolver())
    engine.pick({ x: 0, y: 0 })
    const ab = latest().edges.find((edge) => edge.id === 'ab')!
    // Square nodes of radius 20: output on the right side, input A at the
    // upper quarter of the left side.
    expect(ab.sourceAnchor).toEqual({ x: 20, y: 0 })
    expect(ab.targetAnchor).toEqual({ x: 180, y: -10 })
    const geometry = resolveEdgeGeometries(latest()).get(ab.key)!
    expect(geometry.kind).toBe('polyline')
    if (geometry.kind !== 'polyline') throw new Error('Expected port stubs')
    const screen = (x: number, y: number) => ({
      x: x - 100 + 200,
      y: y - 75 + 150
    })
    expect(geometry.source).toEqual(screen(20, 0))
    expect(geometry.target).toEqual(screen(180, -10))
    // The stub leaves the port along the side normal.
    expect(geometry.points[1]).toEqual({
      ...screen(20, 0),
      x: screen(20, 0).x + 14
    })
    // Picking follows the anchored path (near the target port, off-center).
    const hit = engine.pick(screen(170, -10))
    expect(hit).toMatchObject({ type: 'edge', edgeId: 'ab' })
    engine.setEdgeAnchors(null)
    engine.pick({ x: 0, y: 0 })
    expect(latest().edges[0].sourceAnchor).toBeUndefined()
    expect(() => engine.setEdgeAnchors(42 as never)).toThrow('function or null')
    engine.destroy()
  })

  it('falls back to boundary clipping for malformed anchors and unknown ports', () => {
    const { engine, latest } = capture()
    engine.setEdgeAnchors(({ edge }) =>
      edge.id === 'ab' ? { source: { x: Number.NaN, y: 0 } } : undefined
    )
    engine.pick({ x: 0, y: 0 })
    expect(
      latest().edges.every((edge) => edge.sourceAnchor === undefined)
    ).toBe(true)
    engine.setEdgeAnchors(createPortAnchorResolver())
    engine.store.updateEdgeAttributes('ab', { sourcePort: 'missing' })
    engine.pick({ x: 0, y: 0 })
    const ab = latest().edges.find((edge) => edge.id === 'ab')!
    expect(ab.sourceAnchor).toBeUndefined()
    expect(ab.targetAnchor).toEqual({ x: 180, y: -10 })
    engine.destroy()
  })

  it('uses custom world positions for edge geometry as the nodes move', () => {
    const { engine, latest } = capture()
    const model = createPortModel({
      getPortPosition(node, port) {
        if (node.id === 'a' && port.id === 'out') return node.position
        if (node.id === 'b' && port.id === 'in-a')
          return { x: node.position.x - 5, y: node.position.y + 8 }
        return undefined
      }
    })
    engine.setEdgeAnchors(createPortAnchorResolver(model))
    engine.pick({ x: 0, y: 0 })
    const before = latest().edges.find((edge) => edge.id === 'ab')!
    expect(before.sourceAnchor).toEqual({ x: 0, y: 0 })
    expect(before.targetAnchor).toEqual({ x: 195, y: 8 })
    expect(
      latest().edges.find((edge) => edge.id === 'cb')?.targetAnchor
    ).toEqual({ x: 180, y: 10 })
    const source = latest().nodes.find((node) => node.id === 'a')!
    expect(
      portPosition(source, model.getPort(source, 'out')!, {
        getPortPosition: () => ({ x: NaN, y: 0 })
      })
    ).toEqual({ x: 20, y: 0 })

    engine.store.updateNodePosition('a', { x: 10, y: 30 })
    engine.pick({ x: 0, y: 0 })
    const edge = latest().edges.find((item) => item.id === 'ab')!
    expect(edge.sourceAnchor).toEqual({ x: 10, y: 30 })
    expect(resolveEdgeGeometries(latest()).get(edge.key)).toMatchObject({
      source: { x: 110, y: 105 },
      target: { x: 295, y: 83 }
    })
    engine.destroy()
  })
})

describe('connection validation', () => {
  it('enforces direction, capacity, duplicates, self-loops and required ports', () => {
    const store = createGraphStore(fixture())
    expect(
      countPortConnections(store, createPortModel(), 'b', 'in-a', {
        edgeKey: 'ab',
        end: 'target'
      })
    ).toBe(0)
    const reconnect = (
      nodeId: string,
      portId?: string,
      end = 'target' as const
    ) =>
      validateConnection(store, {
        kind: 'reconnect',
        edgeId: 'ab',
        end,
        to: { nodeId, ...(portId ? { portId } : {}) }
      })
    expect(reconnect('c', 'in-a').ok).toBe(true)
    expect(reconnect('c', 'out')).toMatchObject({
      ok: false,
      reason: 'direction'
    })
    expect(reconnect('b', 'in-b')).toMatchObject({
      ok: false,
      reason: 'capacity'
    })
    expect(reconnect('b', 'in-a')).toMatchObject({
      ok: false,
      reason: 'unchanged'
    })
    expect(reconnect('a', 'in-a')).toMatchObject({
      ok: false,
      reason: 'self-loop'
    })
    expect(reconnect('c')).toMatchObject({ ok: false, reason: 'port-required' })
    expect(reconnect('c', 'nope')).toMatchObject({
      ok: false,
      reason: 'missing-port'
    })
    expect(reconnect('zzz', 'in-a')).toMatchObject({
      ok: false,
      reason: 'missing-node'
    })
    expect(reconnect('plain').ok).toBe(true)
    expect(
      validateConnection(store, {
        kind: 'create',
        source: { nodeId: 'a', portId: 'out' },
        target: { nodeId: 'b', portId: 'in-a' }
      })
    ).toMatchObject({ ok: false, reason: 'duplicate' })
    expect(
      validateConnection(
        store,
        {
          kind: 'create',
          source: { nodeId: 'a', portId: 'out' },
          target: { nodeId: 'b', portId: 'in-a' }
        },
        { allowDuplicates: true }
      ).ok
    ).toBe(true)
    // Moving the end that already occupies a capacity-1 port is allowed.
    expect(
      validateConnection(store, {
        kind: 'reconnect',
        edgeId: 'cb',
        end: 'source',
        to: { nodeId: 'a', portId: 'out' }
      }).ok
    ).toBe(true)
    expect(countPortConnections(store, createPortModel(), 'b', 'in-b')).toBe(1)
  })

  it('lets the application reject candidates and protect read-only edges', () => {
    const store = createGraphStore(fixture())
    const validate = vi.fn((candidate) =>
      candidate.target.node.id === 'c' ? 'C is in maintenance.' : true
    )
    expect(
      validateConnection(
        store,
        {
          kind: 'reconnect',
          edgeId: 'ab',
          end: 'target',
          to: { nodeId: 'c', portId: 'in-a' }
        },
        { validate }
      )
    ).toEqual({
      ok: false,
      reason: 'rejected',
      message: 'C is in maintenance.'
    })
    expect(validate.mock.calls[0][0]).toMatchObject({
      kind: 'reconnect',
      end: 'target',
      directed: true,
      source: { nodeId: 'a', portId: 'out' },
      target: { nodeId: 'c', portId: 'in-a' }
    })
    expect(
      planDeleteEdges(store, ['ab'], {
        isEdgeEditable: (edge) => edge.id !== 'ab'
      })
    ).toMatchObject({ ok: false, reason: 'read-only' })
  })
})

describe('atomic edge edit plans', () => {
  it('reconnects endpoint and port in one batch and preserves other attributes', () => {
    const store = createGraphStore(fixture())
    const events: GraphEvent[] = []
    store.onAny((event) => events.push(event))
    const planned = planReconnect(store, {
      edgeId: 'ab',
      end: 'target',
      to: { nodeId: 'c', portId: 'in-a' }
    })
    expect(planned.ok).toBe(true)
    if (!planned.ok) return
    // Same port id on the new node: only the endpoint changes.
    expect(planned.plan.operations.map((op) => op.type)).toEqual([
      'update-edge-endpoints'
    ])
    const before = store.getVersion()
    const committed = commitEdgeEdit(store, planned.plan, {
      batchId: 'verified reconnect'
    })
    expect(committed).toMatchObject({
      ok: true,
      result: { batchId: 'verified reconnect' }
    })
    expect(store.getVersion()).toBe(before + 1)
    const edge = store.getEdge('ab')!
    expect([edge.source, edge.target]).toEqual(['a', 'c'])
    expect(edge.attributes).toEqual({
      sourcePort: 'out',
      targetPort: 'in-a',
      weight: 3
    })
    expect(
      events.filter((event) => event.type === 'graph:batch-applied')
    ).toHaveLength(1)
    // A plan for an older version is refused, not applied.
    expect(commitEdgeEdit(store, planned.plan)).toMatchObject({
      ok: false,
      reason: 'stale'
    })
  })

  it('changes only the port when the node stays the same', () => {
    const store = createGraphStore(fixture())
    store.removeEdge('cb')
    const planned = planReconnect(store, {
      edgeId: 'ab',
      end: 'target',
      to: { nodeId: 'b', portId: 'in-b' }
    })
    expect(planned.ok && planned.plan.operations.map((op) => op.type)).toEqual([
      'update-edge-attributes'
    ])
  })

  it('removes the port assignment when reconnecting to a portless node', () => {
    const store = createGraphStore(fixture())
    const planned = planReconnect(store, {
      edgeId: 'ab',
      end: 'target',
      to: { nodeId: 'plain' }
    })
    expect(planned.ok).toBe(true)
    if (planned.ok) commitEdgeEdit(store, planned.plan)
    expect(store.getEdge('ab')!.attributes).toEqual({
      sourcePort: 'out',
      weight: 3
    })
  })

  it('creates port-bound edges and deletes edges atomically', () => {
    const store = createGraphStore(fixture())
    const created = planCreateEdge(store, {
      id: 'ca',
      source: { nodeId: 'c', portId: 'out' },
      target: { nodeId: 'a', portId: 'in-a' },
      label: 'new'
    })
    expect(created.ok).toBe(true)
    if (created.ok) commitEdgeEdit(store, created.plan)
    expect(store.getEdge('ca')).toMatchObject({
      source: 'c',
      target: 'a',
      directed: true,
      label: 'new',
      attributes: { sourcePort: 'out', targetPort: 'in-a' }
    })
    expect(
      planCreateEdge(store, {
        id: 'ca',
        source: { nodeId: 'plain' },
        target: { nodeId: 'a', portId: 'in-b' }
      })
    ).toMatchObject({ ok: false, reason: 'duplicate' })
    const removed = planDeleteEdges(store, ['ca', 'ab', 'ab'])
    expect(removed.ok && removed.plan.operations).toHaveLength(2)
    if (removed.ok) commitEdgeEdit(store, removed.plan)
    expect(store.getEdges().map((edge) => edge.id)).toEqual(['cb'])
    expect(planDeleteEdges(store, ['ab'])).toMatchObject({
      reason: 'missing-edge'
    })
  })
})

describe('edge editing extension lifecycle', () => {
  function fakeContainer() {
    const listeners = new Map<string, Set<unknown>>()
    const styleProperties = new Map<string, string>()
    return {
      style: {
        cursor: '',
        getPropertyValue: (name: string) => styleProperties.get(name) ?? '',
        getPropertyPriority: () => '',
        setProperty: (name: string, value: string) =>
          styleProperties.set(name, value)
      },
      listeners,
      addEventListener(type: string, listener: unknown) {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(listener)
      },
      removeEventListener(type: string, listener: unknown) {
        listeners.get(type)?.delete(listener)
      },
      getBoundingClientRect: () => ({ left: 0, top: 0 })
    }
  }

  it('lets a portless press select before claiming an actual connection drag', () => {
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({
      renderer,
      graph: {
        nodes: [
          { id: 'left', position: { x: -60, y: 0 } },
          { id: 'right', position: { x: 60, y: 0 } }
        ]
      },
      viewport: createViewport({ width: 300, height: 200 })
    })
    const container = fakeContainer()
    const surface = container as unknown as HTMLElement
    const cancelled = vi.fn()
    const editing = createEdgeEditing({
      renderer,
      container: surface,
      gestures: { createFromNode: true },
      onCancel: cancelled
    })
    installGraphExtension(engine, editing)
    const capture = vi.fn()
    const detach = attachGraphInput(surface, engine, renderer, {
      focusOnPointerDown: false,
      onCapture: capture
    })
    const fire = (type: string, x: number) => {
      let stopped = false
      const event = {
        target: surface,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button: type === 'pointermove' ? -1 : 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: 100,
        stopImmediatePropagation: () => {
          stopped = true
        },
        preventDefault() {}
      }
      for (const listener of container.listeners.get(type) ?? []) {
        const notify = listener as (event: unknown) => void
        notify(event)
        if (stopped) break
      }
    }
    try {
      fire('pointerdown', 90)
      fire('pointermove', 94)
      expect(editing.getState()).toEqual({ status: 'idle' })
      fire('pointerup', 94)
      expect(engine.getInteractionState().selectedNodeIds).toEqual(['left'])
      expect(cancelled).not.toHaveBeenCalled()

      fire('pointerdown', 90)
      fire('pointermove', 210)
      expect(editing.getState()).toMatchObject({
        status: 'dragging',
        gesture: 'create'
      })
      expect(engine.getInteractionState().draggingNodeId).toBeNull()
      fire('pointerup', 210)
      expect(engine.store.getNode('left')!.position).toEqual({ x: -60, y: 0 })
      expect(engine.store.getEdges()).toMatchObject([
        { source: 'left', target: 'right' }
      ])
      expect(capture.mock.calls).toEqual([
        [1, true],
        [1, false],
        [1, true],
        [1, false]
      ])
    } finally {
      detach()
      engine.destroy()
    }
  })

  it('applies the same minimum zoom to visible, hittable and snappable editing handles', () => {
    const renderer = new CanvasGraphRenderer()
    const pick = vi.spyOn(renderer, 'pick')
    const addLayer = vi.spyOn(renderer, 'addLayer')
    const engine = createGraphEngine({
      renderer,
      graph: fixture(),
      viewport: createViewport({ width: 800, height: 600 }),
      theme: { node: { radius: 50 } }
    })
    const container = fakeContainer()
    const editing = createEdgeEditing({
      renderer,
      container: container as never,
      minimumHandleZoom: 0.5
    })
    installGraphExtension(engine, editing)
    const layer = addLayer.mock.calls[0][0] as CanvasGraphLayer
    const context = {
      save() {},
      beginPath() {},
      arc() {},
      fill() {},
      stroke() {},
      restore() {}
    }
    const pointerDown = [...container.listeners.get('pointerdown')!][0] as (
      event: unknown
    ) => void
    const down = (point: { x: number; y: number }) => {
      const handled = vi.fn()
      pointerDown({
        target: container,
        button: 0,
        isPrimary: true,
        pointerId: 1,
        clientX: point.x,
        clientY: point.y,
        preventDefault: handled,
        stopImmediatePropagation: vi.fn()
      })
      return handled
    }
    const paint = (zoom: number) => {
      const viewport = engine.setViewport({ zoom })
      engine.pick({ x: 0, y: 0 })
      const snapshot = pick.mock.lastCall![1]!
      layer.draw(context as never, {
        snapshot,
        viewport,
        worldToScreen: (point) => worldToScreen(viewport, point),
        screenToWorld: (point) => screenToWorld(viewport, point),
        invalidate() {}
      })
      return viewport
    }

    const small = paint(0.15)
    expect(editing.getPortHandles()).toHaveLength(0)
    expect(down(worldToScreen(small, { x: 0, y: 0 }))).not.toHaveBeenCalled()
    expect(editing.getState()).toEqual({ status: 'idle' })
    for (const zoom of [0.5, 1]) {
      engine.setInteractionState({})
      paint(zoom)
      const start = editing
        .getPortHandles()
        .find((port) => port.nodeId === 'a' && port.portId === 'out')!
      expect(down(start.point)).toHaveBeenCalledOnce()
      expect(editing.getState()).toMatchObject({
        status: 'dragging',
        gesture: 'create'
      })
      editing.cancel()

      engine.setInteractionState({ selectedEdgeIds: ['ab'] })
      paint(zoom)
      const endpoint = editing
        .getEndpointHandles()
        .find((end) => end.edgeId === 'ab' && end.end === 'target')!
      expect(down(endpoint.point)).toHaveBeenCalledOnce()
      expect(editing.getState()).toMatchObject({
        status: 'dragging',
        gesture: 'reconnect'
      })
      editing.cancel()
    }
    paint(0.15)
    expect(editing.getEndpointHandles()).toHaveLength(0)
    expect(editing.getPortHandles()).toHaveLength(0)
    expect(
      editing.startConnection({
        kind: 'create',
        from: { nodeId: 'a', portId: 'out' }
      }).ok
    ).toBe(true)
    engine.destroy()
  })

  it.each([
    [true, true],
    [true, false],
    [false, true]
  ])(
    'draws and exposes reconnect handles only when enabled (%s) and editable (%s)',
    (reconnect, editable) => {
      const renderer = new CanvasGraphRenderer()
      const pick = vi.spyOn(renderer, 'pick')
      const addLayer = vi.spyOn(renderer, 'addLayer')
      const engine = createGraphEngine({ renderer, graph: fixture() })
      const container = fakeContainer()
      const editing = createEdgeEditing({
        renderer,
        container: container as never,
        gestures: { reconnect },
        isEdgeEditable: () => editable,
        colors: { endpoint: '#ff0000', portFill: '#ffffff' }
      })
      installGraphExtension(engine, editing)
      const layer = addLayer.mock.calls[0][0] as CanvasGraphLayer
      const grouped = engine.setViewGroups({
        groups: [{ id: 'group', nodeIds: ['c', 'plain'] }],
        collapsedGroupIds: ['group']
      })
      if (!grouped.ok) throw grouped.error
      const synthetic = grouped.snapshot.edges.find((edge) => edge.id !== 'ab')!
      const fills: string[] = []
      const context = {
        fillStyle: '',
        save() {},
        beginPath() {},
        arc() {},
        fill() {
          fills.push(this.fillStyle)
        },
        stroke() {},
        restore() {}
      }
      const draw = () => {
        fills.length = 0
        engine.pick({ x: 0, y: 0 })
        const snapshot = pick.mock.lastCall![1]!
        layer.draw(context as never, {
          snapshot,
          viewport: snapshot.viewport,
          worldToScreen: (point) => point,
          screenToWorld: (point) => point,
          invalidate() {}
        })
        expect(editing.getPortHandles().length).toBeGreaterThan(0)
        expect(fills.filter((fill) => fill === '#ffffff')).toHaveLength(
          editing.getPortHandles().length
        )
      }

      engine.setInteractionState({ hoveredEdgeId: 'ab' })
      draw()
      const hasHandles = reconnect && editable
      expect(editing.getEndpointHandles()).toHaveLength(hasHandles ? 2 : 0)
      expect(fills.filter((fill) => fill === '#ff0000')).toHaveLength(
        hasHandles ? 2 : 0
      )

      engine.setInteractionState({
        hoveredEdgeId: null,
        selectedEdgeIds: ['ab', synthetic.id]
      })
      draw()
      expect(
        editing.getEndpointHandles().map((handle) => handle.edgeId)
      ).toEqual(hasHandles ? ['ab', 'ab'] : [])
      expect(fills.filter((fill) => fill === '#ff0000')).toHaveLength(
        hasHandles ? 2 : 0
      )

      engine.setInteractionState({
        hoveredEdgeId: synthetic.id,
        selectedEdgeIds: []
      })
      draw()
      expect(editing.getEndpointHandles()).toEqual([])
      expect(fills).not.toContain('#ff0000')

      const port = editing
        .getPortHandles()
        .find((item) => item.portId === 'out')!
      const [pointerDown] = container.listeners.get('pointerdown')! as Set<
        (event: unknown) => void
      >
      pointerDown({
        target: container,
        isPrimary: true,
        button: 0,
        pointerId: 1,
        clientX: port.point.x,
        clientY: port.point.y,
        stopImmediatePropagation() {},
        preventDefault() {}
      })
      expect(editing.getState()).toMatchObject({
        status: 'dragging',
        gesture: 'create'
      })
      expect(
        editing.startConnection({
          kind: 'create',
          from: { nodeId: 'a', portId: 'out' }
        })
      ).toMatchObject({ ok: false, reason: 'busy' })
      engine.destroy()
    }
  )

  it('installs and removes its overlay, input listeners and fallback anchors', () => {
    const engine = createGraphEngine({ graph: fixture() })
    const layers: { id: string; disposed: boolean }[] = []
    const container = fakeContainer()
    const editing = createEdgeEditing({
      renderer: {
        addLayer(layer) {
          const entry = { id: layer.id, disposed: false }
          layers.push(entry)
          return {
            id: layer.id,
            enabled: true,
            get disposed() {
              return entry.disposed
            },
            enable() {},
            disable() {},
            dispose() {
              entry.disposed = true
            }
          }
        }
      },
      container: container as never
    })
    const handle = installGraphExtension(engine, editing)
    expect(engine.getEdgeAnchors()).not.toBeNull()
    expect(layers).toEqual([
      { id: 'graphora-edge-editing-overlay', disposed: false }
    ])
    expect(
      [...container.listeners.values()].every((set) => set.size === 1)
    ).toBe(true)
    expect(editing.getState()).toEqual({ status: 'idle' })
    handle.disable()
    expect(engine.getEdgeAnchors()).toBeNull()
    expect(layers[0].disposed).toBe(true)
    expect(
      [...container.listeners.values()].every((set) => set.size === 0)
    ).toBe(true)
    // An app-owned resolver is kept across edit-mode toggles.
    const own = createPortAnchorResolver()
    engine.setEdgeAnchors(own)
    handle.enable()
    handle.disable()
    expect(engine.getEdgeAnchors()).toBe(own)
    engine.destroy()
  })

  it('offers one current plan to the host across competing confirmations', async () => {
    const engine = createGraphEngine({ graph: fixture() })
    const completions: Array<(approved: boolean) => void> = []
    const confirm = vi.fn(
      () => new Promise<boolean>((resolve) => completions.push(resolve))
    )
    const onProposal = vi.fn<(proposal: EdgeEditProposal) => void>()
    const onEdit = vi.fn()
    const history = { commit: vi.fn() }
    const onCancel = vi.fn()
    const renderer = new CanvasGraphRenderer()
    const editing = createEdgeEditing({
      renderer,
      container: fakeContainer() as never,
      confirm,
      onProposal,
      onEdit,
      history,
      onCancel
    })
    const extension = installGraphExtension(engine, editing)
    const version = engine.store.getVersion()
    const first = editing.deleteEdges(['ab'])
    await expect(editing.deleteEdges(['ab'])).resolves.toMatchObject({
      reason: 'declined'
    })
    expect(confirm).toHaveBeenCalledTimes(1)
    completions[0](true)
    await expect(first).resolves.toMatchObject({ ok: true })
    expect(onProposal).toHaveBeenCalledTimes(1)
    const proposal = onProposal.mock.calls[0][0]
    expect(proposal.plan).toMatchObject({
      kind: 'delete',
      baseVersion: version
    })
    expect(proposal.isCurrent()).toBe(true)
    expect(engine.store.getVersion()).toBe(version)
    expect(engine.store.getEdge('ab')).toBeDefined()
    expect(onEdit).not.toHaveBeenCalled()
    expect(history.commit).not.toHaveBeenCalled()

    const stale = editing.deleteEdges(['ab'])
    engine.store.updateNodeData('a', { updated: true })
    completions[1](true)
    await expect(stale).resolves.toMatchObject({ reason: 'stale' })
    expect(proposal.isCurrent()).toBe(false)
    expect(onProposal).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'stale' })
    )

    const disabled = editing.deleteEdges(['ab'])
    extension.disable()
    extension.enable()
    completions[2](true)
    await expect(disabled).resolves.toMatchObject({ reason: 'declined' })
    expect(onProposal).toHaveBeenCalledTimes(1)
    expect(engine.store.getEdge('ab')).toBeDefined()
    engine.destroy()
  })

  it('deletes edges through the extension with optional confirmation', async () => {
    const engine = createGraphEngine({ graph: fixture() })
    const confirm = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    const onEdit = vi.fn()
    const onCancel = vi.fn()
    const editing = createEdgeEditing({
      renderer: {
        addLayer: (layer) => ({
          id: layer.id,
          enabled: true,
          disposed: false,
          enable() {},
          disable() {},
          dispose() {}
        })
      },
      container: fakeContainer() as never,
      confirm,
      onEdit,
      onCancel
    })
    installGraphExtension(engine, editing)
    await expect(editing.deleteEdges(['ab'])).resolves.toMatchObject({
      ok: false,
      reason: 'declined'
    })
    expect(engine.store.getEdge('ab')).toBeDefined()
    expect(onCancel).toHaveBeenCalledWith({
      gesture: 'delete',
      reason: 'declined'
    })
    await expect(editing.deleteEdges(['ab'])).resolves.toMatchObject({
      ok: true
    })
    expect(engine.store.getEdge('ab')).toBeUndefined()
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'delete' })
    )
    engine.destroy()
  })

  it('rechecks editability after reconnect and delete confirmation without a source change', async () => {
    const engine = createGraphEngine({ graph: fixture() })
    const onEdit = vi.fn()
    const approvals: Array<(approved: boolean) => void> = []
    let editable = true
    const editing = createEdgeEditing({
      renderer: new CanvasGraphRenderer(),
      container: fakeContainer() as never,
      confirm: () => new Promise((resolve) => approvals.push(resolve)),
      isEdgeEditable: () => editable,
      onEdit
    })
    installGraphExtension(engine, editing)
    try {
      const version = engine.store.getVersion()
      const start = editing.startConnection({
        kind: 'reconnect',
        edgeId: 'ab',
        end: 'target'
      })
      if (!start.ok) throw new Error(start.message)
      expect(
        start.session.chooseTarget({ nodeId: 'c', portId: 'in-a' }).ok
      ).toBe(true)
      const reconnect = start.session.confirm()
      editable = false
      approvals.shift()!(true)
      await expect(reconnect).resolves.toMatchObject({
        ok: false,
        reason: 'read-only'
      })
      expect(engine.store.getEdge('ab')?.target).toBe('b')
      expect(engine.store.getVersion()).toBe(version)
      editable = true
      const deletion = editing.deleteEdges(['ab'])
      editable = false
      approvals.shift()!(true)
      await expect(deletion).resolves.toMatchObject({
        ok: false,
        reason: 'read-only'
      })
      expect(engine.store.getEdge('ab')).toBeDefined()
      expect(engine.store.getVersion()).toBe(version)
      expect(onEdit).not.toHaveBeenCalled()
    } finally {
      engine.destroy()
    }
  })

  it('serializes ID-based proposals with pointer edits and retires stale or disabled confirmations', async () => {
    const engine = createGraphEngine({ graph: fixture() })
    const container = fakeContainer()
    const approvals: Array<(approved: boolean) => void> = []
    const onProposal = vi.fn<(proposal: EdgeEditProposal) => void>()
    const onCancel = vi.fn()
    const history = { commit: vi.fn() }
    const editing = createEdgeEditing({
      renderer: new CanvasGraphRenderer(),
      container: container as never,
      confirm: () => new Promise((resolve) => approvals.push(resolve)),
      onProposal,
      onCancel,
      history
    })
    const input = { kind: 'reconnect', edgeId: 'ab', end: 'target' } as const
    expect(editing.startConnection(input)).toMatchObject({
      ok: false,
      reason: 'disabled'
    })
    const extension = installGraphExtension(engine, editing)
    const start = () => {
      const result = editing.startConnection(input)
      if (!result.ok) throw new Error(result.message)
      return result.session
    }
    const destination = { nodeId: 'c', portId: 'in-a' }
    const session = start()
    expect(session.chooseTarget({ nodeId: 'b', portId: 'out' })).toMatchObject({
      ok: false,
      reason: 'direction'
    })
    expect(session.chooseTarget({ nodeId: 'b', portId: 'in-b' })).toMatchObject(
      { ok: false, reason: 'capacity' }
    )
    expect(session.chooseTarget(destination).ok).toBe(true)
    const confirmation = session.confirm()
    await expect(session.confirm()).resolves.toMatchObject({
      ok: false,
      reason: 'busy'
    })
    expect(editing.startConnection(input)).toMatchObject({
      ok: false,
      reason: 'busy'
    })
    await expect(editing.deleteEdges(['ab'])).resolves.toMatchObject({
      ok: false,
      reason: 'declined'
    })
    const [pointerDown] = container.listeners.get('pointerdown')! as Set<
      (event: unknown) => void
    >
    const stop = vi.fn()
    pointerDown({
      isPrimary: true,
      button: 0,
      target: container,
      stopImmediatePropagation: stop
    })
    expect(stop).toHaveBeenCalledOnce()
    expect(editing.getState()).toEqual({ status: 'idle' })
    expect(approvals).toHaveLength(1)
    const earlyCheck = vi.fn(() => session.chooseTarget(destination))
    const off = engine.store.on('node:updated', earlyCheck)
    engine.store.updateNodeData('a', { changed: true })
    off()
    expect(earlyCheck).toHaveReturnedWith(
      expect.objectContaining({ reason: 'stale' })
    )
    const version = engine.store.getVersion()
    expect(onCancel).toHaveBeenLastCalledWith(
      expect.objectContaining({ reason: 'stale' })
    )
    approvals[0](true)
    await expect(confirmation).resolves.toMatchObject({
      ok: false,
      reason: 'stale'
    })
    expect(engine.store.getVersion()).toBe(version)

    const retired = start()
    expect(retired.chooseTarget(destination).ok).toBe(true)
    const waiting = retired.confirm()
    extension.disable()
    extension.enable()
    const current = start()
    expect(current.chooseTarget(destination).ok).toBe(true)
    const accepted = current.confirm()
    approvals[1](true)
    await expect(waiting).resolves.toMatchObject({
      ok: false,
      reason: 'declined'
    })
    expect(onProposal).not.toHaveBeenCalled()
    approvals[2](true)
    await expect(accepted).resolves.toMatchObject({ ok: true })
    expect(onProposal).toHaveBeenCalledOnce()
    expect(onProposal.mock.calls[0][0].plan).toMatchObject({
      kind: 'reconnect',
      edgeIds: ['ab']
    })
    expect(onProposal.mock.calls[0][0].isCurrent()).toBe(true)
    expect(engine.store.getEdge('ab')?.target).toBe('b')
    expect(engine.store.getVersion()).toBe(version)
    expect(history.commit).not.toHaveBeenCalled()

    const final = start()
    expect(final.chooseTarget(destination).ok).toBe(true)
    const destroyed = final.confirm()
    engine.destroy()
    approvals[3](true)
    await expect(destroyed).resolves.toMatchObject({
      ok: false,
      reason: 'declined'
    })
    expect(onProposal).toHaveBeenCalledOnce()
  })
})
