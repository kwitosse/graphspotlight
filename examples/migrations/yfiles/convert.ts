import {
  GRAPHORA_EDGE_GROUPS_ATTRIBUTE,
  type GraphId,
  type RawEdge,
  type RawGraph,
  type RawNode
} from '@graphspotlight/core'
import type { GraphViewGroup } from '@graphspotlight/engine'

/** The parts of a yFiles `INode` that are read here. */
export interface YFilesNode {
  readonly layout: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
  readonly labels: Iterable<{ readonly text: string }>
  readonly tag: unknown
}

/** The parts of a yFiles `IEdge` that are read here. */
export interface YFilesEdge<Node> {
  readonly sourceNode: Node | null
  readonly targetNode: Node | null
  readonly labels: Iterable<{ readonly text: string }>
  readonly tag: unknown
}

/** The parts of a yFiles `IGraph` that are read here. */
export interface YFilesGraph<Node extends YFilesNode> {
  readonly nodes: Iterable<Node>
  readonly edges: Iterable<YFilesEdge<Node>>
  isGroupNode(node: Node): boolean
  getParent(node: Node): Node | null
}

export interface FromYFilesOptions<Node> {
  /** yFiles nodes have no ID of their own. Usually it is in the tag. */
  nodeId: (node: Node) => GraphId
  edgeId?: (edge: YFilesEdge<Node>) => GraphId
  keepPositions?: boolean
}

/**
 * Turns a yFiles graph into a GraphSpotlight graph and its groups. If groups
 * can be collapsed, pass the `masterGraph` of the `FoldingManager`.
 */
export function fromYFiles<Data, Node extends YFilesNode>(
  source: YFilesGraph<Node>,
  { nodeId, edgeId, keepPositions = false }: FromYFilesOptions<Node>
) {
  const nodes: RawNode<Data>[] = []
  const edges: RawEdge<unknown>[] = []
  const groups = new Map<Node, GraphViewGroup & { nodeIds: GraphId[] }>()
  /** Edges with a loose end, or between a group and its own content. */
  const skippedEdges: YFilesEdge<Node>[] = []

  const members: Node[] = []

  const parentOf = (node: Node) => {
    const parent = source.getParent(node)
    return parent && source.isGroupNode(parent) ? parent : null
  }

  for (const node of source.nodes) {
    if (!source.isGroupNode(node)) continue
    const parent = parentOf(node)
    const label = textOf(node.labels)
    groups.set(node, {
      id: String(nodeId(node)),
      nodeIds: [],
      ...(label !== undefined && { label }),
      ...(parent && { parentId: String(nodeId(parent)) })
    })
  }

  for (const node of source.nodes) {
    if (groups.has(node)) continue
    members.push(node)
    const id = nodeId(node)
    const { x, y, width, height } = node.layout
    nodes.push({
      id,
      label: textOf(node.labels) ?? String(id),
      data: node.tag as Data,
      // yFiles stores the upper left corner, GraphSpotlight the center.
      ...(keepPositions && {
        position: { x: x + width / 2, y: y + height / 2 }
      })
    })
    const parent = parentOf(node)
    if (parent) groups.get(parent)!.nodeIds.push(id)
  }

  /** Whether a node is in this group, directly or in a group inside it. */
  const isInside = (node: Node, group: Node | null) => {
    let parent = parentOf(node)
    while (parent && parent !== group) parent = parentOf(parent)
    return parent !== null
  }
  /** An edge always connects nodes. For a group, any node in it will do. */
  const nodeAt = (end: Node | null) =>
    end && groups.has(end)
      ? members.find((node) => isInside(node, end))
      : (end ?? undefined)

  for (const edge of source.edges) {
    const [from, to] = [edge.sourceNode, edge.targetNode]
    const sourceNode = nodeAt(from)
    const targetNode = nodeAt(to)
    if (
      !sourceNode ||
      !targetNode ||
      isInside(sourceNode, to) ||
      isInside(targetNode, from)
    ) {
      skippedEdges.push(edge)
      continue
    }
    const label = textOf(edge.labels)
    edges.push({
      ...(edgeId && { id: edgeId(edge) }),
      source: nodeId(sourceNode),
      target: nodeId(targetNode),
      data: edge.tag,
      ...(label !== undefined && { label }),
      // The edge ends at the box of the group while it is open.
      ...((groups.has(from!) || groups.has(to!)) && {
        attributes: {
          [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: {
            ...(groups.has(from!) && { source: groups.get(from!)!.id }),
            ...(groups.has(to!) && { target: groups.get(to!)!.id })
          }
        }
      })
    })
  }

  const graph: RawGraph<Data, unknown> = { nodes, edges }
  return { graph, groups: [...groups.values()], skippedEdges }
}

/** The text of the first label. */
function textOf(labels: Iterable<{ readonly text: string }>) {
  for (const { text } of labels) return text
  return undefined
}
