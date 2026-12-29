import { describe, expect, it, vi } from 'vitest'
import {
  awaitsFirstLayout,
  finishLayout,
  updateGraphViewport
} from '@graphspotlight/engine/internal'
import {
  createGraphEngine,
  type GraphEngineLayout,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createGraphInputController,
  type GraphCanvasClickEvent,
  type GraphContextMenuRequest,
  type GraphDomInputOptions,
  type GraphEdgeClickEvent,
  type GraphInputEventListeners,
  type GraphNodeClickEvent,
  type GraphNodeDragEvent,
  type GraphNodeDragLifecycleEvent,
  type GraphPointerEventBase
} from '@graphspotlight/interactions'
import {
  createGraphInputEvents,
  resolveGraphInputPolicy
} from '@graphspotlight/interactions/internal'
import { createGraphSourceUpdates } from '@graphspotlight/interactions/internal'
import { createViewport, screenToWorld } from '@graphspotlight/renderer'

type Service = { team: string }

const services = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 }, data: { team: 'Data' } },
    { id: 'b', position: { x: 80, y: 0 }, data: { team: 'Web' } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b', data: { calls: 3 } }]
}

/** Node `a` answers on the left, the edge in the middle, nothing on the right. */
const renderer: GraphEngineRenderer<Service, { calls: number }> = {
  mount() {},
  unmount() {},
  resize() {},
  render() {},
  pick(point, snapshot) {
    const at = {
      screenPoint: point,
      worldPoint: screenToWorld(snapshot!.viewport, point)
    }
    const node = snapshot!.nodes[0]!
    const edge = snapshot!.edges[0]!
    if (point.x < 100) return { ...at, type: 'node', nodeId: node.id, node }
    if (point.x < 200) return { ...at, type: 'edge', edgeId: edge.id, edge }
    return { ...at, type: 'canvas' }
  }
}

function engineWith(graph: typeof services = services) {
  return createGraphEngine({
    renderer,
    graph,
    viewport: createViewport({ width: 400, height: 300 })
  })
}

const press = (x: number, type = 'pointerdown') => ({
  pointerId: 1,
  pointerType: 'mouse',
  point: { x, y: 150 },
  nativeEvent: { type } as PointerEvent
})

describe('events of a graph component', () => {
  it('describes clicks, hover and drags for the app', () => {
    const engine = engineWith()
    const nodes: GraphNodeClickEvent<Service>[] = []
    const edges: GraphEdgeClickEvent<{ calls: number }>[] = []
    const canvas: GraphCanvasClickEvent[] = []
    const drags: GraphNodeDragEvent<Service>[] = []
    const phases: string[] = []
    const phaseOf = (event: GraphNodeDragLifecycleEvent<Service>) => {
      switch (event.phase) {
        case 'started':
          return event.phase
        case 'completed':
          return event.phase
        case 'cancelled':
          return `${event.phase}: ${event.reason}`
      }
    }
    const onHoverChange = vi.fn()
    const listeners: GraphInputEventListeners<Service, { calls: number }> = {
      onNodeClick: (event) => nodes.push(event),
      onEdgeClick: (event) => edges.push(event),
      onCanvasClick: (event) => canvas.push(event),
      onHoverChange,
      onNodeDragStart: (event) => drags.push(event),
      onNodeDrag: (event) => drags.push(event),
      onNodeDragEnd: (event) => drags.push(event),
      onNodeDragLifecycle: (event) => phases.push(phaseOf(event))
    }
    const input = createGraphInputController(engine, renderer, {
      ...createGraphInputEvents(
        { getViewport: () => engine.getViewport() },
        listeners
      )
    })
    for (const x of [50, 150, 250]) {
      input.pointerDown(press(x))
      input.pointerUp(press(x, 'pointerup'))
    }
    const [node] = nodes
    expect([node?.nodeId, node?.data?.team, node?.groupId]).toEqual([
      'a',
      'Data',
      undefined
    ])
    expect([edges[0]?.edgeId, edges[0]?.data?.calls]).toEqual(['ab', 3])
    const base: GraphPointerEventBase = canvas[0]!
    expect(base.label).toBeUndefined()
    expect(base.screenPoint).toEqual({ x: 250, y: 150 })
    expect(base.worldPoint).toEqual({ x: 50, y: 0 })
    expect(base.viewport.zoom).toBe(1)
    expect(base.nativeEvent.type).toBe('pointerup')

    input.pointerMove(press(50, 'pointermove'))
    expect(onHoverChange).toHaveBeenLastCalledWith({
      type: 'node',
      nodeId: 'a'
    })

    input.pointerDown(press(50))
    input.pointerMove({ ...press(70, 'pointermove'), buttons: 1 })
    input.pointerUp(press(70, 'pointerup'))
    const last = drags.at(-1)!
    expect([last.nodeId, last.data?.team, last.group]).toEqual([
      'a',
      'Data',
      undefined
    ])
    expect(last.position.x - (drags[0]?.previousPosition?.x ?? 0)).toBe(20)
    expect(last.cancelReason).toBeUndefined()

    input.pointerDown(press(70))
    input.pointerMove({ ...press(90, 'pointermove'), buttons: 1 })
    input.cancelGesture('escape')
    const cancelled = drags.at(-1)!
    expect(cancelled.cancelReason).toBe('escape')
    expect(phases).toEqual([
      'started',
      'completed',
      'started',
      'cancelled: escape'
    ])
    input.dispose()
    engine.destroy()
  })

  it('hands on the original event with a menu request', () => {
    const preventDefault = vi.fn()
    const request = {
      nativeEvent: { preventDefault } as unknown as MouseEvent
    } as GraphContextMenuRequest<Service>
    request.nativeEvent.preventDefault()
    expect(preventDefault).toHaveBeenCalledOnce()
  })

  it('turns all input off with false', () => {
    expect(Object.values(resolveGraphInputPolicy(false))).not.toContain(true)
    expect(resolveGraphInputPolicy(false).pan).toBe(false)
    expect(resolveGraphInputPolicy(true)).toEqual({})
    expect(resolveGraphInputPolicy(undefined)).toEqual({})
    const policy = { wheelAction: 'page' } as const
    expect(resolveGraphInputPolicy(policy)).toBe(policy)
  })

  it('lets a component place new nodes before preserved data is shown', () => {
    const engine = engineWith()
    const input = createGraphInputController(engine, renderer)
    const options: Pick<
      GraphDomInputOptions<Service, { calls: number }>,
      'preparePreservedGraph'
    > = {
      preparePreservedGraph: (graph) => ({
        ...graph,
        nodes: graph.nodes.map((node) => ({
          ...node,
          position: node.position ?? { x: 7, y: 7 }
        }))
      })
    }
    const source = createGraphSourceUpdates(engine, input, {
      initialGraph: services,
      preparePreservedGraph: options.preparePreservedGraph
    })
    const added = { id: 'c', data: { team: 'New' } }
    source.updateGraph(
      { ...services, nodes: [...services.nodes, added] },
      'preserve'
    )
    expect(engine.store.getNode('c')?.position).toEqual({ x: 7, y: 7 })
    source.dispose()
    input.dispose()
    engine.destroy()
  })
})

describe('layout and camera of a graph component', () => {
  const settled = async () => {
    for (let turn = 0; turn < 20; turn++) await Promise.resolve()
  }
  function slowLayout() {
    const waiting: (() => void)[] = []
    const layout: GraphEngineLayout<Service, { calls: number }> = {
      name: 'slow',
      async run(graph) {
        await new Promise<void>((done) => waiting.push(done))
        return {
          positions: graph.nodes.map(({ id, key }, index) => ({
            id,
            key,
            position: { x: index * 50, y: 10 }
          })),
          bounds: null
        }
      }
    }
    return { layout, waiting }
  }

  it('starts a layout again when the data changed underneath', async () => {
    const { layout, waiting } = slowLayout()
    const engine = engineWith()
    engine.setLayout(layout)
    const run = finishLayout(
      engine,
      () => engine.runLayout(),
      () => true
    )
    await settled()
    expect(waiting).toHaveLength(1)
    engine.loadGraph({ ...services, nodes: [...services.nodes] })
    waiting[0]!()
    await settled()
    expect(waiting).toHaveLength(2)
    waiting[1]!()
    expect(await run).not.toBeNull()
    expect(engine.store.getNode('b')?.position).toEqual({ x: 50, y: 10 })
    engine.destroy()
  })

  it('gives way to a newer layout and still reports a real failure', async () => {
    const { layout, waiting } = slowLayout()
    const engine = engineWith()
    engine.setLayout(layout)
    let current = true
    const run = finishLayout(
      engine,
      () => engine.runLayout(),
      () => current
    )
    await settled()
    expect(waiting).toHaveLength(1)
    current = false
    engine.loadGraph({ ...services, nodes: [...services.nodes] })
    waiting[0]!()
    expect(await run).toBeNull()

    const broken = { name: 'broken', run: () => Promise.reject(Error('no')) }
    engine.setLayout(broken)
    await expect(
      finishLayout(
        engine,
        () => engine.runLayout(),
        () => true
      )
    ).rejects.toThrow('no')
    engine.destroy()
  })

  it('knows when preserved data still needs its first layout', () => {
    const bare = { nodes: [{ id: 'a' }], edges: [] }
    expect(awaitsFirstLayout({ size: 0 }, bare)).toBe(true)
    expect(awaitsFirstLayout({ size: 1 }, bare)).toBe(false)
    expect(awaitsFirstLayout({ size: 0 }, services)).toBe(false)
  })

  it('moves the camera only when it differs and keeps the host size', () => {
    const engine = engineWith()
    const stored = createViewport({ width: 10, height: 10, zoom: 2 })
    expect(updateGraphViewport(engine, stored)?.zoom).toBe(2)
    expect(engine.getViewport().width).toBe(400)
    expect(updateGraphViewport(engine, { zoom: 2 })).toBeNull()
    engine.destroy()
  })
})
