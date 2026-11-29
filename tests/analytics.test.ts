import { describe, expect, it } from 'vitest'

import {
  breadthFirstTraversal,
  createDegreeMetrics,
  createWeaklyConnectedComponents,
  shortestPath
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

const graph = createGraphStore({
  nodes: [
    { id: 'a' },
    { id: 'b' },
    { id: 'c' },
    { id: 'd' },
    { id: 'isolated' }
  ],
  edges: [
    { id: 'a-b', source: 'a', target: 'b' },
    { id: 'b-c', source: 'b', target: 'c' },
    { id: 'd-c', source: 'd', target: 'c', directed: false }
  ]
})

describe('analytics helpers', () => {
  it('computes deterministic degree metrics', () => {
    expect(createDegreeMetrics(graph.snapshot())).toEqual([
      { nodeId: 'a', inDegree: 0, outDegree: 1, degree: 1 },
      { nodeId: 'b', inDegree: 1, outDegree: 1, degree: 2 },
      { nodeId: 'c', inDegree: 2, outDegree: 1, degree: 3 },
      { nodeId: 'd', inDegree: 1, outDegree: 1, degree: 2 },
      { nodeId: 'isolated', inDegree: 0, outDegree: 0, degree: 0 }
    ])
  })

  it('finds weakly connected components in node order', () => {
    expect(createWeaklyConnectedComponents(graph.snapshot())).toEqual([
      ['a', 'b', 'c', 'd'],
      ['isolated']
    ])
  })

  it('traverses breadth-first with explicit direction semantics', () => {
    expect(breadthFirstTraversal(graph.snapshot(), 'a')).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
    expect(
      breadthFirstTraversal(graph.snapshot(), 'c', { direction: 'in' })
    ).toEqual(['c', 'b', 'd', 'a'])
    expect(breadthFirstTraversal(graph.snapshot(), 'missing')).toEqual([])
  })

  it('returns unweighted shortest paths for visual path tracing', () => {
    expect(shortestPath(graph.snapshot(), 'a', 'd')).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
    expect(shortestPath(graph.snapshot(), 'd', 'a')).toBeNull()
    expect(
      shortestPath(graph.snapshot(), 'd', 'a', { direction: 'both' })
    ).toEqual(['d', 'c', 'b', 'a'])
    expect(shortestPath(graph.snapshot(), 'a', 'missing')).toBeNull()
  })

  it('resolves mixed raw endpoint representations through canonical keys', () => {
    const mixed = createGraphStore({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ id: 'edge', source: '1', target: '2', directed: true }]
    }).snapshot()

    expect(shortestPath(mixed, '1', 2)).toEqual([1, 2])
  })
})
