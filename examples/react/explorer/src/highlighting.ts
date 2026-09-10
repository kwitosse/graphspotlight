import type { GraphId, GraphSnapshot } from '@graphora/core'
import { shortestPath } from '@graphora/analytics'
import {
  createHighlightState,
  highlightNeighborhood,
  type HighlightState
} from '@graphora/interactions'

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
