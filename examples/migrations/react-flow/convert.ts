import type { RawGraph } from '@graphspotlight/core'
import type { Edge, Node } from '@xyflow/react'

/** Turns React Flow nodes and edges into a GraphSpotlight graph. */
export function fromReactFlow<
  NodeData extends Record<string, unknown>,
  EdgeData extends Record<string, unknown>
>(
  nodes: readonly Node<NodeData>[],
  edges: readonly Edge<EdgeData>[],
  { keepPositions = false } = {}
): RawGraph<NodeData, EdgeData | undefined> {
  const byId = new Map(nodes.map((node) => [node.id, node]))

  // React Flow stores the top left corner, relative to the parent node.
  // GraphSpotlight stores the center, always in graph coordinates.
  const center = (node: Node<NodeData>) => {
    const width = node.measured?.width ?? node.width ?? 0
    const height = node.measured?.height ?? node.height ?? 0
    let x = node.position.x + width / 2
    let y = node.position.y + height / 2
    let parent = byId.get(node.parentId ?? '')
    while (parent) {
      x += parent.position.x
      y += parent.position.y
      parent = byId.get(parent.parentId ?? '')
    }
    return { x, y }
  }

  return {
    nodes: nodes.map((node) => ({
      id: node.id,
      label: typeof node.data.label === 'string' ? node.data.label : node.id,
      data: node.data,
      ...(keepPositions && { position: center(node) })
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      data: edge.data,
      ...(typeof edge.label === 'string' && { label: edge.label })
    }))
  }
}
