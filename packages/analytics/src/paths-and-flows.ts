import {
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import type { WeightedPath } from './dependencies.js'
import type { TraversalPath } from './neighborhood.js'

/** Why a bounded path or flow computation stopped. */
export type PathSearchStatus = 'complete' | 'exhausted' | 'edges'

export interface KShortestPathsOptions<EdgeData = unknown> {
  /** Directed-edge orientation. Undirected edges can always be crossed both ways. */
  readonly direction?: TraversalDirection
  /** Finite, nonnegative edge cost; defaults to 1. */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  /** Number of routes to return; defaults to 3, at most 100. */
  readonly k?: number
  /** Total examined adjacency entries across all searches; defaults to 200000. */
  readonly maxEdgeVisits?: number
}

export interface KShortestPathsResult {
  /** Loopless routes in nondecreasing total weight; parallel edges form distinct routes. */
  readonly paths: readonly WeightedPath[]
  /**
   * `complete`: k routes found. `exhausted`: fewer than k loopless routes exist.
   * `edges`: the work budget stopped the search; returned routes are still exact.
   */
  readonly status: PathSearchStatus
  readonly edgeVisits: number
}

export type FlowProjection = 'directed' | 'undirected'

export interface MaximumFlowOptions<EdgeData = unknown> {
  /** Finite, nonnegative edge capacity; defaults to 1 (edge-disjoint routes). */
  readonly capacity?: (edge: GraphEdge<EdgeData>) => number
  /**
   * `directed` (default): directed edges carry flow source → target only,
   * undirected edges either way. `undirected`: every edge carries flow either way.
   */
  readonly projection?: FlowProjection
  /** Total examined residual arcs across all augmentations; defaults to 1000000. */
  readonly maxEdgeVisits?: number
}

export interface EdgeFlow {
  readonly edgeId: GraphId
  /** Endpoint the flow leaves; differs from the edge source when an undirected edge is used backwards. */
  readonly fromId: GraphId
  readonly toId: GraphId
  readonly flow: number
  readonly capacity: number
}

export interface FlowPath extends TraversalPath {
  readonly flow: number
}

export interface MinimumCut {
  readonly sourceSideNodeIds: readonly GraphId[]
  readonly sinkSideNodeIds: readonly GraphId[]
  /** Exact edges crossing from the source side to the sink side. */
  readonly edgeIds: readonly GraphId[]
  readonly capacity: number
}

export interface MaximumFlowResult {
  readonly sourceId: GraphId
  readonly sinkId: GraphId
  /** Flow value; maximal only when `status` is `complete`. */
  readonly value: number
  readonly status: Exclude<PathSearchStatus, 'exhausted'>
  readonly augmentations: number
  readonly edgeVisits: number
  /** Edges carrying positive flow, in snapshot edge order. */
  readonly edgeFlows: readonly EdgeFlow[]
  /** Decomposition of the flow into source → sink routes (circulations removed). */
  readonly paths: readonly FlowPath[]
  /** Minimum source/sink cut; `null` when the work budget stopped the search. */
  readonly minimumCut: MinimumCut | null
}

const MAX_K = 100

export function invalid(field: string, message: string): never {
  throw new GraphError([
    { code: 'INVALID_GRAPH', itemType: 'graph', field, message }
  ])
}

export function positiveInteger(
  value: number | undefined,
  fallback: number,
  field: string,
  max = Number.MAX_SAFE_INTEGER
): number {
  const result = value ?? fallback
  if (!Number.isSafeInteger(result) || result < 1 || result > max)
    invalid(field, `${field} must be a positive safe integer up to ${max}.`)
  return result
}

interface Arc {
  readonly target: number
  readonly edge: number
  readonly weight: number
}

/** Minimal binary heap ordered by cost, then insertion order for determinism. */
function createHeap() {
  const heap: { node: number; cost: number; order: number }[] = []
  let sequence = 0
  const less = (a: (typeof heap)[number], b: (typeof heap)[number]) =>
    a.cost < b.cost || (a.cost === b.cost && a.order < b.order)
  return {
    get size() {
      return heap.length
    },
    push(node: number, cost: number) {
      const entry = { node, cost, order: sequence++ }
      heap.push(entry)
      let i = heap.length - 1
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (!less(entry, heap[parent])) break
        heap[i] = heap[parent]
        i = parent
      }
      heap[i] = entry
    },
    pop() {
      const first = heap[0]
      const last = heap.pop()!
      if (heap.length) {
        let i = 0
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1
          if (child + 1 < heap.length && less(heap[child + 1], heap[child]))
            child++
          if (!less(heap[child], last)) break
          heap[i] = heap[child]
          i = child
        }
        heap[i] = last
      }
      return first
    }
  }
}

interface InternalPath {
  readonly nodes: readonly number[]
  readonly edges: readonly number[]
  readonly cost: number
}

/**
 * Yen's loopless k-shortest paths over exact edges. Parallel edges are distinct
 * routes. Every returned route is exact even when the work budget stops early;
 * ties are broken by discovery order, which follows snapshot edge order.
 */
export function kShortestPaths<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  sourceId: GraphId,
  targetId: GraphId,
  options: KShortestPathsOptions<E> = {}
): KShortestPathsResult | null {
  const direction = options.direction ?? 'out'
  if (!['out', 'in', 'both'].includes(direction))
    invalid('direction', 'Invalid traversal direction.')
  const k = positiveInteger(options.k, 3, 'k', MAX_K)
  const maxEdgeVisits = positiveInteger(
    options.maxEdgeVisits,
    200_000,
    'maxEdgeVisits'
  )
  const weight = options.weight ?? (() => 1)
  const index = new Map(graph.nodes.map((node, i) => [node.key, i]))
  const arcs: Arc[][] = graph.nodes.map(() => [])
  let totalWeight = 0
  for (let e = 0; e < graph.edges.length; e++) {
    const edge = graph.edges[e]
    const cost = weight(edge)
    if (!Number.isFinite(cost) || cost < 0)
      invalid('weight', 'Edge weights must be finite and nonnegative.')
    const s = index.get(edge.sourceKey)
    const t = index.get(edge.targetKey)
    if (s === undefined || t === undefined || s === t) continue
    totalWeight += cost
    if (direction !== 'in' || !edge.directed)
      arcs[s].push({ target: t, edge: e, weight: cost })
    if (direction !== 'out' || !edge.directed)
      arcs[t].push({ target: s, edge: e, weight: cost })
  }
  // Any loopless route costs at most the sum of all edge weights.
  if (!Number.isFinite(totalWeight))
    invalid('weight', 'Total edge weight exceeds finite numeric range.')
  const source = index.get(String(sourceId))
  const target = index.get(String(targetId))
  if (source === undefined || target === undefined) return null

  let edgeVisits = 0
  let budgetHit = false
  const distance = new Float64Array(graph.nodes.length)
  const parentNode = new Int32Array(graph.nodes.length)
  const parentEdge = new Int32Array(graph.nodes.length)
  const settled = new Uint8Array(graph.nodes.length)

  /** Dijkstra from `from` to target, avoiding banned nodes and banned (node, edge) departures. */
  const search = (
    from: number,
    bannedNodes: ReadonlySet<number>,
    bannedDepartures: ReadonlySet<number>
  ): InternalPath | null => {
    distance.fill(Infinity)
    settled.fill(0)
    parentNode.fill(-1)
    parentEdge.fill(-1)
    distance[from] = 0
    const heap = createHeap()
    heap.push(from, 0)
    while (heap.size) {
      const current = heap.pop()
      if (settled[current.node]) continue
      settled[current.node] = 1
      if (current.node === target) {
        const nodes: number[] = []
        const edges: number[] = []
        let node = target
        while (node !== from) {
          nodes.push(node)
          edges.push(parentEdge[node])
          node = parentNode[node]
        }
        nodes.push(from)
        return {
          nodes: nodes.reverse(),
          edges: edges.reverse(),
          cost: current.cost
        }
      }
      for (const arc of arcs[current.node]) {
        if (edgeVisits >= maxEdgeVisits) {
          budgetHit = true
          return null
        }
        edgeVisits++
        if (bannedNodes.has(arc.target) || settled[arc.target]) continue
        if (current.node === from && bannedDepartures.has(arc.edge)) continue
        const cost = current.cost + arc.weight
        if (cost < distance[arc.target]) {
          distance[arc.target] = cost
          parentNode[arc.target] = current.node
          parentEdge[arc.target] = arc.edge
          heap.push(arc.target, cost)
        }
      }
    }
    return null
  }

  const pathKey = (path: InternalPath) =>
    `${path.nodes.join(',')}|${path.edges.join(',')}`
  const accepted: InternalPath[] = []
  const first =
    source === target
      ? { nodes: [source], edges: [], cost: 0 }
      : search(source, new Set(), new Set())
  if (first) accepted.push(first)

  const candidates: (InternalPath & { order: number })[] = []
  const known = new Set(first ? [pathKey(first)] : [])
  let order = 0
  while (!budgetHit && accepted.length < k && accepted.length > 0) {
    const previous = accepted[accepted.length - 1]
    for (let i = 0; i < previous.edges.length && !budgetHit; i++) {
      const spur = previous.nodes[i]
      const rootNodes = previous.nodes.slice(0, i + 1)
      const rootEdges = previous.edges.slice(0, i)
      const bannedDepartures = new Set<number>()
      for (const path of accepted) {
        if (
          path.edges.length > i &&
          rootNodes.every((node, j) => path.nodes[j] === node) &&
          rootEdges.every((edge, j) => path.edges[j] === edge)
        )
          bannedDepartures.add(path.edges[i])
      }
      const bannedNodes = new Set(rootNodes.slice(0, -1))
      const tail = search(spur, bannedNodes, bannedDepartures)
      if (!tail) continue
      let rootCost = 0
      for (const edge of rootEdges)
        rootCost += weight(graph.edges[edge] as GraphEdge<E>)
      const candidate = {
        nodes: [...rootNodes.slice(0, -1), ...tail.nodes],
        edges: [...rootEdges, ...tail.edges],
        cost: rootCost + tail.cost,
        order: order++
      }
      const key = pathKey(candidate)
      if (known.has(key)) continue
      known.add(key)
      candidates.push(candidate)
    }
    if (budgetHit || candidates.length === 0) break
    let best = 0
    for (let c = 1; c < candidates.length; c++) {
      const a = candidates[c]
      const b = candidates[best]
      if (a.cost < b.cost || (a.cost === b.cost && a.order < b.order)) best = c
    }
    accepted.push(candidates.splice(best, 1)[0])
  }

  const ids = graph.nodes.map((node) => node.id)
  const paths = accepted.map((path) =>
    Object.freeze({
      nodeIds: Object.freeze(path.nodes.map((node) => ids[node])),
      edgeIds: Object.freeze(path.edges.map((edge) => graph.edges[edge].id)),
      totalWeight: path.cost
    })
  )
  return Object.freeze({
    paths: Object.freeze(paths),
    status:
      accepted.length >= k ? 'complete' : budgetHit ? 'edges' : 'exhausted',
    edgeVisits
  })
}

/**
 * Edmonds–Karp maximum flow with exact edge identities, a flow decomposition
 * into routes and the minimum cut nearest to the source. With the default unit
 * capacity the value is the number of edge-disjoint routes.
 */
export function maximumFlow<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  sourceId: GraphId,
  sinkId: GraphId,
  options: MaximumFlowOptions<E> = {}
): MaximumFlowResult | null {
  const projection = options.projection ?? 'directed'
  if (projection !== 'directed' && projection !== 'undirected')
    invalid('projection', 'Flow projection must be directed or undirected.')
  const maxEdgeVisits = positiveInteger(
    options.maxEdgeVisits,
    1_000_000,
    'maxEdgeVisits'
  )
  const capacityOf = options.capacity ?? (() => 1)
  const index = new Map(graph.nodes.map((node, i) => [node.key, i]))
  const source = index.get(String(sourceId))
  const sink = index.get(String(sinkId))
  // Validate every capacity before endpoint checks, matching weighted paths.
  const capacities = graph.edges.map((edge) => {
    const value = capacityOf(edge)
    if (!Number.isFinite(value) || value < 0)
      invalid('capacity', 'Edge capacities must be finite and nonnegative.')
    return value
  })
  if (source === undefined || sink === undefined) return null
  if (source === sink)
    invalid('sink', 'Flow source and sink must be different nodes.')

  // Residual network: arc 2e is edge e forward, arc 2e+1 its partner.
  const head: number[] = []
  const cap: number[] = []
  const flow: number[] = []
  const edgeOfArc: number[] = []
  const out: number[][] = graph.nodes.map(() => [])
  const edgeArc = new Int32Array(graph.edges.length).fill(-1)
  for (let e = 0; e < graph.edges.length; e++) {
    const edge = graph.edges[e]
    const s = index.get(edge.sourceKey)
    const t = index.get(edge.targetKey)
    if (s === undefined || t === undefined || s === t) continue
    const both = projection === 'undirected' || !edge.directed
    const c = capacities[e]
    const forward = head.length
    edgeArc[e] = forward
    head.push(t, s)
    cap.push(c, both ? c : 0)
    flow.push(0, 0)
    edgeOfArc.push(e, e)
    out[s].push(forward)
    out[t].push(forward + 1)
  }
  const residual = (arc: number) => cap[arc] - flow[arc]
  // Rounding noise scales with the flow, not with the largest capacity: an
  // "unlimited" edge must not hide the smaller capacities that limit the flow.
  // The widest single route bounds the maximum flow from below.
  const width = new Float64Array(graph.nodes.length)
  width[source] = Infinity
  const widest = createHeap()
  widest.push(source, -Infinity)
  while (widest.size) {
    const current = widest.pop()
    if (current.node === sink) break
    if (-current.cost !== width[current.node]) continue
    for (const arc of out[current.node]) {
      const next = Math.min(width[current.node], cap[arc])
      if (next <= width[head[arc]]) continue
      width[head[arc]] = next
      widest.push(head[arc], -next)
    }
  }
  const epsilon = width[sink] * 1e-12

  let value = 0
  let augmentations = 0
  let edgeVisits = 0
  let budgetHit = false
  const parentArc = new Int32Array(graph.nodes.length)
  const reach = (): boolean => {
    parentArc.fill(-1)
    const seen = new Uint8Array(graph.nodes.length)
    seen[source] = 1
    const queue = [source]
    for (let q = 0; q < queue.length; q++) {
      for (const arc of out[queue[q]]) {
        if (edgeVisits >= maxEdgeVisits) {
          budgetHit = true
          return false
        }
        edgeVisits++
        const next = head[arc]
        if (seen[next] || residual(arc) <= epsilon) continue
        seen[next] = 1
        parentArc[next] = arc
        if (next === sink) return true
        queue.push(next)
      }
    }
    return false
  }
  while (reach()) {
    let bottleneck = Infinity
    for (let node = sink; node !== source; node = head[parentArc[node] ^ 1])
      bottleneck = Math.min(bottleneck, residual(parentArc[node]))
    for (let node = sink; node !== source; node = head[parentArc[node] ^ 1]) {
      flow[parentArc[node]] += bottleneck
      flow[parentArc[node] ^ 1] -= bottleneck
    }
    value += bottleneck
    augmentations++
  }

  const ids = graph.nodes.map((node) => node.id)
  const edgeFlows: EdgeFlow[] = []
  // Net flow per arc direction for decomposition.
  const flowOut: { arc: number; remaining: number }[][] = graph.nodes.map(
    () => []
  )
  for (let e = 0; e < graph.edges.length; e++) {
    const arc = edgeArc[e]
    if (arc < 0) continue
    const net = flow[arc]
    if (Math.abs(net) <= epsilon) continue
    const used = net > 0 ? arc : arc ^ 1
    const from = head[used ^ 1]
    const to = head[used]
    edgeFlows.push(
      Object.freeze({
        edgeId: graph.edges[e].id,
        fromId: ids[from],
        toId: ids[to],
        flow: Math.abs(net),
        capacity: capacities[e]
      })
    )
    flowOut[from].push({ arc: used, remaining: Math.abs(net) })
  }

  const paths: FlowPath[] = []
  const cursor = new Int32Array(graph.nodes.length)
  const advance = (node: number) => {
    const list = flowOut[node]
    while (
      cursor[node] < list.length &&
      list[cursor[node]].remaining <= epsilon
    )
      cursor[node]++
    return cursor[node] < list.length ? list[cursor[node]] : null
  }
  while (advance(source)) {
    const stackNodes = [source]
    const stackArcs: { arc: number; remaining: number }[] = []
    const position = new Map([[source, 0]])
    while (stackNodes[stackNodes.length - 1] !== sink) {
      const node = stackNodes[stackNodes.length - 1]
      const next = advance(node)
      if (!next) {
        // Numerical dead end: drop the arc that led here and back up.
        position.delete(node)
        stackNodes.pop()
        const dead = stackArcs.pop()
        if (!dead) break
        dead.remaining = 0
        continue
      }
      const to = head[next.arc]
      const seenAt = position.get(to)
      if (seenAt !== undefined) {
        // Cancel the circulation; it carries no source → sink value.
        const cycle = [...stackArcs.slice(seenAt), next]
        const amount = Math.min(...cycle.map((item) => item.remaining))
        for (const item of cycle) item.remaining -= amount
        for (const node of stackNodes.splice(seenAt + 1)) position.delete(node)
        stackArcs.splice(seenAt)
        continue
      }
      position.set(to, stackNodes.length)
      stackNodes.push(to)
      stackArcs.push(next)
    }
    if (stackNodes[stackNodes.length - 1] !== sink) continue
    const amount = Math.min(...stackArcs.map((item) => item.remaining))
    for (const item of stackArcs) item.remaining -= amount
    paths.push(
      Object.freeze({
        nodeIds: Object.freeze(stackNodes.map((node) => ids[node])),
        edgeIds: Object.freeze(
          stackArcs.map((item) => graph.edges[edgeOfArc[item.arc]].id)
        ),
        flow: amount
      })
    )
  }

  let minimumCut: MinimumCut | null = null
  if (!budgetHit) {
    const side = new Uint8Array(graph.nodes.length)
    side[source] = 1
    const queue = [source]
    for (let q = 0; q < queue.length; q++)
      for (const arc of out[queue[q]])
        if (!side[head[arc]] && residual(arc) > epsilon) {
          side[head[arc]] = 1
          queue.push(head[arc])
        }
    const cutEdges: GraphId[] = []
    let cutCapacity = 0
    for (let e = 0; e < graph.edges.length; e++) {
      const arc = edgeArc[e]
      if (arc < 0) continue
      const s = head[arc ^ 1]
      const t = head[arc]
      const crosses =
        (side[s] && !side[t] && cap[arc] > 0) ||
        (side[t] && !side[s] && cap[arc ^ 1] > 0)
      if (!crosses) continue
      cutEdges.push(graph.edges[e].id)
      cutCapacity += capacities[e]
    }
    minimumCut = Object.freeze({
      sourceSideNodeIds: Object.freeze(ids.filter((_, i) => side[i])),
      sinkSideNodeIds: Object.freeze(ids.filter((_, i) => !side[i])),
      edgeIds: Object.freeze(cutEdges),
      capacity: cutCapacity
    })
  }

  return Object.freeze({
    sourceId: ids[source],
    sinkId: ids[sink],
    value,
    status: budgetHit ? 'edges' : 'complete',
    augmentations,
    edgeVisits,
    edgeFlows: Object.freeze(edgeFlows),
    paths: Object.freeze(paths),
    minimumCut
  })
}
