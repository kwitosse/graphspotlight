import type { Point } from '@graphspotlight/core'
import type { LayoutPadding } from '@graphspotlight/layouts'

/** A node that can move out of the way. `x` and `y` change in place. */
export interface AsideNode {
  readonly key: string
  x: number
  y: number
  readonly width: number
  readonly height: number
  /** Extra room below the body, for example for a label. */
  readonly below?: number
  /** The open groups around the node, from the inside out. */
  readonly groups?: readonly AsideGroup[]
  /** Stays where it is. */
  readonly fixed?: boolean
}

export interface AsideGroup {
  readonly id: string
  readonly padding: LayoutPadding
}

/** A straight edge that no node should sit on. */
export interface AsideLine {
  readonly from: Point
  readonly to: Point
  /** The nodes at both ends. */
  readonly ends: readonly [string, string]
}

/** Two boxes may come this close before one of them has to move. */
export const TIGHT_GAP = 2
/** Room that a node keeps after it moved. */
export const CLEAR_GAP = 16
const ROUNDING = 1e-6

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

interface Unit extends Box {
  readonly members: readonly AsideNode[]
  readonly isGroup: boolean
  readonly fixed: boolean
  readonly pushes: boolean
}

/**
 * Moves nodes away from those in `pushing`, which stay in place themselves. A
 * moved node pushes the next one, and nothing moves twice. An open group moves
 * as a whole when something outside of it needs the room. Returns false when a
 * fixed node is in the way.
 */
export function pushAside(
  nodes: readonly AsideNode[],
  pushing: ReadonlySet<string>,
  lines: readonly AsideLine[] = []
): boolean {
  return settle(nodes, 0, pushing, lines)
}

/** `depth` counts the groups around these nodes. */
function settle(
  nodes: readonly AsideNode[],
  depth: number,
  pushing: ReadonlySet<string>,
  lines: readonly AsideLine[]
): boolean {
  let free = true
  const units: Unit[] = []
  for (const { group, members } of partsOf(nodes, depth)) {
    const pushes = members.some(({ key }) => pushing.has(key))
    if (group && pushes)
      free = settle(members, depth + 1, pushing, lines) && free
    units.push({
      ...surround(members, group),
      members,
      isGroup: group !== undefined,
      fixed: pushes || members.some(({ fixed }) => fixed === true),
      pushes
    })
  }
  const obstacles = units.filter((unit) => unit.fixed)
  const waiting = new Set(units.filter((unit) => !unit.fixed))
  const keys = depth > 0 && new Set(nodes.map(({ key }) => key))
  const crossing = keys
    ? lines.filter(({ ends }) => ends.every((key) => keys.has(key)))
    : lines
  const move = (unit: Unit): Unit => {
    const { x, y } = wayOut(unit, obstacles, crossing)
    for (const node of unit.members) {
      node.x += x
      node.y += y
    }
    unit.left += x
    unit.right += x
    unit.top += y
    unit.bottom += y
    waiting.delete(unit)
    obstacles.push(unit)
    return unit
  }
  const queue = units.filter((unit) => unit.pushes)
  if (
    queue.some((unit) =>
      obstacles.some(
        (other) => other !== unit && !other.pushes && overlaps(unit, other, 0)
      )
    )
  )
    free = false
  for (const line of crossing)
    for (const unit of [...waiting])
      if (isOnLine(unit, line)) queue.push(move(unit))
  for (const unit of queue)
    for (const other of [...waiting])
      if (overlaps(unit, other, TIGHT_GAP)) queue.push(move(other))
  return free
}

/** Single nodes, and all nodes of each group at this depth. */
export function partsOf(
  nodes: readonly AsideNode[],
  depth: number
): { group?: AsideGroup; members: AsideNode[] }[] {
  const parts: { group?: AsideGroup; members: AsideNode[] }[] = []
  const byGroup = new Map<string, AsideNode[]>()
  for (const node of nodes) {
    const group = node.groups?.[node.groups.length - 1 - depth]
    const known = group && byGroup.get(group.id)
    if (known) known.push(node)
    else {
      const members = [node]
      parts.push({ ...(group && { group }), members })
      if (group) byGroup.set(group.id, members)
    }
  }
  return parts
}

export function surround(
  members: readonly AsideNode[],
  group: AsideGroup | undefined
): Box {
  const box = {
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity
  }
  for (const { x, y, width, height, below = 0 } of members) {
    box.left = Math.min(box.left, x - width / 2)
    box.right = Math.max(box.right, x + width / 2)
    box.top = Math.min(box.top, y - height / 2)
    box.bottom = Math.max(box.bottom, y + height / 2 + below)
  }
  if (!group) return box
  // The padding of an outer group already counts the levels inside.
  const { left, right, top, bottom } = group.padding
  return {
    left: box.left - left,
    right: box.right + right,
    top: box.top - top,
    bottom: box.bottom + bottom
  }
}

export function overlaps(a: Box, b: Box, gap: number): boolean {
  return (
    a.left < b.right + gap - ROUNDING &&
    a.right > b.left - gap + ROUNDING &&
    a.top < b.bottom + gap - ROUNDING &&
    a.bottom > b.top - gap + ROUNDING
  )
}

function isOnLine(unit: Unit, line: AsideLine): boolean {
  return (
    // An edge into a group always meets its box.
    !unit.isGroup &&
    !line.ends.includes(unit.members[0]!.key) &&
    boundsNear(line, unit, 0) !== null
  )
}

/** The shortest straight way out of everything that is in the way. */
function wayOut(
  unit: Unit,
  obstacles: readonly Unit[],
  lines: readonly AsideLine[]
): Point {
  let best = { x: 0, y: 0 }
  let shortest = Infinity
  for (const way of [
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: -1, y: 0 }
  ]) {
    let distance = 0
    // Every step clears one obstacle for good, so there are only so many.
    for (let step = 0; step <= 2 * (obstacles.length + lines.length); step++) {
      const at = shifted(unit, way, distance)
      let blocker: Box | null | undefined = obstacles.find((other) =>
        overlaps(at, other, CLEAR_GAP)
      )
      for (const line of lines) {
        if (blocker) break
        if (unit.isGroup || line.ends.includes(unit.members[0]!.key)) continue
        blocker = boundsNear(line, at, CLEAR_GAP / 2)
      }
      if (!blocker) break
      distance =
        CLEAR_GAP +
        (way.x > 0
          ? blocker.right - unit.left
          : way.x < 0
            ? unit.right - blocker.left
            : way.y > 0
              ? blocker.bottom - unit.top
              : unit.bottom - blocker.top)
      if (distance >= shortest) break
    }
    if (distance >= shortest) continue
    shortest = distance
    best = { x: way.x * distance, y: way.y * distance }
  }
  return best
}

function shifted(box: Box, way: Point, distance: number): Box {
  return {
    left: box.left + way.x * distance,
    right: box.right + way.x * distance,
    top: box.top + way.y * distance,
    bottom: box.bottom + way.y * distance
  }
}

/** The part of a line that runs through a box with some room around it. */
export function boundsNear(
  { from, to }: Pick<AsideLine, 'from' | 'to'>,
  box: Box,
  gap: number
): Box | null {
  let start = 0
  let end = 1
  for (const [origin, delta, low, high] of [
    [from.x, to.x - from.x, box.left - gap, box.right + gap],
    [from.y, to.y - from.y, box.top - gap, box.bottom + gap]
  ] as const) {
    if (delta === 0) {
      if (origin <= low || origin >= high) return null
      continue
    }
    const a = (low - origin) / delta
    const b = (high - origin) / delta
    start = Math.max(start, Math.min(a, b))
    end = Math.min(end, Math.max(a, b))
  }
  if (start >= end) return null
  const x = [start, end].map((share) => from.x + (to.x - from.x) * share)
  const y = [start, end].map((share) => from.y + (to.y - from.y) * share)
  return {
    left: Math.min(...x),
    right: Math.max(...x),
    top: Math.min(...y),
    bottom: Math.max(...y)
  }
}
