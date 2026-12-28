import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import { readNeighbors } from './neighbors.js'

export interface ClusteringOptions {
  /** Treat every connection as undirected, regardless of its source direction. */
  readonly projection: 'undirected'
  /** Inspected neighbor entries. Defaults to 200,000,000. */
  readonly maxEdgeVisits?: number
}

export interface ClusteringNode {
  readonly nodeId: GraphId
  /** Distinct neighbors, without the node itself. */
  readonly neighbors: number
  /** Pairs of neighbors that are connected to each other. */
  readonly triangles: number
  /**
   * Share of all pairs of neighbors that are connected to each other, from 0
   * to 1. A node with fewer than two neighbors has 0.
   */
  readonly coefficient: number
}

export interface ClusteringResult {
  /** One row per node in snapshot order. Empty when the budget is too small. */
  readonly nodes: readonly ClusteringNode[]
  /** Mean coefficient of all nodes, or null without rows. */
  readonly average: number | null
  /**
   * Share of all connected triples in the graph that close to a triangle, or
   * null without rows. Unlike `average`, nodes with many neighbors count more.
   */
  readonly transitivity: number | null
  /** `edges` when the graph needs more than `maxEdgeVisits`. */
  readonly status: 'complete' | 'edges'
  /** Entries that were inspected, or are needed when the status is `edges`. */
  readonly edgeVisits: number
  /** Version of the analyzed snapshot. Recompute when its topology changes. */
  readonly graphVersion: number
}

function invalid(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid clustering ${field}.`
    }
  ])
}

/**
 * Tells how closely the neighbors of each node are connected (local clustering
 * coefficient). 1 means that all of them know each other, 0 that none do.
 *
 * Direction, loops and repeated edges are ignored. The result is exact. The
 * work is known before it starts, so a graph above the budget costs no time.
 */
export function analyzeClustering(
  graph: GraphSnapshot,
  options: ClusteringOptions
): ClusteringResult {
  if (options?.projection !== 'undirected') invalid('projection')
  const { maxEdgeVisits = 2e8 } = options
  if (!Number.isSafeInteger(maxEdgeVisits) || maxEdgeVisits < 0)
    invalid('maxEdgeVisits')

  const size = graph.nodes.length
  const { offsets, targets } = readNeighbors(graph, 'both')
  const degree = (node: number) => offsets[node + 1] - offsets[node]

  // Each triangle is found once, from its corner with the fewest neighbors.
  // Hubs then have short rows, so a star costs no more than a chain.
  const starts = new Int32Array(size + 1)
  const later = new Int32Array(offsets[size] / 2)
  let end = 0
  for (let node = 0; node < size; node += 1) {
    const own = degree(node)
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
      const target = targets[i]
      const other = degree(target)
      if (other > own || (other === own && target > node)) later[end++] = target
    }
    starts[node + 1] = end
  }
  let edgeVisits = 0
  for (const target of later)
    edgeVisits += 1 + starts[target + 1] - starts[target]
  const graphVersion = graph.version
  if (edgeVisits > maxEdgeVisits)
    return Object.freeze({
      nodes: Object.freeze([]),
      average: null,
      transitivity: null,
      status: 'edges',
      edgeVisits,
      graphVersion
    })

  const triangles = new Float64Array(size)
  const mark = new Int32Array(size).fill(-1)
  for (let node = 0; node < size; node += 1) {
    for (let i = starts[node]; i < starts[node + 1]; i += 1)
      mark[later[i]] = node
    for (let i = starts[node]; i < starts[node + 1]; i += 1) {
      const second = later[i]
      for (let j = starts[second]; j < starts[second + 1]; j += 1) {
        const third = later[j]
        if (mark[third] !== node) continue
        triangles[node] += 1
        triangles[second] += 1
        triangles[third] += 1
      }
    }
  }

  let sum = 0
  let closed = 0
  let triples = 0
  const nodes = graph.nodes.map(({ id }, node) => {
    const neighbors = degree(node)
    const pairs = (neighbors * (neighbors - 1)) / 2
    const coefficient = pairs === 0 ? 0 : triangles[node] / pairs
    sum += coefficient
    closed += triangles[node]
    triples += pairs
    return Object.freeze({
      nodeId: id,
      neighbors,
      triangles: triangles[node],
      coefficient
    })
  })
  return Object.freeze({
    nodes: Object.freeze(nodes),
    average: size === 0 ? 0 : sum / size,
    transitivity: triples === 0 ? 0 : closed / triples,
    status: 'complete',
    edgeVisits,
    graphVersion
  })
}
