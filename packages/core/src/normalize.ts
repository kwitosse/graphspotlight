import {
  createDirectedPairKey,
  createGeneratedEdgeId,
  createUndirectedPairKey,
  normalizeGraphId
} from './ids.js'
import type {
  GraphAttributes,
  GraphBounds,
  GraphEdge,
  GraphId,
  GraphNode,
  GraphStoreSnapshot,
  InternalGraphId,
  Point,
  RawEdge,
  RawGraph,
  RawNode
} from './types.js'

function readonlyAttributes(
  attributes: GraphAttributes | undefined
): Readonly<GraphAttributes> {
  return Object.freeze({ ...(attributes ?? {}) })
}

function readonlyPoint(point: Point): Point {
  return Object.freeze({ x: point.x, y: point.y })
}

function readonlyEdgeKeyMap(
  map: Map<string, InternalGraphId[]>
): ReadonlyMap<string, readonly InternalGraphId[]> {
  const readonlyMap = new Map<string, readonly InternalGraphId[]>()

  for (const [key, value] of map) {
    readonlyMap.set(key, Object.freeze([...value]))
  }

  return readonlyMap
}

function addToIndex(
  map: Map<string, InternalGraphId[]>,
  key: string,
  edgeKey: InternalGraphId
): void {
  const existing = map.get(key)

  if (existing) {
    existing.push(edgeKey)
    return
  }

  map.set(key, [edgeKey])
}

function calculateBounds(
  nodes: readonly GraphNode<unknown>[]
): GraphBounds | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let hasPosition = false

  for (const node of nodes) {
    if (!node.position) {
      continue
    }

    hasPosition = true
    minX = Math.min(minX, node.position.x)
    minY = Math.min(minY, node.position.y)
    maxX = Math.max(maxX, node.position.x)
    maxY = Math.max(maxY, node.position.y)
  }

  if (!hasPosition) {
    return null
  }

  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

export function createGraphNode<NodeData = unknown>(
  rawNode: RawNode<NodeData>,
  index: number
): GraphNode<NodeData> {
  const key = normalizeGraphId(rawNode.id)
  const position = rawNode.position ? readonlyPoint(rawNode.position) : null

  return Object.freeze({
    id: rawNode.id,
    key,
    data: rawNode.data,
    label: rawNode.label,
    attributes: readonlyAttributes(rawNode.attributes),
    position,
    needsLayout: position === null,
    index
  })
}

export interface CreateGraphEdgeOptions {
  id?: GraphId
  generatedId?: boolean
  generatedSequence?: number
}

export function createGraphEdge<EdgeData = unknown>(
  rawEdge: RawEdge<EdgeData>,
  index: number,
  options: CreateGraphEdgeOptions = {}
): GraphEdge<EdgeData> {
  const sourceKey = normalizeGraphId(rawEdge.source)
  const targetKey = normalizeGraphId(rawEdge.target)
  const generatedId = options.generatedId ?? rawEdge.id === undefined
  const id =
    options.id ??
    rawEdge.id ??
    createGeneratedEdgeId(
      sourceKey,
      targetKey,
      options.generatedSequence ?? index
    )
  const key = normalizeGraphId(id)

  return Object.freeze({
    id,
    key,
    source: rawEdge.source,
    target: rawEdge.target,
    sourceKey,
    targetKey,
    data: rawEdge.data,
    label: rawEdge.label,
    directed: rawEdge.directed ?? true,
    attributes: readonlyAttributes(rawEdge.attributes),
    generatedId,
    index
  })
}

export function createGraphStoreSnapshotFromRecords<
  NodeData = unknown,
  EdgeData = unknown
>(
  nodeRecords: readonly GraphNode<NodeData>[],
  edgeRecords: readonly GraphEdge<EdgeData>[]
): GraphStoreSnapshot<NodeData, EdgeData> {
  const nodeByKey = new Map<InternalGraphId, GraphNode<NodeData>>()
  const edgeByKey = new Map<InternalGraphId, GraphEdge<EdgeData>>()
  const outgoingEdgeKeysByNodeKey = new Map<
    InternalGraphId,
    InternalGraphId[]
  >()
  const incomingEdgeKeysByNodeKey = new Map<
    InternalGraphId,
    InternalGraphId[]
  >()
  const incidentEdgeKeysByNodeKey = new Map<
    InternalGraphId,
    InternalGraphId[]
  >()
  const directedEdgeKeysByPairKey = new Map<string, InternalGraphId[]>()
  const undirectedEdgeKeysByPairKey = new Map<string, InternalGraphId[]>()

  const nodes = nodeRecords.map((node, index) => {
    const nextNode: GraphNode<NodeData> =
      node.index === index ? node : Object.freeze({ ...node, index })

    nodeByKey.set(nextNode.key, nextNode)
    outgoingEdgeKeysByNodeKey.set(nextNode.key, [])
    incomingEdgeKeysByNodeKey.set(nextNode.key, [])
    incidentEdgeKeysByNodeKey.set(nextNode.key, [])

    return nextNode
  })

  const edges = edgeRecords.map((edge, index) => {
    const nextEdge: GraphEdge<EdgeData> =
      edge.index === index ? edge : Object.freeze({ ...edge, index })

    edgeByKey.set(nextEdge.key, nextEdge)
    edgesAdd(outgoingEdgeKeysByNodeKey, nextEdge.sourceKey, nextEdge.key)
    edgesAdd(incomingEdgeKeysByNodeKey, nextEdge.targetKey, nextEdge.key)
    edgesAdd(incidentEdgeKeysByNodeKey, nextEdge.sourceKey, nextEdge.key)

    if (nextEdge.sourceKey !== nextEdge.targetKey) {
      edgesAdd(incidentEdgeKeysByNodeKey, nextEdge.targetKey, nextEdge.key)
    }

    addToIndex(
      directedEdgeKeysByPairKey,
      createDirectedPairKey(nextEdge.sourceKey, nextEdge.targetKey),
      nextEdge.key
    )
    addToIndex(
      undirectedEdgeKeysByPairKey,
      createUndirectedPairKey(nextEdge.sourceKey, nextEdge.targetKey),
      nextEdge.key
    )

    return nextEdge
  })

  return {
    nodeByKey,
    edgeByKey,
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    outgoingEdgeKeysByNodeKey: readonlyEdgeKeyMap(outgoingEdgeKeysByNodeKey),
    incomingEdgeKeysByNodeKey: readonlyEdgeKeyMap(incomingEdgeKeysByNodeKey),
    incidentEdgeKeysByNodeKey: readonlyEdgeKeyMap(incidentEdgeKeysByNodeKey),
    directedEdgeKeysByPairKey: readonlyEdgeKeyMap(directedEdgeKeysByPairKey),
    undirectedEdgeKeysByPairKey: readonlyEdgeKeyMap(
      undirectedEdgeKeysByPairKey
    ),
    bounds: calculateBounds(nodes)
  }
}

export function normalizeRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraph<NodeData, EdgeData>
): GraphStoreSnapshot<NodeData, EdgeData> {
  const nodes = graph.nodes.map((rawNode, index) =>
    createGraphNode(rawNode, index)
  )
  const edges = (graph.edges ?? []).map((rawEdge, index) =>
    createGraphEdge(rawEdge, index)
  )

  return createGraphStoreSnapshotFromRecords(nodes, edges)
}

function edgesAdd(
  map: Map<InternalGraphId, InternalGraphId[]>,
  nodeKey: InternalGraphId,
  edgeKey: InternalGraphId
): void {
  const edgeKeys = map.get(nodeKey)

  if (edgeKeys) {
    edgeKeys.push(edgeKey)
    return
  }

  map.set(nodeKey, [edgeKey])
}
