import { describe, expect, it } from 'vitest'
import { createGraphStore, GraphError } from '@graphspotlight/core'
import {
  weightedShortestPath,
  analyzeDependencies,
  analyzeUndirectedConnectivity
} from '@graphspotlight/analytics'

const snapshot = () =>
  createGraphStore({
    nodes: [
      { id: 1 },
      { id: 'b' },
      { id: 'c' },
      { id: 'd' },
      { id: 'isolated' }
    ],
    edges: [
      { id: 'expensive', source: 1, target: 'b', data: 8 },
      { id: 'cheap', source: 1, target: 'b', data: 0 },
      { id: 'bc', source: 'b', target: 'c', data: 2 },
      { id: 'cb', source: 'c', target: 'b', data: 1 },
      { id: 'cd', source: 'c', target: 'd', data: 1 },
      { id: 'loop', source: 'd', target: 'd', data: 0 }
    ]
  }).snapshot()

describe('dependency analysis', () => {
  it('ignores irrelevant overflow branches when a finite route exists', () => {
    const graph = createGraphStore({
      nodes: ['s', 'a', 'b', 'target', 'isolated'].map((id) => ({ id })),
      edges: [
        { id: 'sa', source: 's', target: 'a' },
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'st', source: 's', target: 'target' }
      ]
    }).snapshot()
    const weight = () => Number.MAX_VALUE
    expect(weightedShortestPath(graph, 's', 'target', { weight })).toEqual({
      nodeIds: ['s', 'target'],
      edgeIds: ['st'],
      totalWeight: Number.MAX_VALUE
    })
    expect(weightedShortestPath(graph, 's', 'isolated', { weight })).toBeNull()
    expect(() => weightedShortestPath(graph, 's', 'b', { weight })).toThrow(
      GraphError
    )
  })
  it('validates unreachable edge weights even for a zero-length route', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'root' }, { id: 'unrelated' }],
      edges: [
        {
          id: 'invalid-unrelated',
          source: 'unrelated',
          target: 'unrelated',
          data: -1
        }
      ]
    }).snapshot()
    expect(() =>
      weightedShortestPath(graph, 'root', 'root', {
        weight: (edge) => edge.data!
      })
    ).toThrow(GraphError)
  })
  it('terminates deterministically through zero-cost cycles and stale heap entries', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
      edges: [
        { id: 'slow', source: 'a', target: 'b', data: 9 },
        { id: 'ac', source: 'a', target: 'c', data: 0 },
        { id: 'cb', source: 'c', target: 'b', data: 0 },
        { id: 'bc', source: 'b', target: 'c', data: 0 },
        { id: 'bd', source: 'b', target: 'd', data: 10 }
      ]
    }).snapshot()
    const expected = {
      nodeIds: ['a', 'c', 'b', 'd'],
      edgeIds: ['ac', 'cb', 'bd'],
      totalWeight: 10
    }
    for (let run = 0; run < 3; run++)
      expect(
        weightedShortestPath(graph, 'a', 'd', { weight: (edge) => edge.data! })
      ).toEqual(expected)
  })
  it('returns exact cheapest parallel edges, zero weights and normalized stored IDs', () => {
    const graph = snapshot(),
      before = JSON.stringify(graph)
    const route = weightedShortestPath(graph, '1', 'd', {
      weight: (e) => e.data!
    })!
    expect(route).toEqual({
      nodeIds: [1, 'b', 'c', 'd'],
      edgeIds: ['cheap', 'bc', 'cd'],
      totalWeight: 3
    })
    expect(Object.isFrozen(route)).toBe(true)
    expect(Object.isFrozen(route.edgeIds)).toBe(true)
    expect(JSON.stringify(graph)).toBe(before)
    expect(weightedShortestPath(graph, 1, 1)).toEqual({
      nodeIds: [1],
      edgeIds: [],
      totalWeight: 0
    })
    expect(weightedShortestPath(graph, 1, 'isolated')).toBeNull()
    expect(weightedShortestPath(graph, 'missing', 1)).toBeNull()
  })
  it('honors reverse and undirected traversal and stable equal-cost ties', () => {
    const graph = snapshot()
    expect(weightedShortestPath(graph, 'd', 1)).toBeNull()
    expect(
      weightedShortestPath(graph, 'd', 1, { direction: 'in' })?.edgeIds
    ).toEqual(['cd', 'bc', 'expensive'])
    expect(
      weightedShortestPath(graph, 'd', 1, { direction: 'both' })?.nodeIds
    ).toEqual(['d', 'c', 'b', 1])
    const undirected = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b', directed: false }]
    }).snapshot()
    expect(weightedShortestPath(undirected, 'b', 'a')?.edgeIds).toEqual(['ab'])
  })
  it.each([-1, NaN, Infinity, -Infinity])(
    'rejects invalid weight %s even when source equals target',
    (weight) => {
      expect(() =>
        weightedShortestPath(snapshot(), 1, 1, { weight: () => weight })
      ).toThrow(GraphError)
    }
  )
  it('rejects finite path overflow and invalid orientation', () => {
    expect(() =>
      weightedShortestPath(snapshot(), 1, 'd', {
        weight: () => Number.MAX_VALUE
      })
    ).toThrow(GraphError)
    expect(() =>
      weightedShortestPath(snapshot(), 1, 'd', {
        direction: 'invalid' as 'out'
      })
    ).toThrow(GraphError)
  })
  it('reports SCC membership, loop cycles, internal edges and blocked descendants', () => {
    const result = analyzeDependencies(snapshot())
    expect(result.components).toEqual([[1], ['b', 'c'], ['d'], ['isolated']])
    expect(result.cyclicComponents).toEqual([['b', 'c'], ['d']])
    expect(result.cyclicEdgeIds).toEqual(['bc', 'cb', 'loop'])
    expect(result.topologicalOrder).toEqual([1, 'isolated'])
    expect(result.blockedNodeIds).toEqual(['b', 'c', 'd'])
    expect(result.acyclic).toBe(false)
    expect(Object.isFrozen(result.components[0])).toBe(true)
  })
  it('orders DAGs including parallel arcs and distinguishes cycle members from blocked nodes', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ab2', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' }
      ]
    }).snapshot()
    expect(analyzeDependencies(graph).topologicalOrder).toEqual(['a', 'b', 'c'])
    expect(analyzeDependencies(graph).acyclic).toBe(true)
    const cyclic = createGraphStore({
      nodes: graph.nodes.map((node) => ({ id: node.id })),
      edges: [
        { id: 'loop', source: 'a', target: 'a' },
        { id: 'ab', source: 'a', target: 'b' }
      ]
    }).snapshot()
    expect(analyzeDependencies(cyclic).cyclicComponents).toEqual([['a']])
    expect(analyzeDependencies(cyclic).blockedNodeIds).toEqual(['a', 'b'])
  })
  it('does not label parallel projected edges or loops as bridges', () => {
    const result = analyzeUndirectedConnectivity(snapshot(), {
      projection: 'undirected'
    })
    expect(result.bridgeEdgeIds).toEqual(['cd'])
    expect(result.articulationNodeIds).toEqual(['b', 'c'])
    expect(Object.isFrozen(result.articulationNodeIds)).toBe(true)
    expect(() =>
      analyzeUndirectedConnectivity(snapshot(), {
        projection: 'directed' as 'undirected'
      })
    ).toThrow(GraphError)
  })
  it('handles DFS root articulation and disconnected components', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })),
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'ac', source: 'a', target: 'c' },
        { id: 'de', source: 'd', target: 'e' }
      ]
    }).snapshot()
    expect(
      analyzeUndirectedConnectivity(graph, { projection: 'undirected' })
    ).toEqual({
      projection: 'undirected',
      bridgeEdgeIds: ['ab', 'ac', 'de'],
      articulationNodeIds: ['a']
    })
  })
  it('handles empty and undirected graphs explicitly', () => {
    const empty = createGraphStore().snapshot()
    expect(analyzeDependencies(empty).acyclic).toBe(true)
    expect(
      analyzeUndirectedConnectivity(empty, { projection: 'undirected' })
        .bridgeEdgeIds
    ).toEqual([])
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', source: 'a', target: 'b', directed: false }]
    }).snapshot()
    expect(analyzeDependencies(graph).cyclicEdgeIds).toEqual(['ab'])
    expect(
      analyzeUndirectedConnectivity(graph, { projection: 'undirected' })
        .bridgeEdgeIds
    ).toEqual(['ab'])
  })
  it('uses bounded iterative work on a deep chain without recursive overflow', () => {
    const size = 15000
    const graph = createGraphStore({
      nodes: Array.from({ length: size }, (_, id) => ({ id })),
      edges: Array.from({ length: size - 1 }, (_, id) => ({
        id,
        source: id,
        target: id + 1
      }))
    }).snapshot()
    expect(analyzeDependencies(graph).topologicalOrder).toHaveLength(size)
    expect(
      analyzeUndirectedConnectivity(graph, { projection: 'undirected' })
        .bridgeEdgeIds
    ).toHaveLength(size - 1)
    expect(weightedShortestPath(graph, 0, size - 1)?.totalWeight).toBe(size - 1)
  })
})
