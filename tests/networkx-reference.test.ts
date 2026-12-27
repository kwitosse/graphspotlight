/**
 * Compares the analysis functions with NetworkX on the same graphs.
 * `tests/fixtures/networkx/generate.py` writes the expected values.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  analyzeKCore,
  analyzeUndirectedConnectivity,
  analyzeUnweightedCentrality,
  createWeaklyConnectedComponents,
  estimateBetweenness,
  maximumFlow,
  minimumSpanningForest,
  optimizeModularity,
  pageRank,
  shortestPath,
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
