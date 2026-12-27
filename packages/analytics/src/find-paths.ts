import type { GraphEdge, GraphId, GraphSnapshot } from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import type { TraversalPath } from './neighborhood.js'
import {
  invalid,
  positiveInteger,
  type PathSearchStatus
} from './paths-and-flows.js'

export interface FindPathsOptions<EdgeData = unknown> {
  /** Directed-edge orientation. Undirected edges can always be crossed both ways. */
  readonly direction?: TraversalDirection
  /** Leaves out every edge for which it returns false. */
  readonly edgeFilter?: (edge: GraphEdge<EdgeData>) => boolean
  /**
   * Whether a path may go on from one edge to the next, in the order of the
   * path. For payments in time order, compare the times of both. It must
   * return the same answer for the same two edges.
   */
  readonly canContinue?: (
    previous: GraphEdge<EdgeData>,
    next: GraphEdge<EdgeData>
  ) => boolean
  /** Most edges in one path; defaults to 6. */
  readonly maxSteps?: number
  /** Number of paths to return; defaults to 10, at most 1000. */
  readonly maxPaths?: number
  /** Total examined pairs of connected edges; defaults to 1000000. */
  readonly maxEdgeVisits?: number
}

export interface FindPathsResult {
  /** Fewest steps first. Parallel edges form distinct paths. */
  readonly paths: readonly TraversalPath[]
  /**
   * `complete`: `maxPaths` paths found, and there may be more. `exhausted`: these
   * are all paths within `maxSteps`. `edges`: the work budget stopped the search.
   * The returned paths are still valid, and none with fewer steps is missing.
   */
  readonly status: PathSearchStatus
  readonly edgeVisits: number
}

interface PartialPath {
  readonly arc: number
  readonly steps: number
  readonly parent: PartialPath | null
}

/**
 * Finds paths whose consecutive edges fit together, for example payments in
 * time order. No path visits a node twice. With the same node as source and
 * target, it finds round trips. Returns null when a node is missing. Self-loops
 * are ignored.
 */
export function findPaths<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  sourceId: GraphId,
  targetId: GraphId,
  options: FindPathsOptions<E> = {}
): FindPathsResult | null {
  const { direction = 'out', edgeFilter, canContinue } = options
  if (!['out', 'in', 'both'].includes(direction))
    invalid('direction', 'Invalid traversal direction.')
  const maxSteps = Math.min(
    positiveInteger(options.maxSteps, 6, 'maxSteps'),
    // No path without repeated nodes is longer.
    Math.max(1, graph.nodes.length)
  )
  const maxPaths = positiveInteger(options.maxPaths, 10, 'maxPaths', 1000)
  const maxEdgeVisits = positiveInteger(
    options.maxEdgeVisits,
    1_000_000,
    'maxEdgeVisits'
  )
  const index = new Map(graph.nodes.map((node, i) => [node.key, i]))
  const source = index.get(String(sourceId))
  const target = index.get(String(targetId))
  if (source === undefined || target === undefined) return null
  const roundTrip = source === target

  // One arc per way in which an edge can be crossed.
  const edgeOf: number[] = []
  const from: number[] = []
  const to: number[] = []
  const leaving: number[][] = graph.nodes.map(() => [])
  const reaching: number[][] = graph.nodes.map(() => [])
  const addArc = (edge: number, start: number, end: number) => {
    leaving[start].push(edgeOf.length)
    reaching[end].push(edgeOf.length)
    edgeOf.push(edge)
    from.push(start)
    to.push(end)
  }
  graph.edges.forEach((edge, e) => {
    const s = index.get(edge.sourceKey)
    const t = index.get(edge.targetKey)
    if (s === undefined || t === undefined || s === t) return
    if (edgeFilter && !edgeFilter(edge)) return
    if (direction !== 'in' || !edge.directed) addArc(e, s, t)
    if (direction !== 'out' || !edge.directed) addArc(e, t, s)
  })

  // Fewest steps from the source, without the condition. This is cheap and rules
  // out most of a large graph.
  const fromSource = new Float64Array(graph.nodes.length).fill(Infinity)
  fromSource[source] = 0
  const reached = [source]
  for (const node of reached)
    for (const arc of leaving[node])
      if (fromSource[to[arc]] === Infinity) {
        fromSource[to[arc]] = fromSource[node] + 1
        reached.push(to[arc])
      }

  let edgeVisits = 0
  let budgetHit = false
  /** True when `next` may follow `previous`. Counts as work. */
  const fits = (previous: number, next: number) => {
    edgeVisits++
    return (
      edgeOf[previous] !== edgeOf[next] &&
      (canContinue?.(
        graph.edges[edgeOf[previous]],
        graph.edges[edgeOf[next]]
      ) ??
        true)
    )
  }

  // Backwards from the target: the fewest steps that remain after each arc. The
  // search from the source then never enters a part that cannot reach the target.
  const rest = new Float64Array(edgeOf.length).fill(Infinity)
  const queue: number[] = []
  for (const arc of reaching[target])
    if (fromSource[from[arc]] + 1 <= maxSteps) {
      rest[arc] = 0
      queue.push(arc)
    }
  // The other half stays for the paths themselves.
  const backwardBudget = Math.ceil(maxEdgeVisits / 2)
  backward: for (const next of queue) {
    const node = from[next]
    // A path begins at the source and ends at the target, but never passes them.
    if (node === source || node === target) continue
    for (const arc of reaching[node]) {
      const steps = rest[next] + 1
      if (
        rest[arc] !== Infinity ||
        fromSource[from[arc]] + 1 + steps > maxSteps
      )
        continue
      if (edgeVisits >= backwardBudget) {
        budgetHit = true
        break backward
      }
      if (!fits(arc, next)) continue
      rest[arc] = steps
      queue.push(arc)
    }
  }

  // Forwards in order of the fewest steps that a path can have in total.
  const waiting: PartialPath[][] = []
  const wait = (partial: PartialPath) => {
    const total = partial.steps + rest[partial.arc]
    if (total <= maxSteps) (waiting[total] ??= []).push(partial)
  }
  const visits = (partial: PartialPath | null, node: number) => {
    if (node === source) return !roundTrip
    for (let step = partial; step; step = step.parent)
      if (to[step.arc] === node) return true
    return false
  }
  // The last one in is the first one out, so add them in reverse.
  for (const arc of leaving[source].slice().reverse())
    wait({ arc, steps: 1, parent: null })
  const paths: TraversalPath[] = []
  forward: for (let total = 1; total <= maxSteps; total++) {
    for (let partial; (partial = waiting[total]?.pop());) {
      const node = to[partial.arc]
      if (node === target) {
        paths.push(toPath(partial))
        if (paths.length === maxPaths) break forward
        continue
      }
      const following = leaving[node]
      for (let i = following.length - 1; i >= 0; i--) {
        const arc = following[i]
        if (
          partial.steps + 1 + rest[arc] > maxSteps ||
          visits(partial, to[arc])
        )
          continue
        if (edgeVisits >= maxEdgeVisits) {
          budgetHit = true
          break forward
        }
        if (fits(partial.arc, arc))
          wait({ arc, steps: partial.steps + 1, parent: partial })
      }
    }
  }

  function toPath(last: PartialPath): TraversalPath {
    const nodeIds: GraphId[] = []
    const edgeIds: GraphId[] = []
    for (let step: PartialPath | null = last; step; step = step.parent) {
      nodeIds.push(graph.nodes[to[step.arc]].id)
      edgeIds.push(graph.edges[edgeOf[step.arc]].id)
    }
    nodeIds.push(graph.nodes[source!].id)
    return Object.freeze({
      nodeIds: Object.freeze(nodeIds.reverse()),
      edgeIds: Object.freeze(edgeIds.reverse())
    })
  }

  return Object.freeze({
    paths: Object.freeze(paths),
    status: budgetHit
      ? 'edges'
      : paths.length === maxPaths
        ? 'complete'
        : 'exhausted',
    edgeVisits
  })
}
