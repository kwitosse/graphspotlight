import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import { runAtOnce, type Work } from './slices.js'
import { prepareTopology, readTopology } from './topology.js'
import { createSeededRandom, isSeed } from './seeded-random.js'

export type AnalysisStatus = 'converged' | 'iterations' | 'edges'

export interface IterativeAnalysisOptions<EdgeData = unknown> {
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  readonly maxIterations?: number
  readonly maxEdgeVisits?: number
}

export interface CommunityOptions<
  EdgeData = unknown
> extends IterativeAnalysisOptions<EdgeData> {
  readonly projection: 'undirected'
  /** Unsigned 32-bit shuffle seed. Identical snapshot order is required for reproducibility. */
  readonly seed?: number
}

export interface Community {
  readonly id: GraphId
  readonly nodeIds: readonly GraphId[]
}

export interface CommunityResult {
  readonly communities: readonly Community[]
  readonly iterations: number
  readonly edgeVisits: number
  readonly converged: boolean
  readonly status: AnalysisStatus
  readonly seed: number
}

export interface PageRankOptions<
  EdgeData = unknown
> extends IterativeAnalysisOptions<EdgeData> {
  readonly direction?: TraversalDirection
  readonly damping?: number
  /** Absolute L1 change between completed probability vectors. */
  readonly tolerance?: number
}

export interface PageRankResult {
  readonly scores: readonly {
    readonly nodeId: GraphId
    readonly score: number
  }[]
  readonly iterations: number
  readonly edgeVisits: number
  readonly residual: number | null
  readonly converged: boolean
  readonly status: AnalysisStatus
}

function invalid(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid iterative analysis ${field}.`
    }
  ])
}

function limits<E>(options: IterativeAnalysisOptions<E>) {
  const maxIterations = options.maxIterations ?? 100
  const maxEdgeVisits = options.maxEdgeVisits ?? 1000000
  for (const [field, value] of [
    ['maxIterations', maxIterations],
    ['maxEdgeVisits', maxEdgeVisits]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0) invalid(field)
  }
  if (options.weight !== undefined && typeof options.weight !== 'function')
    invalid('weight')
  return { maxIterations, maxEdgeVisits }
}

/** Usable arcs in compressed rows. The weights of a row are at most 1. */
interface WeightedArcs {
  readonly offsets: Int32Array
  readonly targets: Int32Array
  readonly weights: Float64Array
}

function index<N, E>(
  graph: GraphSnapshot<N, E>,
  direction: TraversalDirection,
  weight: ((edge: GraphEdge<E>) => number) | undefined,
  ignoreLoops: boolean
): WeightedArcs {
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalid('direction')
  const values = new Float64Array(graph.edges.length).fill(1)
  if (weight)
    for (let edge = 0; edge < values.length; edge += 1) {
      const value = weight(graph.edges[edge])
      if (!Number.isFinite(value) || value < 0) invalid('weight')
      values[edge] = value
    }
  const topology = readTopology(graph)
  const arcs = topology.arcs(direction)
  const { size } = topology
  const offsets = new Int32Array(size + 1)
  const targets = new Int32Array(arcs.targets.length)
  const weights = new Float64Array(arcs.targets.length)
  let end = 0
  for (let node = 0; node < size; node += 1) {
    let maximum = 0
    for (let i = arcs.offsets[node]; i < arcs.offsets[node + 1]; i += 1) {
      const value = values[arcs.edges[i]]
      if (value === 0 || (ignoreLoops && arcs.targets[i] === node)) continue
      targets[end] = arcs.targets[i]
      weights[end++] = value
      maximum = Math.max(maximum, value)
    }
    // Per-node rescaling avoids overflow without sacrificing ratios in
    // unrelated components, unlike scaling by the largest edge of the graph.
    for (let i = offsets[node]; i < end; i += 1) weights[i] /= maximum
    offsets[node + 1] = end
  }
  return { offsets, targets, weights }
}

/** Seeded weighted label propagation over an explicitly undirected projection. */
export function detectCommunities<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: CommunityOptions<E>
): CommunityResult {
  if (options?.projection !== 'undirected') invalid('projection')
  const { maxIterations, maxEdgeVisits } = limits(options)
  const seed = options.seed ?? 0
  if (!isSeed(seed)) invalid('seed')
  const { offsets, targets, weights } = index(
    graph,
    'both',
    options.weight,
    true
  )
  const sweepCost = offsets[graph.nodes.length]
  const labels = graph.nodes.map((_, i) => i)
  const order = [...labels]
  const random = createSeededRandom(seed)
  let iterations = 0,
    edgeVisits = 0
  const finish = (status: AnalysisStatus): CommunityResult => {
    const groups = new Map<number, GraphId[]>()
    for (let i = 0; i < labels.length; i++) {
      if (!groups.has(labels[i])) groups.set(labels[i], [])
      groups.get(labels[i])!.push(graph.nodes[i].id)
    }
    return Object.freeze({
      communities: Object.freeze(
        [...groups.values()].map((nodeIds) =>
          Object.freeze({ id: nodeIds[0], nodeIds: Object.freeze(nodeIds) })
        )
      ),
      iterations,
      edgeVisits,
      converged: status === 'converged',
      status,
      seed
    })
  }
  if (sweepCost === 0) return finish('converged')
  while (iterations < maxIterations) {
    if (sweepCost > maxEdgeVisits - edgeVisits) return finish('edges')
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    let changed = false
    for (const node of order) {
      const votes = new Map<number, number>()
      for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
        const label = labels[targets[i]]
        votes.set(label, (votes.get(label) ?? 0) + weights[i])
      }
      let maximum = 0,
        chosen = labels[node]
      for (const [label, score] of votes) {
        if (score > maximum || (score === maximum && label < chosen)) {
          maximum = score
          chosen = label
        }
      }
      if ((votes.get(labels[node]) ?? 0) === maximum) continue
      if (chosen !== labels[node]) {
        labels[node] = chosen
        changed = true
      }
    }
    iterations++
    edgeVisits += sweepCost
    if (!changed) return finish('converged')
  }
  return finish('iterations')
}

/** Weighted power iteration with uniform teleportation and dangling redistribution. */
export function pageRank<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: PageRankOptions<E> = {}
): PageRankResult {
  return runAtOnce(pageRankInTurns(graph, options))
}

export function* pageRankInTurns<N, E>(
  graph: GraphSnapshot<N, E>,
  options: PageRankOptions<E>
): Work<PageRankResult> {
  const { maxIterations, maxEdgeVisits } = limits(options)
  const damping = options.damping ?? 0.85,
    tolerance = options.tolerance ?? 1e-8
  if (!Number.isFinite(damping) || damping < 0 || damping >= 1)
    invalid('damping')
  if (!Number.isFinite(tolerance) || tolerance <= 0) invalid('tolerance')
  yield* prepareTopology(graph)
  const { offsets, targets, weights } = index(
    graph,
    options.direction ?? 'out',
    options.weight,
    false
  )
  const count = graph.nodes.length
  const sweepCost = offsets[count]
  let scores = new Float64Array(count).fill(1 / count)
  let next = new Float64Array(count)
  let iterations = 0,
    edgeVisits = 0,
    residual: number | null = null
  const finish = (status: AnalysisStatus): PageRankResult =>
    Object.freeze({
      scores: Object.freeze(
        graph.nodes.map((node, i) =>
          Object.freeze({ nodeId: node.id, score: scores[i] })
        )
      ),
      iterations,
      edgeVisits,
      residual,
      converged: status === 'converged',
      status
    })
  if (!count || !sweepCost || damping === 0) {
    residual = 0
    return finish('converged')
  }
  // What a node passes on over each arc, as a share of its score.
  const isDangling = new Uint8Array(count)
  for (let node = 0; node < count; node++) {
    let sum = 0
    for (let i = offsets[node]; i < offsets[node + 1]; i++) sum += weights[i]
    if (sum === 0) isDangling[node] = 1
    for (let i = offsets[node]; i < offsets[node + 1]; i++) weights[i] /= sum
  }
  /** Not in the generator itself, because engines run those much slower. */
  const sweep = (scores: Float64Array, next: Float64Array): number => {
    let dangling = 0
    for (let i = 0; i < count; i++) if (isDangling[i]) dangling += scores[i]
    next.fill((1 - damping + damping * dangling) / count)
    for (let node = 0; node < count; node++) {
      const passed = damping * scores[node]
      for (let i = offsets[node]; i < offsets[node + 1]; i++)
        next[targets[i]] += passed * weights[i]
    }
    let mass = 0
    for (let i = 0; i < count; i++) mass += next[i]
    let change = 0
    for (let i = 0; i < count; i++) {
      next[i] /= mass
      change += Math.abs(next[i] - scores[i])
    }
    return change
  }
  while (iterations < maxIterations) {
    yield
    if (sweepCost > maxEdgeVisits - edgeVisits) return finish('edges')
    residual = sweep(scores, next)
    ;[scores, next] = [next, scores]
    iterations++
    edgeVisits += sweepCost
    if (residual <= tolerance) return finish('converged')
  }
  return finish('iterations')
}
