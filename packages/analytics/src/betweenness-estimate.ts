import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { createSeededRandom, isSeed } from './seeded-random.js'

export interface BetweennessEstimateOptions {
  /** Default `out`. Use `in` for reversed arcs or `both` to ignore direction. */
  readonly direction?: TraversalDirection
  /**
   * Nodes to search from. More give a better estimate and take longer. The
   * result is exact when this reaches the number of nodes. Defaults to 256.
   */
  readonly samples?: number
  /** Unsigned 32-bit seed that picks the start nodes. Defaults to 0. */
  readonly seed?: number
  /** Inspected adjacency entries. Defaults to 200,000,000. */
  readonly maxEdgeVisits?: number
}

export interface BetweennessScore {
  readonly nodeId: GraphId
  /** Same scale as `betweenness` from `analyzeUnweightedCentrality`. */
  readonly betweenness: number
}

export interface BetweennessEstimateResult {
  /** One row per node in snapshot order. Empty when no search was finished. */
  readonly scores: readonly BetweennessScore[]
  /** Finished searches behind the scores. */
  readonly samples: number
  /** True when every node was a start node. */
  readonly exact: boolean
  /** `edges` when the budget ended the run before all samples were done. */
  readonly status: 'complete' | 'edges'
  readonly edgeVisits: number
  readonly seed: number
  /** Version of the analyzed snapshot. Recompute when its topology changes. */
  readonly graphVersion: number
}

function invalid(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid betweenness ${field}.`
    }
  ])
}

/**
 * Estimates which nodes lie on many shortest routes, for graphs that are too
 * large for `analyzeUnweightedCentrality`. It searches from a random part of
 * the nodes instead of all (Brandes and Pich). High scores are reliable first,
 * so use it to find the top nodes and not to compare nodes with low scores.
 *
 * Every edge counts as one step. Loops and repeated edges are ignored.
 */
export function estimateBetweenness(
  graph: GraphSnapshot,
  options: BetweennessEstimateOptions = {}
): BetweennessEstimateResult {
  const {
    direction = 'out',
    samples = 256,
    seed = 0,
    maxEdgeVisits = 2e8
  } = options
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalid('direction')
  if (!Number.isSafeInteger(samples) || samples < 1) invalid('samples')
  if (!isSeed(seed)) invalid('seed')
  if (!Number.isSafeInteger(maxEdgeVisits) || maxEdgeVisits < 0)
    invalid('maxEdgeVisits')

  const size = graph.nodes.length
  const { offsets, targets } = readArcs(graph, direction)
  const random = createSeededRandom(seed)
  const starts = Int32Array.from({ length: size }, (_, index) => index)
  const planned = Math.min(samples, size)

  const queue = new Int32Array(size)
  const distance = new Int32Array(size).fill(-1)
  const paths = new Float64Array(size)
  const share = new Float64Array(size)
  const sums = new Float64Array(size)
  let edgeVisits = 0
  let finished = 0
  for (; finished < planned; finished += 1) {
    const pick = finished + Math.floor(random() * (size - finished))
    const start = starts[pick]
    starts[pick] = starts[finished]
    starts[finished] = start

    let length = 1
    let visits = 0
    queue[0] = start
    distance[start] = 0
    paths[start] = 1
    for (let cursor = 0; cursor < length; cursor += 1) {
      const node = queue[cursor]
      const next = distance[node] + 1
      const end = offsets[node + 1]
      visits += end - offsets[node]
      for (let i = offsets[node]; i < end; i += 1) {
        const target = targets[i]
        if (distance[target] === -1) {
          distance[target] = next
          queue[length++] = target
        }
        if (distance[target] === next) paths[target] += paths[node]
      }
    }
    // The way back inspects the same entries again.
    const fits = edgeVisits + 2 * visits <= maxEdgeVisits
    if (fits) {
      edgeVisits += 2 * visits
      for (let cursor = length - 1; cursor > 0; cursor -= 1) {
        const node = queue[cursor]
        const next = distance[node] + 1
        let sum = 0
        for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
          const target = targets[i]
          if (distance[target] === next)
            sum += (paths[node] / paths[target]) * (1 + share[target])
        }
        share[node] = sum
        sums[node] += sum
      }
    }
    for (let cursor = 0; cursor < length; cursor += 1) {
      const node = queue[cursor]
      distance[node] = -1
      paths[node] = 0
      share[node] = 0
    }
    if (!fits) break
  }

  const scale =
    size > 2 && finished > 0 ? size / finished / ((size - 1) * (size - 2)) : 0
  return Object.freeze({
    scores: Object.freeze(
      finished === 0
        ? []
        : graph.nodes.map(({ id }, index) =>
            Object.freeze({ nodeId: id, betweenness: sums[index] * scale })
          )
    ),
    samples: finished,
    exact: finished === size,
    status: finished === planned ? 'complete' : 'edges',
    edgeVisits,
    seed,
    graphVersion: graph.version
  })
}

/** The distinct neighbors of every node in compressed rows. */
function readArcs(
  graph: GraphSnapshot,
  direction: TraversalDirection
): { offsets: Int32Array; targets: Int32Array } {
  const size = graph.nodes.length
  const indices = new Map(graph.nodes.map(({ key }, index) => [key, index]))
  const neighbors: number[][] = Array.from({ length: size }, () => [])
  for (const edge of graph.edges) {
    const source = indices.get(edge.sourceKey)
    const target = indices.get(edge.targetKey)
    if (source === undefined || target === undefined || source === target)
      continue
    if (direction !== 'in' || !edge.directed) neighbors[source].push(target)
    if (direction !== 'out' || !edge.directed) neighbors[target].push(source)
  }
  const offsets = new Int32Array(size + 1)
  const targets: number[] = []
  const seen = new Int32Array(size).fill(-1)
  neighbors.forEach((list, node) => {
    for (const target of list) {
      if (seen[target] === node) continue
      seen[target] = node
      targets.push(target)
    }
    offsets[node + 1] = targets.length
  })
  return { offsets, targets: Int32Array.from(targets) }
}
