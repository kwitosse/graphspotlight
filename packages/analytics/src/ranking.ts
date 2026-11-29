import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'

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

type Arc = { readonly target: number; readonly weight: number }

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

function index<N, E>(
  graph: GraphSnapshot<N, E>,
  direction: TraversalDirection,
  weight: ((edge: GraphEdge<E>) => number) | undefined,
  ignoreLoops: boolean
) {
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalid('direction')
  const keys = new Map(graph.nodes.map((node, i) => [node.key, i]))
  const arcs: Arc[][] = graph.nodes.map(() => [])
  for (const edge of graph.edges) {
    const value = weight ? weight(edge) : 1
    if (!Number.isFinite(value) || value < 0) invalid('weight')
    const source = keys.get(edge.sourceKey),
      target = keys.get(edge.targetKey)
    if (
      source === undefined ||
      target === undefined ||
      value === 0 ||
      (ignoreLoops && source === target)
    )
      continue
    if (source === target) {
      arcs[source].push({ target, weight: value })
      continue
    }
    if (direction !== 'in' || !edge.directed)
      arcs[source].push({ target, weight: value })
    if (direction !== 'out' || !edge.directed)
      arcs[target].push({ target: source, weight: value })
  }
  // Per-node rescaling avoids overflow without sacrificing ratios in unrelated
  // components, unlike scaling the complete graph by its largest edge.
  const normalized = arcs.map((neighbors) => {
    let maximum = 0
    for (const arc of neighbors) maximum = Math.max(maximum, arc.weight)
    return neighbors.map((arc) => ({
      target: arc.target,
      weight: arc.weight / maximum
    }))
  })
  return {
    arcs: normalized,
    sweepCost: arcs.reduce((sum, neighbors) => sum + neighbors.length, 0)
  }
}

/** Seeded weighted label propagation over an explicitly undirected projection. */
export function detectCommunities<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: CommunityOptions<E>
): CommunityResult {
  if (options?.projection !== 'undirected') invalid('projection')
  const { maxIterations, maxEdgeVisits } = limits(options)
  const seed = options.seed ?? 0
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) invalid('seed')
  const { arcs, sweepCost } = index(graph, 'both', options.weight, true)
  const labels = graph.nodes.map((_, i) => i)
  const order = [...labels]
  let state = seed,
    iterations = 0,
    edgeVisits = 0
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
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
      for (const arc of arcs[node])
        votes.set(
          labels[arc.target],
          (votes.get(labels[arc.target]) ?? 0) + arc.weight
        )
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
  const { maxIterations, maxEdgeVisits } = limits(options)
  const damping = options.damping ?? 0.85,
    tolerance = options.tolerance ?? 1e-8
  if (!Number.isFinite(damping) || damping < 0 || damping >= 1)
    invalid('damping')
  if (!Number.isFinite(tolerance) || tolerance <= 0) invalid('tolerance')
  const { arcs, sweepCost } = index(
    graph,
    options.direction ?? 'out',
    options.weight,
    false
  )
  const count = graph.nodes.length
  let scores = graph.nodes.map(() => 1 / count)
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
  const sums = arcs.map((neighbors) =>
    neighbors.reduce((sum, arc) => sum + arc.weight, 0)
  )
  while (iterations < maxIterations) {
    if (sweepCost > maxEdgeVisits - edgeVisits) return finish('edges')
    let dangling = 0
    for (let i = 0; i < count; i++) if (!sums[i]) dangling += scores[i]
    const base = (1 - damping + damping * dangling) / count
    const next = graph.nodes.map(() => base)
    for (let i = 0; i < count; i++)
      for (const arc of arcs[i])
        next[arc.target] += damping * scores[i] * (arc.weight / sums[i])
    const mass = next.reduce((sum, score) => sum + score, 0)
    residual = 0
    for (let i = 0; i < count; i++) {
      next[i] /= mass
      residual += Math.abs(next[i] - scores[i])
    }
    scores = next
    iterations++
    edgeVisits += sweepCost
    if (residual <= tolerance) return finish('converged')
  }
  return finish('iterations')
}
