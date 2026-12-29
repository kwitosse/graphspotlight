import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import { findShortestPath } from './shortest-path.js'
import { readTopology, type Arcs } from './topology.js'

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
  const { size, arcs } = readTopology(graph)
  const search = createBreadthFirstSearch(size, arcs('both'))
  const components: GraphId[][] = []
  for (let node = 0; node < size; node += 1) {
    if (search.visited(node)) continue
    components.push(toIds(graph, search.from(node)))
  }
  return components
}

export function breadthFirstTraversal<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  startNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] {
  const { size, positions, arcs } = readTopology(graph)
  const start = positions.get(String(startNodeId))
  if (start === undefined) return []
  const search = createBreadthFirstSearch(
    size,
    arcs(options.direction ?? 'out')
  )
  return toIds(graph, search.from(start))
}

export function shortestPath<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  sourceNodeId: GraphId,
  targetNodeId: GraphId,
  options: TraversalOptions = {}
): readonly GraphId[] | null {
  const topology = readTopology(graph)
  const source = topology.positions.get(String(sourceNodeId))
  const target = topology.positions.get(String(targetNodeId))
  if (source === undefined || target === undefined) return null
  const path = findShortestPath(
    topology,
    source,
    target,
    options.direction ?? 'out'
  )
  return path && toIds(graph, path)
}

/** One search can continue from several start nodes and visits each node once. */
function createBreadthFirstSearch(
  size: number,
  { offsets, targets }: Arcs
): {
  /** Newly visited nodes in the order of the visit. */
  from(start: number): Int32Array
  visited(node: number): boolean
} {
  const queue = new Int32Array(size)
  const seen = new Uint8Array(size)
  let end = 0
  return {
    from(start) {
      const first = end
      queue[end++] = start
      seen[start] = 1
      for (let cursor = first; cursor < end; cursor += 1) {
        const node = queue[cursor]
        for (let i = offsets[node]; i < offsets[node + 1]; i += 1) {
          const neighbor = targets[i]
          if (seen[neighbor] !== 0) continue
          seen[neighbor] = 1
          queue[end++] = neighbor
        }
      }
      return queue.subarray(first, end)
    },
    visited: (node) => seen[node] !== 0
  }
}

function toIds(graph: GraphSnapshot, nodes: Iterable<number>): GraphId[] {
  return Array.from(nodes, (node) => graph.nodes[node].id)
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
export {
  createOverviewGroups,
  createOverviewGroupsInSlices
} from './overview-groups.js'
export type {
  OverviewGroup,
  OverviewGroups,
  OverviewGroupsOptions
} from './overview-groups.js'
export {
  estimateBetweenness,
  estimateEdgeBetweenness
} from './betweenness-estimate.js'
export type {
  EdgeBetweennessEstimateResult,
  EdgeBetweennessScore,
  BetweennessEstimateOptions,
  BetweennessEstimateResult,
  BetweennessScore
} from './betweenness-estimate.js'
export { analyzeBipartite } from './bipartite.js'
export type { BipartiteOptions, BipartiteResult } from './bipartite.js'
export { analyzeClustering } from './clustering.js'
export type {
  ClusteringNode,
  ClusteringOptions,
  ClusteringResult
} from './clustering.js'
export { eigenvectorCentrality } from './eigenvector.js'
export type {
  EigenvectorCentralityOptions,
  EigenvectorCentralityResult
} from './eigenvector.js'
export { findSimilarNodes } from './similar-nodes.js'
export type {
  SimilarNodes,
  SimilarNodesOptions,
  SimilarNodesResult
} from './similar-nodes.js'
export { suggestEdges } from './suggested-edges.js'
export type {
  SuggestedEdge,
  SuggestEdgesOptions,
  SuggestEdgesResult
} from './suggested-edges.js'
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

export { findPaths } from './find-paths.js'
export type { FindPathsOptions, FindPathsResult } from './find-paths.js'

export { connectNodes } from './connect-nodes.js'
export type {
  ConnectNodesOptions,
  ConnectNodesResult
} from './connect-nodes.js'
export { findBackbone } from './backbone.js'
export type { BackboneOptions, BackboneResult } from './backbone.js'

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

export {
  createConnectionsQuestion,
  createConnectorsQuestion,
  createCoreQuestion,
  createGroupsQuestion,
  createInfluenceQuestion,
  createLinksQuestion,
  createPartsQuestion,
  createWeakPointsQuestion
} from './questions.js'
export type {
  AnalysisAnswer,
  AnalysisQuestion,
  AnalysisQuestionTexts,
  GroupQuestionOptions,
  SampledQuestionOptions,
  WeightedGroupQuestionOptions,
  WeightedQuestionOptions
} from './questions.js'

export { findPattern, findPatternInSlices } from './find-pattern.js'
export type {
  FindPatternOptions,
  FindPatternResult,
  GraphPattern,
  GraphPatternEdge,
  GraphPatternNode,
  PatternMatch
} from './find-pattern.js'
export {
  createChainSearch,
  createPatternSearch,
  createRingSearch,
  createStarSearch,
  createTriangleSearch
} from './pattern-searches.js'
export type {
  ChainSearchOptions,
  OwnPatternSearchOptions,
  PatternSearch,
  PatternSearchTexts,
  RingSearchOptions,
  StarSearchOptions
} from './pattern-searches.js'
