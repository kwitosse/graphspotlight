import type { GraphId } from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import type { GraphViewSnapshot } from './view.js'

/** Draw source intent on its current representative without changing app interaction state. */
export function projectGroupedInteraction<N, E>(
  interaction: InteractionRenderState,
  snapshot: GraphViewSnapshot<N, E>
): InteractionRenderState {
  if (snapshot.view === undefined) return interaction
  if (
    interaction.selectedNodeIds.length === 0 &&
    interaction.selectedEdgeIds.length === 0 &&
    interaction.highlightedNodeIds.length === 0 &&
    interaction.highlightedEdgeIds.length === 0 &&
    interaction.focusedNodeId === null &&
    interaction.focusedEdgeId === null &&
    interaction.hoveredNodeId === null &&
    interaction.hoveredEdgeId === null &&
    interaction.draggingNodeId === null
  )
    return interaction
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node.id]))
  const edges = new Map(snapshot.edges.map((edge) => [edge.key, edge.id]))
  const sourceNodes = new Map<string, GraphId>(),
    sourceEdges = new Map<string, GraphId>(),
    internalEdges = new Map<string, GraphId>()
  for (const provenance of snapshot.provenance.nodes) {
    const representative = nodes.get(provenance.visibleKey)
    if (representative === undefined) continue
    for (const key of provenance.sourceNodeKeys)
      sourceNodes.set(key, representative)
    if (provenance.kind === 'group')
      for (const key of provenance.sourceEdgeKeys)
        internalEdges.set(key, representative)
  }
  for (const provenance of snapshot.provenance.edges) {
    // A path edge can witness several relationships; it has no unique virtual
    // representative. Only an explicit virtual ID selects a projected edge.
    if (provenance.kind === 'projection') continue
    const representative = edges.get(provenance.visibleKey)
    if (representative === undefined) continue
    for (const key of provenance.sourceEdgeKeys)
      sourceEdges.set(key, representative)
  }
  const node = (id: GraphId | null) =>
    id === null
      ? null
      : (nodes.get(String(id)) ?? sourceNodes.get(String(id)) ?? null)
  const edge = (id: GraphId | null) =>
    id === null
      ? null
      : (edges.get(String(id)) ?? sourceEdges.get(String(id)) ?? null)
  const visibleNode = (id: GraphId | null) =>
    id === null ? null : (nodes.get(String(id)) ?? null)
  const visibleEdge = (id: GraphId | null) =>
    id === null ? null : (edges.get(String(id)) ?? null)
  const unique = (values: readonly (GraphId | null | undefined)[]) =>
    Object.freeze([
      ...new Map(
        values
          .filter(
            (value): value is GraphId => value !== null && value !== undefined
          )
          .map((value) => [String(value), value])
      ).values()
    ])
  const projected: InteractionRenderState = Object.freeze({
    hoveredNodeId: visibleNode(interaction.hoveredNodeId),
    hoveredEdgeId: visibleEdge(interaction.hoveredEdgeId),
    selectedNodeIds: unique([
      ...interaction.selectedNodeIds.map(node),
      ...interaction.selectedEdgeIds.map((id) => internalEdges.get(String(id)))
    ]),
    selectedEdgeIds: unique(interaction.selectedEdgeIds.map(edge)),
    focusedNodeId:
      node(interaction.focusedNodeId) ??
      (interaction.focusedEdgeId === null
        ? null
        : (internalEdges.get(String(interaction.focusedEdgeId)) ?? null)),
    focusedEdgeId: edge(interaction.focusedEdgeId),
    highlightedNodeIds: unique([
      ...interaction.highlightedNodeIds.map(node),
      ...interaction.highlightedEdgeIds.map((id) =>
        internalEdges.get(String(id))
      )
    ]),
    highlightedEdgeIds: unique(interaction.highlightedEdgeIds.map(edge)),
    draggingNodeId: visibleNode(interaction.draggingNodeId)
  })
  const sameIds = (a: readonly GraphId[], b: readonly GraphId[]) =>
    a.length === b.length && a.every((id, index) => id === b[index])
  if (
    projected.hoveredNodeId === interaction.hoveredNodeId &&
    projected.hoveredEdgeId === interaction.hoveredEdgeId &&
    projected.focusedNodeId === interaction.focusedNodeId &&
    projected.focusedEdgeId === interaction.focusedEdgeId &&
    projected.draggingNodeId === interaction.draggingNodeId &&
    sameIds(projected.selectedNodeIds, interaction.selectedNodeIds) &&
    sameIds(projected.selectedEdgeIds, interaction.selectedEdgeIds) &&
    sameIds(projected.highlightedNodeIds, interaction.highlightedNodeIds) &&
    sameIds(projected.highlightedEdgeIds, interaction.highlightedEdgeIds)
  )
    return interaction
  return projected
}
