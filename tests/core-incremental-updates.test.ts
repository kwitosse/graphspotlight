import { describe, expect, it } from 'vitest'

import {
  createGraphStore,
  type GraphStore,
  type RawEdge,
  type RawNode
} from '@graphspotlight/core'

// addNode/addEdge append to the store's indices instead of rebuilding them.
// Every selector must match a store loaded from the same records at once.
// Edge ids are explicit because generated ids number differently on load.

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function records(seed: number): {
  nodes: RawNode<number>[]
  edges: RawEdge<number>[]
} {
  const random = seeded(seed)
  const nodes: RawNode<number>[] = []
  const edges: RawEdge<number>[] = []
  for (let index = 0; index < 40; index += 1) {
    nodes.push({
      id: index % 3 === 0 ? index : `n${index}`,
      data: index,
      ...(random() < 0.7
        ? { position: { x: random() * 200 - 100, y: random() * 200 - 100 } }
        : {})
    })
  }
  for (let index = 0; index < 90; index += 1) {
    const source = nodes[Math.floor(random() * nodes.length)].id
    // Self-loops, parallel edges and undirected edges all hit the indices.
    const target =
      random() < 0.1 ? source : nodes[Math.floor(random() * nodes.length)].id
    edges.push({
      id: `e${index}`,
      source,
      target,
      data: index,
      ...(random() < 0.3 ? { directed: false } : {})
    })
  }
  return { nodes, edges }
}

function selectorView(store: GraphStore<number, number>): unknown {
  const nodes = store.getNodes()
  return {
    nodes,
    edges: store.getEdges(),
    bounds: store.getBounds(),
    perNode: nodes.map((node) => ({
      outgoing: store.getOutgoingEdges(node.id).map((edge) => edge.key),
      incoming: store.getIncomingEdges(node.id).map((edge) => edge.key),
      incident: store.getIncidentEdges(node.id).map((edge) => edge.key),
      neighbors: store.getNeighbors(node.id).map((item) => item.key),
      between: nodes
        .slice(0, 8)
        .map((other) => [
          store.getEdgesBetween(node.id, other.id).map((edge) => edge.key),
          store
            .getEdgesBetween(node.id, other.id, { directed: false })
            .map((edge) => edge.key)
        ])
    }))
  }
}

describe('incremental graph store updates', () => {
  it.each([1, 2, 3, 4])('matches a bulk-loaded store for seed %i', (seed) => {
    const raw = records(seed)
    const incremental = createGraphStore<number, number>({ nodes: [] })
    for (const node of raw.nodes) incremental.addNode(node)
    for (const edge of raw.edges) incremental.addEdge(edge)

    const bulk = createGraphStore<number, number>(raw)
    expect(selectorView(incremental)).toEqual(selectorView(bulk))
    expect(Object.isFrozen(incremental.getNodes())).toBe(true)
    expect(Object.isFrozen(incremental.getEdges())).toBe(true)
    expect(Object.isFrozen(incremental.getBounds())).toBe(true)
  })

  it.each([5, 6, 7])(
    'matches a bulk-loaded store after removals for seed %i',
    (seed) => {
      const raw = records(seed)
      const store = createGraphStore<number, number>(raw)
      const random = seeded(seed * 31)
      const removedNodes = new Set<string | number>()
      const removedEdges = new Set<string | number>()
      for (let step = 0; step < 12; step += 1) {
        const nodes = store.getNodes()
        const edges = store.getEdges()
        if (step % 3 === 0 && nodes.length > 0) {
          const node = nodes[Math.floor(random() * nodes.length)]
          for (const edge of store.getIncidentEdges(node.id))
            removedEdges.add(edge.id)
          removedNodes.add(node.id)
          store.removeNode(node.id)
        } else if (edges.length > 0) {
          const edge = edges[Math.floor(random() * edges.length)]
          removedEdges.add(edge.id)
          store.removeEdge(edge.id)
        }
      }

      const bulk = createGraphStore<number, number>({
        nodes: raw.nodes.filter((node) => !removedNodes.has(node.id)),
        edges: raw.edges.filter((edge) => !removedEdges.has(edge.id!))
      })
      expect(selectorView(store)).toEqual(selectorView(bulk))
      expect(Object.isFrozen(store.getNodes())).toBe(true)
      expect(
        store.getNodes().every((node, index) => node.index === index)
      ).toBe(true)
    }
  )

  it('keeps earlier snapshots unchanged after later appends', () => {
    const store = createGraphStore<number, number>({ nodes: [] })
    store.addNode({ id: 'a', position: { x: 0, y: 0 } })
    store.addNode({ id: 'b', position: { x: 10, y: 5 } })
    store.addEdge({ id: 'ab', source: 'a', target: 'b' })
    const before = store.snapshot()
    const beforeOutgoing = store.getOutgoingEdges('a')

    store.addNode({ id: 'c', position: { x: -20, y: 40 } })
    store.addEdge({ id: 'ac', source: 'a', target: 'c' })

    expect(before.nodes.map((node) => node.id)).toEqual(['a', 'b'])
    expect(before.edges.map((edge) => edge.id)).toEqual(['ab'])
    expect(before.bounds).toEqual({
      minX: 0,
      minY: 0,
      maxX: 10,
      maxY: 5,
      width: 10,
      height: 5
    })
    expect(beforeOutgoing.map((edge) => edge.id)).toEqual(['ab'])
    expect(store.getOutgoingEdges('a').map((edge) => edge.id)).toEqual([
      'ab',
      'ac'
    ])
  })

  it('leaves indices untouched when an append is rejected', () => {
    const store = createGraphStore({ nodes: [{ id: 'a' }] })
    expect(() => store.addEdge({ source: 'a', target: 'missing' })).toThrow()
    expect(() => store.addNode({ id: 'a' })).toThrow()
    store.addNode({ id: 'b' })
    store.addEdge({ id: 'ab', source: 'a', target: 'b' })
    expect(store.getIncidentEdges('a').map((edge) => edge.id)).toEqual(['ab'])
    expect(store.getEdgesBetween('b', 'a', { directed: false })).toHaveLength(1)
  })
})
