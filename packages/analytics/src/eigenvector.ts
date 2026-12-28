import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import type { AnalysisStatus, IterativeAnalysisOptions } from './ranking.js'
import { readTopology, type Arcs } from './topology.js'

export interface EigenvectorCentralityOptions<
  EdgeData = unknown
> extends IterativeAnalysisOptions<EdgeData> {
  /**
   * Where importance flows. `out` passes it from source to target, `in` back.
   * Defaults to `both`, which ignores direction.
   */
  readonly direction?: TraversalDirection
  /** Stops when the scores change by less in one step. Defaults to 1e-8. */
  readonly tolerance?: number
}

export interface EigenvectorCentralityResult {
  /** One row per node in snapshot order. The squares of the scores add up to 1. */
  readonly scores: readonly {
    readonly nodeId: GraphId
    readonly score: number
  }[]
  readonly iterations: number
  readonly edgeVisits: number
  /** Length of the last change of the scores, or null before the first step. */
  readonly residual: number | null
  readonly converged: boolean
  readonly status: AnalysisStatus
  /** Version of the analyzed snapshot. Recompute when its topology changes. */
  readonly graphVersion: number
}

function invalid(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid eigenvector centrality ${field}.`
    }
  ])
}

/**
 * Finds nodes that are important because their neighbors are. The score of a
 * node is proportional to the sum of the scores of its neighbors.
 *
 * Scores belong to the best connected part of the graph; nodes in other parts
 * get 0 or close to it. With `out` or `in`, a graph without cycles has only
 * zeros, so use `both` or `pageRank` there. Repeated edges count each.
 *
 * Defaults to at most 1,000 steps and 200,000,000 inspected edges.
 */
export function eigenvectorCentrality<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: EigenvectorCentralityOptions<E> = {}
): EigenvectorCentralityResult {
  const {
    direction = 'both',
    weight,
    tolerance = 1e-8,
    maxIterations = 1000,
    maxEdgeVisits = 2e8
  } = options
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalid('direction')
  if (weight !== undefined && typeof weight !== 'function') invalid('weight')
  if (!Number.isFinite(tolerance) || tolerance <= 0) invalid('tolerance')
  if (!Number.isSafeInteger(maxIterations) || maxIterations < 0)
    invalid('maxIterations')
  if (!Number.isSafeInteger(maxEdgeVisits) || maxEdgeVisits < 0)
    invalid('maxEdgeVisits')

  const { size, arcs } = readTopology(graph)
  const rows = arcs(direction)
  const { offsets, targets } = rows
  const weights = readWeights(graph.edges, rows.edges, weight)
  const sweepCost = targets.length

  let scores = new Float64Array(size)
  let next = new Float64Array(size)
  let iterations = 0
  let edgeVisits = 0
  let residual: number | null = null
  const finish = (status: AnalysisStatus): EigenvectorCentralityResult =>
    Object.freeze({
      scores: Object.freeze(
        graph.nodes.map(({ id }, node) =>
          Object.freeze({ nodeId: id, score: scores[node] })
        )
      ),
      iterations,
      edgeVisits,
      residual,
      converged: status === 'converged',
      status,
      graphVersion: graph.version
    })
  if (!hasCycle(size, rows, weights)) {
    residual = 0
    return finish('converged')
  }

  scores.fill(1 / Math.sqrt(size))
  while (iterations < maxIterations) {
    if (sweepCost > maxEdgeVisits - edgeVisits) return finish('edges')
    next.fill(0)
    for (let node = 0; node < size; node += 1) {
      const score = scores[node]
      if (score === 0) continue
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1)
        next[targets[i]] += score * weights[i]
    }
    // Keeping a part of the old scores stops them from swinging between the
    // two sides of a bipartite graph, and does not change where they end.
    const kept = length(next) / 4
    for (let node = 0; node < size; node += 1) next[node] += kept * scores[node]
    const scale = length(next)
    let change = 0
    for (let node = 0; node < size; node += 1) {
      next[node] /= scale
      change += (next[node] - scores[node]) ** 2
    }
    residual = Math.sqrt(change)
    ;[scores, next] = [next, scores]
    iterations += 1
    edgeVisits += sweepCost
    if (residual <= tolerance) return finish('converged')
  }
  return finish('iterations')
}

/** One weight per entry. The largest is 1, so that sums cannot overflow. */
function readWeights<E>(
  edges: readonly GraphEdge<E>[],
  arcEdges: Int32Array,
  weight: ((edge: GraphEdge<E>) => number) | undefined
): Float64Array {
  const weights = new Float64Array(arcEdges.length).fill(1)
  if (weight === undefined) return weights
  let largest = 0
  const values = edges.map((edge) => {
    const value = weight(edge)
    if (!Number.isFinite(value) || value < 0) invalid('weight')
    largest = Math.max(largest, value)
    return value
  })
  for (let i = 0; i < weights.length; i += 1)
    weights[i] = largest === 0 ? 0 : values[arcEdges[i]] / largest
  return weights
}

/** Removes nodes without incoming entries until only cycles would remain. */
function hasCycle(
  size: number,
  { offsets, targets }: Arcs,
  weights: Float64Array
): boolean {
  const incoming = new Int32Array(size)
  for (let i = 0; i < targets.length; i += 1)
    if (weights[i] > 0) incoming[targets[i]] += 1
  const queue = new Int32Array(size)
  let end = 0
  for (let node = 0; node < size; node += 1)
    if (incoming[node] === 0) queue[end++] = node
  for (let cursor = 0; cursor < end; cursor += 1) {
    const node = queue[cursor]
    for (let i = offsets[node]; i < offsets[node + 1]; i += 1)
      if (weights[i] > 0 && --incoming[targets[i]] === 0)
        queue[end++] = targets[i]
  }
  return end < size
}

function length(vector: Float64Array): number {
  let sum = 0
  for (const value of vector) sum += value * value
  return Math.sqrt(sum)
}
