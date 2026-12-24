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

export const GRAPHORA_CLUSTER_ATTRIBUTE = 'graphora:cluster'

export interface ClusterGroup<NodeData = unknown> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: readonly GraphNode<NodeData>[]
}

export interface ClusterEdgeGroup<EdgeData = unknown> {
  readonly source: GraphId
  readonly target: GraphId
  readonly directed: boolean
  readonly edges: readonly GraphEdge<EdgeData>[]
}

export interface ClusteredGraphOptions<NodeData = unknown, EdgeData = unknown> {
  getClusterId(
    node: GraphNode<NodeData>,
    snapshot: GraphSnapshot<NodeData, EdgeData>
  ): GraphId | null | undefined
  minClusterSize?: number
  clusterNodeId?(cluster: ClusterGroup<NodeData>): GraphId
  clusterNodeLabel?(cluster: ClusterGroup<NodeData>): string | undefined
  clusterNodeAttributes?(
    cluster: ClusterGroup<NodeData>
  ): GraphAttributes | undefined
  clusterEdgeId?(group: ClusterEdgeGroup<EdgeData>, index: number): GraphId
  clusterEdgeLabel?(group: ClusterEdgeGroup<EdgeData>): string | undefined
  clusterEdgeAttributes?(
    group: ClusterEdgeGroup<EdgeData>
  ): GraphAttributes | undefined
}

interface InternalClusterGroup<NodeData> {
  readonly id: GraphId
  readonly key: string
  readonly nodes: GraphNode<NodeData>[]
  readonly internalEdges: GraphEdge[]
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
 * Builds a new graph in which each cluster with at least `minClusterSize`
 * members is one node. `getClusterId` assigns nodes to clusters. The snapshot
 * stays unchanged.
 */
export function createClusteredGraph<NodeData = unknown, EdgeData = unknown>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  options: ClusteredGraphOptions<NodeData, EdgeData>
): RawGraph<NodeData, EdgeData> {
  const minClusterSize = options.minClusterSize ?? 2

  if (!Number.isInteger(minClusterSize) || minClusterSize < 2) {
    throw new Error('Cluster minClusterSize must be an integer of at least 2.')
  }

  const candidateClusters = collectCandidateClusters(snapshot, options)
  const activeClusters = new Map<string, InternalClusterGroup<NodeData>>()
  const nodeClusterKey = new Map<InternalGraphId, string>()

  for (const cluster of candidateClusters.values()) {
    if (cluster.nodes.length < minClusterSize) {
      continue
    }

    activeClusters.set(cluster.key, cluster)

    for (const node of cluster.nodes) {
      nodeClusterKey.set(node.key, cluster.key)
    }
  }

  const clusterVisibleIds = new Map<string, GraphId>()

  for (const cluster of activeClusters.values()) {
    clusterVisibleIds.set(cluster.key, resolveClusterNodeId(cluster, options))
  }

  const visibleNodeIds = createVisibleNodeIds(
    snapshot,
    nodeClusterKey,
    clusterVisibleIds
  )
  const edgeGroups = collectVisibleEdgeGroups(
    snapshot,
    visibleNodeIds,
    nodeClusterKey,
    activeClusters
  )

  return {
    nodes: createVisibleNodes(
      snapshot,
      activeClusters,
      nodeClusterKey,
      clusterVisibleIds,
      options
    ),
    edges: createVisibleEdges(edgeGroups, options)
  }
}

function collectCandidateClusters<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  options: ClusteredGraphOptions<NodeData, EdgeData>
): Map<string, InternalClusterGroup<NodeData>> {
  const clusters = new Map<string, InternalClusterGroup<NodeData>>()

  for (const node of snapshot.nodes) {
    const clusterId = options.getClusterId(node, snapshot)

    if (clusterId === null || clusterId === undefined) {
      continue
    }

    const key = graphIdKey(clusterId)
    let cluster = clusters.get(key)

    if (cluster === undefined) {
      cluster = {
        id: clusterId,
        key,
        nodes: [],
        internalEdges: []
      }
      clusters.set(key, cluster)
    }

    cluster.nodes.push(node)
  }

  return clusters
}

function createVisibleNodeIds<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  nodeClusterKey: ReadonlyMap<InternalGraphId, string>,
  clusterVisibleIds: ReadonlyMap<string, GraphId>
): Map<InternalGraphId, GraphId> {
  const visibleNodeIds = new Map<InternalGraphId, GraphId>()

  for (const node of snapshot.nodes) {
    const clusterKey = nodeClusterKey.get(node.key)

    visibleNodeIds.set(
      node.key,
      clusterKey === undefined
        ? node.id
        : (clusterVisibleIds.get(clusterKey) ?? node.id)
    )
  }

  return visibleNodeIds
}

function collectVisibleEdgeGroups<NodeData, EdgeData>(
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  visibleNodeIds: ReadonlyMap<InternalGraphId, GraphId>,
  nodeClusterKey: ReadonlyMap<InternalGraphId, string>,
  activeClusters: ReadonlyMap<string, InternalClusterGroup<NodeData>>
): InternalEdgeGroup<EdgeData>[] {
  const edgeGroups = new Map<string, InternalEdgeGroup<EdgeData>>()

  for (const edge of snapshot.edges) {
    const source = visibleNodeIds.get(edge.sourceKey) ?? edge.source
    const target = visibleNodeIds.get(edge.targetKey) ?? edge.target
    const sourceClusterKey = nodeClusterKey.get(edge.sourceKey)
    const targetClusterKey = nodeClusterKey.get(edge.targetKey)

    if (edge.sourceKey === edge.targetKey && sourceClusterKey === undefined) {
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
      if (
        sourceClusterKey !== undefined &&
        sourceClusterKey === targetClusterKey
      ) {
        activeClusters.get(sourceClusterKey)?.internalEdges.push(edge)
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
  activeClusters: ReadonlyMap<string, InternalClusterGroup<NodeData>>,
  nodeClusterKey: ReadonlyMap<InternalGraphId, string>,
  clusterVisibleIds: ReadonlyMap<string, GraphId>,
  options: ClusteredGraphOptions<NodeData, EdgeData>
): RawNode<NodeData>[] {
  const nodes: RawNode<NodeData>[] = []
  const emittedClusterKeys = new Set<string>()

  for (const node of snapshot.nodes) {
    const clusterKey = nodeClusterKey.get(node.key)

    if (clusterKey === undefined) {
      nodes.push(toRawNode(node))
      continue
    }

    if (emittedClusterKeys.has(clusterKey)) {
      continue
    }

    const cluster = activeClusters.get(clusterKey)

    if (cluster === undefined) {
      nodes.push(toRawNode(node))
      continue
    }

    emittedClusterKeys.add(clusterKey)
    nodes.push(createClusterNode(cluster, clusterVisibleIds, options))
  }

  return nodes
}

function createClusterNode<NodeData, EdgeData>(
  cluster: InternalClusterGroup<NodeData>,
  clusterVisibleIds: ReadonlyMap<string, GraphId>,
  options: ClusteredGraphOptions<NodeData, EdgeData>
): RawNode<NodeData> {
  const publicCluster: ClusterGroup<NodeData> = {
    id: cluster.id,
    key: cluster.key,
    nodes: cluster.nodes
  }
  const attributes = options.clusterNodeAttributes?.(publicCluster) ?? {}
  const clusterMetadata = {
    type: 'cluster-node',
    clusterId: cluster.id,
    nodeCount: cluster.nodes.length,
    sourceNodeIds: cluster.nodes.map((node) => node.id),
    sourceNodeKeys: cluster.nodes.map((node) => node.key),
    internalEdgeCount: cluster.internalEdges.length,
    internalEdgeIds: cluster.internalEdges.map((edge) => edge.id),
    internalEdgeKeys: cluster.internalEdges.map((edge) => edge.key)
  } satisfies GraphAttributeValue

  return {
    id: clusterVisibleIds.get(cluster.key) ?? defaultClusterNodeId(cluster),
    label:
      options.clusterNodeLabel?.(publicCluster) ??
      `${String(cluster.id)} (${cluster.nodes.length})`,
    position: centroid(cluster.nodes),
    attributes: {
      ...attributes,
      [GRAPHORA_CLUSTER_ATTRIBUTE]: clusterMetadata
    }
  }
}

function createVisibleEdges<NodeData, EdgeData>(
  edgeGroups: readonly InternalEdgeGroup<EdgeData>[],
  options: ClusteredGraphOptions<NodeData, EdgeData>
): RawEdge<EdgeData>[] {
  return edgeGroups.map((group, index) => {
    const passthroughEdge =
      group.edges.length === 1 &&
      graphIdKey(group.edges[0].source) === group.sourceKey &&
      graphIdKey(group.edges[0].target) === group.targetKey

    if (passthroughEdge) {
      return toRawEdge(group.edges[0])
    }

    const publicGroup: ClusterEdgeGroup<EdgeData> = {
      source: group.source,
      target: group.target,
      directed: group.directed,
      edges: group.edges
    }
    const attributes = options.clusterEdgeAttributes?.(publicGroup) ?? {}
    const clusterMetadata = {
      type: 'cluster-edge',
      edgeCount: group.edges.length,
      sourceEdgeIds: group.edges.map((edge) => edge.id),
      sourceEdgeKeys: group.edges.map((edge) => edge.key)
    } satisfies GraphAttributeValue

    return {
      id:
        options.clusterEdgeId?.(publicGroup, index) ??
        defaultClusterEdgeId(group, index),
      source: group.source,
      target: group.target,
      label: options.clusterEdgeLabel?.(publicGroup),
      directed: group.directed,
      attributes: {
        ...attributes,
        [GRAPHORA_CLUSTER_ATTRIBUTE]: clusterMetadata
      }
    }
  })
}

function resolveClusterNodeId<NodeData, EdgeData>(
  cluster: InternalClusterGroup<NodeData>,
  options: ClusteredGraphOptions<NodeData, EdgeData>
): GraphId {
  return (
    options.clusterNodeId?.({
      id: cluster.id,
      key: cluster.key,
      nodes: cluster.nodes
    }) ?? defaultClusterNodeId(cluster)
  )
}

function defaultClusterNodeId(
  cluster: Pick<InternalClusterGroup<unknown>, 'id'>
): string {
  return `cluster:${String(cluster.id)}`
}

function defaultClusterEdgeId<EdgeData>(
  group: InternalEdgeGroup<EdgeData>,
  index: number
): string {
  return `cluster-edge:${group.sourceKey}:${group.targetKey}:${index}`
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

function sortGraphIdKeys(
  left: string,
  right: string
): readonly [string, string] {
  return left <= right ? [left, right] : [right, left]
}

function graphIdKey(id: GraphId): string {
  return `${typeof id}:${String(id)}`
}
