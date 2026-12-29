import {
  GraphError,
  type GraphId,
  type GraphNode,
  type GraphSnapshot
} from '@graphspotlight/core'
import { readNeighbors } from './neighbors.js'
import { collectBest, walkSharedNeighbors } from './shared-neighbors.js'
import { readTopology } from './topology.js'

export interface SuggestEdgesOptions<NodeData = unknown> {
  /** Suggest edges of this node only. Without it, all pairs compete. */
  readonly nodeId?: GraphId
  /** Fewest shared neighbors of a suggestion. Defaults to 2. */
  readonly minShared?: number
  /**
   * Says whether an edge between two nodes makes sense, for example only
   * between people. It can also leave out pairs that someone has rejected.
   */
  readonly canConnect?: (
    first: GraphNode<NodeData>,
    second: GraphNode<NodeData>
  ) => boolean
  /** Most suggestions in the result. Defaults to 20. */
  readonly maxSuggestions?: number
  /** Inspected neighbor entries. Defaults to 200,000,000. */
  readonly maxEdgeVisits?: number
}

export interface SuggestedEdge {
  /** With `nodeId`, that node comes first. Otherwise in snapshot order. */
  readonly nodeIds: readonly [GraphId, GraphId]
  /**
   * Orders the suggestions of one result. Each shared neighbor adds to it, and
   * one with few neighbors adds more (Adamic-Adar index). Not a probability.
   */
  readonly score: number
  /** The reason: all neighbors that both nodes have, in snapshot order. */
  readonly sharedNodeIds: readonly GraphId[]
  /** How many shared neighbors two such nodes would have by chance. */
  readonly expectedShared: number
}

export interface SuggestEdgesResult {
  /** Best first. Equal scores follow the order of the snapshot. */
  readonly suggestions: readonly SuggestedEdge[]
  /** `edges` when the budget ended the search. Better pairs may be missing. */
  readonly status: 'complete' | 'edges'
  readonly edgeVisits: number
  /** Version of the analyzed snapshot. Recompute when its topology changes. */
  readonly graphVersion: number
}

interface Pair {
  readonly first: number
  readonly second: number
  readonly score: number
  readonly expected: number
}

const byRank = (a: Pair, b: Pair) =>
  b.score - a.score || a.first - b.first || a.second - b.second

/**
 * Finds edges that may be missing: pairs of nodes without an edge that share
 * more neighbors than expected by chance. The result is a guess to check, and
 * the graph stays as it is.
 *
 * Direction, loops and repeated edges are ignored. An unknown `nodeId` has no
 * suggestions.
 */
export function suggestEdges<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  options: SuggestEdgesOptions<NodeData> = {}
): SuggestEdgesResult {
  const {
    nodeId,
    minShared = 2,
    canConnect,
    maxSuggestions = 20,
    maxEdgeVisits = 2e8
  } = options
  for (const [field, value, least] of [
    ['minShared', minShared, 1],
    ['maxSuggestions', maxSuggestions, 1],
    ['maxEdgeVisits', maxEdgeVisits, 0]
  ] as const)
    if (!Number.isSafeInteger(value) || value < least)
      throw new GraphError([
        {
          code: 'INVALID_GRAPH',
          itemType: 'graph',
          field,
          message: `Invalid suggestion ${field}.`
        }
      ])

  const { nodes } = graph
  const { size, positions } = readTopology(graph)
  const own = readNeighbors(graph, 'both')
  const neighborsOf = (node: number) =>
    own.targets.subarray(own.offsets[node], own.offsets[node + 1])
  const degree = (node: number) => own.offsets[node + 1] - own.offsets[node]
  // A shared neighbor has at least two neighbors, so its logarithm is not 0.
  const weights = Float64Array.from({ length: size }, (_, node) =>
    degree(node) > 1 ? 1 / Math.log(degree(node)) : 0
  )

  const found = collectBest(maxSuggestions, byRank)
  let linked = -1
  const isLinked = new Uint8Array(size)
  const { status, edgeVisits } = walkSharedNeighbors(
    {
      size,
      own,
      owners: own,
      only:
        nodeId === undefined
          ? undefined
          : (positions.get(String(nodeId)) ?? -1),
      maxEdgeVisits,
      weights
    },
    (first, second, shared, score) => {
      if (shared < minShared) return
      if (linked !== first) {
        if (linked !== -1)
          for (const neighbor of neighborsOf(linked)) isLinked[neighbor] = 0
        for (const neighbor of neighborsOf(first)) isLinked[neighbor] = 1
        linked = first
      }
      if (isLinked[second] === 1) return
      // Both pick their neighbors at random among all other nodes.
      const expected = (degree(first) * degree(second)) / (size - 2)
      const pair = { first, second, score, expected }
      if (shared <= expected || !found.fits(pair)) return
      if (canConnect && !canConnect(nodes[first], nodes[second])) return
      found.add(pair)
    }
  )

  return Object.freeze({
    suggestions: Object.freeze(
      found.best().map(({ first, second, score, expected }) => {
        const others = new Set(neighborsOf(second))
        return Object.freeze({
          nodeIds: Object.freeze([nodes[first].id, nodes[second].id] as const),
          score,
          sharedNodeIds: Object.freeze(
            [...neighborsOf(first)]
              .filter((node) => others.has(node))
              .sort((a, b) => a - b)
              .map((node) => nodes[node].id)
          ),
          expectedShared: expected
        })
      })
    ),
    status,
    edgeVisits,
    graphVersion: graph.version
  })
}
