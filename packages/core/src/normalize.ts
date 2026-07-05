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
  GraphNode,
  GraphStoreSnapshot,
  InternalGraphId,
  Point,
  RawGraph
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

export function normalizeRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraph<NodeData, EdgeData>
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

  const nodes = graph.nodes.map((rawNode, index) => {
    const key = normalizeGraphId(rawNode.id)
    const position = rawNode.position ? readonlyPoint(rawNode.position) : null
    const node: GraphNode<NodeData> = Object.freeze({
      id: rawNode.id,
      key,
      data: rawNode.data,
      label: rawNode.label,
      attributes: readonlyAttributes(rawNode.attributes),
      position,
      needsLayout: position === null,
      index
    })

    nodeByKey.set(key, node)
    outgoingEdgeKeysByNodeKey.set(key, [])
    incomingEdgeKeysByNodeKey.set(key, [])
    incidentEdgeKeysByNodeKey.set(key, [])

    return node
  })

  const edges = (graph.edges ?? []).map((rawEdge, index) => {
    const sourceKey = normalizeGraphId(rawEdge.source)
    const targetKey = normalizeGraphId(rawEdge.target)
    const generatedId = rawEdge.id === undefined
    const id = rawEdge.id ?? createGeneratedEdgeId(sourceKey, targetKey, index)
    const key = normalizeGraphId(id)
    const edge: GraphEdge<EdgeData> = Object.freeze({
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

    edgeByKey.set(key, edge)
    edgesAdd(outgoingEdgeKeysByNodeKey, sourceKey, key)
    edgesAdd(incomingEdgeKeysByNodeKey, targetKey, key)
    edgesAdd(incidentEdgeKeysByNodeKey, sourceKey, key)

    if (sourceKey !== targetKey) {
      edgesAdd(incidentEdgeKeysByNodeKey, targetKey, key)
    }

    addToIndex(
      directedEdgeKeysByPairKey,
      createDirectedPairKey(sourceKey, targetKey),
      key
    )
    addToIndex(
      undirectedEdgeKeysByPairKey,
      createUndirectedPairKey(sourceKey, targetKey),
      key
    )

    return edge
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
