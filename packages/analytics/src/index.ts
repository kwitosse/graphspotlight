import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphora/core'

export const analyticsPackageName = '@graphora/analytics'

export { minimumSpanningForest } from './spanning-forest.js'
export type {
  MinimumSpanningForestOptions,
  MinimumSpanningForest,
  SpanningForestComponent
} from './spanning-forest.js'

export {
  investigateGraph,
  projectGraphInvestigation
} from './investigations.js'
export type {
  InvestigationScope,
  GraphInvestigationRequest,
  GraphInvestigationRow,
  GraphInvestigationResult,
  GraphInvestigationProjection
} from './investigations.js'

export const analyticsPackageArea = 'analytics'

export const analyticsPackageDependencies = ['@graphora/core'] as const

export type TraversalDirection = 'out' | 'in' | 'both'

export interface DegreeMetrics {
  readonly nodeId: GraphId
  readonly inDegree: number
  readonly outDegree: number
  readonly degree: number
}

export interface GraphAnalysisIndex<NodeData = unknown, EdgeData = unknown> {
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
  readonly nodeIds: readonly GraphId[]
  readonly nodeById: ReadonlyMap<GraphId, GraphNode<NodeData>>
  readonly outgoing: ReadonlyMap<GraphId, readonly GraphId[]>
  readonly incoming: ReadonlyMap<GraphId, readonly GraphId[]>
  readonly incident: ReadonlyMap<GraphId, readonly GraphId[]>
}

export interface TraversalOptions {
  readonly direction?: TraversalDirection
}

export function createGraphAnalysisIndex<
  NodeData = unknown,
  EdgeData = unknown
>(
  graph: GraphSnapshot<NodeData, EdgeData>
): GraphAnalysisIndex<NodeData, EdgeData> {
  const nodeById = new Map<GraphId, GraphNode<NodeData>>()
  const nodeByKey = new Map(
    graph.nodes.map((node) => [node.key, node] as const)
  )
  const outgoing = new Map<GraphId, GraphId[]>()
  const incoming = new Map<GraphId, GraphId[]>()
  const incident = new Map<GraphId, GraphId[]>()
  const nodeIds = graph.nodes.map((node) => node.id)

  for (const node of graph.nodes) {
    nodeById.set(node.id, node)
    outgoing.set(node.id, [])
    incoming.set(node.id, [])
    incident.set(node.id, [])
  }

  for (const edge of graph.edges) {
    const source = nodeByKey.get(edge.sourceKey)
    const target = nodeByKey.get(edge.targetKey)
    if (!source || !target) {
      continue
    }

    outgoing.get(source.id)?.push(target.id)
    incoming.get(target.id)?.push(source.id)
    incident.get(source.id)?.push(target.id)

    if (source.key !== target.key) {
      incident.get(target.id)?.push(source.id)
    }

    if (!edge.directed) {
      outgoing.get(target.id)?.push(source.id)
      incoming.get(source.id)?.push(target.id)
    }
  }

  return {
    nodes: graph.nodes,
    edges: graph.edges,
    nodeIds,
    nodeById,
    outgoing,
    incoming,
    incident
  }
}

export function createDegreeMetrics<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>
): readonly DegreeMetrics[] {
  const metrics = new Map<GraphId, { inDegree: number; outDegree: number }>()
  const nodeByKey = new Map(
    graph.nodes.map((node) => [node.key, node] as const)
  )

  for (const node of graph.nodes) {
    metrics.set(node.id, { inDegree: 0, outDegree: 0 })
  }

  for (const edge of graph.edges) {
    const sourceNode = nodeByKey.get(edge.sourceKey)
    const targetNode = nodeByKey.get(edge.targetKey)
    const sourceMetrics = sourceNode ? metrics.get(sourceNode.id) : undefined
    const targetMetrics = targetNode ? metrics.get(targetNode.id) : undefined

    if (!sourceMetrics || !targetMetrics) {
      continue
    }

    sourceMetrics.outDegree += 1
    targetMetrics.inDegree += 1

    if (!edge.directed) {
      targetMetrics.outDegree += 1
      sourceMetrics.inDegree += 1
    }
  }

  return graph.nodes.map((node) => {
    const nodeMetrics = metrics.get(node.id) ?? { inDegree: 0, outDegree: 0 }

    return {
      nodeId: node.id,
      inDegree: nodeMetrics.inDegree,
      outDegree: nodeMetrics.outDegree,
      degree: nodeMetrics.inDegree + nodeMetrics.outDegree
    }
  })
}

export function createWeaklyConnectedComponents<
  NodeData = unknown,
  EdgeData = unknown
>(graph: GraphSnapshot<NodeData, EdgeData>): readonly (readonly GraphId[])[] {
  const index = createGraphAnalysisIndex(graph)
  const visited = new Set<GraphId>()
  const components: GraphId[][] = []

  for (const nodeId of index.nodeIds) {
    if (visited.has(nodeId)) {
      continue
    }

    const component = breadthFirstSearch(index, nodeId, 'both', visited)
    components.push(component)
  }

  return components
}

export function breadthFirstTraversal<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  startNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] {
  const index = createGraphAnalysisIndex(graph)
  const startNode = index.nodes.find((node) => node.key === String(startNodeId))

  if (!startNode) {
    return []
  }

  return breadthFirstSearch(
    index,
    startNode.id,
    options.direction ?? 'out',
    new Set()
  )
}

export function shortestPath<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  sourceNodeId: GraphId,
  targetNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] | null {
  const index = createGraphAnalysisIndex(graph)
  const sourceNode = index.nodes.find(
    (node) => node.key === String(sourceNodeId)
  )
  const targetNode = index.nodes.find(
    (node) => node.key === String(targetNodeId)
  )

  if (!sourceNode || !targetNode) {
    return null
  }

  if (sourceNode.key === targetNode.key) {
    return [sourceNode.id]
  }

  const direction = options.direction ?? 'out'
  const queue: GraphId[] = [sourceNode.id]
  const visited = new Set<GraphId>([sourceNode.id])
  const previous = new Map<GraphId, GraphId>()

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const currentId = queue[cursor]

    for (const neighborId of neighborsForDirection(
      index,
      currentId,
      direction
    )) {
      if (visited.has(neighborId)) {
        continue
      }

      visited.add(neighborId)
      previous.set(neighborId, currentId)

      if (String(neighborId) === targetNode.key) {
        return buildPath(previous, sourceNode.id, targetNode.id)
      }

      queue.push(neighborId)
    }
  }

  return null
}

function breadthFirstSearch(
  index: GraphAnalysisIndex,
  startNodeId: GraphId,
  direction: TraversalDirection,
  visited: Set<GraphId>
): GraphId[] {
  const order: GraphId[] = []
  const queue: GraphId[] = [startNodeId]
  visited.add(startNodeId)

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const currentId = queue[cursor]
    order.push(currentId)

    for (const neighborId of neighborsForDirection(
      index,
      currentId,
      direction
    )) {
      if (visited.has(neighborId)) {
        continue
      }

      visited.add(neighborId)
      queue.push(neighborId)
    }
  }

  return order
}

function neighborsForDirection(
  index: GraphAnalysisIndex,
  nodeId: GraphId,
  direction: TraversalDirection
): readonly GraphId[] {
  if (direction === 'out') {
    return index.outgoing.get(nodeId) ?? []
  }
  if (direction === 'in') {
    return index.incoming.get(nodeId) ?? []
  }
  return index.incident.get(nodeId) ?? []
}

function buildPath(
  previous: ReadonlyMap<GraphId, GraphId>,
  sourceNodeId: GraphId,
  targetNodeId: GraphId
): readonly GraphId[] {
  const path: GraphId[] = [targetNodeId]
  let currentId = targetNodeId

  while (currentId !== sourceNodeId) {
    const previousId = previous.get(currentId)

    if (previousId === undefined) {
      return []
    }

    path.push(previousId)
    currentId = previousId
  }

  return path.reverse()
}

export { traverseNeighborhood, getTraversalPath } from './neighborhood.js'
export { detectCommunities, pageRank } from './ranking.js'
export type {
  AnalysisStatus,
  IterativeAnalysisOptions,
  CommunityOptions,
  Community,
  CommunityResult,
  PageRankOptions,
  PageRankResult
} from './ranking.js'
export {
  weightedShortestPath,
  analyzeDependencies,
  analyzeUndirectedConnectivity
} from './dependencies.js'
export type {
  WeightedPathOptions,
  WeightedPath,
  DependencyAnalysis,
  UndirectedConnectivity
} from './dependencies.js'
export type {
  NeighborhoodTraversalOptions,
  NeighborhoodTraversalResult,
  NeighborhoodVisit,
  TraversalLimitReason,
  TraversalPath
} from './neighborhood.js'
