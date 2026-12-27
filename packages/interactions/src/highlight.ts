import type { GraphId, GraphSnapshot } from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import { DEFAULT_INTERACTION_RENDER_STATE } from '@graphspotlight/renderer/internal'

export type HighlightSource =
  'hover' | 'focus' | 'selection' | 'programmatic' | null

export interface HighlightState {
  readonly highlightedNodeIds: readonly GraphId[]
  readonly highlightedEdgeIds: readonly GraphId[]
  readonly source: HighlightSource
}

export interface HighlightStateInput {
  readonly highlightedNodeIds?: readonly GraphId[]
  readonly highlightedEdgeIds?: readonly GraphId[]
  readonly source?: HighlightSource
}

export type NeighborhoodHighlightMode =
  'direct' | 'inbound' | 'outbound' | 'all'

export interface NeighborhoodHighlightInput {
  readonly nodeId: GraphId
  readonly mode?: NeighborhoodHighlightMode
  readonly source?: HighlightSource
}

/**
 * Creates a highlight state from node and edge ids. Repeated ids are dropped.
 */
export function createHighlightState(
  input: HighlightStateInput = {}
): HighlightState {
  return freezeHighlightState({
    highlightedNodeIds: uniqueHighlightIds(input.highlightedNodeIds),
    highlightedEdgeIds: uniqueHighlightIds(input.highlightedEdgeIds),
    source: input.source ?? null
  })
}

export function replaceHighlight(
  state: HighlightState,
  input: HighlightStateInput
): HighlightState {
  void state
  return createHighlightState(input)
}

/** Returns an empty highlight state. */
export function clearHighlight(state?: HighlightState): HighlightState {
  void state
  return createHighlightState()
}

export function highlightExplicitTargets(
  input: HighlightStateInput
): HighlightState {
  return createHighlightState(input)
}

/**
 * Highlights a node, its direct neighbors and the edges that connect them.
 * `mode` limits this to incoming or outgoing edges.
 */
export function highlightNeighborhood<NodeData = unknown, EdgeData = unknown>(
  graph: GraphSnapshot<NodeData, EdgeData>,
  input: NeighborhoodHighlightInput
): HighlightState {
  const nodesByKey = new Map<string, (typeof graph.nodes)[number]>()
  for (const candidate of graph.nodes) {
    if (!nodesByKey.has(candidate.key)) {
      nodesByKey.set(candidate.key, candidate)
    }
  }

  const node = nodesByKey.get(String(input.nodeId))
  if (!node) {
    return createHighlightState({ source: input.source ?? 'programmatic' })
  }

  const mode = input.mode ?? 'direct'
  const nodeIds: GraphId[] = [node.id]
  const edgeIds: GraphId[] = []

  for (const edge of graph.edges) {
    const outbound = edge.sourceKey === node.key
    const inbound = edge.targetKey === node.key
    const include =
      mode === 'direct' || mode === 'all'
        ? outbound || inbound
        : mode === 'outbound'
          ? outbound || (!edge.directed && inbound)
          : inbound || (!edge.directed && outbound)

    if (!include) continue
    edgeIds.push(edge.id)
    const neighborKey = outbound ? edge.targetKey : edge.sourceKey
    const neighbor = nodesByKey.get(neighborKey)
    if (neighbor) nodeIds.push(neighbor.id)
  }

  return createHighlightState({
    highlightedNodeIds: nodeIds,
    highlightedEdgeIds: edgeIds,
    source: input.source ?? 'programmatic'
  })
}

/**
 * Copies the highlighted ids into the interaction state that a renderer draws.
 * Other fields of `interaction` are kept.
 */
export function highlightToInteractionRenderState(
  highlight: HighlightState,
  interaction: InteractionRenderState = DEFAULT_INTERACTION_RENDER_STATE
): InteractionRenderState {
  return {
    ...interaction,
    highlightedNodeIds: highlight.highlightedNodeIds,
    highlightedEdgeIds: highlight.highlightedEdgeIds
  }
}

function uniqueHighlightIds(
  ids: readonly GraphId[] | undefined
): readonly GraphId[] {
  return Object.freeze([...new Set(ids ?? [])])
}

function freezeHighlightState(state: HighlightState): HighlightState {
  return Object.freeze(state)
}
