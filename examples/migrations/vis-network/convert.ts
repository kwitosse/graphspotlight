import type { RawEdge, RawGraph } from '@graphspotlight/core'
import type { Edge, Node } from 'vis-network'

/** `arrows` is a string such as `'to, from'` or an object per end. */
function hasArrow(arrows: Edge['arrows'], end: 'to' | 'from'): boolean {
  if (typeof arrows === 'string') return arrows.includes(end)
  const value = arrows?.[end]
  return typeof value === 'object' ? value.enabled !== false : value === true
}

/** Turns vis-network nodes and edges into a GraphSpotlight graph. */
export function fromVisNetwork<NodeData extends Node, EdgeData extends Edge>(
  nodes: readonly NodeData[],
  edges: readonly EdgeData[],
  { keepPositions = false } = {}
): RawGraph<NodeData, EdgeData> {
  return {
    nodes: nodes.map((node) => ({
      id: node.id!,
      label: node.label ?? String(node.id),
      data: node,
      // Both libraries store the center of a node.
      ...(keepPositions &&
        node.x !== undefined &&
        node.y !== undefined && { position: { x: node.x, y: node.y } })
    })),
    edges: edges.map((edge): RawEdge<EdgeData> => {
      const to = hasArrow(edge.arrows, 'to')
      const from = hasArrow(edge.arrows, 'from')
      // An arrow at `from` only means that the edge points the other way.
      const reversed = from && !to
      return {
        ...(edge.id !== undefined && { id: edge.id }),
        source: reversed ? edge.to! : edge.from!,
        target: reversed ? edge.from! : edge.to!,
        directed: to !== from,
        data: edge,
        ...(edge.label !== undefined && { label: edge.label })
      }
    })
  }
}
