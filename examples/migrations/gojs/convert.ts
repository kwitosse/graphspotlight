import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  type GraphId,
  type Point,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import type { GraphViewGroup } from '@graphspotlight/engine'

/** Node data with the default property names of a `GraphLinksModel`. */
export interface GoJSNodeData {
  key?: GraphId
  text?: string
  isGroup?: boolean
  group?: GraphId
}

/** Link data with the default property names of a `GraphLinksModel`. */
export interface GoJSLinkData {
  key?: GraphId
  from?: GraphId
  to?: GraphId
  text?: string
}

export interface FromGoJSOptions<Node> {
  /** The center of a node. Leave it out to let a layout place the nodes. */
  position?: (node: Node) => Point | undefined
}

/**
 * Turns the two arrays of a `GraphLinksModel` into a GraphSpotlight graph and
 * its groups. Pass the arrays of the model, where every node has a key.
 */
export function fromGoJS<Node extends GoJSNodeData, Link extends GoJSLinkData>(
  nodeData: readonly Node[],
  linkData: readonly Link[],
  { position }: FromGoJSOptions<Node> = {}
) {
  const nodes: RawNode<Node>[] = []
  const edges: RawEdge<Link>[] = []
  const groups = new Map<GraphId, GraphViewGroup & { nodeIds: GraphId[] }>()
  /** Links with a loose end, or between a group and its own content. */
  const skippedLinks: Link[] = []

  const groupOf = new Map<GraphId, GraphId>()

  for (const { key, text, isGroup, group } of nodeData) {
    if (group !== undefined) groupOf.set(key!, group)
    if (!isGroup) continue
    groups.set(key!, {
      id: String(key),
      nodeIds: [],
      ...(text !== undefined && { label: text }),
      ...(group !== undefined && { parentId: String(group) })
    })
  }

  for (const data of nodeData) {
    if (data.isGroup) continue
    const center = position?.(data)
    nodes.push({
      id: data.key!,
      label: data.text ?? String(data.key),
      data,
      ...(center && { position: { x: center.x, y: center.y } })
    })
    if (data.group !== undefined)
      groups.get(data.group)?.nodeIds.push(data.key!)
  }

  /** Whether a node is in this group, directly or in a group inside it. */
  const isInside = (node: GraphId, key: GraphId | undefined) => {
    let group = groupOf.get(node)
    while (group !== undefined && group !== key) group = groupOf.get(group)
    return group !== undefined
  }
  /** An edge always connects nodes. For a group, any node in it will do. */
  const nodeAt = (key: GraphId | undefined) =>
    key !== undefined && groups.has(key)
      ? nodes.find(({ id }) => isInside(id, key))?.id
      : key

  for (const data of linkData) {
    const { key, from, to, text } = data
    const source = nodeAt(from)
    const target = nodeAt(to)
    if (
      source === undefined ||
      target === undefined ||
      isInside(source, to) ||
      isInside(target, from)
    ) {
      skippedLinks.push(data)
      continue
    }
    edges.push({
      // Without an ID, GraphSpotlight generates one from the endpoints.
      ...(key !== undefined && { id: key }),
      source,
      target,
      data,
      ...(text !== undefined && { label: text }),
      // The edge ends at the box of the group while it is open.
      ...((groups.has(from!) || groups.has(to!)) && {
        attributes: {
          [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: {
            ...(groups.has(from!) && { source: String(from) }),
            ...(groups.has(to!) && { target: String(to) })
          }
        }
      })
    })
  }

  const graph: RawGraph<Node, Link> = { nodes, edges }
  return { graph, groups: [...groups.values()], skippedLinks }
}
