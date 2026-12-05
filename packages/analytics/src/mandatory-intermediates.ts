import type { GraphId, GraphSnapshot } from '@graphspotlight/core'

/** Options for one directed source-to-target investigation. */
export interface MandatoryIntermediatesOptions {
  /** Nonnegative safe integer. Default 100,000 units across all passes. */
  readonly maxWork?: number
}

/** A complete answer or a diagnostic without a partial list. */
export type MandatoryIntermediatesResult = {
  readonly graphVersion: number
  /** Original stored ID, or null if the endpoint was missing or not resolved. */
  readonly sourceId: GraphId | null
  /** Original stored ID, or null if the endpoint was missing or not resolved. */
  readonly targetId: GraphId | null
  readonly work: number
} & (
  | {
      readonly status: 'complete'
      /** All mandatory inner nodes in snapshot order, possibly empty. */
      readonly mandatoryNodeIds: readonly GraphId[]
      /** Snapshot topology used by {@link getMandatoryIntermediatesStaleness}. */
      readonly topology: string
    }
  | { readonly status: 'missing-endpoint' }
  | { readonly status: 'same-endpoint' }
  | { readonly status: 'unreachable' }
  | { readonly status: 'undirected' }
  | { readonly status: 'budget-exceeded' }
)

const budgetExceeded = Symbol('mandatory intermediates work limit')

function topologyOf(graph: GraphSnapshot): string {
  return JSON.stringify([
    graph.nodes.map(({ key, id }) => [key, id]),
    graph.edges.map(({ key, id, sourceKey, targetKey, directed }) => [
      key,
      id,
      sourceKey,
      targetKey,
      directed
    ])
  ])
}

/**
 * Finds the inner nodes visited by every directed path from source to target.
 * Pass the source or visible snapshot that defines the question. Undirected
 * edges are rejected. Loops and parallel edges do not alter the result.
 *
 * The result describes reachability in the supplied graph. Work counts
 * indexing, DFS steps, dominator passes and chain steps, and output.
 */
export function analyzeMandatoryIntermediates<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  source: GraphId,
  target: GraphId,
  options: MandatoryIntermediatesOptions = {}
): MandatoryIntermediatesResult {
  const maxWork = options.maxWork ?? 100_000
  if (!Number.isSafeInteger(maxWork) || maxWork < 0)
    throw new RangeError('maxWork must be a nonnegative safe integer.')

  const { nodes, edges, version: graphVersion } = graph
  let work = 0
  let sourceId: GraphId | null = null
  let targetId: GraphId | null = null
  function spend(units = 1) {
    if (units > maxWork - work) throw budgetExceeded
    work += units
  }
  function stop(
    status: Exclude<MandatoryIntermediatesResult['status'], 'complete'>
  ) {
    return Object.freeze({ status, graphVersion, sourceId, targetId, work })
  }

  try {
    spend(nodes.length + edges.length)
    const index = new Map(nodes.map(({ key }, i) => [key, i]))
    const from = index.get(String(source))
    const to = index.get(String(target))
    sourceId = from === undefined ? null : nodes[from].id
    targetId = to === undefined ? null : nodes[to].id
    if (from === undefined || to === undefined) return stop('missing-endpoint')
    if (from === to) return stop('same-endpoint')

    const successors: number[][] = nodes.map(() => [])
    const predecessors: number[][] = nodes.map(() => [])
    for (const edge of edges) {
      if (!edge.directed) return stop('undirected')
      const start = index.get(edge.sourceKey)
      const finish = index.get(edge.targetKey)
      if (start === undefined || finish === undefined || start === finish)
        continue
      successors[start].push(finish)
      predecessors[finish].push(start)
    }

    // Reverse DFS postorder puts a tree predecessor before each reachable node.
    const seen = new Uint8Array(nodes.length)
    seen[from] = 1
    const stack = [{ node: from, next: 0 }]
    const order: number[] = []
    while (stack.length) {
      spend()
      const frame = stack[stack.length - 1]
      const next = successors[frame.node][frame.next++]
      if (next === undefined) {
        order.push(frame.node)
        stack.pop()
      } else if (!seen[next]) {
        seen[next] = 1
        stack.push({ node: next, next: 0 })
      }
    }
    if (!seen[to]) return stop('unreachable')
    spend(order.length)
    order.reverse()

    const rank = new Int32Array(nodes.length)
    const parent = new Int32Array(nodes.length).fill(-1)
    order.forEach((node, position) => (rank[node] = position))
    parent[from] = from

    // Intersect already known dominator chains in reverse postorder. Repeat
    // until all reachable nodes have stable immediate dominators.
    function intersect(a: number, b: number): number {
      while (a !== b) {
        spend()
        if (rank[a] > rank[b]) a = parent[a]
        else b = parent[b]
      }
      return a
    }

    let changed = true
    while (changed) {
      changed = false
      for (let position = 1; position < order.length; position += 1) {
        const node = order[position]
        spend(1 + predecessors[node].length)
        let dominator = -1
        for (const predecessor of predecessors[node]) {
          if (parent[predecessor] < 0) continue
          dominator =
            dominator < 0 ? predecessor : intersect(dominator, predecessor)
        }
        if (parent[node] !== dominator) {
          parent[node] = dominator
          changed = true
        }
      }
    }

    const mandatory = new Set<number>()
    for (let node = parent[to]; node !== from; node = parent[node]) {
      spend()
      mandatory.add(node)
    }
    spend(nodes.length + edges.length)
    return Object.freeze({
      status: 'complete',
      graphVersion,
      sourceId,
      targetId,
      work,
      topology: topologyOf(graph),
      mandatoryNodeIds: Object.freeze(
        nodes.filter((_, i) => mandatory.has(i)).map(({ id }) => id)
      )
    })
  } catch (error) {
    if (error === budgetExceeded) return stop('budget-exceeded')
    throw error
  }
}

/** Recheck a complete result against its source or visible snapshot before displaying it. */
export function getMandatoryIntermediatesStaleness(
  result: Extract<MandatoryIntermediatesResult, { status: 'complete' }>,
  graph: GraphSnapshot
): 'current' | 'stale' {
  return result.graphVersion === graph.version &&
    result.topology === topologyOf(graph)
    ? 'current'
    : 'stale'
}
