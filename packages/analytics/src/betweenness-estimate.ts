import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { readNeighbors } from './neighbors.js'
import { prepareTopology, readTopology } from './topology.js'
import { createSeededRandom, isSeed } from './seeded-random.js'
import { runAtOnce, type Work } from './slices.js'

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

export interface EdgeBetweennessScore {
  readonly edgeId: GraphId
  /**
   * Share of all ordered pairs of nodes whose shortest route uses this edge.
   * Pairs with several shortest routes count in parts, and edges with the same
   * ends share their value. A loop has 0.
   */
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

export interface EdgeBetweennessEstimateResult extends Omit<
  BetweennessEstimateResult,
  'scores'
> {
  /** One row per edge in snapshot order. Empty when no search was finished. */
  readonly scores: readonly EdgeBetweennessScore[]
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
  return runAtOnce(estimateBetweennessInTurns(graph, options))
}

export function* estimateBetweennessInTurns(
  graph: GraphSnapshot,
  options: BetweennessEstimateOptions
): Work<BetweennessEstimateResult> {
  const size = graph.nodes.length
  const { nodeSums, details } = yield* searchRoutes(graph, options, false)
  const { samples } = details
  const scale =
    size > 2 && samples > 0 ? size / samples / ((size - 1) * (size - 2)) : 0
  return Object.freeze({
    scores: Object.freeze(
      samples === 0
        ? []
        : graph.nodes.map(({ id }, index) =>
            Object.freeze({ nodeId: id, betweenness: nodeSums[index] * scale })
          )
    ),
    ...details
  })
}

/**
 * Finds edges that many shortest routes use. They often link groups that have
 * few other links between them. Same method, options and limits as
 * {@link estimateBetweenness}: the top of the list is reliable first, and the
 * result is exact when `samples` reaches the number of nodes.
 */
export function estimateEdgeBetweenness(
  graph: GraphSnapshot,
  options: BetweennessEstimateOptions = {}
): EdgeBetweennessEstimateResult {
  return runAtOnce(estimateEdgeBetweennessInTurns(graph, options))
}

export function* estimateEdgeBetweennessInTurns(
  graph: GraphSnapshot,
  options: BetweennessEstimateOptions
): Work<EdgeBetweennessEstimateResult> {
  const { arcSums, neighbors, details } = yield* searchRoutes(
    graph,
    options,
    true
  )
  const { samples } = details
  const { size, arcs } = readTopology(graph)
  const all = arcs(options.direction ?? 'out')
  const sums = new Float64Array(graph.edges.length)
  // Where the neighbor stands in the row of the node, and how many edges lead
  // to it.
  const slot = new Int32Array(size)
  const copies = new Int32Array(size)
  for (let node = 0; node < size; node += 1) {
    const end = neighbors.offsets[node + 1]
    for (let i = neighbors.offsets[node]; i < end; i += 1) {
      slot[neighbors.targets[i]] = i
      copies[neighbors.targets[i]] = 0
    }
    for (let i = all.offsets[node]; i < all.offsets[node + 1]; i += 1)
      copies[all.targets[i]] += 1
    for (let i = all.offsets[node]; i < all.offsets[node + 1]; i += 1) {
      const target = all.targets[i]
      if (target !== node)
        sums[all.edges[i]] += arcSums[slot[target]] / copies[target]
    }
  }
  const scale = size > 1 && samples > 0 ? 1 / samples / (size - 1) : 0
  return Object.freeze({
    scores: Object.freeze(
      samples === 0
        ? []
        : graph.edges.map(({ id }, index) =>
            Object.freeze({ edgeId: id, betweenness: sums[index] * scale })
          )
    ),
    ...details
  })
}

/** Adds up the shares of the shortest routes from the sampled nodes. */
function* searchRoutes(
  graph: GraphSnapshot,
  options: BetweennessEstimateOptions,
  withArcs: boolean
): Work<{
  nodeSums: Float64Array
  /** One sum per entry of `neighbors`. Empty unless asked for. */
  arcSums: Float64Array
  neighbors: ReturnType<typeof readNeighbors>
  details: Omit<BetweennessEstimateResult, 'scores'>
}> {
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
  yield* prepareTopology(graph)
  const neighbors = readNeighbors(graph, direction)
  const { offsets, targets } = neighbors
  const random = createSeededRandom(seed)
  const starts = Int32Array.from({ length: size }, (_, index) => index)
  const planned = Math.min(samples, size)

  const queue = new Int32Array(size)
  const distance = new Int32Array(size).fill(-1)
  const paths = new Float64Array(size)
  const share = new Float64Array(size)
  const sums = new Float64Array(size)
  const arcSums = new Float64Array(withArcs ? targets.length : 0)
  let edgeVisits = 0
  let finished = 0
  /** Not in the generator itself, because engines run those much slower. */
  const search = (): boolean => {
    const pick = finished + Math.floor(random() * (size - finished))
    const start = starts[pick]
    starts[pick] = starts[finished]
    starts[finished] = start

    let length = 1
    let visits = 0
    queue[0] = start
    distance[start] = 0
    paths[start] = 1
    let countable = true
    for (let cursor = 0; cursor < length; cursor += 1) {
      const node = queue[cursor]
      const next = distance[node] + 1
      const end = offsets[node + 1]
      if (paths[node] === Infinity) countable = false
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
    // The way back inspects the same entries again, and once more for edges.
    visits *= withArcs ? 3 : 2
    const fits = edgeVisits + visits <= maxEdgeVisits
    if (fits) {
      edgeVisits += visits
      const large = countable
        ? null
        : countLargePaths(neighbors, queue, length, distance)
      for (let cursor = length - 1; cursor > 0; cursor -= 1) {
        const node = queue[cursor]
        const next = distance[node] + 1
        let sum = 0
        for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
          const target = targets[i]
          if (distance[target] === next)
            sum +=
              (large ? large(node, target) : paths[node] / paths[target]) *
              (1 + share[target])
        }
        share[node] = sum
        sums[node] += sum
      }
      if (withArcs)
        for (let cursor = 0; cursor < length; cursor += 1) {
          const node = queue[cursor]
          const next = distance[node] + 1
          for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
            const target = targets[i]
            if (distance[target] === next)
              arcSums[i] +=
                (large ? large(node, target) : paths[node] / paths[target]) *
                (1 + share[target])
          }
        }
    }
    for (let cursor = 0; cursor < length; cursor += 1) {
      const node = queue[cursor]
      distance[node] = -1
      paths[node] = 0
      share[node] = 0
    }
    return fits
  }
  while (finished < planned && search()) {
    finished += 1
    yield
  }

  return {
    nodeSums: sums,
    arcSums,
    neighbors,
    details: {
      samples: finished,
      exact: finished === size,
      status: finished === planned ? 'complete' : 'edges',
      edgeVisits,
      seed,
      graphVersion: graph.version
    }
  }
}

/**
 * Counts the paths of one search again when there are more than a number can
 * hold. Each count is `counts * 2 ** powers`. Returns the share of the paths to
 * `target` that arrive through its neighbor `node`.
 */
function countLargePaths(
  { offsets, targets }: ReturnType<typeof readNeighbors>,
  queue: Int32Array,
  length: number,
  distance: Int32Array
): (node: number, target: number) => number {
  const step = 512
  const limit = 2 ** step
  const counts = new Float64Array(distance.length)
  const powers = new Int32Array(distance.length)
  counts[queue[0]] = 1
  for (let cursor = 0; cursor < length; cursor += 1) {
    const node = queue[cursor]
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
      const target = targets[i]
      if (distance[target] !== distance[node] + 1) continue
      if (powers[target] < powers[node]) {
        counts[target] *= 2 ** (powers[target] - powers[node])
        powers[target] = powers[node]
      }
      counts[target] += counts[node] * 2 ** (powers[node] - powers[target])
      if (counts[target] >= limit) {
        counts[target] /= limit
        powers[target] += step
      }
    }
  }
  return (node, target) =>
    (counts[node] / counts[target]) * 2 ** (powers[node] - powers[target])
}
