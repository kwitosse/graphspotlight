import { BoundsTracker } from './bounds.js'
import { EdgeIndexes } from './edge-indexes.js'
import { createGeneratedEdgeId, normalizeGraphId } from './ids.js'
import { ItemList } from './item-list.js'
import { readRawGraph } from './validate.js'
import type {
  GraphAttributes,
  GraphEdge,
  GraphId,
  GraphNode,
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

/** The graph of one store, which is the only one that may change it. */
export interface GraphStoreState<NodeData = unknown, EdgeData = unknown> {
  readonly nodes: ItemList<GraphNode<NodeData>>
  readonly edges: ItemList<GraphEdge<EdgeData>>
  readonly edgeIndexes: EdgeIndexes<EdgeData>
  readonly bounds: BoundsTracker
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
  nodes: ItemList<GraphNode<NodeData>> = new ItemList([]),
  edges: ItemList<GraphEdge<EdgeData>> = new ItemList([])
): GraphStoreState<NodeData, EdgeData> {
  return {
    nodes,
    edges,
    edgeIndexes: new EdgeIndexes(edges),
    bounds: new BoundsTracker(() => nodes.read())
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
  state: GraphStoreState<NodeData, EdgeData>,
  graph: RawGraphInput<NodeData, EdgeData>
): boolean {
  const nodes = state.nodes.read()
  const edges = state.edges.read()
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

  return createGraphStoreState(
    // The copies drop the spare capacity that push reserved.
    new ItemList([...nodes], byKey.nodes),
    new ItemList(
      [...edges],
      // Validation knows explicit edge ids only.
      byKey.edges.size === edges.length ? byKey.edges : undefined
    )
  )
}
