import type {
  GraphAttributes,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  InternalGraphId,
  Point,
  RawEdge,
  RawGraph,
  RawNode
} from '@graphspotlight/core'

/** Nodes that become one, and the edges between them. */
export interface MergedGroup<NodeData, EdgeData> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: GraphNode<NodeData>[]
  readonly innerEdges: GraphEdge<EdgeData>[]
}

/** Edges between the same two visible nodes. */
export interface MergedEdges<EdgeData> {
  readonly source: GraphId
  readonly sourceKey: string
  readonly target: GraphId
  readonly targetKey: string
  readonly directed: boolean
  readonly edges: GraphEdge<EdgeData>[]
}

interface MergeRules<NodeData, EdgeData> {
  groupIdOf(node: GraphNode<NodeData>): GraphId | null | undefined
  isMerged(group: MergedGroup<NodeData, EdgeData>): boolean
  nodeId(group: MergedGroup<NodeData, EdgeData>): GraphId
  node(
    group: MergedGroup<NodeData, EdgeData>
  ): Pick<RawNode<NodeData>, 'label' | 'attributes'>
  edge(
    group: MergedEdges<EdgeData>,
    index: number
  ): Pick<RawEdge<EdgeData>, 'id' | 'label' | 'attributes'>
}

/**
 * Builds a new graph in which each merged group is one node, at the center of
 * its members. Edges between the same two visible nodes become one, and edges
 * inside a group disappear. The snapshot stays unchanged.
 */
export function mergeGroups<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  rules: MergeRules<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const merged = new Map<string, MergedGroup<NodeData, EdgeData>>()
  const groupOf = new Map<InternalGraphId, MergedGroup<NodeData, EdgeData>>()
  for (const group of collectGroups(snapshot, rules).values()) {
    if (!rules.isMerged(group)) continue
    merged.set(group.key, group)
    for (const node of group.nodes) groupOf.set(node.key, group)
  }

  const idOf = new Map<string, GraphId>()
  for (const group of merged.values()) idOf.set(group.key, rules.nodeId(group))

  const edgeGroups = collectEdges(snapshot, groupOf, idOf)
  const nodes: RawNode<NodeData>[] = []
  const emitted = new Set<string>()
  for (const node of snapshot.nodes) {
    const group = groupOf.get(node.key)
    if (group === undefined) nodes.push(toRawNode(node))
    else if (!emitted.has(group.key)) {
      emitted.add(group.key)
      const { label, attributes } = rules.node(group)
      nodes.push({
        id: idOf.get(group.key)!,
        label,
        position: centroid(group.nodes),
        attributes
      })
    }
  }

  return {
    nodes,
    edges: edgeGroups.map((group, index) => {
      const [edge] = group.edges
      if (
        group.edges.length === 1 &&
        graphIdKey(edge.source) === group.sourceKey &&
        graphIdKey(edge.target) === group.targetKey
      )
        return toRawEdge(edge)
      const { id, label, attributes } = rules.edge(group, index)
      return {
        id,
        source: group.source,
        target: group.target,
        label,
        directed: group.directed,
        attributes
      }
    })
  }
}

function collectGroups<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  rules: MergeRules<NodeData, EdgeData>
): Map<string, MergedGroup<NodeData, EdgeData>> {
  const groups = new Map<string, MergedGroup<NodeData, EdgeData>>()
  for (const node of snapshot.nodes) {
    const id = rules.groupIdOf(node)
    if (id === null || id === undefined) continue
    const key = graphIdKey(id)
    let group = groups.get(key)
    if (group === undefined)
      groups.set(key, (group = { id, key, nodes: [], innerEdges: [] }))
    group.nodes.push(node)
  }
  return groups
}

function collectEdges<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  groupOf: ReadonlyMap<InternalGraphId, MergedGroup<NodeData, EdgeData>>,
  idOf: ReadonlyMap<string, GraphId>
): MergedEdges<EdgeData>[] {
  const nodeIds = new Map<InternalGraphId, GraphId>()
  for (const node of snapshot.nodes) {
    const group = groupOf.get(node.key)
    nodeIds.set(node.key, group ? idOf.get(group.key)! : node.id)
  }

  const groups = new Map<string, MergedEdges<EdgeData>>()
  for (const edge of snapshot.edges) {
    const source = nodeIds.get(edge.sourceKey) ?? edge.source
    const target = nodeIds.get(edge.targetKey) ?? edge.target
    const sourceKey = graphIdKey(source)
    const targetKey = graphIdKey(target)
    const { directed } = edge
    const sourceGroup = groupOf.get(edge.sourceKey)

    if (edge.sourceKey === edge.targetKey && sourceGroup === undefined) {
      // A self-loop on a node outside every group stays as it is.
      groups.set(`loop:${edge.key}`, {
        source,
        sourceKey,
        target,
        targetKey: sourceKey,
        directed,
        edges: [edge]
      })
      continue
    }
    if (sourceKey === targetKey) {
      if (sourceGroup && sourceGroup === groupOf.get(edge.targetKey))
        sourceGroup.innerEdges.push(edge)
      continue
    }

    const [first, last] =
      directed || sourceKey <= targetKey
        ? [sourceKey, targetKey]
        : [targetKey, sourceKey]
    const key = directed
      ? `directed:${first}->${last}`
      : `undirected:${first}--${last}`
    let group = groups.get(key)
    if (group === undefined)
      groups.set(
        key,
        (group = { source, sourceKey, target, targetKey, directed, edges: [] })
      )
    group.edges.push(edge)
  }
  return [...groups.values()]
}

function toRawNode<NodeData>(node: GraphNode<NodeData>): RawNode<NodeData> {
  return {
    id: node.id,
    data: node.data,
    label: node.label,
    position: node.position
      ? { x: node.position.x, y: node.position.y }
      : undefined,
    attributes: cloneAttributes(node.attributes)
  }
}

function toRawEdge<EdgeData>(edge: GraphEdge<EdgeData>): RawEdge<EdgeData> {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    data: edge.data,
    label: edge.label,
    directed: edge.directed,
    attributes: cloneAttributes(edge.attributes)
  }
}

function cloneAttributes(
  attributes: Readonly<GraphAttributes>
): GraphAttributes | undefined {
  return Object.keys(attributes).length === 0 ? undefined : { ...attributes }
}

function centroid(nodes: readonly GraphNode[]): Point | undefined {
  let x = 0
  let y = 0
  let count = 0
  for (const { position } of nodes) {
    if (position === null) continue
    x += position.x
    y += position.y
    count++
  }
  return count === 0 ? undefined : { x: x / count, y: y / count }
}

/** Keeps the ids 1 and "1" apart. */
export function graphIdKey(id: GraphId): string {
  return `${typeof id}:${String(id)}`
}
