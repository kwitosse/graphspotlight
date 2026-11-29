import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphNode,
  type GraphSnapshot
} from '@graphspotlight/core'

/** Options for {@link reduceTransitiveEdges}. Callbacks must be pure. */
export interface TransitiveReductionOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Nodes inside the analysis scope. Edges need both endpoints in scope. Default: all nodes. */
  readonly nodeFilter?: (node: GraphNode<NodeData>) => boolean
  /**
   * Edges of the single relationship class being reduced. Edges outside this
   * scope are never reported as redundant and never serve as evidence.
   * Default: all edges between scoped nodes.
   */
  readonly edgeFilter?: (edge: GraphEdge<EdgeData>) => boolean
  /** Edges with their own domain meaning. They always remain and may serve as evidence. */
  readonly protectEdge?: (edge: GraphEdge<EdgeData>) => boolean
  /** Largest number of scoped nodes accepted. Default 5,000. */
  readonly maxNodes?: number
  /** Work budget in reachability words and inspected adjacency entries. Default 20,000,000. */
  readonly maxWork?: number
}

export type TransitiveReductionStatus =
  'reduced' | 'cyclic' | 'self-loop' | 'undirected' | 'nodes' | 'work'

/** A path of remaining scoped edges that preserves a hidden edge's reachability. */
export interface TransitiveReductionEvidence {
  readonly edgeId: GraphId
  readonly sourceId: GraphId
  readonly targetId: GraphId
  readonly reason: 'transitive' | 'parallel'
  readonly pathNodeIds: readonly GraphId[]
  readonly pathEdgeIds: readonly GraphId[]
}

export interface TransitiveReductionResult {
  readonly status: TransitiveReductionStatus
  /** True only for `reduced`; otherwise nothing is removed and the full view applies. */
  readonly complete: boolean
  /** Human-readable explanation for status other than `reduced`, else `null`. */
  readonly explanation: string | null
  /** Source version the result was computed from. Recompute when it changes. */
  readonly graphVersion: number
  readonly scopeNodeIds: readonly GraphId[]
  readonly scopeEdgeIds: readonly GraphId[]
  readonly keptEdgeIds: readonly GraphId[]
  readonly removedEdgeIds: readonly GraphId[]
  readonly protectedEdgeIds: readonly GraphId[]
  /** One record per removed edge, in snapshot edge order. */
  readonly evidence: readonly TransitiveReductionEvidence[]
  /** Edge IDs that block the reduction (self-loops, undirected or cyclic edges). */
  readonly blockingEdgeIds: readonly GraphId[]
  readonly work: number
}

const DEFAULT_MAX_NODES = 5_000
const DEFAULT_MAX_WORK = 20_000_000

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) deepFreeze(nested)
    Object.freeze(value)
  }
  return value
}

function limit(value: number | undefined, fallback: number, field: string) {
  const result = value ?? fallback
  if (!Number.isSafeInteger(result) || result < 0)
    throw new GraphError([
      {
        code: 'INVALID_GRAPH',
        itemType: 'graph',
        field,
        message: `${field} must be a nonnegative safe integer.`
      }
    ])
  return result
}

/**
 * Hides redundant directed edges in an explicitly scoped DAG (transitive
 * reduction) while preserving reachability between every ordered node pair of
 * the scope. Each removed edge receives a deterministic path of kept edges.
 *
 * The result never changes graph data, selection, positions or the camera.
 * Cycles, self-loops, undirected edges and exceeded budgets return a non-reduced
 * result that keeps every edge and explains why.
 */
export function reduceTransitiveEdges<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  options: TransitiveReductionOptions<N, E> = {}
): TransitiveReductionResult {
  const maxNodes = limit(options.maxNodes, DEFAULT_MAX_NODES, 'maxNodes')
  const maxWork = limit(options.maxWork, DEFAULT_MAX_WORK, 'maxWork')
  const nodes = graph.nodes.filter((node) => options.nodeFilter?.(node) ?? true)
  const index = new Map<string, number>(nodes.map((node, i) => [node.key, i]))
  const edges = graph.edges.filter(
    (edge) =>
      index.has(edge.sourceKey) &&
      index.has(edge.targetKey) &&
      (options.edgeFilter?.(edge) ?? true)
  )
  const protectedIds = new Set(
    edges
      .filter((edge) => options.protectEdge?.(edge) ?? false)
      .map((e) => e.key)
  )
  const scopeNodeIds = nodes.map((node) => node.id)
  const scopeEdgeIds = edges.map((edge) => edge.id)
  let work = 0

  const unchanged = (
    status: Exclude<TransitiveReductionStatus, 'reduced'>,
    explanation: string,
    blockingEdgeIds: readonly GraphId[] = []
  ): TransitiveReductionResult =>
    deepFreeze({
      status,
      complete: false,
      explanation,
      graphVersion: graph.version,
      scopeNodeIds,
      scopeEdgeIds,
      keptEdgeIds: [...scopeEdgeIds],
      removedEdgeIds: [],
      protectedEdgeIds: edges
        .filter((edge) => protectedIds.has(edge.key))
        .map((edge) => edge.id),
      evidence: [],
      blockingEdgeIds: [...blockingEdgeIds],
      work
    })

  const undirected = edges.filter((edge) => !edge.directed)
  if (undirected.length)
    return unchanged(
      'undirected',
      `${undirected.length} scoped edge(s) are undirected; transitive reduction requires one directed relationship class.`,
      undirected.map((edge) => edge.id)
    )
  const loops = edges.filter((edge) => edge.sourceKey === edge.targetKey)
  if (loops.length)
    return unchanged(
      'self-loop',
      `${loops.length} scoped self-loop(s) make the scope cyclic.`,
      loops.map((edge) => edge.id)
    )
  if (nodes.length > maxNodes)
    return unchanged(
      'nodes',
      `The scope has ${nodes.length} nodes; the budget allows ${maxNodes}. Narrow the scope or raise maxNodes.`
    )

  const n = nodes.length
  const out: number[][] = nodes.map(() => [])
  const indegree = new Array<number>(n).fill(0)
  for (let e = 0; e < edges.length; e++) {
    const s = index.get(edges[e].sourceKey)!
    out[s].push(e)
    indegree[index.get(edges[e].targetKey)!]++
  }

  // Kahn's algorithm with a FIFO queue keeps snapshot order for ties.
  const order: number[] = []
  for (let i = 0; i < n; i++) if (indegree[i] === 0) order.push(i)
  for (let head = 0; head < order.length; head++) {
    for (const e of out[order[head]]) {
      work++
      const t = index.get(edges[e].targetKey)!
      if (--indegree[t] === 0) order.push(t)
    }
  }
  if (order.length < n) {
    const cyclic = edges
      .filter(
        (edge) =>
          indegree[index.get(edge.sourceKey)!] > 0 &&
          indegree[index.get(edge.targetKey)!] > 0
      )
      .map((edge) => edge.id)
    return unchanged(
      'cyclic',
      `${n - order.length} scoped node(s) lie on or behind a directed cycle; the scope is not a DAG.`,
      cyclic
    )
  }

  // Strict descendants as bitsets, computed in reverse topological order.
  const words = Math.ceil(n / 32)
  if (n * words + edges.length * words > maxWork - work)
    return unchanged(
      'work',
      `Reachability needs about ${n * words + edges.length * words} work units; the remaining budget is ${maxWork - work}.`
    )
  const reach = new Uint32Array(n * words)
  for (let k = n - 1; k >= 0; k--) {
    const u = order[k]
    const base = u * words
    for (const e of out[u]) {
      const t = index.get(edges[e].targetKey)!
      reach[base + (t >>> 5)] |= 1 << (t & 31)
      const tBase = t * words
      for (let w = 0; w < words; w++) reach[base + w] |= reach[tBase + w]
      work += words
    }
  }
  const has = (u: number, v: number) =>
    (reach[u * words + (v >>> 5)] & (1 << (v & 31))) !== 0

  // An edge u->v is transitive when v is a strict descendant of another successor of u.
  // In a DAG it is enough to check successors w != v.
  const removed = new Map<number, 'transitive' | 'parallel'>()
  for (let u = 0; u < n; u++) {
    const targets = new Map<number, number[]>()
    for (const e of out[u]) {
      const t = index.get(edges[e].targetKey)!
      const group = targets.get(t)
      if (group) group.push(e)
      else targets.set(t, [e])
    }
    const successors = [...targets.keys()]
    for (const [v, group] of targets) {
      work += successors.length
      const transitive = successors.some((w) => w !== v && has(w, v))
      if (transitive) {
        for (const e of group)
          if (!protectedIds.has(edges[e].key)) removed.set(e, 'transitive')
        continue
      }
      // Keep the protected edges, or the first edge, of a parallel group.
      const keep = group.some((e) => protectedIds.has(edges[e].key))
        ? new Set(group.filter((e) => protectedIds.has(edges[e].key)))
        : new Set([group[0]])
      for (const e of group) if (!keep.has(e)) removed.set(e, 'parallel')
    }
    if (work > maxWork)
      return unchanged(
        'work',
        `Redundancy checks exceeded the work budget of ${maxWork}.`
      )
  }

  // Evidence: one BFS over kept edges per source node with removed edges.
  const keptOut: number[][] = nodes.map(() => [])
  for (let e = 0; e < edges.length; e++)
    if (!removed.has(e)) keptOut[index.get(edges[e].sourceKey)!].push(e)
  const evidenceByEdge = new Map<number, TransitiveReductionEvidence>()
  const sources = new Set<number>()
  for (const e of removed.keys()) sources.add(index.get(edges[e].sourceKey)!)
  for (const u of [...sources].sort((a, b) => a - b)) {
    const parentEdge = new Int32Array(n).fill(-1)
    const seen = new Uint8Array(n)
    seen[u] = 1
    const queue = [u]
    for (let head = 0; head < queue.length; head++) {
      for (const e of keptOut[queue[head]]) {
        work++
        const t = index.get(edges[e].targetKey)!
        if (seen[t]) continue
        seen[t] = 1
        parentEdge[t] = e
        queue.push(t)
      }
    }
    if (work > maxWork)
      return unchanged(
        'work',
        `Collecting path evidence exceeded the work budget of ${maxWork}.`
      )
    for (const e of out[u]) {
      const reason = removed.get(e)
      if (!reason) continue
      const v = index.get(edges[e].targetKey)!
      const pathEdges: number[] = []
      for (let at = v; at !== u;) {
        const p = parentEdge[at]
        pathEdges.push(p)
        at = index.get(edges[p].sourceKey)!
      }
      pathEdges.reverse()
      evidenceByEdge.set(e, {
        edgeId: edges[e].id,
        sourceId: edges[e].source,
        targetId: edges[e].target,
        reason,
        pathNodeIds: [
          nodes[u].id,
          ...pathEdges.map((p) => nodes[index.get(edges[p].targetKey)!].id)
        ],
        pathEdgeIds: pathEdges.map((p) => edges[p].id)
      })
    }
  }

  const removedSorted = [...removed.keys()].sort((a, b) => a - b)
  return deepFreeze({
    status: 'reduced',
    complete: true,
    explanation: null,
    graphVersion: graph.version,
    scopeNodeIds,
    scopeEdgeIds,
    keptEdgeIds: edges.filter((_, e) => !removed.has(e)).map((edge) => edge.id),
    removedEdgeIds: removedSorted.map((e) => edges[e].id),
    protectedEdgeIds: edges
      .filter((edge) => protectedIds.has(edge.key))
      .map((edge) => edge.id),
    evidence: removedSorted.map((e) => evidenceByEdge.get(e)!),
    blockingEdgeIds: [],
    work
  })
}
