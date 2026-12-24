import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const analyticsPackageName = '@graphspotlight/analytics'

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
export type {
  DependencyCycleEvidence,
  DependencyCycleEvidenceOptions,
  DependencyCycleRoute
} from './cycle-evidence.js'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const analyticsPackageArea = 'analytics'

/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const analyticsPackageDependencies = ['@graphspotlight/core'] as const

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
  const metricsById = new Map<
    GraphId,
    { inDegree: number; outDegree: number }
  >()
  const metricsByKey = new Map<
    string,
    { inDegree: number; outDegree: number }
  >()
  const counters = graph.nodes.map((node) => {
    let metrics = metricsById.get(node.id)
    if (metrics === undefined) {
      metrics = { inDegree: 0, outDegree: 0 }
      metricsById.set(node.id, metrics)
    }
    metricsByKey.set(node.key, metrics)
    return metrics
  })

  for (const edge of graph.edges) {
    const source = metricsByKey.get(edge.sourceKey)
    const target = metricsByKey.get(edge.targetKey)

    if (!source || !target) {
      continue
    }

    source.outDegree += 1
    target.inDegree += 1

    if (!edge.directed) {
      target.outDegree += 1
      source.inDegree += 1
    }
  }

  return graph.nodes.map((node, index) => {
    const { inDegree, outDegree } = counters[index]
    return {
      nodeId: node.id,
      inDegree,
      outDegree,
      degree: inDegree + outDegree
    }
  })
}

export function createWeaklyConnectedComponents<
  NodeData = unknown,
  EdgeData = unknown
>(graph: GraphSnapshot<NodeData, EdgeData>): readonly (readonly GraphId[])[] {
  const adjacency = traversalAdjacency(graph, 'both')
  const visited = new Set<GraphId>()
  const components: GraphId[][] = []

  for (const { id: nodeId } of graph.nodes) {
    if (visited.has(nodeId)) {
      continue
    }

    const component = breadthFirstSearch(adjacency, nodeId, visited)
    components.push(component)
  }

  return components
}

export function breadthFirstTraversal<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  startNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] {
  const startKey = String(startNodeId)
  const startNode = graph.nodes.find((node) => node.key === startKey)

  if (!startNode) {
    return []
  }

  return breadthFirstSearch(
    traversalAdjacency(graph, options.direction ?? 'out'),
    startNode.id,
    new Set()
  )
}

export function shortestPath<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  sourceNodeId: GraphId,
  targetNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] | null {
  const sourceKey = String(sourceNodeId)
  const targetKey = String(targetNodeId)
  const sourceNode = graph.nodes.find((node) => node.key === sourceKey)
  const targetNode = graph.nodes.find((node) => node.key === targetKey)

  if (!sourceNode || !targetNode) {
    return null
  }

  if (sourceNode.key === targetNode.key) {
    return [sourceNode.id]
  }

  const adjacency = traversalAdjacency(graph, options.direction ?? 'out')
  const queue: GraphId[] = [sourceNode.id]
  const visited = new Set<GraphId>([sourceNode.id])
  const previous = new Map<GraphId, GraphId>()

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const currentId = queue[cursor]

    for (const neighborId of adjacency.get(currentId) ?? []) {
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
  adjacency: ReadonlyMap<GraphId, readonly GraphId[]>,
  startNodeId: GraphId,
  visited: Set<GraphId>
): GraphId[] {
  const queue: GraphId[] = [startNodeId]
  visited.add(startNodeId)

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const currentId = queue[cursor]

    for (const neighborId of adjacency.get(currentId) ?? []) {
      if (visited.has(neighborId)) {
        continue
      }

      visited.add(neighborId)
      queue.push(neighborId)
    }
  }

  return queue
}

function traversalAdjacency(
  graph: GraphSnapshot,
  direction: TraversalDirection
): ReadonlyMap<GraphId, readonly GraphId[]> {
  const ids = new Map<string, GraphId>()
  for (const node of graph.nodes) ids.set(node.key, node.id)

  const adjacency = new Map<GraphId, GraphId[]>()
  const append = (from: GraphId, to: GraphId): void => {
    const neighbors = adjacency.get(from)
    if (neighbors === undefined) adjacency.set(from, [to])
    else neighbors.push(to)
  }

  const reverse = direction === 'in'
  const incident = direction !== 'in' && direction !== 'out'
  for (const edge of graph.edges) {
    const source = ids.get(edge.sourceKey)
    const target = ids.get(edge.targetKey)
    if (source === undefined || target === undefined) continue

    const from = reverse ? target : source
    const to = reverse ? source : target
    append(from, to)
    if (incident ? edge.sourceKey !== edge.targetKey : !edge.directed) {
      append(to, from)
    }
  }
  return adjacency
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
export { analyzeUnweightedCentrality } from './centrality.js'
export type {
  UnweightedCentralityOptions,
  UnweightedCentralityResult,
  UnweightedCentralityScore
} from './centrality.js'
export { analyzeCriticalPath } from './critical-path.js'
export type {
  CriticalPathOptions,
  CriticalPathNodeTiming,
  CriticalPathResult
} from './critical-path.js'
export { analyzeKCore } from './k-core.js'
export type { KCoreNode, KCoreOptions, KCoreResult } from './k-core.js'
export { optimizeModularity } from './modularity.js'
export type { ModularityOptions, ModularityResult } from './modularity.js'
export { estimateBetweenness } from './betweenness-estimate.js'
export type {
  BetweennessEstimateOptions,
  BetweennessEstimateResult,
  BetweennessScore
} from './betweenness-estimate.js'
export { createAnalysisStyles } from './analysis-styles.js'
export type {
  AnalysisGroup,
  AnalysisLegendEntry,
  AnalysisStyleOptions,
  AnalysisStyles
} from './analysis-styles.js'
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
export { kShortestPaths, maximumFlow } from './paths-and-flows.js'
export {
  analyzeMandatoryIntermediates,
  getMandatoryIntermediatesStaleness
} from './mandatory-intermediates.js'
export type {
  MandatoryIntermediatesOptions,
  MandatoryIntermediatesResult
} from './mandatory-intermediates.js'
export type {
  PathSearchStatus,
  KShortestPathsOptions,
  KShortestPathsResult,
  FlowProjection,
  MaximumFlowOptions,
  MaximumFlowResult,
  EdgeFlow,
  FlowPath,
  MinimumCut
} from './paths-and-flows.js'
export type {
  NeighborhoodTraversalOptions,
  NeighborhoodTraversalResult,
  NeighborhoodVisit,
  TraversalLimitReason,
  TraversalPath
} from './neighborhood.js'

export {
  validateGraphQuery,
  parseGraphQuery,
  stringifyGraphQuery,
  queryGraph,
  projectGraphQuery
} from './graph-query.js'
export type {
  GraphQueryScalar,
  GraphQueryCondition,
  GraphQueryRecipe,
  GraphQueryBudget,
  GraphQueryResult
} from './graph-query.js'

export { reduceTransitiveEdges } from './transitive-reduction.js'
export type {
  TransitiveReductionOptions,
  TransitiveReductionStatus,
  TransitiveReductionEvidence,
  TransitiveReductionResult
} from './transitive-reduction.js'

export { analyzeWhatIf, getWhatIfStaleness } from './what-if.js'
export type {
  WhatIfScenario,
  WhatIfOptions,
  WhatIfReachability,
  WhatIfEvidence,
  WhatIfAnalysis
} from './what-if.js'
