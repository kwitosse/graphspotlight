/**
 * Compares the analysis functions with NetworkX on the same graphs.
 * `tests/fixtures/networkx/generate.py` writes the expected values.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  analyzeBipartite,
  analyzeClustering,
  analyzeKCore,
  analyzeUndirectedConnectivity,
  analyzeUnweightedCentrality,
  createWeaklyConnectedComponents,
  eigenvectorCentrality,
  estimateBetweenness,
  estimateEdgeBetweenness,
  findSimilarNodes,
  maximumFlow,
  minimumSpanningForest,
  optimizeModularity,
  pageRank,
  shortestPath,
  suggestEdges,
  weightedShortestPath
} from '@graphspotlight/analytics'
import { createGraphStore, type GraphEdge } from '@graphspotlight/core'

interface Reference {
  readonly name: string
  readonly directed: boolean
  readonly nodes: number
  readonly edges: readonly (readonly [number, number, number])[]
  readonly components: readonly (readonly number[])[]
  readonly stepsFromZero: readonly (number | null)[]
  readonly costFromZero: readonly (number | null)[]
  readonly maximumFlow: number
  readonly pageRank: readonly number[]
  readonly weightedPageRank: readonly number[]
  readonly betweenness: readonly number[]
  readonly harmonicReachability: readonly number[]
  readonly edgeBetweenness: readonly number[]
  readonly edgeBetweennessBothWays: readonly number[]
  readonly eigenvector: readonly number[] | null
  readonly eigenvectorBothWays: readonly number[]
  readonly similarPairs: readonly (readonly [number, number, number])[]
  readonly missingEdges: readonly (readonly [number, number, number])[]
  readonly clustering: readonly number[]
  readonly triangles: readonly number[]
  readonly averageClustering: number
  readonly transitivity: number
  readonly bipartite: boolean
  readonly coreNumber: readonly number[]
  readonly articulationNodes: readonly number[] | null
  readonly bridges: number | null
  readonly spanningForestWeight: number | null
  readonly modularity: number | null
}

const { graphs } = JSON.parse(
  readFileSync(
    new URL('./fixtures/networkx/reference.json', import.meta.url),
    'utf8'
  )
) as { graphs: readonly Reference[] }

const weight = (edge: GraphEdge<number>) => edge.data!

/** The largest distance between two lists of scores. */
function distance(own: readonly number[], other: readonly number[]): number {
  expect(own).toHaveLength(other.length)
  return Math.max(...own.map((value, index) => Math.abs(value - other[index]!)))
}

describe.each(graphs)('NetworkX agrees on the $name graph', (reference) => {
  const { directed, nodes } = reference
  const graph = createGraphStore<unknown, number>({
    nodes: Array.from({ length: nodes }, (_, id) => ({ id })),
    edges: reference.edges.map(([source, target, data], index) => ({
      id: `e${String(index)}`,
      source,
      target,
      data,
      directed
    }))
  }).snapshot()
  const ids = graph.nodes.map(({ id }) => id)

  it('components and paths', () => {
    expect(
      createWeaklyConnectedComponents(graph).map((ids) =>
        ids.map(Number).sort((a, b) => a - b)
      )
    ).toEqual(reference.components)
    expect(
      ids.map((id) => {
        const path = shortestPath(graph, 0, id)
        return path === null ? null : path.length - 1
      })
    ).toEqual(reference.stepsFromZero)
    expect(
      ids.map(
        (id) =>
          weightedShortestPath(graph, 0, id, { weight })?.totalWeight ?? null
      )
    ).toEqual(reference.costFromZero)
  })

  it('PageRank with and without weights', () => {
    const options = { tolerance: 1e-13, maxIterations: 1_000 }
    for (const [expected, extra] of [
      [reference.pageRank, {}],
      [reference.weightedPageRank, { weight }]
    ] as const) {
      const result = pageRank(graph, { ...options, ...extra })
      expect(result.status).toBe('converged')
      const scores = result.scores.map(({ score }) => score)
      expect(distance(scores, expected)).toBeLessThan(1e-10)
    }
  })

  it('PageRank with the default tolerance', () => {
    const scores = pageRank(graph).scores.map(({ score }) => score)
    expect(distance(scores, reference.pageRank)).toBeLessThan(1e-7)
  })

  it('centrality', () => {
    const result = analyzeUnweightedCentrality(graph)
    if (result.status !== 'complete') throw new Error(result.reason)
    const exact = result.scores
    expect(
      distance(
        exact.map(({ betweenness }) => betweenness),
        reference.betweenness
      )
    ).toBeLessThan(1e-10)
    expect(
      distance(
        exact.map(({ harmonicReachability }) => harmonicReachability),
        reference.harmonicReachability
      )
    ).toBeLessThan(1e-10)
    // With every node as a start the estimate is exact.
    const all = estimateBetweenness(graph, { samples: nodes })
    expect(all.exact).toBe(true)
    expect(
      distance(
        all.scores.map(({ betweenness }) => betweenness),
        reference.betweenness
      )
    ).toBeLessThan(1e-10)
  })

  it('edges that link groups', () => {
    for (const [direction, expected] of [
      ['out', reference.edgeBetweenness],
      ['both', reference.edgeBetweennessBothWays]
    ] as const) {
      const result = estimateEdgeBetweenness(graph, {
        direction,
        samples: nodes
      })
      expect(result.exact).toBe(true)
      // Opposite edges share the value of their connection when direction is
      // ignored. NetworkX has one edge there.
      const copies = (index: number) =>
        direction === 'out' || !directed
          ? 1
          : reference.edges.filter(([source, target]) => {
              const [from, to] = reference.edges[index]!
              return (
                (source === from && target === to) ||
                (source === to && target === from)
              )
            }).length
      expect(
        distance(
          result.scores.map(
            ({ betweenness }, index) => betweenness * copies(index)
          ),
          expected
        )
      ).toBeLessThan(1e-10)
    }
  })

  it('eigenvector centrality', () => {
    for (const [direction, expected] of [
      ['out', reference.eigenvector],
      ['both', reference.eigenvectorBothWays]
    ] as const) {
      if (expected === null) continue
      const result = eigenvectorCentrality(graph, {
        direction,
        tolerance: 1e-13,
        maxIterations: 10_000
      })
      expect(result.status).toBe('converged')
      const scores = result.scores.map(({ score }) => score)
      expect(distance(scores, expected)).toBeLessThan(1e-9)
    }
  })

  it('similar neighbors, clustering and two sides', () => {
    const { pairs } = findSimilarNodes(graph, { maxPairs: nodes ** 2 })
    const own = pairs
      .map(({ nodeIds: [a, b], similarity }) => [
        Number(a),
        Number(b),
        Number(similarity.toFixed(12))
      ])
      .filter(([a]) => a! < 10)
      .sort((x, y) => x[0]! - y[0]! || x[1]! - y[1]!)
    expect(own).toEqual(reference.similarPairs)

    const suggested = suggestEdges(graph, { maxSuggestions: 10_000 })
      .suggestions.map(({ nodeIds, score }) => [
        ...nodeIds.map(Number).sort((a, b) => a - b),
        Math.round(score * 1e8) / 1e8
      ])
      .sort((x, y) => x[0]! - y[0]! || x[1]! - y[1]!)
    expect(suggested).toEqual(
      reference.missingEdges.map(([a, b, score]) => [
        a,
        b,
        Math.round(score * 1e8) / 1e8
      ])
    )

    const clustering = analyzeClustering(graph, { projection: 'undirected' })
    expect(clustering.nodes.map(({ triangles }) => triangles)).toEqual(
      reference.triangles
    )
    expect(
      distance(
        clustering.nodes.map(({ coefficient }) => coefficient),
        reference.clustering
      )
    ).toBeLessThan(1e-10)
    expect(clustering.average).toBeCloseTo(reference.averageClustering, 10)
    expect(clustering.transitivity).toBeCloseTo(reference.transitivity, 10)

    expect(
      analyzeBipartite(graph, { projection: 'undirected' }).bipartite
    ).toBe(reference.bipartite)
  })

  it('flow, cores and connectivity', () => {
    expect(
      maximumFlow(graph, 0, nodes - 1, { capacity: weight })?.value
    ).toBeCloseTo(reference.maximumFlow, 10)
    if (reference.bridges === null) return
    expect(
      analyzeKCore(graph, { projection: 'undirected' }).nodes.map(
        ({ core }) => core
      )
    ).toEqual(reference.coreNumber)
    const connectivity = analyzeUndirectedConnectivity(graph, {
      projection: 'undirected'
    })
    expect(connectivity.bridgeEdgeIds).toHaveLength(reference.bridges)
    expect(connectivity.articulationNodeIds).toEqual(
      reference.articulationNodes
    )
    expect(
      minimumSpanningForest(graph, { projection: 'undirected', weight })
        .totalWeight
    ).toBe(reference.spanningForestWeight)
  })

  it('groups that are at least as clear as the best of 20 runs', () => {
    if (reference.modularity === null) return
    expect(
      optimizeModularity(graph, { projection: 'undirected' }).modularity
    ).toBeGreaterThan(reference.modularity - 0.005)
  })
})

it('suggestEdges finds removed friendships of the karate club again', () => {
  const club = graphs.find(({ name }) => name === 'karate club')!
  const nodes = Array.from({ length: club.nodes }, (_, id) => ({ id }))
  let state = 7
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647
  const removals = 8
  const rounds = 200
  let found = 0
  for (let round = 0; round < rounds; round += 1) {
    const mixed = club.edges
      .map(([source, target]) => ({
        id: `${source}-${target}`,
        source,
        target,
        order: next()
      }))
      .sort((a, b) => a.order - b.order)
    const removed = new Set(mixed.slice(0, removals).map(({ id }) => id))
    const edges = mixed
      .slice(removals)
      .map(({ id, source, target }) => ({ id, source, target }))
    // As many guesses as there are gaps.
    const { suggestions } = suggestEdges(
      createGraphStore({ nodes, edges }).snapshot(),
      { maxSuggestions: removals }
    )
    found += suggestions.filter(
      ({ nodeIds: [a, b] }) =>
        removed.has(`${a}-${b}`) || removed.has(`${b}-${a}`)
    ).length
  }
  // The chance that a random pair without an edge is a gap.
  const pairs = (club.nodes * (club.nodes - 1)) / 2
  const chance = removals / (pairs - club.edges.length + removals)
  expect(chance).toBeLessThan(0.02)
  expect(found / (rounds * removals)).toBeGreaterThan(0.15)
})
