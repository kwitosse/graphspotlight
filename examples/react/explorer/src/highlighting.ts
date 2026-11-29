import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import { shortestPath } from '@graphspotlight/analytics'
import {
  createHighlightState,
  highlightNeighborhood,
  type HighlightState
} from '@graphspotlight/interactions'

export type ExplorerHighlightResult =
  | {
      readonly status: 'idle'
      readonly message: string
      readonly highlight: HighlightState
      readonly nodeIds: readonly GraphId[]
      readonly edgeIds: readonly GraphId[]
    }
  | {
      readonly status: 'path' | 'neighborhood'
      readonly message: string
      readonly highlight: HighlightState
      readonly nodeIds: readonly GraphId[]
      readonly edgeIds: readonly GraphId[]
    }
  | {
      readonly status: 'invalid' | 'filtered' | 'no-path'
      readonly message: string
      readonly highlight: HighlightState
      readonly nodeIds: readonly GraphId[]
      readonly edgeIds: readonly GraphId[]
    }

export function emptyExplorerHighlight(
  message = 'Choose two visible components to trace a directed path.'
): ExplorerHighlightResult {
  return emptyResult('idle', message)
}

export function createDirectedPathHighlight<NodeData, EdgeData>(
  sourceGraph: GraphSnapshot<NodeData, EdgeData>,
  visibleGraph: GraphSnapshot<NodeData, EdgeData>,
  sourceNodeId: GraphId,
  targetNodeId: GraphId
): ExplorerHighlightResult {
  const sourceKeys = new Set(sourceGraph.nodes.map((node) => node.key))
  if (
    !sourceKeys.has(String(sourceNodeId)) ||
    !sourceKeys.has(String(targetNodeId))
  ) {
    return emptyResult('invalid', 'One or both path endpoints do not exist.')
  }

  const visibleKeys = new Set(visibleGraph.nodes.map((node) => node.key))
  if (
    !visibleKeys.has(String(sourceNodeId)) ||
    !visibleKeys.has(String(targetNodeId))
  ) {
    return emptyResult(
      'filtered',
      'Show both endpoint component types to trace this path.'
    )
  }

  const nodeIds = shortestPath(visibleGraph, sourceNodeId, targetNodeId, {
    direction: 'out'
  })
  if (nodeIds === null) {
    return emptyResult(
      'no-path',
      'No directed path connects these visible components.'
    )
  }

  const edgeIds: GraphId[] = []
  for (let index = 0; index < nodeIds.length - 1; index += 1) {
    const from = String(nodeIds[index])
    const to = String(nodeIds[index + 1])
    const edge = visibleGraph.edges.find(
      (candidate) =>
        (candidate.sourceKey === from && candidate.targetKey === to) ||
        (!candidate.directed &&
          candidate.sourceKey === to &&
          candidate.targetKey === from)
    )
    if (edge) edgeIds.push(edge.id)
  }

  return {
    status: 'path',
    message: `${nodeIds.length} components in the directed path.`,
    highlight: createHighlightState({
      highlightedNodeIds: nodeIds,
      highlightedEdgeIds: edgeIds,
      source: 'programmatic'
    }),
    nodeIds,
    edgeIds
  }
}

export function createDirectNeighborhoodHighlight<NodeData, EdgeData>(
  visibleGraph: GraphSnapshot<NodeData, EdgeData>,
  nodeId: GraphId
): ExplorerHighlightResult {
  if (!visibleGraph.nodes.some((node) => node.key === String(nodeId))) {
    return emptyResult(
      'filtered',
      'Show this component type to highlight its direct relations.'
    )
  }

  const highlight = highlightNeighborhood(visibleGraph, {
    nodeId,
    mode: 'direct',
    source: 'programmatic'
  })
  return {
    status: 'neighborhood',
    message: `${highlight.highlightedNodeIds.length - 1} direct relations highlighted.`,
    highlight,
    nodeIds: highlight.highlightedNodeIds,
    edgeIds: highlight.highlightedEdgeIds
  }
}

/**
 * Canvas counterpart of the component search: matching nodes and the
 * connections between them stay emphasized while the rest is dimmed.
 * Returns null when the search would not narrow the visible graph.
 */
export function createSearchHighlight<NodeData, EdgeData>(
  visibleGraph: GraphSnapshot<NodeData, EdgeData>,
  matchedNodeIds: readonly GraphId[]
): HighlightState | null {
  const keys = new Set(matchedNodeIds.map(String))
  const nodeIds = visibleGraph.nodes
    .filter((node) => keys.has(node.key))
    .map((node) => node.id)
  if (nodeIds.length === 0 || nodeIds.length === visibleGraph.nodes.length)
    return null
  return createHighlightState({
    highlightedNodeIds: nodeIds,
    highlightedEdgeIds: visibleGraph.edges
      .filter((edge) => keys.has(edge.sourceKey) && keys.has(edge.targetKey))
      .map((edge) => edge.id),
    source: 'programmatic'
  })
}

/**
 * A selected connection keeps its two endpoints in context and dims the rest,
 * so the relationship stays readable without a separate path trace.
 */
export function createConnectionHighlight<NodeData, EdgeData>(
  visibleGraph: GraphSnapshot<NodeData, EdgeData>,
  edgeId: GraphId
): HighlightState | null {
  const edge = visibleGraph.edges.find(
    (candidate) => String(candidate.id) === String(edgeId)
  )
  if (!edge) return null
  const nodeIds = visibleGraph.nodes
    .filter(
      (node) => node.key === edge.sourceKey || node.key === edge.targetKey
    )
    .map((node) => node.id)
  return createHighlightState({
    highlightedNodeIds: nodeIds,
    highlightedEdgeIds: [edge.id],
    source: 'programmatic'
  })
}

function emptyResult(
  status: 'idle' | 'invalid' | 'filtered' | 'no-path',
  message: string
): ExplorerHighlightResult {
  return {
    status,
    message,
    highlight: createHighlightState(),
    nodeIds: [],
    edgeIds: []
  }
}
