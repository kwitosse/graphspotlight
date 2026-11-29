import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import type { TraversalDirection } from './index.js'
import type { TraversalPath } from './neighborhood.js'

/**
 * A hypothetical removal. Nothing is mutated: the analysis reads the canonical
 * snapshot and evaluates reachability as if these items were absent.
 */
export interface WhatIfScenario {
  /** Human-readable hypothesis repeated in every result, e.g. "Primary DB offline". */
  readonly hypothesis: string
  readonly removedNodeIds?: readonly GraphId[]
  readonly removedEdgeIds?: readonly GraphId[]
}

export interface WhatIfOptions {
  /** Reachability origins, e.g. the entry point whose dependencies are checked. */
  readonly roots: readonly GraphId[]
  /** `out` follows edges forward, `in` backward, `both` ignores direction. Default `out`. */
  readonly direction?: TraversalDirection
  /** Upper bound on node and arc visits across all passes. Default 100 000. */
  readonly maxWork?: number
  /** Upper bound on returned path evidence entries. Default 20. */
  readonly maxEvidence?: number
}

export interface WhatIfReachability {
  /** Reachable nodes (roots included) in snapshot order. */
  readonly reachableNodeIds: readonly GraphId[]
  /** Weakly connected components among the nodes that exist in this state. */
  readonly componentCount: number
}

export interface WhatIfEvidence {
  readonly nodeId: GraphId
  /** `lost`: no route remains. `rerouted`: the baseline route crossed a removed item but another route exists. */
  readonly kind: 'lost' | 'rerouted'
  /** Shortest baseline route (by hop count) from the nearest root. */
  readonly baselinePath: TraversalPath
  /** Shortest remaining route in the scenario, or null when the node became unreachable. */
  readonly alternativePath: TraversalPath | null
}

export interface WhatIfAnalysis {
  readonly status: 'complete' | 'budget-exceeded'
  readonly message: string
  readonly hypothesis: string
  readonly direction: TraversalDirection
  /** Source version the result was computed from (the data state it describes). */
  readonly sourceVersion: number
  /** Topology fingerprint used by {@link getWhatIfStaleness}. */
  readonly topology: string
  readonly roots: readonly GraphId[]
  readonly removedNodeIds: readonly GraphId[]
  readonly removedEdgeIds: readonly GraphId[]
  /** Edges that disappear because one of their endpoints was removed. */
  readonly detachedEdgeIds: readonly GraphId[]
  /** Requested ids that do not exist in the snapshot; they are ignored. */
  readonly unknownIds: {
    readonly nodes: readonly GraphId[]
    readonly edges: readonly GraphId[]
    readonly roots: readonly GraphId[]
  }
  readonly baseline: WhatIfReachability
  readonly scenario: WhatIfReachability
  /** Reachable in the baseline, unreachable in the scenario (removed nodes excluded). */
  readonly lostNodeIds: readonly GraphId[]
  /** Still reachable, but the baseline route crossed a removed node or edge. */
  readonly reroutedNodeIds: readonly GraphId[]
  readonly evidence: readonly WhatIfEvidence[]
  readonly evidenceTruncated: boolean
  readonly work: number
}

type Arc = { readonly target: string; readonly edgeKey: string }
type Tree = Map<
  string,
  { readonly node: string; readonly edgeKey: string } | null
>

class BudgetExceeded extends Error {}

const DEFAULT_MAX_WORK = 100_000
const DEFAULT_MAX_EVIDENCE = 20

/**
 * Topology fingerprint shared by the result and the staleness check. Positions,
 * labels and data are deliberately excluded: moving a node does not change
 * reachability.
 */
function topologyOf(graph: GraphSnapshot): string {
  return JSON.stringify([
    graph.nodes.map((node) => node.key),
    graph.edges.map((edge) => [
      edge.key,
      edge.sourceKey,
      edge.targetKey,
      edge.directed
    ])
  ])
}

/**
 * Compare reachability from `roots` before and after a hypothetical removal of
 * nodes and edges. The canonical snapshot is never changed; the result lists
 * lost and rerouted nodes with baseline and alternative path evidence.
 *
 * Reachability is structural: it says whether a route exists in the modelled
 * graph, not whether a real system fails or degrades.
 */
export function analyzeWhatIf<N = unknown, E = unknown>(
  graph: GraphSnapshot<N, E>,
  scenario: WhatIfScenario,
  options: WhatIfOptions
): WhatIfAnalysis {
  const direction = options.direction ?? 'out'
  if (!['out', 'in', 'both'].includes(direction))
    throw new TypeError('What-if direction must be out, in or both.')
  if (!Array.isArray(options.roots) || options.roots.length === 0)
    throw new TypeError('What-if analysis needs at least one root.')
  const maxWork = options.maxWork ?? DEFAULT_MAX_WORK
  const maxEvidence = options.maxEvidence ?? DEFAULT_MAX_EVIDENCE
  if (!Number.isInteger(maxWork) || maxWork < 1)
    throw new RangeError('maxWork must be a positive integer.')
  if (!Number.isInteger(maxEvidence) || maxEvidence < 0)
    throw new RangeError('maxEvidence must be a nonnegative integer.')
  if (typeof scenario.hypothesis !== 'string' || !scenario.hypothesis.trim())
    throw new TypeError('A what-if scenario needs a hypothesis.')

  const nodeIdByKey = new Map(graph.nodes.map((n) => [n.key, n.id] as const))
  const edgeIdByKey = new Map(graph.edges.map((e) => [e.key, e.id] as const))
  const split = (
    ids: readonly GraphId[],
    known: ReadonlyMap<string, GraphId>
  ) => {
    const found: string[] = [],
      unknown: GraphId[] = []
    for (const id of new Set(ids ?? [])) {
      if (known.has(String(id))) found.push(String(id))
      else unknown.push(id)
    }
    return { found, unknown }
  }
  const removedNodes = split(scenario.removedNodeIds ?? [], nodeIdByKey)
  const removedEdges = split(scenario.removedEdgeIds ?? [], edgeIdByKey)
  const roots = split(options.roots, nodeIdByKey)
  const removedNodeKeys = new Set(removedNodes.found)
  const removedEdgeKeys = new Set(removedEdges.found)
  const detachedEdgeKeys: readonly string[] = graph.edges
    .filter(
      (edge) =>
        !removedEdgeKeys.has(edge.key) &&
        (removedNodeKeys.has(edge.sourceKey) ||
          removedNodeKeys.has(edge.targetKey))
    )
    .map((edge) => edge.key)
  const detached = new Set(detachedEdgeKeys)

  let work = 0
  const spend = (units = 1) => {
    work += units
    if (work > maxWork) throw new BudgetExceeded()
  }

  const buildArcs = (
    traversal: TraversalDirection,
    includeEdge: (key: string) => boolean
  ) => {
    const arcs = new Map<string, Arc[]>()
    for (const node of graph.nodes) arcs.set(node.key, [])
    for (const edge of graph.edges) {
      spend()
      if (!includeEdge(edge.key)) continue
      const from = arcs.get(edge.sourceKey),
        to = arcs.get(edge.targetKey)
      if (!from || !to) continue
      const reciprocal = traversal === 'both' || !edge.directed
      if (traversal !== 'in' || reciprocal)
        from.push({ target: edge.targetKey, edgeKey: edge.key })
      if (traversal === 'in' || reciprocal)
        to.push({ target: edge.sourceKey, edgeKey: edge.key })
    }
    return arcs
  }
  const search = (
    arcs: ReadonlyMap<string, readonly Arc[]>,
    starts: readonly string[],
    nodeAllowed: (key: string) => boolean
  ): Tree => {
    const tree: Tree = new Map()
    const queue: string[] = []
    for (const start of starts)
      if (nodeAllowed(start) && !tree.has(start)) {
        tree.set(start, null)
        queue.push(start)
      }
    for (let i = 0; i < queue.length; i++) {
      spend()
      for (const arc of arcs.get(queue[i]) ?? []) {
        spend()
        if (tree.has(arc.target) || !nodeAllowed(arc.target)) continue
        tree.set(arc.target, { node: queue[i], edgeKey: arc.edgeKey })
        queue.push(arc.target)
      }
    }
    return tree
  }
  const pathTo = (tree: Tree, key: string): TraversalPath => {
    const nodeIds: GraphId[] = [],
      edgeIds: GraphId[] = []
    let cursor: string | undefined = key
    while (cursor !== undefined) {
      spend()
      nodeIds.push(nodeIdByKey.get(cursor)!)
      const parent = tree.get(cursor)
      if (!parent) break
      edgeIds.push(edgeIdByKey.get(parent.edgeKey)!)
      cursor = parent.node
    }
    return Object.freeze({
      nodeIds: Object.freeze(nodeIds.reverse()),
      edgeIds: Object.freeze(edgeIds.reverse())
    })
  }
  const pathKeysCrossRemoval = (tree: Tree, key: string) => {
    let cursor: string | undefined = key
    while (cursor !== undefined) {
      spend()
      if (removedNodeKeys.has(cursor)) return true
      const parent = tree.get(cursor)
      if (!parent) return false
      if (removedEdgeKeys.has(parent.edgeKey) || detached.has(parent.edgeKey))
        return true
      cursor = parent.node
    }
    return false
  }

  const toIds = (keys: Iterable<string>) =>
    Object.freeze([...keys].map((key) => nodeIdByKey.get(key)!))
  const base = {
    hypothesis: scenario.hypothesis,
    direction,
    sourceVersion: graph.version,
    topology: topologyOf(graph),
    roots: toIds(roots.found),
    removedNodeIds: toIds(removedNodes.found),
    removedEdgeIds: Object.freeze(
      removedEdges.found.map((key) => edgeIdByKey.get(key)!)
    ),
    detachedEdgeIds: Object.freeze(
      detachedEdgeKeys.map((key) => edgeIdByKey.get(key)!)
    ),
    unknownIds: Object.freeze({
      nodes: Object.freeze(removedNodes.unknown),
      edges: Object.freeze(removedEdges.unknown),
      roots: Object.freeze(roots.unknown)
    })
  }

  try {
    const everyEdge = () => true
    const keptEdge = (key: string) =>
      !removedEdgeKeys.has(key) && !detached.has(key)
    const everyNode = () => true
    const keptNode = (key: string) => !removedNodeKeys.has(key)
    const countComponents = (
      arcs: ReadonlyMap<string, readonly Arc[]>,
      nodeAllowed: (key: string) => boolean
    ) => {
      const seen = new Set<string>()
      let count = 0
      for (const node of graph.nodes) {
        if (seen.has(node.key) || !nodeAllowed(node.key)) continue
        count++
        for (const key of search(arcs, [node.key], nodeAllowed).keys())
          seen.add(key)
      }
      return count
    }

    const baselineTree = search(
      buildArcs(direction, everyEdge),
      roots.found,
      everyNode
    )
    const scenarioTree = search(
      buildArcs(direction, keptEdge),
      roots.found,
      keptNode
    )
    const baselineComponents = countComponents(
      buildArcs('both', everyEdge),
      everyNode
    )
    const scenarioComponents = countComponents(
      buildArcs('both', keptEdge),
      keptNode
    )

    const lost: string[] = [],
      rerouted: string[] = []
    for (const node of graph.nodes) {
      if (!baselineTree.has(node.key) || removedNodeKeys.has(node.key)) continue
      if (!scenarioTree.has(node.key)) lost.push(node.key)
      else if (pathKeysCrossRemoval(baselineTree, node.key))
        rerouted.push(node.key)
    }
    const evidence: WhatIfEvidence[] = []
    for (const [kind, keys] of [
      ['lost', lost],
      ['rerouted', rerouted]
    ] as const)
      for (const key of keys) {
        if (evidence.length >= maxEvidence) break
        evidence.push(
          Object.freeze({
            nodeId: nodeIdByKey.get(key)!,
            kind,
            baselinePath: pathTo(baselineTree, key),
            alternativePath: kind === 'lost' ? null : pathTo(scenarioTree, key)
          })
        )
      }
    const inGraphOrder = (tree: Tree) =>
      graph.nodes.filter((node) => tree.has(node.key)).map((node) => node.key)
    const message =
      roots.found.length === 0
        ? 'None of the roots exist in this graph; nothing is reachable.'
        : roots.found.every((key) => removedNodeKeys.has(key))
          ? `Every root is removed in "${scenario.hypothesis}"; nothing stays reachable.`
          : lost.length === 0
            ? `"${scenario.hypothesis}": every node reachable before stays reachable (${String(rerouted.length)} rerouted).`
            : `"${scenario.hypothesis}": ${String(lost.length)} of ${String(baselineTree.size - roots.found.length)} reachable nodes lose every route; ${String(rerouted.length)} rerouted.`
    return Object.freeze({
      ...base,
      status: 'complete' as const,
      message,
      baseline: Object.freeze({
        reachableNodeIds: toIds(inGraphOrder(baselineTree)),
        componentCount: baselineComponents
      }),
      scenario: Object.freeze({
        reachableNodeIds: toIds(inGraphOrder(scenarioTree)),
        componentCount: scenarioComponents
      }),
      lostNodeIds: toIds(lost),
      reroutedNodeIds: toIds(rerouted),
      evidence: Object.freeze(evidence),
      evidenceTruncated: evidence.length < lost.length + rerouted.length,
      work
    })
  } catch (error) {
    if (!(error instanceof BudgetExceeded)) throw error
    const empty = Object.freeze({
      reachableNodeIds: Object.freeze([]),
      componentCount: 0
    })
    return Object.freeze({
      ...base,
      status: 'budget-exceeded' as const,
      message: `Stopped after ${String(maxWork)} work units; no partial result is reported. Narrow the graph or raise maxWork.`,
      baseline: empty,
      scenario: empty,
      lostNodeIds: Object.freeze([]),
      reroutedNodeIds: Object.freeze([]),
      evidence: Object.freeze([]),
      evidenceTruncated: false,
      work
    })
  }
}

/**
 * Stale policy: a what-if result describes the topology it was computed from.
 * Adding or removing nodes or edges, or rewiring an edge, makes it stale and
 * the caller should recompute or discard it. Moving nodes or editing data does
 * not, because reachability does not depend on them.
 */
export function getWhatIfStaleness(
  result: Pick<WhatIfAnalysis, 'topology'>,
  graph: GraphSnapshot
): 'current' | 'stale' {
  return result.topology === topologyOf(graph) ? 'current' : 'stale'
}
