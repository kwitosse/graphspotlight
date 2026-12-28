import type { GraphNode, GraphSnapshot, Point } from '@graphspotlight/core'

import { isSameList, type GroupIndex } from './group-index.js'
import type { GraphViewGrouping } from './grouped-view.js'

/** Rounding when many nodes move by the same distance. */
const TOLERANCE = 1e-6

/** Where the members of each group were when its closed node got its place. */
export interface GroupMemberPlaces {
  readonly nodes: readonly GraphNode[]
  readonly index: GroupIndex
  /** The keys of the closed groups that this holds for. */
  readonly groups: ReadonlySet<string>
}

/**
 * Moves the remembered place of a closed group along when all of its members
 * moved by the same distance, for example with the box around them. Any other
 * move leaves it where it is.
 */
export function followMembers(
  { nodes }: GraphSnapshot,
  index: GroupIndex,
  { groups, collapsedGroupIds }: GraphViewGrouping,
  remembered: ReadonlyMap<string, Point | null>,
  before: GroupMemberPlaces | undefined
): {
  readonly positions: Map<string, Point | null>
  readonly places: GroupMemberPlaces
} {
  const positions = new Map(remembered)
  // A group that closes now gets its place after this.
  const closed = new Set(collapsedGroupIds)
  const { keys, members, around, groupOf } = index
  const places = {
    nodes,
    index,
    groups: new Set(
      keys.filter((key, at) => closed.has(groups[at].id) || remembered.get(key))
    )
  }
  if (!before || before.nodes === nodes) return { positions, places }

  const known = before.index
  const isSame = known === index
  /** How far the members of each group moved, or null without one distance. */
  const moves = keys.map((key, at): Point | null | undefined => {
    if (!before.groups.has(key) || !remembered.get(key)) return null
    if (isSame) return undefined
    const old = known.members[known.keys.indexOf(key)]
    return old && isSameList(old, members[at]) ? undefined : null
  })
  if (moves.every((move) => move === null)) return { positions, places }
  nodes.forEach(({ key, position }, node) => {
    const old = before.nodes[isSame ? node : known.numbers.get(key)!]?.position
    if (!position && !old) return
    for (const group of around[groupOf[node]] ?? []) {
      const move = moves[group]
      if (move === null) continue
      if (!position || !old) {
        moves[group] = null
        continue
      }
      const x = position.x - old.x
      const y = position.y - old.y
      if (move === undefined) moves[group] = { x, y }
      else if (
        Math.abs(x - move.x) > TOLERANCE ||
        Math.abs(y - move.y) > TOLERANCE
      )
        moves[group] = null
    }
  })
  moves.forEach((move, at) => {
    const place = remembered.get(keys[at])
    if (move && place && (move.x !== 0 || move.y !== 0))
      positions.set(
        keys[at],
        Object.freeze({ x: place.x + move.x, y: place.y + move.y })
      )
  })
  return { positions, places }
}
