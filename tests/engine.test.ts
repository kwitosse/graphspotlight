import { describe, expect, it, vi } from 'vitest'

import {
  createGraphStore,
  type GraphEvent,
  type GraphEventType,
  type GraphSnapshot,
  type RawGraph
} from '@graphora/core'
import {
  GraphEngine,
  createGraphEngine,
  type GraphEngineLayout,
  type GraphEngineRenderer
} from '@graphora/engine'
import { createCircularLayout, type LayoutResult } from '@graphora/layouts'
import type { PickResult, RenderSnapshot } from '@graphora/renderer'

function testContainer(): HTMLElement {
  return { nodeType: 1 } as HTMLElement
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

  it('mounts a renderer and renders the current snapshot', () => {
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
      renderer
    })
    const container = testContainer()

    engine.mount(container)

    expect(renderer.mount).toHaveBeenCalledWith(container)
    expect(renderer.render).toHaveBeenCalledTimes(1)
    expect(renderSnapshots[0]).toMatchObject({
      version: 1,
      viewport: { center: { x: 0, y: 0 }, zoom: 1 },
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
      bounds: { minX: -50, maxX: 50 }
    })
    const positionedSnapshot = engine.snapshot()

    expect(positionedSnapshot).toMatchObject({
      version: 3,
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
      'node:position-updated',
      'graph:changed',
      'node:position-updated',
      'graph:changed'
    ])
    expect(
      events
        .filter((event) => event.type === 'graph:changed')
        .map((event) => event.reason)
    ).toEqual(['position:update', 'position:update'])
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
      fitToView: { padding: { left: 100, right: 100, top: 100, bottom: 100 } }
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
    ).toMatchObject({ center: { x: 25, y: -10 }, zoom: 4 })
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
    ).toMatchObject({ center: { x: 0, y: 0 }, zoom: 4 })
  })

  it('renders once after layout application with updated positions and viewport', () => {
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
    engine.applyLayoutResult(
      layoutResult(
        [
          { id: firstNode.id, key: firstNode.key, position: { x: -100, y: 0 } },
          { id: secondNode.id, key: secondNode.key, position: { x: 100, y: 0 } }
        ],
        { minX: -100, minY: 0, maxX: 100, maxY: 0, width: 200, height: 0 }
      ),
      { fitToView: { padding: 100 } }
    )

    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(renderSnapshots.at(-1)).toMatchObject({
      version: 3,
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
    expect(engine.setViewport({ center: { x: 10, y: 20 }, zoom: 2 })).toEqual(
      engine.getViewport()
    )

    expect(engine.getViewport()).toMatchObject({
      center: { x: 10, y: 20 },
      zoom: 2
    })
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
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({ store, renderer })

    engine.mount(testContainer())
    expect(renderer.render).toHaveBeenCalledTimes(1)

    engine.destroy()
    store.addNode({ id: 'b' })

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
