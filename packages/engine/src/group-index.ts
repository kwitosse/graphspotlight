import {
  GraphStore,
  type GraphEdge,
  type GraphNode,
  type GraphSnapshot
} from '@graphspotlight/core'

import { groupViewNodeId } from './group-node-id.js'
import type { GraphViewGroup, GraphViewGrouping } from './grouped-view.js'

/**
 * A graph and its groups as numbers. It stays the same until a node or a group
 * comes, goes or changes its members, so that opening a group in a large graph
 * does not read all of them again.
 */
export interface GroupIndex {
  readonly groups: readonly GraphViewGroup[]
  /** The nodes that were read last. Their keys did not change since. */
  nodes: readonly GraphNode[]
  readonly numbers: ReadonlyMap<string, number>
  /** The group of each node, or -1. */
  readonly groupOf: Int32Array
  /** For each group, itself and the groups around it, from the inside out. */
  readonly around: readonly (readonly number[])[]
  /** The nodes in each group and in the groups inside it. */
  readonly members: readonly (readonly string[])[]
  /** The keys of the closed groups. */
  readonly keys: readonly string[]
  edges?: readonly GraphEdge[]
  /** The numbers of both ends of each of these edges. */
  ends: Int32Array
}

const listChanges = Symbol.for('@graphspotlight/internal/changed-places')
const loadedEdgeEnds = Symbol.for('@graphspotlight/internal/edge-ends')

/**
 * Shared with Core only, which looks up both ends of an edge as it loads. Two
 * places per edge, or nothing for lists that changed since. Do not write to it.
 */
export const readLoadedEdgeEnds = (
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[]
): Int32Array | undefined =>
  (
    GraphStore.prototype as unknown as {
      [loadedEdgeEnds]?: (
        ...items: readonly (readonly object[])[]
      ) => Int32Array | undefined
    }
  )[loadedEdgeEnds]?.(nodes, edges)

/** Shared with Core only, which knows what was replaced in its lists. */
export const changedPlaces = (
  before: readonly unknown[],
  after: readonly unknown[]
): readonly number[] | undefined =>
  (
    GraphStore as unknown as {
      [listChanges]?: (
        ...lists: readonly (readonly unknown[])[]
      ) => readonly number[] | undefined
    }
  )[listChanges]?.(before, after)

/** Whether two lists have the same items, or items that `same` accepts. */
export const isSameList = <Item>(
  a: readonly Item[],
  b: readonly Item[],
  same?: (a: Item, b: Item) => boolean
): boolean => {
  if (a === b) return true
  if (a.length !== b.length) return false
  const places = changedPlaces(a, b)
  if (places)
    return places.every((at) => a[at] === b[at] || same?.(a[at], b[at]))
  // A plain loop, because these lists can hold everything in a large graph.
  for (let at = 0; at < a.length; at++)
    if (a[at] !== b[at] && !same?.(a[at], b[at])) return false
  return true
}

export const haveSameKeys = (
  a: readonly { readonly key: string }[],
  b: readonly { readonly key: string }[]
): boolean => isSameList(a, b, (one, other) => one.key === other.key)

export function indexGroups(
  { nodes }: GraphSnapshot,
  { groups }: GraphViewGrouping,
  previous: GroupIndex | undefined
): GroupIndex {
  if (
    previous &&
    isSameList(
      previous.groups,
      groups,
      (a, b) =>
        a.id === b.id && a.parentId === b.parentId && a.nodeIds === b.nodeIds
    ) &&
    haveSameKeys(previous.nodes, nodes)
  ) {
    previous.nodes = nodes
    return previous
  }
  const numbers = new Map<string, number>()
  for (const { key } of nodes) numbers.set(key, numbers.size)
  const groupNumbers = new Map(groups.map(({ id }, at) => [id, at]))
  const groupOf = new Int32Array(nodes.length).fill(-1)
  const around = groups.map(({ nodeIds = [] }, group) => {
    for (const id of nodeIds) {
      const node = numbers.get(String(id))
      if (node !== undefined) groupOf[node] = group
    }
    const all: number[] = []
    for (
      let at: number | undefined = group;
      at !== undefined;
      at = groupNumbers.get(groups[at].parentId!)
    )
      all.push(at)
    return all
  })
  const members = groups.map((): string[] => [])
  nodes.forEach(({ key }, node) => {
    for (const group of around[groupOf[node]] ?? []) members[group].push(key)
  })
  members.forEach(Object.freeze)
  return {
    groups,
    nodes,
    numbers,
    groupOf,
    around,
    members,
    keys: groups.map(({ id }) => groupViewNodeId(id)),
    ends: new Int32Array()
  }
}

const reserved = new WeakMap<object, readonly string[]>()

/** Only keys of this kind can collide with those that a view makes. */
export function reservedKeys(
  items: readonly { readonly key: string }[]
): readonly string[] {
  let keys = reserved.get(items)
  if (!keys) {
    const found: string[] = []
    // Most keys differ in the first character, which is quick to compare.
    for (const { key } of items)
      if (key[0] === '[' && key.startsWith('["graphora",')) found.push(key)
    keys = found
    reserved.set(items, keys)
  }
  return keys
}

/** The numbers of both ends of each edge. */
export function readEnds(
  index: GroupIndex,
  edges: readonly GraphEdge[]
): Int32Array {
  if (!index.edges || !isSameList(index.edges, edges)) {
    const loaded = readLoadedEdgeEnds(index.nodes, edges)
    index.ends = loaded ?? new Int32Array(2 * edges.length)
    if (!loaded)
      edges.forEach(({ sourceKey, targetKey }, at) => {
        index.ends[2 * at] = index.numbers.get(sourceKey)!
        index.ends[2 * at + 1] = index.numbers.get(targetKey)!
      })
  }
  index.edges = edges
  return index.ends
}
