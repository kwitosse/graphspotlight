import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import type { RenderEdge, RenderLabel, RenderNode } from './contract.js'
import { renderNodesByKey } from './edge-geometry.js'
import { labelsUseEdges, rememberEdgeLabels } from './label-rendering.js'
import {
  prepareEdge,
  prepareLabel,
  prepareNode,
  prepareRecords
} from './immutable-snapshot.js'
import {
  growIndexes,
  recordGrowth,
  recordRemoval,
  shrinkIndexes
} from './grown-records.js'
import { areFewChanges } from './record-changes.js'

interface Items<N, E> {
  readonly nodes: readonly GraphNode<N>[]
  readonly edges: readonly GraphEdge<E>[]
}

export interface RenderRecords<N, E> {
  readonly nodes: readonly RenderNode<N>[]
  readonly edges: readonly RenderEdge<E>[]
  readonly labels: readonly RenderLabel[]
}

export interface KeptRecords<N, E> {
  /** One record per item of the new graph, all frozen. */
  readonly records: RenderRecords<N, E>
  /** The item that each record shows, from the new graph if it is equal. */
  readonly items: Items<N, E>
}

/** What makes the records of new items. */
export interface RecordMaker<N, E> {
  node(item: GraphNode<N>): RenderNode<N>
  edge(
    item: GraphEdge<E>,
    source: RenderNode<N> | undefined,
    target: RenderNode<N> | undefined
  ): RenderEdge<E>
  nodeLabel(record: RenderNode<N>): RenderLabel | undefined
  edgeLabel(record: RenderEdge<E>): RenderLabel | undefined
}

/**
 * Takes the records of a graph over to one where a few items are gone or
 * appended, so that the others are not made again. Items that stay may have
 * changed: their records still show the old state. Returns null if the graphs
 * differ in more than that.
 */
export function keepRecords<N, E>(
  { nodes, edges, labels }: RenderRecords<N, E>,
  before: Items<N, E>,
  after: Items<N, E>,
  make: RecordMaker<N, E>
): KeptRecords<N, E> | null {
  const nodeSteps = findSteps(before.nodes, after.nodes, isSameNode)
  const edgeSteps =
    nodeSteps && findSteps(before.edges, after.edges, isSameEdge)
  if (!nodeSteps || !edgeSteps) return null
  // Edges can still end at the old record of a node that moved to the end.
  if (nodeSteps.added.some(({ key }) => nodeSteps.removedKeys.has(key)))
    return null

  const newNodes = nodeSteps.added.map((item) => prepareNode(make.node(item)))
  const nextNodes = [...without(nodes, nodeSteps.removed), ...newNodes]
  const kept = renderNodesByKey(nodes)
  const own = new Map(newNodes.map((node) => [node.key, node]))
  const endAt = (key: string) =>
    own.get(key) ?? (nodeSteps.removedKeys.has(key) ? undefined : kept.get(key))
  const newEdges = edgeSteps.added.map((item) =>
    prepareEdge(make.edge(item, endAt(item.sourceKey), endAt(item.targetKey)))
  )
  const nextEdges = [...without(edges, edgeSteps.removed), ...newEdges]

  // Node labels come first.
  const isKept = ({ ownerType, ownerKey }: RenderLabel) =>
    !(ownerType === 'node' ? nodeSteps : edgeSteps).removedKeys.has(ownerKey)
  const firstEdgeLabel = labelsUseEdges(labels, {})
    ? labels.findIndex(({ ownerType }) => ownerType === 'edge')
    : -1
  const nodeLabels = firstEdgeLabel < 0 ? labels.length : firstEdgeLabel
  const isGrown = nodeSteps.removed.length + edgeSteps.removed.length === 0
  const keptOf = (some: readonly RenderLabel[]) =>
    removedLabels.length === 0 ? some : some.filter(isKept)
  const removedLabels: number[] = []
  if (!isGrown)
    labels.forEach((label, place) => {
      if (!isKept(label)) removedLabels.push(place)
    })
  const newNodeLabels = labelsOf(newNodes, make.nodeLabel)
  const newEdgeLabels = labelsOf(newEdges, make.edgeLabel)
  const nextLabels = [
    // Slicing a frozen list is slow, and most graphs have no names on edges.
    ...keptOf(firstEdgeLabel < 0 ? labels : labels.slice(0, nodeLabels)),
    ...newNodeLabels,
    ...(firstEdgeLabel < 0 ? [] : keptOf(labels.slice(nodeLabels))),
    ...newEdgeLabels
  ]
  for (const records of [nextNodes, nextEdges, nextLabels])
    prepareRecords(records)
  if (firstEdgeLabel < 0 || newEdgeLabels.length > 0)
    rememberEdgeLabels(nextLabels, newEdgeLabels.length > 0)
  recordSteps(nodes, nextNodes, nodeSteps.removed)
  recordSteps(edges, nextEdges, edgeSteps.removed)
  const [old, next] = [
    { nodes, edges },
    { nodes: nextNodes, edges: nextEdges }
  ]
  if (isGrown) growIndexes(old, next)
  else shrinkIndexes(old, next, nodeSteps.removed, edgeSteps.removed)
  // New names of nodes go in front of those of edges, which then move.
  if (nodeLabels === labels.length || newNodeLabels.length === 0)
    recordSteps(labels, nextLabels, removedLabels)
  return {
    records: { nodes: nextNodes, edges: nextEdges, labels: nextLabels },
    items: { nodes: nodeSteps.items, edges: edgeSteps.items }
  }
}

function recordSteps<T extends object>(
  before: readonly T[],
  after: readonly T[],
  removed: readonly number[]
): void {
  if (removed.length > 0) recordRemoval(before, after, removed)
  else if (after.length > before.length) recordGrowth(before, after)
}

interface Steps<Item> {
  /** Places in the old order. */
  readonly removed: readonly number[]
  readonly removedKeys: ReadonlySet<string>
  /** Items at the end of the new order. */
  readonly added: readonly Item[]
  readonly items: readonly Item[]
}

function findSteps<Item extends { readonly key: string }>(
  before: readonly Item[],
  after: readonly Item[],
  isSame: (a: Item, b: Item) => boolean
): Steps<Item> | null {
  const removed: number[] = []
  const removedKeys = new Set<string>()
  let items = after
  let kept = 0
  for (let place = 0; place < before.length; place++) {
    const item = before[place]
    const next = kept < after.length ? after[kept] : undefined
    if (item === next) {
      kept++
      continue
    }
    const { key } = item
    if (next?.key === key) {
      if (!isSame(item, next)) {
        if (items === after) items = after.slice()
        ;(items as Item[])[kept] = item
      }
      kept++
    } else {
      removed.push(place)
      removedKeys.add(key)
      if (!areFewChanges(removed.length, before.length)) return null
    }
  }
  if (!areFewChanges(after.length - kept, before.length)) return null
  return { removed, removedKeys, added: after.slice(kept), items }
}

/** Items behind a removed one are new objects with another `index`. */
function isSameNode(a: GraphNode, b: GraphNode): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.position === b.position &&
      a.label === b.label &&
      a.data === b.data &&
      a.attributes === b.attributes &&
      a.needsLayout === b.needsLayout)
  )
}

function isSameEdge(a: GraphEdge, b: GraphEdge): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.source === b.source &&
      a.target === b.target &&
      a.label === b.label &&
      a.data === b.data &&
      a.attributes === b.attributes &&
      a.directed === b.directed)
  )
}

function without<T>(
  items: readonly T[],
  places: readonly number[]
): readonly T[] {
  if (places.length === 0) return items
  const result: T[] = []
  let next = 0
  for (let place = 0; place < items.length; place++)
    if (places[next] === place) next++
    else result.push(items[place])
  return result
}

function labelsOf<T>(
  records: readonly T[],
  make: (record: T) => RenderLabel | undefined
): RenderLabel[] {
  return records.flatMap((record) => {
    const label = make(record)
    return label ? [prepareLabel(label)] : []
  })
}
