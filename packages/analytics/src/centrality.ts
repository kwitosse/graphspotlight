import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'

/** Direction and budgets for {@link analyzeUnweightedCentrality}. */
export interface UnweightedCentralityOptions {
  /** Default `out`. Use `in` for reversed arcs or `both` to ignore direction. */
  readonly direction?: TraversalDirection
  /** Snapshot nodes, including isolates. Default and ceiling 1,024. */
  readonly maxNodes?: number
  /** Raw snapshot edges, including loops and duplicates. Default and ceiling 20,000. */
  readonly maxEdges?: number
  /** Work units for indexing, both passes of every search, and output. Default 2,000,000, ceiling 10,000,000. */
  readonly maxWork?: number
}

/** Two normalized scores for one node. */
export interface UnweightedCentralityScore {
  readonly nodeId: GraphId
  /** Shortest-path fractions over ordered pairs excluding this node as an endpoint, divided by (n−1)(n−2). Zero for n < 3. */
  readonly betweenness: number
  /** Sum of reciprocal hop distances from this node in the chosen direction, divided by n−1. Unreachable targets contribute zero. Zero for n < 2. */
  readonly harmonicReachability: number
}

/** A complete ranking input, or an incomplete analysis with no scores. */
export type UnweightedCentralityResult = {
  /** Source snapshot version. Recompute when the analyzed topology changes. */
  readonly graphVersion: number
  /** Charged work units, at most the effective `maxWork`. */
  readonly work: number
} & (
  | {
      readonly status: 'complete'
      /** One score row per node in snapshot order, including isolates. */
      readonly scores: readonly UnweightedCentralityScore[]
    }
  | {
      readonly status: 'incomplete'
      /** First budget that prevented completion. */
      readonly reason: 'nodes' | 'edges' | 'work'
    }
)

function invalid(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}

function limit(
  value: number | undefined,
  fallback: number,
  ceiling: number,
  field: string
): number {
  const resolved = value ?? fallback
  if (!Number.isSafeInteger(resolved) || resolved < 0 || resolved > ceiling)
    invalid(field, `${field} must be a nonnegative integer at most ${ceiling}.`)
  return resolved
}

/**
 * Computes normalized unweighted node betweenness and harmonic reachability.
 * Paths use a simple projection of the snapshot: undirected edges work both
 * ways, loops are ignored, and each ordered pair of neighbors has one arc.
 * Unreachable pairs contribute zero with normalization over the full snapshot.
 *
 * This synchronous, opt-in operation uses one breadth-first search per node.
 * It reads topology only and returns scores only after all searches complete.
 */
export function analyzeUnweightedCentrality(
  graph: GraphSnapshot,
  options: UnweightedCentralityOptions = {}
): UnweightedCentralityResult {
  const direction = options.direction ?? 'out'
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalid('direction', 'Expected out, in, or both.')
  const maxNodes = limit(options.maxNodes, 1024, 1024, 'maxNodes')
  const maxEdges = limit(options.maxEdges, 20000, 20000, 'maxEdges')
  const maxWork = limit(options.maxWork, 2000000, 10000000, 'maxWork')

  const { nodes, edges, version: graphVersion } = graph
  const n = nodes.length
  let work = 0
  const charge = (units: number): boolean => {
    if (work + units > maxWork) return false
    work += units
    return true
  }
  const incomplete = (
    reason: 'nodes' | 'edges' | 'work'
  ): UnweightedCentralityResult =>
    Object.freeze({ status: 'incomplete', reason, graphVersion, work })

  if (n > maxNodes) return incomplete('nodes')
  if (edges.length > maxEdges) return incomplete('edges')
  if (!charge(n + edges.length)) return incomplete('work')

  const indices = new Map(nodes.map(({ key }, index) => [key, index]))
  const adjacency = nodes.map(() => new Set<number>())
  for (const edge of edges) {
    const source = indices.get(edge.sourceKey)
    const target = indices.get(edge.targetKey)
    if (source === undefined || target === undefined || source === target)
      continue
    if (direction !== 'in' || !edge.directed) adjacency[source].add(target)
    if (direction !== 'out' || !edge.directed) adjacency[target].add(source)
  }

  const queue = new Int32Array(n)
  const seen = new Int32Array(n)
  const distance = new Int32Array(n)
  const pathCount = new Float64Array(n)
  const dependency = new Float64Array(n)
  const betweenness = new Float64Array(n)
  const harmonic = new Float64Array(n)

  for (let source = 0; source < n; source += 1) {
    if (!charge(1)) return incomplete('work')
    // Stamp visits so disconnected searches touch only their reachable nodes.
    const stamp = source + 1
    let length = 1
    queue[0] = source
    seen[source] = stamp
    distance[source] = 0
    pathCount[source] = 1
    for (let cursor = 0; cursor < length; cursor += 1) {
      const node = queue[cursor]
      const neighbors = adjacency[node]
      if (!charge(1 + neighbors.size)) return incomplete('work')
      const nextDistance = distance[node] + 1
      for (const neighbor of neighbors) {
        if (seen[neighbor] !== stamp) {
          seen[neighbor] = stamp
          distance[neighbor] = nextDistance
          pathCount[neighbor] = 0
          queue[length++] = neighbor
          harmonic[source] += 1 / nextDistance
        }
        if (distance[neighbor] === nextDistance)
          pathCount[neighbor] += pathCount[node]
      }
    }

    // Brandes dependency accumulation in reverse BFS order. Scanning the
    // successors again avoids storing another copy of the shortest-path DAG.
    for (let cursor = length - 1; cursor > 0; cursor -= 1) {
      const node = queue[cursor]
      const neighbors = adjacency[node]
      if (!charge(1 + neighbors.size)) return incomplete('work')
      let sum = 0
      for (const neighbor of neighbors) {
        if (distance[neighbor] === distance[node] + 1)
          sum +=
            (pathCount[node] / pathCount[neighbor]) * (1 + dependency[neighbor])
      }
      dependency[node] = sum
      betweenness[node] += sum
    }
  }

  if (!charge(n)) return incomplete('work')
  const scores = nodes.map(({ id }, index) =>
    Object.freeze({
      nodeId: id,
      betweenness: n > 2 ? betweenness[index] / ((n - 1) * (n - 2)) : 0,
      harmonicReachability: n > 1 ? harmonic[index] / (n - 1) : 0
    })
  )
  return Object.freeze({
    status: 'complete',
    graphVersion,
    work,
    scores: Object.freeze(scores)
  })
}
