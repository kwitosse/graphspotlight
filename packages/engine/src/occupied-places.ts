import type { Point } from '@graphspotlight/core'

import type { OpenGroup } from './group-members.js'
import { boundsNear } from './push-aside.js'

export interface NodeSize {
  readonly width: number
  readonly height: number
}

/** The room that a node takes. */
export interface NodeRoom {
  /** The node's own size. Without it, a node keeps the general clearance. */
  readonly size?: NodeSize
  /** The block of the label, centered right below the node. */
  readonly label?: NodeSize
  /** The open groups around the node, from the inside out. */
  readonly groups?: readonly OpenGroup[]
  /** Set for a member of a closed group. No box is drawn around it. */
  readonly unseen?: boolean
}

export interface Place extends Point {
  readonly room: NodeRoom
  readonly key?: string
  /** The last count that came across this place. */
  seen?: number
}

export interface OccupiedPlaces {
  /** Every place, in the order in which they came. */
  readonly all: readonly Place[]
  /** All lists that hold this place, or have to when it is new. */
  listsOf(place: Place): Place[][]
  add(point: Point, room: NodeRoom, key?: string): void
  /** Forgets everything. Only then can a place become free again. */
  reset(): void
  /** Counts how often `reset` was called. */
  readonly revision: number
  /** How many nodes a straight edge between these two points runs through. */
  countCrossed(from: Point, to: Point, ends: readonly string[]): number
  /** A node that one at this point would touch, if there is one. */
  blocker(point: Point, room: NodeRoom): Place | undefined
  /**
   * How many other nodes the boxes of its groups would newly reach over if a node
   * came here. That can happen although the place itself is free.
   */
  countSwallowed(point: Point, room: NodeRoom): number
  /** The middle of the innermost of these groups that has a box. */
  middleOf(groups: readonly OpenGroup[] | undefined): GroupMiddle | undefined
  /** How far apart two nodes are on one axis when `after` just clears `before`. */
  apart(before: NodeRoom, after: NodeRoom, axis: 'x' | 'y'): number
}

export interface GroupMiddle {
  readonly group: OpenGroup
  /** The same object until the group grows. */
  readonly extent: Extent
  readonly point: Point
}

/** The nodes of an open group, without the room around them. */
export interface Extent {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** Room between two nodes when one of them has its own size. */
const SIZED_GAP = 16
/** Diameter of a node without its own size, as far as labels are concerned. */
const DEFAULT_SIDE = 32
const DEFAULT_SIZE: NodeSize = { width: DEFAULT_SIDE, height: DEFAULT_SIDE }
/** Room beside a label. A theme can draw nodes or text a little larger. */
const LABEL_GAP = 8
/** A larger node is compared one by one instead of filling the grid. */
const MAX_CELLS = 64
/** A longer line is compared with all nodes. */
const MAX_STEPS = 2048
/** Leaves room for rounding, so that a quick test never says too much. */
const ALMOST = 1 - 1e-9
/** Turns a column and a row into one number. Cells that share it only cost time. */
const CELL_ROWS = 2 ** 24

/** Makes similar averages equal, so that a new node does not change the grid. */
export function roundSide(average: number): number {
  return average > 0 ? 2 ** Math.round(Math.log2(average)) : 0
}

/**
 * Remembers where nodes and their labels are in a grid, so that a lookup only
 * compares a few. Nodes without their own size keep `clearance` between their
 * centers.
 */
export function createOccupiedPlaces(
  clearance: number,
  averageSide: number
): OccupiedPlaces {
  const cellSize = Math.max(clearance, averageSide)
  const cells = new Map<number, Place[]>()
  const all: Place[] = []
  const large: Place[] = []
  const extents = new Map<OpenGroup, Extent>()
  const boxes = new Map<OpenGroup, Place>()

  /** The box around a group once this node is in it. */
  const boxWith = (
    group: OpenGroup,
    { x, y, room: { size = DEFAULT_SIZE } }: Place
  ): { readonly extent: Extent; readonly box: Place } => {
    const old = extents.get(group)
    const extent = {
      left: Math.min(old?.left ?? Infinity, x - size.width / 2),
      right: Math.max(old?.right ?? -Infinity, x + size.width / 2),
      top: Math.min(old?.top ?? Infinity, y - size.height / 2),
      bottom: Math.max(old?.bottom ?? -Infinity, y + size.height / 2)
    }
    const { left, right, top, bottom } = extent
    const { padding } = group
    return {
      extent,
      box: {
        x: (left + right) / 2,
        y: (top - padding.top + bottom + padding.bottom) / 2,
        room: {
          size: {
            width: right - left + padding.left + padding.right,
            height: bottom - top + padding.top + padding.bottom
          },
          groups: group.parents
        }
      }
    }
  }
  const isIn = (group: OpenGroup, { room }: Place) =>
    room.groups?.includes(group) === true
  const touches = (a: Place, b: Place): boolean => {
    const x = Math.abs(a.x - b.x)
    const y = Math.abs(a.y - b.y)
    const sizeA = a.room.size
    const sizeB = b.room.size
    if (!sizeA && !sizeB) {
      if (Math.hypot(x, y) < clearance) return true
    } else {
      const width = (sizeA?.width ?? clearance) + (sizeB?.width ?? clearance)
      const height = (sizeA?.height ?? clearance) + (sizeB?.height ?? clearance)
      if (x < width / 2 + SIZED_GAP && y < height / 2 + SIZED_GAP) return true
    }
    return labelTouches(a, b, x) || labelTouches(b, a, x)
  }
  /** The cells under a node and its room, or null if there are too many. */
  const cellsUnder = ({ x, y, room: { size, label } }: Place) => {
    const halfWidth =
      Math.max((size?.width ?? clearance) + SIZED_GAP, label?.width ?? 0) / 2
    const halfHeight = ((size?.height ?? clearance) + SIZED_GAP) / 2
    const below = (size ?? DEFAULT_SIZE).height / 2 + (label?.height ?? 0)
    const left = Math.floor((x - halfWidth - LABEL_GAP) / cellSize)
    const right = Math.floor((x + halfWidth + LABEL_GAP) / cellSize)
    const top = Math.floor((y - halfHeight) / cellSize)
    const bottom = Math.floor(
      (y + Math.max(halfHeight, below + LABEL_GAP)) / cellSize
    )
    if ((right - left + 1) * (bottom - top + 1) > MAX_CELLS) return null
    const keys: number[] = []
    // Counts from zero, because adding one to a huge number can change nothing.
    for (let column = 0; column <= right - left; column += 1)
      for (let row = 0; row <= bottom - top; row += 1)
        keys.push((left + column) * CELL_ROWS + top + row)
    return keys
  }

  /** Compares only with places near this one, and with all large ones. */
  const findNear = (
    place: Place,
    matches: (other: Place) => boolean
  ): Place | undefined => {
    const keys = cellsUnder(place)
    if (!keys) return all.find(matches)
    let found = large.find(matches)
    for (const key of keys) found ??= cells.get(key)?.find(matches)
    return found
  }
  const findBox = (
    matches: (box: Place, group: OpenGroup) => boolean
  ): Place | undefined => {
    for (const [group, box] of boxes) if (matches(box, group)) return box
    return undefined
  }
  /** Something else that the box of a group would touch around this node. */
  const besideGroup = (place: Place, group: OpenGroup): Place | undefined => {
    const { size = DEFAULT_SIZE } = place.room
    const { padding } = group
    // The same room on both sides, so that `apart` can step over it.
    const width = 2 * Math.max(padding.left, padding.right)
    const height = 2 * Math.max(padding.top, padding.bottom)
    const grow = (body: NodeSize) => ({
      width: body.width + width,
      height: body.height + height
    })
    const own = { ...place, room: { size: grow(size) } }
    const touching = (other: Place) =>
      !isIn(group, other) && touches(own, other)
    const other =
      findNear(own, touching) ??
      findBox(
        (box, id) =>
          id !== group && !group.parents.includes(id) && touching(box)
      )
    return (
      other && {
        ...other,
        room: {
          ...other.room,
          size: grow(other.room.size ?? { width: clearance, height: clearance })
        }
      }
    )
  }

  const listsOf = (place: Place): Place[][] => {
    const keys = cellsUnder(place)
    if (!keys) return [all, large]
    return [
      all,
      ...keys.map((key) => {
        let cell = cells.get(key)
        if (!cell) cells.set(key, (cell = []))
        return cell
      })
    ]
  }

  let revision = 0
  let counts = 0
  return {
    all,
    listsOf,
    get revision() {
      return revision
    },
    reset() {
      revision += 1
      cells.clear()
      all.length = 0
      large.length = 0
      extents.clear()
      boxes.clear()
    },
    countCrossed(from, to, ends) {
      const line = { from, to }
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      const steps = Math.ceil((2 * length) / cellSize)
      if (!Number.isFinite(steps)) return 0
      const seen = ++counts
      const width = Math.abs(to.x - from.x) / 2
      const height = Math.abs(to.y - from.y) / 2
      const x = (from.x + to.x) / 2
      const y = (from.y + to.y) / 2
      const isCrossed = (place: Place) => {
        if (place.seen === seen) return false
        place.seen = seen
        const { room, key } = place
        const size = room.size ?? DEFAULT_SIZE
        const halfWidth = size.width / 2
        const halfHeight = size.height / 2
        const away = Math.abs(
          (to.x - from.x) * (place.y - y) - (to.y - from.y) * (place.x - x)
        )
        // Most places fail this quick test.
        if (
          Math.abs(place.x - x) > halfWidth + width ||
          Math.abs(place.y - y) > halfHeight + height ||
          away * ALMOST > 2 * (width * halfHeight + height * halfWidth) ||
          room.unseen ||
          (key !== undefined && ends.includes(key))
        )
          return false
        const box = {
          left: place.x - halfWidth,
          right: place.x + halfWidth,
          top: place.y - halfHeight,
          bottom: place.y + halfHeight
        }
        return boundsNear(line, box, 0) !== null
      }
      let count = 0
      const visit = (places: readonly Place[] = []) => {
        for (const place of places) if (isCrossed(place)) count += 1
      }
      visit(steps > MAX_STEPS ? all : large)
      let last = NaN
      for (let step = 0; steps <= MAX_STEPS && step <= steps; step += 1) {
        const share = steps === 0 ? 0 : step / steps
        const column = Math.floor((from.x + (to.x - from.x) * share) / cellSize)
        const row = Math.floor((from.y + (to.y - from.y) * share) / cellSize)
        const cell = column * CELL_ROWS + row
        if (cell !== last) visit(cells.get(cell))
        last = cell
      }
      return count
    },
    add({ x, y }, room, key) {
      if (clearance === 0) return
      const place: Place = { x, y, room, key }
      for (const list of listsOf(place)) list.push(place)
      if (!room.unseen)
        for (const group of room.groups ?? []) {
          const { extent, box } = boxWith(group, place)
          const old = extents.get(group)
          if (old && isSame(old, extent)) continue
          extents.set(group, extent)
          boxes.set(group, box)
        }
    },
    blocker({ x, y }, room) {
      if (clearance === 0) return undefined
      const place = { x, y, room }
      const touching = (other: Place) => touches(place, other)
      // In a crowded place, something mostly lies right at the point.
      const middle =
        Math.floor(x / cellSize) * CELL_ROWS + Math.floor(y / cellSize)
      const near = cells.get(middle)?.find(touching)
      if (near) return near
      const other =
        findNear(place, touching) ??
        findBox((box, group) => !isIn(group, place) && touching(box))
      if (other || room.unseen) return other
      for (const group of room.groups ?? []) {
        const beside = besideGroup(place, group)
        if (beside) return beside
      }
      return undefined
    },
    countSwallowed({ x, y }, room) {
      if (clearance === 0 || room.unseen) return 0
      const place = { x, y, room }
      let count = 0
      for (const group of room.groups ?? []) {
        const before = boxes.get(group)
        const old = extents.get(group)
        if (!before || !old) continue
        const { extent, box } = boxWith(group, place)
        if (isSame(old, extent)) continue
        const reached = (other: Place) =>
          !isIn(group, other) && touches(box, other) && !touches(before, other)
        for (const other of all) if (reached(other)) count += 1
        for (const [id, other] of boxes)
          if (id !== group && !group.parents.includes(id) && reached(other))
            count += 1
      }
      return count
    },
    middleOf(groups = []) {
      for (const group of groups) {
        const extent = extents.get(group)
        if (!extent) continue
        const { left, right, top, bottom } = extent
        return {
          group,
          extent,
          point: { x: (left + right) / 2, y: (top + bottom) / 2 }
        }
      }
      return undefined
    },
    apart(before, after, axis) {
      const side = axis === 'x' ? 'width' : 'height'
      const own = before.size || after.size
      const bodies =
        ((before.size?.[side] ?? clearance) +
          (after.size?.[side] ?? clearance)) /
          2 +
        (own ? SIZED_GAP : 0)
      const reach = ({ size = DEFAULT_SIZE, label }: NodeRoom) =>
        axis === 'x'
          ? Math.max(size.width, label?.width ?? 0) / 2
          : size.height / 2
      const labels =
        axis === 'x' ? reach(after) : reach(after) + (before.label?.height ?? 0)
      return Math.max(bodies, reach(before) + labels + LABEL_GAP)
    }
  }
}

function isSame(a: Extent, b: Extent): boolean {
  return (
    a.left === b.left &&
    a.right === b.right &&
    a.top === b.top &&
    a.bottom === b.bottom
  )
}

/** Whether the label of `a` touches `b` or the label of `b`. */
function labelTouches(a: Place, b: Place, x: number): boolean {
  const { label, size = DEFAULT_SIZE } = a.room
  if (!label) return false
  const { label: other, size: body = DEFAULT_SIZE } = b.room
  const top = a.y + size.height / 2 - LABEL_GAP
  const bottom = top + label.height + LABEL_GAP * 2
  const bodyBottom = b.y + body.height / 2
  return (
    (x < (label.width + body.width) / 2 + LABEL_GAP &&
      top < bodyBottom &&
      bottom > b.y - body.height / 2) ||
    (other !== undefined &&
      x < (label.width + other.width) / 2 + LABEL_GAP &&
      top < bodyBottom + other.height &&
      bottom > bodyBottom)
  )
}
