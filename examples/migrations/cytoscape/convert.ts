import type { RawEdge, RawGraph, RawNode } from '@graphspotlight/core'
import type { ElementDefinition } from 'cytoscape'

/**
 * Turns a flat list of Cytoscape.js elements into a GraphSpotlight graph.
 * For a running instance, pass `cy.elements().jsons()`.
 */
export function fromCytoscape<NodeData>(
  elements: readonly ElementDefinition[],
  { keepPositions = false } = {}
): RawGraph<NodeData, ElementDefinition['data']> {
  const nodes: RawNode<NodeData>[] = []
  const edges: RawEdge<ElementDefinition['data']>[] = []

  for (const { data, group, position } of elements) {
    const label = typeof data.label === 'string' ? data.label : undefined
    const isEdge = group === 'edges' || (!group && data.source !== undefined)
    if (isEdge) {
      // Without an ID, GraphSpotlight generates one from the endpoints.
      edges.push({
        ...(data.id !== undefined && { id: data.id }),
        source: data.source,
        target: data.target,
        data,
        ...(label !== undefined && { label })
      })
    } else {
      nodes.push({
        id: data.id!,
        label: label ?? data.id!,
        data: data as NodeData,
        // Both libraries store the center of a node.
        ...(keepPositions && position && { position: { ...position } })
      })
    }
  }
  return { nodes, edges }
}
