import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import type { GraphListConnection } from './item-list.js'

/** Where the list is while a person follows connections. */
export interface ListPlace {
  readonly index: number
  /** The node whose connections Alt with up or down steps through. */
  readonly pivot?: string
  /** From 1, among `total` connections of the pivot. 0 on a node. */
  readonly position: number
  readonly total: number
}

export type FollowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

interface ListItems {
  readonly nodes: readonly GraphNode[]
  readonly edges: readonly GraphEdge[]
}

/** The places in the list of the connections of a node, in list order. */
export function connectionsOf(
  { nodes, edges }: ListItems,
  key: string,
  direction: 'any' | 'in' | 'out' = 'any'
): number[] {
  const found: number[] = []
  // One pass is quick enough for a key press, so there is no index to keep.
  edges.forEach((edge, index) => {
    const leaves = edge.sourceKey === key
    const arrives = edge.targetKey === key
    const fits =
      direction === 'any' || !edge.directed
        ? leaves || arrives
        : direction === 'out'
          ? leaves
          : arrives
    if (fits) found.push(nodes.length + index)
  })
  return found
}

/**
 * The next place on a walk along the edges. Up and down step through the
 * connections of a node. Right goes with the direction of the edges and left
 * against it, from a node to an edge and from there to the next node. `null`
 * when there is no such connection.
 */
export function followConnection(
  items: ListItems,
  from: Pick<ListPlace, 'index' | 'pivot'>,
  key: FollowKey
): ListPlace | null {
  const { nodes, edges } = items
  const node = nodes[from.index]
  const edge = edges[from.index - nodes.length]
  const toEdge = (pivot: string, index: number | undefined) => {
    if (index === undefined) return null
    const all = connectionsOf(items, pivot)
    return {
      index,
      pivot,
      position: all.indexOf(index) + 1,
      total: all.length
    }
  }
  const isVertical = key === 'ArrowUp' || key === 'ArrowDown'
  if (node) {
    const direction = isVertical ? 'any' : key === 'ArrowRight' ? 'out' : 'in'
    const connections = connectionsOf(items, node.key, direction)
    return toEdge(
      node.key,
      key === 'ArrowUp' ? connections.at(-1) : connections[0]
    )
  }
  if (!edge) return null
  const pivot =
    from.pivot === edge.sourceKey || from.pivot === edge.targetKey
      ? from.pivot
      : edge.sourceKey
  if (isVertical) {
    const all = connectionsOf(items, pivot)
    const step = key === 'ArrowDown' ? 1 : all.length - 1
    return toEdge(pivot, all[(all.indexOf(from.index) + step) % all.length])
  }
  const other = pivot === edge.sourceKey ? edge.targetKey : edge.sourceKey
  // Without a direction, right goes on and left goes back.
  const [ahead, behind] = edge.directed
    ? [edge.targetKey, edge.sourceKey]
    : [other, pivot]
  const goal = key === 'ArrowRight' ? ahead : behind
  const index = nodes.findIndex((entry) => entry.key === goal)
  return index < 0
    ? null
    : {
        index,
        position: 0,
        total: connectionsOf(items, goal).length
      }
}

/** The text for an app that brings none of its own. */
export function describeConnection({
  label,
  position,
  count,
  missing
}: GraphListConnection): string {
  if (position > 0) return `Connection ${position} of ${count} of ${label}`
  if (missing)
    return `${label} has no ${missing === 'out' ? 'outgoing' : 'incoming'} connections`
  return count === 0
    ? 'No connections'
    : `${count} ${count === 1 ? 'connection' : 'connections'}`
}

const TYPING_MS = 700
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()

/** Finds nodes by the first letters of their names, as in a list of the system. */
export function createTypeAhead() {
  let typed = ''
  let last = -Infinity
  let names: readonly string[] = []
  let source: unknown
  return {
    /** Whether a space continues a name instead of selecting. */
    isTyping: (time: number) => typed !== '' && time - last < TYPING_MS,
    /** The place of the next match, or -1. `read` returns a name for a place. */
    find(
      letter: string,
      time: number,
      nodes: readonly unknown[],
      active: number,
      read: (index: number) => string
    ): number {
      if (time - last >= TYPING_MS) typed = ''
      last = time
      const next = plain(letter)
      // The same letter again goes on to the next name that starts with it.
      const isRepeated = typed === next
      typed = isRepeated ? next : typed + next
      if (source !== nodes) {
        names = nodes.map((_, index) => plain(read(index)))
        source = nodes
      }
      const start = isRepeated || typed.length === 1 ? active + 1 : active
      for (let step = 0; step < names.length; step++) {
        const index = (start + step) % names.length
        if (names[index]!.startsWith(typed)) return index
      }
      // Then the space was not part of a name.
      if (letter === ' ') typed = ''
      return -1
    },
    /** New texts need new names. */
    reset() {
      source = undefined
    }
  }
}
