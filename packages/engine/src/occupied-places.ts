import type { Point } from '@graphspotlight/core'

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
}

export interface Place extends Point {
  readonly room: NodeRoom
}

export interface OccupiedPlaces {
  add(point: Point, room: NodeRoom): void
  /** A node that one at this point would touch, if there is one. */
  blocker(point: Point, room: NodeRoom): Place | undefined
  /** How far apart two nodes are on one axis when `after` just clears `before`. */
  apart(before: NodeRoom, after: NodeRoom, axis: 'x' | 'y'): number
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
/** Turns a column and a row into one number. Cells that share it only cost time. */
const CELL_ROWS = 2 ** 24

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

  return {
    add({ x, y }, room) {
      if (clearance === 0) return
      const place = { x, y, room }
      all.push(place)
      const keys = cellsUnder(place)
      if (!keys) large.push(place)
      for (const key of keys ?? []) {
        const found = cells.get(key)
        if (found) found.push(place)
        else cells.set(key, [place])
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
      const keys = cellsUnder(place)
      if (!keys) return all.find(touching)
      let found = large.find(touching)
      for (const key of keys) found ??= cells.get(key)?.find(touching)
      return found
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
