import { describe, expect, it } from 'vitest'
import { createGraphStore, GraphError } from '@graphspotlight/core'
import {
  breadthFirstTraversal,
  getTraversalPath,
  shortestPath,
  traverseNeighborhood,
  type NeighborhoodTraversalOptions,
  type NeighborhoodTraversalResult
} from '@graphspotlight/analytics'

function fixture() {
  return createGraphStore({
    nodes: [1, 'b', 'c', 'd', 'p', 'isolated'].map((id) => ({ id })),
    edges: [
      { id: 0, source: '1', target: 'b' },
      { id: 'parallel', source: 1, target: 'b' },
      { id: 'b-c', source: 'b', target: 'c' },
      { id: 'c-1', source: 'c', target: 1 },
      { id: 'c-d', source: 'c', target: 'd', directed: false },
      { id: 'p-1', source: 'p', target: 1 },
      { id: 'loop', source: 1, target: 1 }
    ]
  }).snapshot()
}

describe('bounded neighborhood traversal', () => {
  it('returns minimum hop distances and deterministic exact parent edges', () => {
    const graph = fixture()
    const before = JSON.stringify(graph)
    const result = traverseNeighborhood(graph, '1', { maxDepth: 3 })
    expect(result).toEqual({
      graphVersion: graph.version,
      rootId: 1,
      edgeVisits: 7,
      truncated: false,
      limitReasons: [],
      visits: [
        { nodeId: 1, depth: 0, parentNodeId: null, parentEdgeId: null },
        { nodeId: 'b', depth: 1, parentNodeId: 1, parentEdgeId: 0 },
        { nodeId: 'c', depth: 2, parentNodeId: 'b', parentEdgeId: 'b-c' },
        { nodeId: 'd', depth: 3, parentNodeId: 'c', parentEdgeId: 'c-d' }
      ]
    })
    expect(getTraversalPath(result, 'd')).toEqual({
      nodeIds: [1, 'b', 'c', 'd'],
      edgeIds: [0, 'b-c', 'c-d']
    })
    expect(getTraversalPath(result, 1)).toEqual({ nodeIds: [1], edgeIds: [] })
    expect(getTraversalPath(result, 'isolated')).toBeNull()
    expect(JSON.stringify(graph)).toBe(before)
  })

  it.each(['out', 'in', 'both'] as const)(
    'agrees with existing %s analytics and reconstructs each reached path',
    (direction) => {
      const graph = fixture()
      for (const root of graph.nodes) {
        const result = traverseNeighborhood(graph, root.id, {
          direction,
          maxDepth: 100
        })
        expect(result.visits.map((visit) => visit.nodeId)).toEqual(
          breadthFirstTraversal(graph, root.id, { direction })
        )
        expect(result.truncated).toBe(false)
        for (const visit of result.visits) {
          const path = getTraversalPath(result, visit.nodeId)!
          expect(path.nodeIds).toEqual(
            shortestPath(graph, root.id, visit.nodeId, { direction })
          )
          expect(path.edgeIds).toHaveLength(visit.depth)
          for (let index = 0; index < path.edgeIds.length; index += 1) {
            const edge = graph.edges.find(
              (item) => item.id === path.edgeIds[index]
            )!
            const from = String(path.nodeIds[index])
            const to = String(path.nodeIds[index + 1])
            const forward = edge.sourceKey === from && edge.targetKey === to
            const backward = edge.targetKey === from && edge.sourceKey === to
            expect(
              direction === 'both' || !edge.directed
                ? forward || backward
                : direction === 'out'
                  ? forward
                  : backward
            ).toBe(true)
          }
        }
      }
    }
  )

  it('defaults to outgoing two-hop exploration and reports a real depth omission', () => {
    const result = traverseNeighborhood(fixture(), 1)
    expect(result.visits.map((visit) => [visit.nodeId, visit.depth])).toEqual([
      [1, 0],
      ['b', 1],
      ['c', 2]
    ])
    expect(result.limitReasons).toEqual(['depth'])
    expect(result.truncated).toBe(true)
    expect(getTraversalPath(result, 'd')).toBeNull()
  })

  it('distinguishes depth zero, exact-fit completion and isolated roots', () => {
    expect(
      traverseNeighborhood(fixture(), 1, { maxDepth: 0 }).limitReasons
    ).toEqual(['depth'])
    expect(
      traverseNeighborhood(fixture(), 'isolated', {
        maxDepth: 0,
        maxNodes: 1,
        maxEdgeVisits: 0
      })
    ).toMatchObject({ truncated: false, edgeVisits: 0 })
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' }
      ]
    }).snapshot()
    expect(
      traverseNeighborhood(graph, 'a', {
        maxDepth: 1,
        maxNodes: 2,
        maxEdgeVisits: 2
      })
    ).toMatchObject({ truncated: false, edgeVisits: 2 })
  })

  it('stops before exceeding node and edge budgets, but does not flag exact completion', () => {
    const graph = fixture()
    const capped = traverseNeighborhood(graph, 1, {
      maxDepth: 100,
      maxNodes: 3
    })
    expect(capped.visits).toHaveLength(3)
    expect(capped.limitReasons).toEqual(['nodes'])
    expect(capped.edgeVisits).toBe(6)
    const workLimited = traverseNeighborhood(graph, 1, {
      maxDepth: 100,
      maxEdgeVisits: 2
    })
    expect(workLimited.visits.map((visit) => visit.nodeId)).toEqual([1, 'b'])
    expect(workLimited.limitReasons).toEqual(['edges'])
    expect(workLimited.edgeVisits).toBe(2)
    expect(
      traverseNeighborhood(graph, 1, {
        maxDepth: 3,
        maxNodes: 4,
        maxEdgeVisits: 7
      }).truncated
    ).toBe(false)
    expect(
      traverseNeighborhood(graph, 1, { maxDepth: 0, maxEdgeVisits: 1 })
        .limitReasons
    ).toEqual(['depth', 'edges'])
  })

  it.each(['out', 'in', 'both'] as const)(
    'counts loops once per incident node in %s mode without rediscovery',
    (direction) => {
      for (const directed of [true, false]) {
        const graph = createGraphStore({
          nodes: [{ id: 0 }],
          edges: [{ id: 0, source: 0, target: 0, directed }]
        }).snapshot()
        const result = traverseNeighborhood(graph, '0', {
          direction,
          maxDepth: 0,
          maxNodes: 1,
          maxEdgeVisits: 1
        })
        expect(result).toMatchObject({
          rootId: 0,
          edgeVisits: 1,
          truncated: false
        })
        expect(result.visits).toHaveLength(1)
        expect(getTraversalPath(result, '0')).toEqual({
          nodeIds: [0],
          edgeIds: []
        })
        expect(
          traverseNeighborhood(graph, 0, { direction, maxEdgeVisits: 0 })
            .limitReasons
        ).toEqual(['edges'])
      }
    }
  )

  it('returns immutable data and paths that survive later source mutations', () => {
    const store = createGraphStore({
      nodes: [{ id: 0 }, { id: 1 }],
      edges: [{ id: 0, source: 0, target: 1 }]
    })
    const result = traverseNeighborhood(store.snapshot(), '0')
    const path = getTraversalPath(result, '1')!
    for (const value of [
      result,
      result.visits,
      ...result.visits,
      result.limitReasons,
      path,
      path.nodeIds,
      path.edgeIds
    ])
      expect(Object.isFrozen(value)).toBe(true)
    store.clear()
    expect(path).toEqual({ nodeIds: [0, 1], edgeIds: [0] })
    expect(getTraversalPath(result, 1)).toEqual(path)
  })

  it('handles missing and invalid roots without matching a string NaN node', () => {
    const graph = createGraphStore({ nodes: [{ id: 'NaN' }] }).snapshot()
    for (const id of ['missing', NaN, Infinity]) {
      const result = traverseNeighborhood(graph, id)
      expect(result).toMatchObject({
        rootId: null,
        visits: [],
        edgeVisits: 0,
        truncated: false,
        limitReasons: []
      })
      expect(getTraversalPath(result, id)).toBeNull()
    }
    expect(traverseNeighborhood(graph, 'NaN').rootId).toBe('NaN')
    expect(
      traverseNeighborhood(createGraphStore().snapshot(), 0).visits
    ).toEqual([])
  })

  it.each([
    { direction: 'invalid' },
    { maxDepth: -1 },
    { maxDepth: 0.5 },
    { maxDepth: NaN },
    { maxDepth: null },
    { maxDepth: Infinity },
    { maxDepth: Number.MAX_SAFE_INTEGER + 1 },
    { maxNodes: 0 },
    { maxNodes: '4' },
    { maxNodes: null },
    { maxEdgeVisits: -1 },
    { maxEdgeVisits: 0.5 },
    null,
    []
  ])('rejects invalid options before missing-root handling: %j', (options) => {
    expect(() =>
      traverseNeighborhood(
        fixture(),
        'missing',
        options as unknown as NeighborhoodTraversalOptions
      )
    ).toThrow(GraphError)
  })

  it('only explores the supplied topology, skipping dangling subset endpoints', () => {
    const source = fixture()
    const subset = {
      ...source,
      nodes: source.nodes.filter((node) => node.id !== 'b')
    }
    const result = traverseNeighborhood(subset, 1)
    expect(result.visits.map((visit) => visit.nodeId)).toEqual([1])
    expect(result.truncated).toBe(false)
    expect(traverseNeighborhood(subset, 'b').rootId).toBeNull()
  })

  it('bounds repeated adjacency work on dense parallel edges', () => {
    const graph = createGraphStore({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: Array.from({ length: 2000 }, (_, id) => ({
        id,
        source: 'a',
        target: 'b'
      }))
    }).snapshot()
    const result = traverseNeighborhood(graph, 'a', { maxEdgeVisits: 7 })
    expect(result.visits).toHaveLength(2)
    expect(result.edgeVisits).toBe(7)
    expect(result.limitReasons).toEqual(['edges'])
    expect(getTraversalPath(result, 'b')?.edgeIds).toEqual([0])
  })

  it('walks and reconstructs a long chain without recursion or eager path arrays', () => {
    const graph = createGraphStore({
      nodes: Array.from({ length: 10001 }, (_, id) => ({ id })),
      edges: Array.from({ length: 10000 }, (_, id) => ({
        id,
        source: id,
        target: id + 1
      }))
    }).snapshot()
    const result = traverseNeighborhood(graph, 0, {
      maxDepth: 10000,
      maxNodes: 10001,
      maxEdgeVisits: 10000
    })
    expect(result.visits).toHaveLength(10001)
    expect(result.truncated).toBe(false)
    const path = getTraversalPath(result, 10000)!
    expect(path.edgeIds).toHaveLength(10000)
    expect(path.nodeIds).toHaveLength(10001)
    expect(path.edgeIds[9999]).toBe(9999)
  })

  it('returns null for malformed parent chains instead of following cycles or missing parents', () => {
    const valid = traverseNeighborhood(fixture(), 1, { maxDepth: 3 })
    const malformed: NeighborhoodTraversalResult[] = [
      {
        ...valid,
        visits: valid.visits.filter((visit) => visit.nodeId !== 'b')
      },
      {
        ...valid,
        visits: valid.visits.map((visit) =>
          visit.nodeId === 'c' ? { ...visit, parentNodeId: 'd' } : visit
        )
      },
      {
        ...valid,
        visits: valid.visits.map((visit) =>
          visit.nodeId === 'd' ? { ...visit, depth: 0 } : visit
        )
      },
      {
        ...valid,
        visits: valid.visits.map((visit) =>
          visit.nodeId === 'd' ? { ...visit, parentEdgeId: null } : visit
        )
      },
      { ...valid, visits: [...valid.visits, valid.visits[0]] }
    ]
    for (const result of malformed)
      expect(getTraversalPath(result, 'd')).toBeNull()
    expect(getTraversalPath(valid, NaN)).toBeNull()
  })
})
