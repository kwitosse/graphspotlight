import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { readNeighbors } from './neighbors.js'
import { readTopology } from './topology.js'

export interface SimilarNodesOptions {
  /** Compare only this node with the others. Without it, all pairs compete. */
  readonly nodeId?: GraphId
  /**
   * Which neighbors to compare. `out` uses the targets of a node, `in` its
   * sources. Defaults to `both`, which ignores direction.
   */
  readonly direction?: TraversalDirection
  /** Leaves out pairs below this similarity, from 0 to 1. Defaults to 0. */
  readonly minSimilarity?: number
  /** Most pairs in the result. Defaults to 100. */
  readonly maxPairs?: number
  /** Inspected neighbor entries. Defaults to 200,000,000. */
  readonly maxEdgeVisits?: number
}

export interface SimilarNodes {
  /** With `nodeId`, that node comes first. Otherwise in snapshot order. */
  readonly nodeIds: readonly [GraphId, GraphId]
  /** Shared neighbors divided by all neighbors of the two nodes. */
  readonly similarity: number
  /** Number of neighbors that both nodes have. */
  readonly shared: number
}

export interface SimilarNodesResult {
  /**
   * Most similar first. Equal pairs with more shared neighbors come first, then
   * those earlier in the snapshot. Pairs without a shared neighbor are left out.
   */
  readonly pairs: readonly SimilarNodes[]
  /** `edges` when the budget ended the search. Better pairs may be missing. */
  readonly status: 'complete' | 'edges'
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
      message: `Invalid similarity ${field}.`
    }
  ])
}

interface Pair {
  readonly first: number
  readonly second: number
  readonly similarity: number
  readonly shared: number
}

const byRank = (a: Pair, b: Pair) =>
  b.similarity - a.similarity ||
  b.shared - a.shared ||
  a.first - b.first ||
  a.second - b.second

/**
 * Finds nodes with the same neighbors (Jaccard similarity), for example
 * products with the same buyers. 1 means that all neighbors are the same.
 *
 * Loops and repeated edges are ignored. An edge between the two nodes makes
 * each a neighbor of the other, which lowers their similarity. An unknown
 * `nodeId` has no pairs.
 */
export function findSimilarNodes(
  graph: GraphSnapshot,
  options: SimilarNodesOptions = {}
): SimilarNodesResult {
  const {
    nodeId,
    direction = 'both',
    minSimilarity = 0,
    maxPairs = 100,
    maxEdgeVisits = 2e8
  } = options
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalid('direction')
  if (!(minSimilarity >= 0 && minSimilarity <= 1)) invalid('minSimilarity')
  if (!Number.isSafeInteger(maxPairs) || maxPairs < 1) invalid('maxPairs')
  if (!Number.isSafeInteger(maxEdgeVisits) || maxEdgeVisits < 0)
    invalid('maxEdgeVisits')

  const { size, positions } = readTopology(graph)
  const own = readNeighbors(graph, direction)
  // The nodes that have a given node as a neighbor.
  const owners =
    direction === 'both'
      ? own
      : readNeighbors(graph, direction === 'out' ? 'in' : 'out')
  const degree = (node: number) => own.offsets[node + 1] - own.offsets[node]

  const only = nodeId === undefined ? undefined : positions.get(String(nodeId))
  const from = nodeId === undefined ? 0 : (only ?? size)
  const to = only === undefined ? size : only + 1
  const shared = new Int32Array(size)
  const met = new Int32Array(size)
  let pairs: Pair[] = []
  // The last pair that is still in the result once it is full.
  let last: Pair | undefined
  const keepBest = () => {
    pairs.sort(byRank)
    pairs = pairs.slice(0, maxPairs)
    if (pairs.length === maxPairs) last = pairs[maxPairs - 1]
  }
  let edgeVisits = 0
  let status: SimilarNodesResult['status'] = 'complete'
  for (let first = from; first < to; first += 1) {
    let visits = 0
    for (let i = own.offsets[first]; i < own.offsets[first + 1]; i += 1) {
      const neighbor = own.targets[i]
      visits += owners.offsets[neighbor + 1] - owners.offsets[neighbor]
    }
    if (edgeVisits + visits > maxEdgeVisits) {
      status = 'edges'
      break
    }
    edgeVisits += visits
    let count = 0
    for (let i = own.offsets[first]; i < own.offsets[first + 1]; i += 1) {
      const neighbor = own.targets[i]
      const end = owners.offsets[neighbor + 1]
      for (let j = owners.offsets[neighbor]; j < end; j += 1) {
        const second = owners.targets[j]
        if (only === undefined ? second <= first : second === first) continue
        if (shared[second] === 0) met[count++] = second
        shared[second] += 1
      }
    }
    for (let i = 0; i < count; i += 1) {
      const second = met[i]
      const common = shared[second]
      shared[second] = 0
      const similarity = common / (degree(first) + degree(second) - common)
      if (similarity < minSimilarity) continue
      const pair = { first, second, similarity, shared: common }
      if (last !== undefined && byRank(pair, last) > 0) continue
      pairs.push(pair)
      if (pairs.length >= 2 * maxPairs + 1000) keepBest()
    }
  }
  keepBest()

  return Object.freeze({
    pairs: Object.freeze(
      pairs.map(({ first, second, similarity, shared }) =>
        Object.freeze({
          nodeIds: Object.freeze([
            graph.nodes[first].id,
            graph.nodes[second].id
          ] as const),
          similarity,
          shared
        })
      )
    ),
    status,
    edgeVisits,
    graphVersion: graph.version
  })
}
