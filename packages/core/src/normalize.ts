import { BoundsTracker } from './bounds.js'
import { EdgeIndexes } from './edge-indexes.js'
import { createGeneratedEdgeId, normalizeGraphId } from './ids.js'
import { readItemAttributes } from './item-attributes.js'
import { ItemList } from './item-list.js'
import { readRawGraph, runAtOnce } from './validate.js'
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

const NO_ATTRIBUTES: Readonly<GraphAttributes> = Object.freeze({})

function readonlyAttributes(
  attributes: GraphAttributes | undefined
): Readonly<GraphAttributes> {
  return attributes ? Object.freeze({ ...attributes }) : NO_ATTRIBUTES
}

/** Gives items that follow each other with the same attributes one copy. */
function sharedAttributes(): typeof readonlyAttributes {
  let last: GraphAttributes | undefined
  let copy = NO_ATTRIBUTES
  return (attributes) => {
    if (attributes !== last) {
      last = attributes
      copy = readonlyAttributes(attributes)
    }
    return copy
  }
}

const loadedEdgeEnds = new WeakMap<
  object,
  { readonly nodes: object; readonly ends: Int32Array }
>()

/**
 * The places of the source and the target of each edge, two per edge, for the
 * lists of a graph that was loaded and not changed since.
 */
export function edgeEndsOf(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[]
): Int32Array | undefined {
  const known = loadedEdgeEnds.get(edges)
  return known?.nodes === nodes ? known.ends : undefined
}

/**
 * The text that an item shows, or undefined without a label. Databases and JSON
 * services also return null and numbers.
 */
export function labelText(label: unknown): string | undefined {
  return label == null ? undefined : String(label)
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
  index: number,
  copyAttributes = readonlyAttributes
): GraphNode<NodeData> {
  const key = normalizeGraphId(rawNode.id)
  const position = rawNode.position ? readonlyPoint(rawNode.position) : null

  return Object.freeze({
    id: rawNode.id,
    key,
    data: rawNode.data,
    label: labelText(rawNode.label),
    attributes: copyAttributes(readItemAttributes(rawNode)),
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
  options: CreateGraphEdgeOptions = {},
  copyAttributes = readonlyAttributes,
  sourceKey = normalizeGraphId(rawEdge.source),
  targetKey = normalizeGraphId(rawEdge.target)
): GraphEdge<EdgeData> {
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
    // The text of the key, so that nothing keeps a second copy of it.
    source: rawEdge.source === sourceKey ? sourceKey : rawEdge.source,
    target: rawEdge.target === targetKey ? targetKey : rawEdge.target,
    sourceKey,
    targetKey,
    data: rawEdge.data,
    label: labelText(rawEdge.label),
    directed: rawEdge.directed ?? true,
    attributes: copyAttributes(readItemAttributes(rawEdge)),
    generatedId,
    index
  })
}

type Mutable<Item> = { -readonly [Field in keyof Item]: Item[Field] }

// Spreading a frozen record is about seven times slower than these copies. The
// caller changes and freezes them.

export function copyNode<NodeData>(
  node: GraphNode<NodeData>
): Mutable<GraphNode<NodeData>> {
  const copy: Record<keyof GraphNode, unknown> = {
    id: node.id,
    key: node.key,
    data: node.data,
    label: node.label,
    attributes: node.attributes,
    position: node.position,
    needsLayout: node.needsLayout,
    index: node.index
  }
  return copy as unknown as Mutable<GraphNode<NodeData>>
}

export function copyEdge<EdgeData>(
  edge: GraphEdge<EdgeData>
): Mutable<GraphEdge<EdgeData>> {
  const copy: Record<keyof GraphEdge, unknown> = {
    id: edge.id,
    key: edge.key,
    source: edge.source,
    target: edge.target,
    sourceKey: edge.sourceKey,
    targetKey: edge.targetKey,
    data: edge.data,
    label: edge.label,
    directed: edge.directed,
    attributes: edge.attributes,
    generatedId: edge.generatedId,
    index: edge.index
  }
  return copy as unknown as Mutable<GraphEdge<EdgeData>>
}

class NodeList<NodeData> extends ItemList<GraphNode<NodeData>> {
  override renumber(
    node: GraphNode<NodeData>,
    index: number
  ): GraphNode<NodeData> {
    const copy = copyNode(node)
    copy.index = index
    return Object.freeze(copy)
  }
}

class EdgeList<EdgeData> extends ItemList<GraphEdge<EdgeData>> {
  override renumber(
    edge: GraphEdge<EdgeData>,
    index: number
  ): GraphEdge<EdgeData> {
    const copy = copyEdge(edge)
    copy.index = index
    return Object.freeze(copy)
  }
}

export function createGraphStoreState<NodeData = unknown, EdgeData = unknown>(
  nodes: ItemList<GraphNode<NodeData>> = new NodeList(),
  edges: ItemList<GraphEdge<EdgeData>> = new EdgeList()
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
  if (attributes === NO_ATTRIBUTES && raw === undefined) return true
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
        raw !== undefined &&
        Object.is(node.id, raw.id) &&
        node.label === labelText(raw.label) &&
        Object.is(node.data, raw.data) &&
        Object.is(node.position?.x, raw.position?.x) &&
        Object.is(node.position?.y, raw.position?.y) &&
        matchesAttributes(node.attributes, readItemAttributes(raw))
      )
    }) &&
    edges.every((edge, index) => {
      const raw = rawEdges[index]
      return (
        raw !== undefined &&
        Object.is(edge.source, raw.source) &&
        Object.is(edge.generatedId ? undefined : edge.id, raw.id) &&
        Object.is(edge.target, raw.target) &&
        edge.label === labelText(raw.label) &&
        edge.directed === (raw.directed ?? true) &&
        Object.is(edge.data, raw.data) &&
        matchesAttributes(edge.attributes, readItemAttributes(raw))
      )
    })
  )
}

const NO_OPTIONS: CreateGraphEdgeOptions = Object.freeze({})

/** Validates the graph and normalizes it in the same pass. */
export function normalizeRawGraph<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>
): GraphStoreState<NodeData, EdgeData> {
  return runAtOnce(normalizeInSteps(graph))
}

export function* normalizeInSteps<NodeData = unknown, EdgeData = unknown>(
  graph: RawGraphInput<NodeData, EdgeData>
): Generator<void, GraphStoreState<NodeData, EdgeData>> {
  const nodes: GraphNode<NodeData>[] = []
  const edges: GraphEdge<EdgeData>[] = []
  const ends = new Int32Array((graph?.edges?.length ?? 0) * 2)
  const copyAttributes = sharedAttributes()
  const byKey = yield* readRawGraph(
    graph,
    (rawNode, index) => {
      const node = createGraphNode(
        rawNode as RawNode<NodeData>,
        index,
        copyAttributes
      )
      nodes.push(node)
      return node
    },
    (rawEdge, index, source, target) => {
      const edge = createGraphEdge(
        rawEdge as RawEdge<EdgeData>,
        index,
        NO_OPTIONS,
        copyAttributes,
        source.key,
        target.key
      )
      ends[index * 2] = source.index
      ends[index * 2 + 1] = target.index
      edges.push(edge)
      return edge
    }
  )

  const state = createGraphStoreState(
    // The copies drop the spare capacity that push reserved.
    new NodeList([...nodes], byKey.nodes),
    new EdgeList(
      [...edges],
      // Validation knows explicit edge ids only.
      byKey.edges?.size === edges.length ? byKey.edges : undefined,
      byKey.edges === undefined
    )
  )
  loadedEdgeEnds.set(state.edges.read(), { nodes: state.nodes.read(), ends })
  return state
}
