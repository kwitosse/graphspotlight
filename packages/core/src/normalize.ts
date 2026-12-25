import { EdgeIndexes } from './edge-indexes.js'
import { createGeneratedEdgeId, normalizeGraphId } from './ids.js'
import { readRawGraph } from './validate.js'
import type {
  GraphAttributes,
  GraphBounds,
  GraphEdge,
  GraphId,
  GraphNode,
  InternalGraphId,
  Point,
  RawEdge,
  RawGraphInput,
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

export function calculateBounds(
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

/** Store state. Only the store that owns it may patch its indexes. */
export interface GraphStoreState<NodeData = unknown, EdgeData = unknown> {
  readonly nodeByKey: ReadonlyMap<InternalGraphId, GraphNode<NodeData>>
  readonly nodes: readonly GraphNode<NodeData>[]
  readonly edges: readonly GraphEdge<EdgeData>[]
  readonly edgeIndexes: EdgeIndexes<EdgeData>
  readonly bounds: GraphBounds | null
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

export function createGraphStoreState<NodeData = unknown, EdgeData = unknown>(
  nodeRecords: readonly GraphNode<NodeData>[],
  edgeRecords: readonly GraphEdge<EdgeData>[]
): GraphStoreState<NodeData, EdgeData> {
  const nodeByKey = new Map<InternalGraphId, GraphNode<NodeData>>()
  const nodes = nodeRecords.map((node, index) => {
    const nextNode: GraphNode<NodeData> =
      node.index === index ? node : Object.freeze({ ...node, index })
    nodeByKey.set(nextNode.key, nextNode)
    return nextNode
  })
  const edges = edgeRecords.map((edge, index): GraphEdge<EdgeData> =>
    edge.index === index ? edge : Object.freeze({ ...edge, index })
  )

  return {
    nodeByKey,
    nodes: Object.freeze(nodes),
    edges: Object.freeze(edges),
    edgeIndexes: new EdgeIndexes(),
    bounds: calculateBounds(nodes)
  }
}

function matchesAttributes(
  attributes: Readonly<GraphAttributes>,
  raw: GraphAttributes | undefined
): boolean {
  const keys = Object.keys(attributes)
  let count = 0
  for (const key in raw) {
    if (keys[count] !== key || !Object.is(attributes[key], raw[key]))
      return false
    count += 1
  }
  return keys.length === count
}

/** Whether a graph still has the item fields that these records came from. */
export function matchesRawGraph<NodeData, EdgeData>(
  { nodes, edges }: GraphStoreState<NodeData, EdgeData>,
  graph: RawGraphInput<NodeData, EdgeData>
): boolean {
  const rawEdges = graph.edges ?? []
  return (
    nodes.length === graph.nodes?.length &&
    edges.length === rawEdges.length &&
    nodes.every((node, index) => {
      const raw = graph.nodes[index]
      return (
        Object.is(node.id, raw?.id) &&
        node.label === raw.label &&
        Object.is(node.data, raw.data) &&
        Object.is(node.position?.x, raw.position?.x) &&
        Object.is(node.position?.y, raw.position?.y) &&
        matchesAttributes(node.attributes, raw.attributes)
      )
    }) &&
    edges.every((edge, index) => {
      const raw = rawEdges[index]
      return (
        Object.is(edge.source, raw?.source) &&
        Object.is(edge.generatedId ? undefined : edge.id, raw.id) &&
        Object.is(edge.target, raw.target) &&
        edge.label === raw.label &&
        edge.directed === (raw.directed ?? true) &&
        Object.is(edge.data, raw.data) &&
        matchesAttributes(edge.attributes, raw.attributes)
      )
    })
  )
}

/** Validates the graph and normalizes it in the same pass. */
export function normalizeRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>
): GraphStoreState<NodeData, EdgeData> {
  const nodes: GraphNode<NodeData>[] = []
  const edges: GraphEdge<EdgeData>[] = []
  const byKey = readRawGraph(
    graph,
    (rawNode, index) => {
      const node = createGraphNode(rawNode as RawNode<NodeData>, index)
      nodes.push(node)
      return node
    },
    (rawEdge, index) => {
      const edge = createGraphEdge(rawEdge as RawEdge<EdgeData>, index)
      edges.push(edge)
      return edge
    }
  )

  return {
    nodeByKey: byKey.nodes,
    // The copies drop the spare capacity that push reserved.
    nodes: Object.freeze([...nodes]),
    edges: Object.freeze([...edges]),
    // Validation knows explicit edge ids only.
    edgeIndexes: new EdgeIndexes(
      byKey.edges.size === edges.length ? byKey.edges : undefined
    ),
    bounds: calculateBounds(nodes)
  }
}
