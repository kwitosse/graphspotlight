import type { GraphId } from '@graphspotlight/core'

import {
  countLinks,
  readField,
  type ArrangementOptions,
  type Draft,
  type Link,
  type NodeField
} from './arrange.js'

/** How a layout finds the parent of each node. */
export interface ParentOptions<N = unknown> {
  /**
   * The ID of the parent, or null at the top. Without it, edges go from parent
   * to child. The first way to a node counts, so cycles are fine.
   */
  readonly parentId?: NodeField<N, GraphId | null | undefined>
  /** Starts at this node and follows edges in both directions. */
  readonly rootId?: GraphId
}
export interface TreeArrangementOptions<N = unknown>
  extends ArrangementOptions, ParentOptions<N> {}

export interface Forest<E> {
  readonly roots: readonly number[]
  readonly children: readonly (readonly number[])[]
  /** -1 at the top. */
  readonly parent: Int32Array
  readonly depth: Uint32Array
  /** Parents before their children. */
  readonly order: readonly number[]
  /** Edges between a node and its parent. */
  readonly treeLinks: readonly Link<E>[]
}

export function growForest<N, E>(
  draft: Draft<N, E>,
  { parentId, rootId }: ParentOptions<N>
): Forest<E> {
  const { nodes, links } = draft
  const count = nodes.length
  const parent = new Int32Array(count).fill(-1)
  const depth = new Uint32Array(count)
  const children = nodes.map((): number[] => [])
  const roots: number[] = []
  const order: number[] = []
  const root = rootId === undefined ? -1 : draft.indexOf(rootId)
  if (rootId !== undefined && root < 0)
    throw new Error(`The root ${String(rootId)} is not in the graph.`)

  if (parentId !== undefined) {
    readField(nodes, parentId).forEach((id, node) => {
      if (id === null || id === undefined) return void roots.push(node)
      const at = draft.indexOf(id)
      if (at < 0)
        throw new Error(
          `Node ${String(nodes[node]!.id)} names the parent ${String(id)}, which is not in the graph.`
        )
      parent[node] = at
      children[at]!.push(node)
    })
    order.push(...roots)
    for (const node of order)
      for (const child of children[node]!) {
        depth[child] = depth[node]! + 1
        order.push(child)
      }
    if (order.length < count) {
      const reached = new Set(order)
      const stuck = nodes.find((_, node) => !reached.has(node))!
      throw new Error(`Node ${String(stuck.id)} is its own ancestor.`)
    }
  } else {
    const ahead = nodes.map((): number[] => [])
    const around = nodes.map((): number[] => [])
    const incoming = new Uint32Array(count)
    for (const { source, target, edge } of links) {
      ahead[source]!.push(target)
      around[source]!.push(target)
      around[target]!.push(source)
      incoming[target]!++
      if (edge.directed) continue
      ahead[target]!.push(source)
      incoming[source]!++
    }
    const seen = new Uint8Array(count)
    let cursor = 0
    const grow = (start: number, neighbors: readonly number[][]) => {
      if (seen[start]) return
      seen[start] = 1
      roots.push(start)
      order.push(start)
      for (; cursor < order.length; cursor++) {
        const node = order[cursor]!
        // Siblings keep the order of the nodes in the data.
        for (const child of neighbors[node]!.sort((a, b) => a - b)) {
          if (seen[child]) continue
          seen[child] = 1
          parent[child] = node
          depth[child] = depth[node]! + 1
          children[node]!.push(child)
          order.push(child)
        }
      }
    }
    if (root >= 0) grow(root, around)
    // With an undirected edge, either end could be the parent. Such parts start
    // at their best connected node, below.
    nodes.forEach((_, node) => {
      if (incoming[node] === 0) grow(node, ahead)
    })
    const linked = countLinks(draft)
    const rest = nodes
      .map((_, node) => node)
      .filter((node) => !seen[node])
      .sort((a, b) => linked[b]! - linked[a]! || a - b)
    for (const node of rest) grow(node, ahead)
  }

  const treeLinks: Link<E>[] = []
  const found = new Set<number>()
  for (const link of links) {
    const child =
      parent[link.target] === link.source
        ? link.target
        : parent[link.source] === link.target
          ? link.source
          : -1
    if (child < 0 || found.has(child)) continue
    found.add(child)
    treeLinks.push(link)
  }
  return { roots, children, parent, depth, order, treeLinks }
}

/** Each node with everything below it, parents first, as one list of rows. */
export function preorder(
  roots: readonly number[],
  children: readonly (readonly number[])[]
): number[] {
  const rows: number[] = []
  const pending = [...roots].reverse()
  while (pending.length > 0) {
    const node = pending.pop()!
    rows.push(node)
    for (let at = children[node]!.length - 1; at >= 0; at--)
      pending.push(children[node]![at]!)
  }
  return rows
}
