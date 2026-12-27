import type { GraphSnapshot, Point } from '@graphspotlight/core'

import {
  groupKeysAround,
  groupParents,
  groupViewNodeId,
  type GraphViewGrouping
} from './grouped-view.js'

/** Rounding when many nodes move by the same distance. */
const TOLERANCE = 1e-6

/** Where the members of each group were when its closed node got its place. */
export type GroupMemberPlaces = ReadonlyMap<string, ReadonlyMap<string, Point>>

/**
 * Moves the remembered place of a closed group along when all of its members
 * moved by the same distance, for example with the box around them. Any other
 * move leaves it where it is.
 */
export function followMembers(
  source: GraphSnapshot,
  grouping: GraphViewGrouping,
  remembered: ReadonlyMap<string, Point | null>,
  before: GroupMemberPlaces
): {
  readonly positions: Map<string, Point | null>
  readonly places: GroupMemberPlaces
} {
  const positions = new Map(remembered)
  const places = new Map<string, Map<string, Point>>()
  // A group that closes now gets its place after this.
  const closed = new Set(grouping.collapsedGroupIds?.map(groupViewNodeId))
  if (remembered.size === 0 && closed.size === 0) return { positions, places }
  const parents = groupParents(grouping)
  const groupsOf = new Map<string, readonly string[]>()
  for (const group of grouping.groups) {
    const around = groupKeysAround(parents, group.id).filter(
      (key) => closed.has(key) || remembered.get(key)
    )
    if (around.length > 0)
      for (const id of group.nodeIds ?? []) groupsOf.set(String(id), around)
  }
  if (groupsOf.size === 0) return { positions, places }
  for (const { key, position } of source.nodes) {
    if (!position) continue
    for (const group of groupsOf.get(key) ?? []) {
      const members = places.get(group)
      if (members) members.set(key, position)
      else places.set(group, new Map([[key, position]]))
    }
  }
  for (const [group, members] of places) {
    const old = before.get(group)
    const moved = old && commonMove(old, members)
    const place = remembered.get(group)
    if (moved && place)
      positions.set(
        group,
        Object.freeze({ x: place.x + moved.x, y: place.y + moved.y })
      )
  }
  return { positions, places }
}

function commonMove(
  before: ReadonlyMap<string, Point>,
  after: ReadonlyMap<string, Point>
): Point | undefined {
  if (before.size !== after.size) return undefined
  let moved: Point | undefined
  for (const [key, { x, y }] of after) {
    const old = before.get(key)
    if (old === undefined) return undefined
    moved ??= { x: x - old.x, y: y - old.y }
    if (
      Math.abs(x - old.x - moved.x) > TOLERANCE ||
      Math.abs(y - old.y - moved.y) > TOLERANCE
    )
      return undefined
  }
  return moved && (moved.x !== 0 || moved.y !== 0) ? moved : undefined
}
