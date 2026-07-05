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
import type { PickResult, RenderSnapshot } from '@graphora/renderer'

function testContainer(): HTMLElement {
  return { nodeType: 1 } as HTMLElement
}

function eventTypes(events: readonly GraphEvent[]): readonly GraphEventType[] {
  return events.map((event) => event.type)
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

  it('runs a layout hook on mount and graph changes', () => {
    const layoutSnapshots: GraphSnapshot[] = []
    const layout: GraphEngineLayout = {
      run: vi.fn((snapshot) => layoutSnapshots.push(snapshot))
    }
    const renderer: GraphEngineRenderer = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn(),
      pick: vi.fn((): PickResult | null => null)
    }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }] },
      layout,
      renderer
    })

    engine.mount(testContainer())
    engine.loadGraph({ nodes: [{ id: 'b' }] })

    expect(layout.run).toHaveBeenCalledTimes(2)
    expect(layoutSnapshots.map((snapshot) => snapshot.version)).toEqual([1, 2])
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
})
