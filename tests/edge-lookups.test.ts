import { describe, expect, it } from 'vitest'

import { createGraphStore, type GraphStore } from '@graphspotlight/core'

/** The answers of the store, worked out from its plain list of edges. */
function expectRightLookups(store: GraphStore): void {
  const { nodes, edges } = store.snapshot()
  const ids = (items: readonly { readonly id: unknown }[]) =>
    items.map(({ id }) => id)
  for (const { id } of nodes) {
    const out = edges.filter(({ source }) => source === id)
    const into = edges.filter(({ target }) => target === id)
    const around = [
      ...out.map(({ target }) => target),
      ...into.map(({ source }) => source)
    ].filter((other) => other !== id)
    expect(ids(store.getOutgoingEdges(id))).toEqual(ids(out))
    expect(ids(store.getIncomingEdges(id))).toEqual(ids(into))
    expect(ids(store.getNeighbors(id))).toEqual([...new Set(around)])
    expect(ids(store.getEdgesBetween('hub', id))).toEqual(
      ids(edges.filter((e) => e.source === 'hub' && e.target === id))
    )
  }
}

describe('edges and neighbors of a node', () => {
  it('stay right while edges around a hub come, go and move', () => {
    let seed = 7
    const below = (limit: number) => {
      seed = (seed * 48271) % 2147483647
      return seed % limit
    }
    const store = createGraphStore({
      nodes: [
        { id: 'hub' },
        ...Array.from({ length: 30 }, (_, i) => ({ id: `n${i}` }))
      ],
      edges: Array.from({ length: 200 }, (_, i) => ({
        id: `e${i}`,
        source: i % 3 ? 'hub' : `n${i % 30}`,
        target: i % 3 ? `n${i % 29}` : 'hub'
      }))
    })
    expectRightLookups(store)
    for (let step = 0; step < 150; step += 1) {
      const { nodes, edges } = store.snapshot()
      const edge = edges[below(edges.length)]
      const node = nodes[1 + below(nodes.length - 1)]
      const kind = below(10)
      if (kind < 5) store.removeEdge(edge.id)
      else if (kind < 7)
        store.addEdge({ id: `new${step}`, source: 'hub', target: node.id })
      else if (kind < 9)
        store.applyBatch([
          {
            type: 'update-edge-endpoints',
            id: edge.id,
            source: node.id,
            target: below(4) ? 'hub' : node.id
          }
        ])
      else store.removeNode(node.id)
      if (step % 5 === 0) expectRightLookups(store)
    }
    expectRightLookups(store)
  })

  it('keeps every other field of a changed item', () => {
    const store = createGraphStore({
      nodes: [
        { id: 1, label: 'One', data: { a: 1 }, attributes: { x: 1, y: 2 } },
        { id: 2 }
      ],
      edges: [{ id: 'e', source: 1, target: 2, label: 'Edge', directed: false }]
    })
    const [node] = store.snapshot().nodes
    const [edge] = store.snapshot().edges
    store.updateNodeAttributes(1, { y: 3 })
    store.updateNodePosition(1, { x: 5, y: 6 })
    store.updateNodeData(1, undefined)
    store.updateEdgeAttributes('e', { z: 1 })
    store.updateEdgeData('e', 'data')
    expect(store.getNode(1)).toEqual({
      ...node,
      data: undefined,
      attributes: { x: 1, y: 3 },
      position: { x: 5, y: 6 },
      needsLayout: false
    })
    expect(store.getEdge('e')).toEqual({
      ...edge,
      data: 'data',
      attributes: { z: 1 }
    })
    expect(Object.isFrozen(store.getNode(1))).toBe(true)
    expect(Object.isFrozen(store.getEdge('e')?.attributes)).toBe(true)
  })

  it('removes the edges of a very large hub one by one without a wait', () => {
    const count = 20_000
    const store = createGraphStore({
      nodes: [
        { id: 'hub' },
        ...Array.from({ length: 10 }, (_, i) => ({ id: `n${i}` }))
      ],
      edges: Array.from({ length: count }, (_, i) => ({
        id: `e${i}`,
        source: 'hub',
        target: `n${i % 10}`
      }))
    })
    expect(store.getNeighbors('hub')).toHaveLength(10)
    // Searching the whole list for each edge would take seconds.
    const start = performance.now()
    for (let i = 0; i < count - 1; i += 1) store.removeEdge(`e${i}`)
    expect(performance.now() - start).toBeLessThan(1500)
    expect(store.getOutgoingEdges('hub')).toHaveLength(1)
  })
})
