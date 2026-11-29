import {
  GraphError,
  type GraphId,
  type GraphSnapshot
} from '@graphspotlight/core'

export interface NeighborhoodTraversalOptions {
  /** Directed-edge orientation. Undirected edges can always be crossed both ways. */
  readonly direction?: 'out' | 'in' | 'both'
  /** Inclusive hop limit; defaults to 2. */
  readonly maxDepth?: number
  /** Maximum discovered nodes, including the root; defaults to 1000. */
  readonly maxNodes?: number
  /** Maximum examined adjacency entries, including loops and repeats; defaults to 10000. */
  readonly maxEdgeVisits?: number
}

export type TraversalLimitReason = 'depth' | 'nodes' | 'edges'

export interface NeighborhoodVisit {
  readonly nodeId: GraphId
  readonly depth: number
  readonly parentNodeId: GraphId | null
  readonly parentEdgeId: GraphId | null
}

export interface NeighborhoodTraversalResult {
  /** Diagnostic version, not an engine visible-view freshness token. */
  readonly graphVersion: number
  readonly rootId: GraphId | null
  readonly visits: readonly NeighborhoodVisit[]
  readonly edgeVisits: number
  readonly truncated: boolean
  readonly limitReasons: readonly TraversalLimitReason[]
}

export interface TraversalPath {
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
}

type Arc = { readonly targetKey: string; readonly edgeId: GraphId }

/**
 * Discover a bounded neighborhood in BFS order, with minimum hop distances and
 * one exact parent edge per node. Input index construction still costs O(V + E);
 * limits bound result size and traversal work, not total elapsed time.
 */
export function traverseNeighborhood<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  startNodeId: GraphId,
  options: NeighborhoodTraversalOptions = {}
): NeighborhoodTraversalResult {
  const { direction, maxDepth, maxNodes, maxEdgeVisits } =
    validateOptions(options)
  const nodes = new Map(graph.nodes.map((node) => [node.key, node]))
  const root = validId(startNodeId) ? nodes.get(String(startNodeId)) : undefined
  const visits: NeighborhoodVisit[] = []
  const limits = new Set<TraversalLimitReason>()
  let edgeVisits = 0
  const finish = (): NeighborhoodTraversalResult =>
    Object.freeze({
      graphVersion: graph.version,
      rootId: root?.id ?? null,
      visits: Object.freeze(visits),
      edgeVisits,
      truncated: limits.size > 0,
      limitReasons: Object.freeze(
        (['depth', 'nodes', 'edges'] as const).filter((reason) =>
          limits.has(reason)
        )
      )
    })
  if (root === undefined) return finish()

  const adjacency = new Map<string, Arc[]>(
    graph.nodes.map((node) => [node.key, []])
  )
  for (const edge of graph.edges) {
    const source = nodes.get(edge.sourceKey)
    const target = nodes.get(edge.targetKey)
    if (source === undefined || target === undefined) continue
    if (source.key === target.key) {
      adjacency
        .get(source.key)
        ?.push({ targetKey: target.key, edgeId: edge.id })
      continue
    }
    if (direction !== 'in' || !edge.directed) {
      adjacency
        .get(source.key)
        ?.push({ targetKey: target.key, edgeId: edge.id })
    }
    if (direction !== 'out' || !edge.directed) {
      adjacency
        .get(target.key)
        ?.push({ targetKey: source.key, edgeId: edge.id })
    }
  }

  visits.push(
    Object.freeze({
      nodeId: root.id,
      depth: 0,
      parentNodeId: null,
      parentEdgeId: null
    })
  )
  const discovered = new Set([root.key])
  for (let cursor = 0; cursor < visits.length; cursor += 1) {
    const current = visits[cursor]
    for (const arc of adjacency.get(String(current.nodeId)) ?? []) {
      if (edgeVisits === maxEdgeVisits) {
        limits.add('edges')
        return finish()
      }
      edgeVisits += 1
      if (discovered.has(arc.targetKey)) continue
      if (current.depth === maxDepth) {
        limits.add('depth')
        continue
      }
      if (visits.length === maxNodes) {
        limits.add('nodes')
        return finish()
      }
      const target = nodes.get(arc.targetKey)
      if (target === undefined) continue
      discovered.add(target.key)
      visits.push(
        Object.freeze({
          nodeId: target.id,
          depth: current.depth + 1,
          parentNodeId: current.nodeId,
          parentEdgeId: arc.edgeId
        })
      )
    }
  }
  return finish()
}

/** Reconstruct one traversal-tree path, or null for an absent target or invalid parent chain. */
export function getTraversalPath(
  result: NeighborhoodTraversalResult,
  targetId: GraphId
): TraversalPath | null {
  if (result.rootId === null || !validId(result.rootId) || !validId(targetId))
    return null
  const records = new Map<string, NeighborhoodVisit>()
  for (const visit of result.visits) {
    if (!validId(visit.nodeId) || records.has(String(visit.nodeId))) return null
    records.set(String(visit.nodeId), visit)
  }
  let current = records.get(String(targetId))
  const nodeIds: GraphId[] = []
  const edgeIds: GraphId[] = []
  const seen = new Set<string>()
  while (current !== undefined) {
    const key = String(current.nodeId)
    if (
      seen.has(key) ||
      !Number.isSafeInteger(current.depth) ||
      current.depth < 0
    )
      return null
    seen.add(key)
    nodeIds.push(current.nodeId)
    if (current.depth === 0) {
      if (
        key !== String(result.rootId) ||
        current.parentNodeId !== null ||
        current.parentEdgeId !== null
      )
        return null
      return Object.freeze({
        nodeIds: Object.freeze(nodeIds.reverse()),
        edgeIds: Object.freeze(edgeIds.reverse())
      })
    }
    if (
      current.parentNodeId === null ||
      current.parentEdgeId === null ||
      !validId(current.parentNodeId) ||
      !validId(current.parentEdgeId)
    )
      return null
    const parent: NeighborhoodVisit | undefined = records.get(
      String(current.parentNodeId)
    )
    if (parent === undefined || parent.depth !== current.depth - 1) return null
    edgeIds.push(current.parentEdgeId)
    current = parent
  }
  return null
}

function validId(id: GraphId): boolean {
  return (
    typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))
  )
}

function validateOptions(
  options: NeighborhoodTraversalOptions
): Required<NeighborhoodTraversalOptions> {
  if (options === null || typeof options !== 'object' || Array.isArray(options))
    invalidOption('options')
  const {
    direction = 'out',
    maxDepth = 2,
    maxNodes = 1000,
    maxEdgeVisits = 10000
  } = options
  if (direction !== 'out' && direction !== 'in' && direction !== 'both')
    invalidOption('direction')
  for (const [name, value, minimum] of [
    ['maxDepth', maxDepth, 0],
    ['maxNodes', maxNodes, 1],
    ['maxEdgeVisits', maxEdgeVisits, 0]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < minimum) invalidOption(name)
  }
  return { direction, maxDepth, maxNodes, maxEdgeVisits }
}

function invalidOption(field: string): never {
  throw new GraphError([
    {
      code: 'INVALID_GRAPH',
      itemType: 'graph',
      field,
      message: `Invalid neighborhood traversal ${field}.`
    }
  ])
}
