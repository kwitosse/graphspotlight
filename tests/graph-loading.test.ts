import { describe, expect, it, vi } from 'vitest'

import {
  createGraphStore,
  validateRawGraph,
  type GraphStore,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  createGraphSourceUpdates,
  type GraphSourceUpdates
} from '@graphspotlight/interactions/internal'

const source = (): RawGraph<{ count: number }> => ({
  nodes: ['a', 'b', 'c', 'd'].map((id, index) => ({
    id,
    data: { count: index },
    position: { x: index * 10, y: index },
    attributes: { kind: 'item' }
  })),
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { source: 'b', target: 'c', attributes: { weight: 1 } },
    { source: 'c', target: 'a' },
    { id: 'aa', source: 'a', target: 'a' }
  ]
})

function lookups(store: GraphStore<{ count: number }>) {
  const ids = store.getNodes().map((node) => node.id)
  return {
    snapshot: store.snapshot(),
    edges: store.getEdges().map((edge) => store.getEdge(edge.id)),
    nodes: ids.map((id) => ({
      node: store.getNode(id),
      out: store.getOutgoingEdges(id),
      in: store.getIncomingEdges(id),
      incident: store.getIncidentEdges(id),
      neighbors: store.getNeighbors(id),
      pairs: ids.map((other) => [
        store.getEdgesBetween(id, other),
        store.getEdgesBetween(id, other, { directed: false })
      ])
    }))
  }
}

describe('graph loading', () => {
  it('answers the same whether lookups run before or after mutations', () => {
    const early = createGraphStore(source())
    const late = createGraphStore(source())
    const steps: ((store: typeof early) => unknown)[] = [
      (store) => store.addNode({ id: 'e' }),
      (store) => store.addEdge({ source: 'e', target: 'a' }),
      (store) => store.updateEdgeData('ab', { note: 'x' }),
      (store) => store.removeEdge('aa'),
      (store) =>
        store.applyBatch([
          { type: 'update-edge-label', id: 'ab', label: 'AB' }
        ]),
      (store) => store.updateNodePosition('d', { x: 3, y: 1 }),
      (store) => store.removeNode('b'),
      (store) => store.addEdge({ id: 'ab', source: 'a', target: 'c' })
    ]
    for (const step of steps) {
      lookups(early)
      step(early)
      step(late)
    }
    expect(lookups(late)).toEqual(lookups(early))
  })

  it('shrinks and extends the bounds when single nodes move', () => {
    const store = createGraphStore(source())
    store.updateNodePositions([{ id: 'd', position: { x: 5, y: 1 } }])
    expect(store.getBounds()).toMatchObject({ maxX: 20, maxY: 2 })
    store.updateNodePositions([{ id: 'b', position: { x: 99, y: -4 } }])
    expect(store.getBounds()).toMatchObject({ maxX: 99, minY: -4 })
    store.updateNodePositions([{ id: 'b', position: null }])
    expect(store.getBounds()).toMatchObject({ maxX: 20, minY: 0 })
  })

  it('makes new records on a reload, which observers read as a new source', () => {
    const graph = source()
    const store = createGraphStore(graph)
    const before = store.getNode('a')
    graph.nodes[1].label = 'B'
    store.loadGraph(graph)
    expect(store.getNode('a')).toEqual(before)
    expect(store.getNode('a')).not.toBe(before)
    expect(store.getNode('b')?.label).toBe('B')
  })

  it('generates edge ids from the loaded order again', () => {
    const graph = source()
    const store = createGraphStore(graph)
    store.removeEdge('ab')
    store.addEdge({ source: 'c', target: 'a' })
    store.loadGraph(graph)
    expect(store.getEdges()).toEqual(createGraphStore(graph).getEdges())
  })

  it('finds cycles at any depth and accepts shared deep values', () => {
    let deep: Record<string, unknown> = { end: true }
    const end = deep
    for (let depth = 0; depth < 20; depth += 1) deep = { deep }
    const graph = {
      nodes: [{ id: 'a', attributes: { first: deep, second: deep } }]
    }
    expect(() => validateRawGraph(graph)).not.toThrow()
    end.back = deep
    expect(() => validateRawGraph(graph)).toThrow(/without cycles/)
  })

  it('reapplies styles and data that were edited in place', () => {
    const style = { fill: '#111111' }
    const data = { wide: false }
    const graph: RawGraph<typeof data> = {
      nodes: [
        { id: 'a', attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: style } },
        { id: 'b', data }
      ]
    }
    let frame: RenderSnapshot<typeof data> | undefined
    const renderer: GraphRenderer<typeof data> = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: (snapshot) => {
        frame = snapshot
      },
      pick: () => null
    }
    const engine = createGraphEngine({
      graph,
      renderer,
      styleRules: {
        nodes: [
          {
            id: 'wide',
            when: (node) => node.data?.wide === true,
            appearance: { node: { radius: 40 } }
          }
        ]
      }
    })
    const provenance = engine.viewSnapshot().provenance
    engine.render()
    expect(frame?.nodes[0].style.fill).toBe('#111111')
    style.fill = '#222222'
    data.wide = true
    engine.loadGraph(graph)
    engine.render()
    expect(frame?.nodes[0].style.fill).toBe('#222222')
    expect(frame?.nodes[1].style.radius).toBe(40)
    expect(engine.viewSnapshot().provenance).toBe(provenance)
    expect(provenance.nodes[0]).toEqual({
      kind: 'source',
      visibleKey: 'a',
      sourceNodeKeys: ['a'],
      sourceEdgeKeys: []
    })
    engine.destroy()
  })

  it('publishes a replacement that an observer edited after the check', () => {
    const engine = createGraphEngine({ graph: source() })
    const next = source()
    next.nodes[2].label = 'checked'
    const pointerCancel = vi.fn(() => {
      next.nodes[2].label = 'edited'
    })
    const updates: GraphSourceUpdates<{ count: number }> =
      createGraphSourceUpdates(engine, {
        pointerCancel,
        deferGraphUpdate: () => null
      })
    expect(updates.updateGraph(next, 'replace')).toBe('applied')
    expect(engine.store.getNode('c')?.label).toBe('edited')
    expect(updates.updateGraph(source(), 'replace')).toBe('applied')
    expect(engine.store.getNode('c')?.label).toBeUndefined()

    // The published store owns its indexes.
    engine.store.addEdge({ id: 'new', source: 'd', target: 'a' })
    expect(engine.store.getNeighbors('d').map((node) => node.id)).toEqual(['a'])
    expect(() =>
      updates.updateGraph({ nodes: [{ id: 'a' }, { id: 'a' }] }, 'replace')
    ).toThrow(/duplicates existing node id/)
    expect(pointerCancel).toHaveBeenCalledTimes(2)
    updates.dispose()
    engine.destroy()
  })
})
