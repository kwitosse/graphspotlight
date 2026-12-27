import type { RawEdge, RawGraph, RawNode } from '@graphspotlight/core'
import type { AbstractGraph, Attributes } from 'graphology-types'

/**
 * Turns the Graphology graph behind a Sigma.js view into a GraphSpotlight graph.
 * `scale` is the number of pixels for one unit of your coordinates at zoom 1.
 */
export function fromSigma<
  NodeData extends Attributes,
  EdgeData extends Attributes
>(
  graph: AbstractGraph<NodeData, EdgeData>,
  { keepPositions = false, scale = 1 } = {}
): RawGraph<NodeData, EdgeData> {
  const text = ({ label }: Attributes) =>
    typeof label === 'string' ? label : undefined

  const nodes = graph.mapNodes((id, data): RawNode<NodeData> => {
    const { x, y } = data as { x?: number; y?: number }
    return {
      id,
      label: text(data) ?? id,
      data,
      // The y axis points up in Sigma.js and down in GraphSpotlight.
      ...(keepPositions &&
        x !== undefined &&
        y !== undefined && { position: { x: x * scale, y: -y * scale } })
    }
  })
  const edges = graph.mapEdges(
    (id, data, source, target): RawEdge<EdgeData> => {
      const label = text(data)
      return {
        id,
        source,
        target,
        directed: graph.isDirected(id),
        data,
        ...(label !== undefined && { label })
      }
    }
  )
  return { nodes, edges }
}
