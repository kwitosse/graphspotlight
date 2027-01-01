import {
  createGraphStore,
  type GraphAttributes,
  type GraphBatchOperation,
  type GraphEdge,
  type GraphId,
  type GraphNode,
  type GraphSnapshot,
  type Point,
  type RawEdge,
  type RawGraphInput,
  type RawNode
} from '@graphspotlight/core'
import { readItemAttributes } from '@graphspotlight/core/internal'
import { markCheckedGraph } from './large-graphs.js'
import { areFewChanges } from './record-changes.js'

/** The same rule as in Core: a number is text, and null is no label. */
export const labelText = (label: unknown) =>
  label == null ? undefined : String(label)

/** Core reports these operations as a load. An older Core reports a batch. */
const loadAsBatch = Symbol.for('@graphspotlight/internal/load-as-batch')
/** Marks an added edge whose ID the store would have made itself. */
const restoreGeneratedEdgeId = Symbol.for(
  '@graphspotlight/internal/restore-generated-edge-id'
)

export interface SourceComparison<N, E> {
  /** The new graph. Items that say the same keep their records. */
  readonly snapshot: GraphSnapshot<N, E>
  readonly changes: {
    readonly changed: boolean
    readonly nodeKeys: ReadonlySet<string>
    readonly edgeKeys: ReadonlySet<string>
  }
  readonly listChanges: typeof listChanges
  readonly keepPlaces: typeof keepPlaces
}

/**
 * Compares a graph with the one before it, for an app that passes the whole
 * graph after each small change. The result is the same as reading and checking
 * all of it, but only the items that differ are read. Returns null when the
 * graphs differ in more than a few items or when something about them needs a
 * full check, for example because the new graph is invalid.
 */
export function compareSource<N, E>(
  previous: GraphSnapshot<N, E>,
  graph: RawGraphInput<N, E>
): SourceComparison<N, E> | null {
  const rawEdges = graph?.edges ?? []
  if (!Array.isArray(graph?.nodes) || !Array.isArray(rawEdges)) return null
  const nodes = align(previous.nodes, graph.nodes, isSameSourceNode)
  const edges = nodes && align(previous.edges, rawEdges, isSameEdge)
  if (!nodes || !edges) return null

  const { removed: goneNodes, different: newNodes } = nodes
  const { removed: goneEdges, different: newEdges } = edges
  // The place of an edge without an ID is part of the ID that it gets.
  if (goneEdges.length > 0 && previous.edges.some((edge) => edge.generatedId))
    return null
  const incomingNodes = nodes.kept
  const incomingEdges = edges.kept
  try {
    const { nodes: read } = createGraphStore<N, E>({
      nodes: newNodes.map((place) => graph.nodes[place])
    }).snapshot()
    newNodes.forEach((place, i) => (incomingNodes[place] = read[i]))
    if (newEdges.length > 0) {
      const raws = newEdges.map((place) =>
        withId(rawEdges[place] as RawEdge<E>, place)
      )
      const ends = new Map<string, { id: GraphId }>()
      for (const { source, target } of raws)
        for (const id of [source, target]) ends.set(String(id), { id })
      const { edges: read } = createGraphStore<unknown, E>({
        nodes: [...ends.values()],
        edges: raws
      }).snapshot()
      newEdges.forEach((place, i) => {
        const generatedId = rawEdges[place].id === undefined
        incomingEdges[place] = generatedId
          ? Object.freeze({ ...read[i], generatedId })
          : read[i]
      })
      for (const { key } of incomingNodes) ends.delete(key)
      if (ends.size > 0) return null
    }
  } catch {
    // A full check tells what is wrong with the whole graph.
    return null
  }
  if (
    hasTwice(incomingNodes, previous.nodes.length - goneNodes.length) ||
    hasTwice(incomingEdges, previous.edges.length - goneEdges.length)
  )
    return null
  const nodeKeys = new Set(goneNodes.map(({ key }) => key))
  if (
    nodeKeys.size > 0 &&
    incomingEdges.some(
      ({ sourceKey, targetKey }) =>
        nodeKeys.has(sourceKey) || nodeKeys.has(targetKey)
    )
  )
    return null
  const edgeKeys = new Set(goneEdges.map(({ key }) => key))
  for (const place of newNodes) nodeKeys.add(incomingNodes[place].key)
  for (const place of newEdges) edgeKeys.add(incomingEdges[place].key)
  return {
    snapshot: {
      version: previous.version,
      nodes: Object.freeze(incomingNodes),
      edges: Object.freeze(incomingEdges),
      bounds: null
    },
    changes: {
      changed: nodeKeys.size + edgeKeys.size > 0,
      nodeKeys,
      edgeKeys
    },
    listChanges,
    keepPlaces
  }
}

/**
 * The checked graph with the current places of its nodes, as far as they stay
 * there. New nodes without a position have none.
 */
export function keepPlaces<N, E>(
  live: GraphSnapshot<N, E>,
  graph: RawGraphInput<N, E>,
  retained: ReadonlySet<string>
): RawGraphInput<N, E> {
  let byKey: Map<string, GraphNode<N>> | undefined
  const kept = {
    ...graph,
    nodes: graph.nodes.map((raw, place) => {
      const key = String(raw.id)
      // Nearly all nodes have the same place in both lists.
      let node: GraphNode<N> | undefined = live.nodes[place]
      if (node?.key !== key) {
        byKey ??= new Map(live.nodes.map((node) => [node.key, node]))
        node = byKey.get(key)
      }
      const position = node?.position
      return position && (raw.position === undefined || retained.has(key))
        ? { ...raw, position }
        : raw
    })
  }
  markCheckedGraph(kept)
  return kept
}

/**
 * The operations that turn the current graph into a checked new one. Nodes that
 * are `retained` or have no position in the new graph stay where they are.
 * Returns null when that is not possible or not worth it, for example when a
 * new node has no position.
 */
export function listChanges<N, E>(
  live: GraphSnapshot<N, E>,
  graph: RawGraphInput<N, E>,
  retained: ReadonlySet<string> = new Set()
): readonly GraphBatchOperation<N, E>[] | null {
  const rawEdges = graph.edges ?? []
  const stays = ({ key }: GraphNode<N>, raw: RawNode<N>) =>
    raw.position === undefined || (retained.size > 0 && retained.has(key))
  const nodes = align(
    live.nodes,
    graph.nodes,
    (node, raw) =>
      node.position !== null &&
      hasSameContent(node, raw) &&
      (stays(node, raw) || isSamePoint(node.position, raw.position))
  )
  // Finding a place for a new node is up to someone else.
  const needsPlace = nodes?.different.some(
    (place) => !nodes.kept[place] && !graph.nodes[place].position
  )
  const edges = nodes && !needsPlace && align(live.edges, rawEdges, isSameEdge)
  if (
    !nodes ||
    !edges ||
    (edges.removed.length > 0 && live.edges.some((edge) => edge.generatedId))
  )
    return null
  const goneNodes = new Set(nodes.removed.map(({ key }) => key))
  const operations: GraphBatchOperation<N, E>[] = []
  for (const { id } of edges.removed)
    operations.push({ type: 'remove-edge', id })
  for (const place of nodes.different) {
    const raw = graph.nodes[place]
    const node = nodes.kept[place] as GraphNode<N> | undefined
    if (!node) {
      // Removing a node that moved to the end would also remove its edges.
      if (goneNodes.has(String(raw.id))) return null
      operations.push({ type: 'add-node', node: raw })
      continue
    }
    if (!node.position) return null
    const { id } = node
    if (node.label !== labelText(raw.label))
      operations.push({ type: 'update-node-label', id, label: raw.label })
    if (!Object.is(node.data, raw.data))
      operations.push({ type: 'update-node-data', id, data: raw.data as N })
    if (!isSameAttributes(node.attributes, readItemAttributes(raw)))
      operations.push({
        type: 'update-node-attributes',
        id,
        attributes: readItemAttributes(raw) ?? {},
        mode: 'replace'
      })
    if (!stays(node, raw) && !isSamePoint(node.position, raw.position))
      operations.push({
        type: 'update-node-position',
        id,
        position: raw.position!
      })
  }
  for (const place of edges.different) {
    const raw = rawEdges[place]
    const edge = edges.kept[place] as GraphEdge<E> | undefined
    if (!edge) {
      operations.push({
        type: 'add-edge',
        edge: withId(raw, place),
        ...(raw.id === undefined && { [restoreGeneratedEdgeId]: true })
      })
      continue
    }
    if (!hasSameEnds(edge, raw)) return null
    const { id } = edge
    if (edge.label !== labelText(raw.label))
      operations.push({ type: 'update-edge-label', id, label: raw.label })
    if (!Object.is(edge.data, raw.data))
      operations.push({ type: 'update-edge-data', id, data: raw.data as E })
    if (!isSameAttributes(edge.attributes, readItemAttributes(raw)))
      operations.push({
        type: 'update-edge-attributes',
        id,
        attributes: readItemAttributes(raw) ?? {},
        mode: 'replace'
      })
  }
  for (const { id } of nodes.removed)
    operations.push({ type: 'remove-node', id })
  return operations.length > 0
    ? Object.assign(operations, { [loadAsBatch]: true })
    : null
}

interface Alignment<Item> {
  /** Old records in the new order. Empty places belong to added items. */
  readonly kept: Item[]
  /** Places of added items and of those that say something else now. */
  readonly different: readonly number[]
  readonly removed: readonly Item[]
}

/**
 * Finds what differs if items were only changed, removed, or added at the end.
 * Null for any other order and for more than a few differences.
 */
function align<
  Item extends { readonly id: GraphId; readonly generatedId?: boolean },
  Raw extends { readonly id?: GraphId }
>(
  before: readonly Item[],
  after: readonly Raw[],
  isSame: (item: Item, raw: Raw) => boolean
): Alignment<Item> | null {
  const kept: Item[] = []
  const different: number[] = []
  const removed: Item[] = []
  for (const item of before) {
    const place = kept.length
    const raw = after[place] as Raw | null | undefined
    if (raw && Object.is(raw.id, item.generatedId ? undefined : item.id)) {
      kept.push(item)
      if (isSame(item, raw)) continue
      different.push(place)
    } else removed.push(item)
    if (!areFewChanges(different.length + removed.length, before.length))
      return null
  }
  const added = after.length - kept.length
  if (!areFewChanges(different.length + added, before.length)) return null
  for (let place = kept.length; place < after.length; place++)
    different.push(place)
  kept.length = after.length
  return { kept, different, removed }
}

function isSameSourceNode(node: GraphNode, raw: RawNode): boolean {
  return hasSameContent(node, raw) && isSamePoint(node.position, raw.position)
}

function isSameEdge(edge: GraphEdge, raw: RawEdge): boolean {
  return hasSameEnds(edge, raw) && hasSameContent(edge, raw)
}

function hasSameEnds(edge: GraphEdge, raw: RawEdge): boolean {
  return (
    edge.source === raw.source &&
    edge.target === raw.target &&
    edge.directed === (raw.directed ?? true)
  )
}

function hasSameContent(
  item: GraphNode | GraphEdge,
  raw: RawNode | RawEdge
): boolean {
  return (
    item.label === labelText(raw.label) &&
    Object.is(item.data, raw.data) &&
    isSameAttributes(item.attributes, readItemAttributes(raw))
  )
}

function isSamePoint(a: Point | null, b: Point | undefined): boolean {
  // Null is no valid position, so it needs a full check.
  return a ? a.x === b?.x && a.y === b.y : b === undefined
}

function isSameAttributes(
  attributes: Readonly<GraphAttributes>,
  raw: GraphAttributes | undefined
): boolean {
  for (const key in raw)
    if (
      !Object.is(attributes[key], raw[key]) ||
      !Object.hasOwn(attributes, key)
    )
      return false
  for (const key in attributes)
    if (!raw || !Object.hasOwn(raw, key)) return false
  return true
}

/** Whether an item from this place on has the key of another one. */
function hasTwice(
  items: readonly { readonly key: string }[],
  from: number
): boolean {
  const added = new Set<string>()
  for (let place = from; place < items.length; place++)
    added.add(items[place].key)
  if (added.size < items.length - from) return true
  if (added.size > 0)
    for (let place = 0; place < from; place++)
      if (added.has(items[place].key)) return true
  return false
}

/** The ID that the store gives an edge at this place. */
function withId<E>(raw: RawEdge<E>, place: number): RawEdge<E> {
  return raw.id === undefined
    ? { ...raw, id: `__edge:${raw.source}->${raw.target}:${place}` }
    : raw
}
