import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { readNeighbors } from './neighbors.js'
import { collectBest, walkSharedNeighbors } from './shared-neighbors.js'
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

  const found = collectBest(maxPairs, byRank)
  const { status, edgeVisits } = walkSharedNeighbors(
    {
      size,
      own,
      owners,
      only:
        nodeId === undefined
          ? undefined
          : (positions.get(String(nodeId)) ?? -1),
      maxEdgeVisits
    },
    (first, second, shared) => {
      const similarity = shared / (degree(first) + degree(second) - shared)
      const pair = { first, second, similarity, shared }
      if (similarity >= minSimilarity && found.fits(pair)) found.add(pair)
    }
  )

  return Object.freeze({
    pairs: Object.freeze(
      found.best().map(({ first, second, similarity, shared }) =>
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
