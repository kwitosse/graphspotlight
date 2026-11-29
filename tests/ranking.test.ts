import { describe, expect, it } from 'vitest'
import { createGraphStore, GraphError } from '@graphspotlight/core'
import { detectCommunities, pageRank } from '@graphspotlight/analytics'

const pair = () =>
  createGraphStore({
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ id: 'ab', source: 'a', target: 'b' }]
  }).snapshot()

describe('weighted PageRank', () => {
  it('matches the analytical dangling-node pair and normalizes scores', () => {
    const graph = pair(),
      before = JSON.stringify(graph)
    const result = pageRank(graph, { tolerance: 1e-12 })
    expect(result.converged).toBe(true)
    expect(result.residual!).toBeLessThanOrEqual(1e-12)
    expect(result.scores[0].score).toBeCloseTo(1 / 2.85, 10)
    expect(result.scores[1].score).toBeCloseTo(1.85 / 2.85, 10)
    expect(
      result.scores.reduce((sum, node) => sum + node.score, 0)
    ).toBeCloseTo(1, 14)
    expect(JSON.stringify(graph)).toBe(before)
    expect(Object.isFrozen(result.scores[0])).toBe(true)
    expect(Object.isFrozen(result.scores)).toBe(true)
  })
  it('defines orientation and reciprocal undirected transitions', () => {
    expect(
      pageRank(pair(), { direction: 'in' }).scores[0].score
    ).toBeGreaterThan(0.5)
    expect(
      pageRank(pair(), { direction: 'both' }).scores.map((item) => item.score)
    ).toEqual([0.5, 0.5])
    const graph = createGraphStore({
      nodes: [{ id: 1 }, { id: 'b' }],
      edges: [{ source: 1, target: 'b', directed: false }]
    }).snapshot()
    expect(pageRank(graph).scores).toEqual([
      { nodeId: 1, score: 0.5 },
      { nodeId: 'b', score: 0.5 }
    ])
  })
  it('adds parallel weight contributions and ignores zero-weight transitions', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c'].map((id) => ({ id })),
      edges: [
        { source: 'a', target: 'b', data: 4 },
        { source: 'a', target: 'b', data: 5 },
        { source: 'a', target: 'c', data: 1 },
        { source: 'b', target: 'a', data: 1 },
        { source: 'c', target: 'a', data: 1 },
        { source: 'c', target: 'b', data: 0 }
      ]
    }).snapshot()
    const result = pageRank(graph, {
      weight: (edge) => edge.data!,
      maxIterations: 200
    })
    expect(result.scores[1].score).toBeGreaterThan(result.scores[2].score * 2)
    expect(result.converged).toBe(true)
  })
  it('handles extreme finite weights, self-loops, isolates and empty graphs', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c'].map((id) => ({ id })),
      edges: [
        { source: 'a', target: 'a', data: Number.MAX_VALUE },
        { source: 'a', target: 'b', data: Number.MAX_VALUE }
      ]
    }).snapshot()
    const result = pageRank(graph, { weight: (edge) => edge.data! })
    expect(
      result.scores.every(
        (node) => Number.isFinite(node.score) && node.score > 0
      )
    ).toBe(true)
    expect(
      result.scores.reduce((sum, node) => sum + node.score, 0)
    ).toBeCloseTo(1, 14)
    expect(pageRank(createGraphStore().snapshot())).toMatchObject({
      scores: [],
      converged: true,
      iterations: 0,
      residual: 0
    })
    expect(
      pageRank(graph, { weight: () => 0 }).scores.map((node) => node.score)
    ).toEqual([1 / 3, 1 / 3, 1 / 3])
    expect(
      pageRank(graph, { damping: 0 }).scores.map((node) => node.score)
    ).toEqual([1 / 3, 1 / 3, 1 / 3])
  })
  it('reports iteration limits and atomic work exhaustion instead of false convergence', () => {
    expect(pageRank(pair(), { maxIterations: 0 })).toMatchObject({
      status: 'iterations',
      iterations: 0,
      residual: null,
      converged: false
    })
    expect(pageRank(pair(), { maxEdgeVisits: 0 })).toMatchObject({
      status: 'edges',
      iterations: 0,
      edgeVisits: 0,
      residual: null
    })
    expect(pageRank(pair(), { maxEdgeVisits: 1 })).toMatchObject({
      status: 'edges',
      iterations: 1,
      edgeVisits: 1,
      converged: false
    })
    expect(pageRank(pair(), { maxIterations: 1 })).toMatchObject({
      status: 'iterations',
      iterations: 1,
      converged: false
    })
  })
  it.each([
    { damping: 1 },
    { damping: -0.1 },
    { damping: NaN },
    { tolerance: 0 },
    { tolerance: Infinity },
    { maxIterations: -1 },
    { maxEdgeVisits: 0.5 },
    { direction: 'invalid' as 'out' },
    { weight: () => -1 },
    { weight: () => Infinity }
  ])('rejects invalid options %s', (options) => {
    expect(() => pageRank(pair(), options)).toThrow(GraphError)
  })
})

describe('seeded weighted label propagation', () => {
  it('separates strongly connected groups across a weak weighted bridge', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })),
      edges: [
        { source: 'a', target: 'b', data: 5 },
        { source: 'b', target: 'c', data: 5 },
        { source: 'c', target: 'a', data: 5 },
        { source: 'd', target: 'e', data: 5 },
        { source: 'e', target: 'f', data: 5 },
        { source: 'f', target: 'd', data: 5 },
        { source: 'c', target: 'd', data: 0.01 }
      ]
    }).snapshot()
    expect(
      detectCommunities(graph, {
        projection: 'undirected',
        seed: 42,
        weight: (edge) => edge.data!
      }).communities.map((group) => group.nodeIds)
    ).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e', 'f']
    ])
  })
  it('discovers dense disconnected groups, preserves isolates and is repeatable', () => {
    const graph = createGraphStore({
      nodes: ['a', 'b', 'c', 'd', 'e', 'f', 'isolated'].map((id) => ({ id })),
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
        { source: 'c', target: 'a' },
        { source: 'd', target: 'e' },
        { source: 'e', target: 'f' },
        { source: 'f', target: 'd' }
      ]
    }).snapshot()
    const before = JSON.stringify(graph)
    const options = { projection: 'undirected' as const, seed: 42 }
    const result = detectCommunities(graph, options)
    expect(result.communities).toEqual([
      { id: 'a', nodeIds: ['a', 'b', 'c'] },
      { id: 'd', nodeIds: ['d', 'e', 'f'] },
      { id: 'isolated', nodeIds: ['isolated'] }
    ])
    expect(result.converged).toBe(true)
    expect(detectCommunities(graph, options)).toEqual(result)
    expect(JSON.stringify(graph)).toBe(before)
    expect(Object.isFrozen(result.communities[0].nodeIds)).toBe(true)
    expect(Object.isFrozen(result.communities[0])).toBe(true)
  })
  it('ignores loops/zero links, adds parallel votes and rescales extreme weights', () => {
    const graph = createGraphStore({
      nodes: [{ id: 1 }, { id: 'b' }, { id: 'c' }],
      edges: [
        { source: 1, target: 1, data: Number.MAX_VALUE },
        { source: 1, target: 'b', data: Number.MAX_VALUE },
        { source: 1, target: 'b', data: Number.MAX_VALUE },
        { source: 'b', target: 'c', data: 0 }
      ]
    }).snapshot()
    expect(
      detectCommunities(graph, {
        projection: 'undirected',
        weight: (edge) => edge.data!
      }).communities
    ).toEqual([
      { id: 1, nodeIds: [1, 'b'] },
      { id: 'c', nodeIds: ['c'] }
    ])
  })
  it('uses an explicit weak projection and returns completed sweeps on work limits', () => {
    expect(
      detectCommunities(pair(), { projection: 'undirected', maxIterations: 0 })
    ).toMatchObject({ status: 'iterations', iterations: 0, converged: false })
    expect(
      detectCommunities(pair(), { projection: 'undirected', maxEdgeVisits: 1 })
    ).toMatchObject({ status: 'edges', iterations: 0, edgeVisits: 0 })
    expect(
      detectCommunities(pair(), { projection: 'undirected', maxEdgeVisits: 2 })
    ).toMatchObject({
      status: 'edges',
      iterations: 1,
      edgeVisits: 2,
      communities: [{ id: 'a', nodeIds: ['a', 'b'] }]
    })
    expect(
      detectCommunities(createGraphStore().snapshot(), {
        projection: 'undirected'
      })
    ).toMatchObject({ communities: [], status: 'converged' })
  })
  it.each([
    { projection: 'directed' as 'undirected' },
    { projection: 'undirected' as const, seed: -1 },
    { projection: 'undirected' as const, seed: 0x100000000 },
    { projection: 'undirected' as const, seed: 0.2 },
    { projection: 'undirected' as const, maxIterations: NaN },
    { projection: 'undirected' as const, weight: () => NaN }
  ])('rejects invalid options %s', (options) => {
    expect(() => detectCommunities(pair(), options)).toThrow(GraphError)
  })
})
