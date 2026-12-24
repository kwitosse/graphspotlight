import type {
  GraphAttributeValue,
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

export const GRAPHORA_COLLAPSE_ATTRIBUTE = 'graphora:collapse'

export interface CollapseState {
  readonly collapsedGroupIds: readonly GraphId[]
}

export interface CollapseStateInput {
  readonly collapsedGroupIds?: Iterable<GraphId>
}

export interface CollapseGroup<NodeData = unknown> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: readonly GraphNode<NodeData>[]
}

export interface CollapseEdgeGroup<EdgeData = unknown> {
  readonly source: GraphId
  readonly target: GraphId
  readonly directed: boolean
  readonly edges: readonly GraphEdge<EdgeData>[]
}

export interface CollapsedGraphOptions<NodeData = unknown, EdgeData = unknown> {
  getGroupId(
    node: GraphNode<NodeData>,
    snapshot: GraphSnapshot<NodeData, EdgeData>
  ): GraphId | null | undefined
  state?: CollapseState
  minGroupSize?: number
  groupNodeId?(group: CollapseGroup<NodeData>): GraphId
  groupNodeLabel?(group: CollapseGroup<NodeData>): string | undefined
  groupNodeAttributes?(
    group: CollapseGroup<NodeData>
  ): GraphAttributes | undefined
  groupEdgeId?(group: CollapseEdgeGroup<EdgeData>, index: number): GraphId
  groupEdgeLabel?(group: CollapseEdgeGroup<EdgeData>): string | undefined
  groupEdgeAttributes?(
    group: CollapseEdgeGroup<EdgeData>
  ): GraphAttributes | undefined
}

interface InternalCollapseGroup<NodeData, EdgeData> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: GraphNode<NodeData>[]
  readonly hiddenEdges: GraphEdge<EdgeData>[]
}

interface InternalEdgeGroup<EdgeData> {
  readonly source: GraphId
  readonly sourceKey: string
  readonly target: GraphId
  readonly targetKey: string
  readonly directed: boolean
  readonly edges: GraphEdge<EdgeData>[]
}

/**
 * Creates an immutable record of which groups are collapsed. Repeated ids are
 * dropped.
 */
export function createCollapseState(
  input: CollapseStateInput = {}
): CollapseState {
  const collapsedGroupIds: GraphId[] = []
  const seenKeys = new Set<string>()

  for (const groupId of input.collapsedGroupIds ?? []) {
    const key = graphIdKey(groupId)

    if (seenKeys.has(key)) {
      continue
    }

    seenKeys.add(key)
    collapsedGroupIds.push(groupId)
  }

  return Object.freeze({
    collapsedGroupIds: Object.freeze(collapsedGroupIds)
  })
}

/** Whether the group is collapsed in this state. */
export function isGroupCollapsed(
  state: CollapseState,
  groupId: GraphId
): boolean {
  const key = graphIdKey(groupId)

  return state.collapsedGroupIds.some(
    (collapsedId) => graphIdKey(collapsedId) === key
  )
}

export function collapseGroup(
  state: CollapseState,
  groupId: GraphId
): CollapseState {
  if (isGroupCollapsed(state, groupId)) {
    return state
  }

  return createCollapseState({
    collapsedGroupIds: [...state.collapsedGroupIds, groupId]
  })
}

export function expandGroup(
  state: CollapseState,
  groupId: GraphId
): CollapseState {
  const key = graphIdKey(groupId)

  return createCollapseState({
    collapsedGroupIds: state.collapsedGroupIds.filter(
      (collapsedId) => graphIdKey(collapsedId) !== key
    )
  })
}

/**
 * Returns a state in which the group is collapsed if it was expanded, and the
 * other way around.
 */
export function toggleCollapsedGroup(
  state: CollapseState,
  groupId: GraphId
): CollapseState {
  return isGroupCollapsed(state, groupId)
    ? expandGroup(state, groupId)
    : collapseGroup(state, groupId)
}

/**
 * Builds a new graph in which each collapsed group with at least `minGroupSize`
 * members is one node. The snapshot stays unchanged.
 */
export function createCollapsedGraph<NodeData = unknown, EdgeData = unknown>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  options: CollapsedGraphOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const minGroupSize = options.minGroupSize ?? 2

  if (!Number.isInteger(minGroupSize) || minGroupSize < 2) {
    throw new Error('Collapse minGroupSize must be an integer of at least 2.')
  }

  const state = options.state ?? createCollapseState()
  const groups = collectGroups(snapshot, options)
  const collapsedKeys = collapseStateKeys(state)
  const activeGroups = new Map<
    string,
    InternalCollapseGroup<NodeData, EdgeData>
  >()
  const nodeGroupKey = new Map<InternalGraphId, string>()

  for (const group of groups.values()) {
    if (!collapsedKeys.has(group.key) || group.nodes.length < minGroupSize) {
      continue
    }

    activeGroups.set(group.key, group)

    for (const node of group.nodes) {
      nodeGroupKey.set(node.key, group.key)
    }
  }

  const groupVisibleIds = new Map<string, GraphId>()

  for (const group of activeGroups.values()) {
    groupVisibleIds.set(group.key, resolveGroupNodeId(group, options))
  }

  const visibleNodeIds = createVisibleNodeIds(
    snapshot,
    nodeGroupKey,
    groupVisibleIds
  )
  const edgeGroups = collectVisibleEdgeGroups(
    snapshot,
    visibleNodeIds,
    nodeGroupKey,
    activeGroups
  )

  return {
    nodes: createVisibleNodes(
      snapshot,
      activeGroups,
      nodeGroupKey,
      groupVisibleIds,
      options
    ),
    edges: createVisibleEdges(edgeGroups, options)
  }
}

function collectGroups<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  options: CollapsedGraphOptions<NodeData, EdgeData>
): Map<string, InternalCollapseGroup<NodeData, EdgeData>> {
  const groups = new Map<string, InternalCollapseGroup<NodeData, EdgeData>>()

  for (const node of snapshot.nodes) {
    const groupId = options.getGroupId(node, snapshot)

    if (groupId === null || groupId === undefined) {
      continue
    }

    const key = graphIdKey(groupId)
    let group = groups.get(key)

    if (group === undefined) {
      group = {
        id: groupId,
        key,
        nodes: [],
        hiddenEdges: []
      }
      groups.set(key, group)
    }

    group.nodes.push(node)
  }

  return groups
}

function createVisibleNodeIds<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  nodeGroupKey: ReadonlyMap<InternalGraphId, string>,
  groupVisibleIds: ReadonlyMap<string, GraphId>
): Map<InternalGraphId, GraphId> {
  const visibleNodeIds = new Map<InternalGraphId, GraphId>()

  for (const node of snapshot.nodes) {
    const groupKey = nodeGroupKey.get(node.key)

    visibleNodeIds.set(
      node.key,
      groupKey === undefined
        ? node.id
        : (groupVisibleIds.get(groupKey) ?? node.id)
    )
  }

  return visibleNodeIds
}

function collectVisibleEdgeGroups<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  visibleNodeIds: ReadonlyMap<InternalGraphId, GraphId>,
  nodeGroupKey: ReadonlyMap<InternalGraphId, string>,
  activeGroups: ReadonlyMap<string, InternalCollapseGroup<NodeData, EdgeData>>
): InternalEdgeGroup<EdgeData>[] {
  const edgeGroups = new Map<string, InternalEdgeGroup<EdgeData>>()

  for (const edge of snapshot.edges) {
    const source = visibleNodeIds.get(edge.sourceKey) ?? edge.source
    const target = visibleNodeIds.get(edge.targetKey) ?? edge.target
    const sourceGroupKey = nodeGroupKey.get(edge.sourceKey)
    const targetGroupKey = nodeGroupKey.get(edge.targetKey)

    if (edge.sourceKey === edge.targetKey && sourceGroupKey === undefined) {
      // A self-loop on a node outside every group stays as it is.
      const key = graphIdKey(source)
      edgeGroups.set(`loop:${edge.key}`, {
        source,
        sourceKey: key,
        target,
        targetKey: key,
        directed: edge.directed,
        edges: [edge]
      })
      continue
    }

    if (graphIdKey(source) === graphIdKey(target)) {
      if (sourceGroupKey !== undefined && sourceGroupKey === targetGroupKey) {
        activeGroups.get(sourceGroupKey)?.hiddenEdges.push(edge)
      }

      continue
    }

    const sourceKey = graphIdKey(source)
    const targetKey = graphIdKey(target)
    const groupKey = edge.directed
      ? `directed:${sourceKey}->${targetKey}`
      : `undirected:${sortGraphIdKeys(sourceKey, targetKey).join('--')}`
    let group = edgeGroups.get(groupKey)

    if (group === undefined) {
      group = {
        source,
        sourceKey,
        target,
        targetKey,
        directed: edge.directed,
        edges: []
      }
      edgeGroups.set(groupKey, group)
    }

    group.edges.push(edge)
  }

  return [...edgeGroups.values()]
}

function createVisibleNodes<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  activeGroups: ReadonlyMap<string, InternalCollapseGroup<NodeData, EdgeData>>,
  nodeGroupKey: ReadonlyMap<InternalGraphId, string>,
  groupVisibleIds: ReadonlyMap<string, GraphId>,
  options: CollapsedGraphOptions<NodeData, EdgeData>
): RawNode<NodeData>[] {
  const nodes: RawNode<NodeData>[] = []
  const emittedGroupKeys = new Set<string>()

  for (const node of snapshot.nodes) {
    const groupKey = nodeGroupKey.get(node.key)

    if (groupKey === undefined) {
      nodes.push(toRawNode(node))
      continue
    }

    if (emittedGroupKeys.has(groupKey)) {
      continue
    }

    const group = activeGroups.get(groupKey)

    if (group === undefined) {
      nodes.push(toRawNode(node))
      continue
    }

    emittedGroupKeys.add(groupKey)
    nodes.push(createCollapsedGroupNode(group, groupVisibleIds, options))
  }

  return nodes
}

function createCollapsedGroupNode<NodeData, EdgeData>(
  group: InternalCollapseGroup<NodeData, EdgeData>,
  groupVisibleIds: ReadonlyMap<string, GraphId>,
  options: CollapsedGraphOptions<NodeData, EdgeData>
): RawNode<NodeData> {
  const publicGroup: CollapseGroup<NodeData> = {
    id: group.id,
    key: group.key,
    nodes: group.nodes
  }
  const attributes = options.groupNodeAttributes?.(publicGroup) ?? {}
  const collapseMetadata = {
    type: 'collapsed-group-node',
    groupId: group.id,
    collapsed: true,
    nodeCount: group.nodes.length,
    sourceNodeIds: group.nodes.map((node) => node.id),
    sourceNodeKeys: group.nodes.map((node) => node.key),
    hiddenEdgeCount: group.hiddenEdges.length,
    hiddenEdgeIds: group.hiddenEdges.map((edge) => edge.id),
    hiddenEdgeKeys: group.hiddenEdges.map((edge) => edge.key)
  } satisfies GraphAttributeValue

  return {
    id: groupVisibleIds.get(group.key) ?? defaultGroupNodeId(group),
    label:
      options.groupNodeLabel?.(publicGroup) ??
      `${String(group.id)} (${group.nodes.length})`,
    position: centroid(group.nodes),
    attributes: {
      ...attributes,
      [GRAPHORA_COLLAPSE_ATTRIBUTE]: collapseMetadata
    }
  }
}

function createVisibleEdges<NodeData, EdgeData>(
  edgeGroups: readonly InternalEdgeGroup<EdgeData>[],
  options: CollapsedGraphOptions<NodeData, EdgeData>
): RawEdge<EdgeData>[] {
  return edgeGroups.map((group, index) => {
    const passthroughEdge =
      group.edges.length === 1 &&
      graphIdKey(group.edges[0].source) === group.sourceKey &&
      graphIdKey(group.edges[0].target) === group.targetKey

    if (passthroughEdge) {
      return toRawEdge(group.edges[0])
    }

    const publicGroup: CollapseEdgeGroup<EdgeData> = {
      source: group.source,
      target: group.target,
      directed: group.directed,
      edges: group.edges
    }
    const attributes = options.groupEdgeAttributes?.(publicGroup) ?? {}
    const collapseMetadata = {
      type: 'collapsed-group-edge',
      edgeCount: group.edges.length,
      sourceEdgeIds: group.edges.map((edge) => edge.id),
      sourceEdgeKeys: group.edges.map((edge) => edge.key)
    } satisfies GraphAttributeValue

    return {
      id:
        options.groupEdgeId?.(publicGroup, index) ??
        defaultGroupEdgeId(group, index),
      source: group.source,
      target: group.target,
      label: options.groupEdgeLabel?.(publicGroup),
      directed: group.directed,
      attributes: {
        ...attributes,
        [GRAPHORA_COLLAPSE_ATTRIBUTE]: collapseMetadata
      }
    }
  })
}

function resolveGroupNodeId<NodeData, EdgeData>(
  group: InternalCollapseGroup<NodeData, EdgeData>,
  options: CollapsedGraphOptions<NodeData, EdgeData>
): GraphId {
  return (
    options.groupNodeId?.({
      id: group.id,
      key: group.key,
      nodes: group.nodes
    }) ?? defaultGroupNodeId(group)
  )
}

function defaultGroupNodeId(
  group: Pick<InternalCollapseGroup<unknown, unknown>, 'id'>
): string {
  return `collapsed:${String(group.id)}`
}

function defaultGroupEdgeId<EdgeData>(
  group: InternalEdgeGroup<EdgeData>,
  index: number
): string {
  return `collapsed-edge:${group.sourceKey}:${group.targetKey}:${index}`
}

function toRawNode<NodeData>(node: GraphNode<NodeData>): RawNode<NodeData> {
  return {
    id: node.id,
    data: node.data,
    label: node.label,
    position: clonePosition(node.position),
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

function clonePosition(position: Point | null): Point | undefined {
  if (position === null) {
    return undefined
  }

  return { x: position.x, y: position.y }
}

function cloneAttributes(
  attributes: Readonly<GraphAttributes>
): GraphAttributes | undefined {
  if (Object.keys(attributes).length === 0) {
    return undefined
  }

  return { ...attributes }
}

function centroid<NodeData>(
  nodes: readonly GraphNode<NodeData>[]
): Point | undefined {
  const positionedNodes = nodes.filter((node) => node.position !== null)

  if (positionedNodes.length === 0) {
    return undefined
  }

  const total = positionedNodes.reduce(
    (sum, node) => ({
      x: sum.x + (node.position?.x ?? 0),
      y: sum.y + (node.position?.y ?? 0)
    }),
    { x: 0, y: 0 }
  )

  return {
    x: total.x / positionedNodes.length,
    y: total.y / positionedNodes.length
  }
}

function collapseStateKeys(state: CollapseState): Set<string> {
  return new Set(state.collapsedGroupIds.map(graphIdKey))
}

function sortGraphIdKeys(
  left: string,
  right: string
): readonly [string, string] {
  return left <= right ? [left, right] : [right, left]
}

function graphIdKey(id: GraphId): string {
  return `${typeof id}:${String(id)}`
}
