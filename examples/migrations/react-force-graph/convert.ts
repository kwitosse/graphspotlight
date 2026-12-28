import type { RawEdge, RawGraph, RawNode } from '@graphspotlight/core'
import type { LinkObject, NodeObject } from 'react-force-graph-2d'

/** Turns the `graphData` of react-force-graph into a GraphSpotlight graph. */
export function fromForceGraph<NodeData, LinkData>(
  graphData: {
    nodes: NodeObject<NodeData>[]
    links: LinkObject<NodeData, LinkData>[]
  },
  { keepPositions = false } = {}
): RawGraph<NodeData, Record<string, unknown>> {
  // After the first drawing, `source` and `target` are the nodes themselves.
  const end = (value: LinkObject['source']) =>
    (typeof value === 'object' ? value.id : value)!

  const nodes = graphData.nodes.map((node): RawNode<NodeData> => {
    const { id, name, x, y } = node
    return {
      id: id!,
      label: String(name ?? id),
      data: node,
      ...(keepPositions &&
        x !== undefined &&
        y !== undefined && { position: { x, y } })
    }
  })

  const seen = new Map<string, number>()
  const edges = graphData.links.map((link) => {
    const { source: from, target: to, ...data } = link as LinkObject
    const source = end(from)
    const target = end(to)
    // Links have no id, but updates need one. Links with the same ends are counted.
    const ends = JSON.stringify([source, target])
    const count = (seen.get(ends) ?? 0) + 1
    seen.set(ends, count)
    const edge: RawEdge<Record<string, unknown>> = {
      id: data.id ?? `${ends}#${count}`,
      source,
      target,
      data
    }
    if (typeof data.name === 'string') edge.label = data.name
    return edge
  })
  return { nodes, edges }
}
