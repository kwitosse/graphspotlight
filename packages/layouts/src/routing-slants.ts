import type { Point } from '@graphspotlight/core'
import {
  spendCheck,
  type BoxIndex,
  type RoutingBox,
  type RoutingBudget
} from './routing-grid.js'

type Sides = Pick<RoutingBox, 'left' | 'right' | 'top' | 'bottom'>

/** A slanted line is looked at in parts of this many mean box sides. */
const PART = 2

/** Whether a line in any direction is clear, apart from the boxes to skip. */
export function isClearSlant(
  a: Point,
  b: Point,
  skip: readonly string[],
  index: BoxIndex,
  budget: RoutingBudget
): boolean {
  if (index.boxes.length === 0) return true
  spendCheck(budget)
  // The rectangle around a long slanted line would hold very many boxes.
  const [x, y] = [b.x - a.x, b.y - a.y]
  const parts =
    1 + Math.floor(Math.min(Math.abs(x), Math.abs(y)) / (index.unit * PART))
  for (let part = 0; part < parts; part++) {
    const [from, to] = [part / parts, (part + 1) / parts]
    const [x1, x2] = [a.x + x * from, a.x + x * to]
    const [y1, y2] = [a.y + y * from, a.y + y * to]
    for (const box of index.near(
      Math.min(x1, x2),
      Math.min(y1, y2),
      Math.max(x1, x2),
      Math.max(y1, y2)
    )) {
      spendCheck(budget)
      if (!skip.includes(box.key) && crossesBox(a, b, box)) return false
    }
  }
  return true
}

/** Whether all lines of a route are clear. The outer ones may touch its nodes. */
export function isClearPath(
  points: readonly Point[],
  source: Pick<RoutingBox, 'key'>,
  target: Pick<RoutingBox, 'key'>,
  index: BoxIndex,
  budget: RoutingBudget
): boolean {
  return points.every(
    (point, at) =>
      at === 0 ||
      isClearSlant(
        points[at - 1],
        point,
        [
          ...(at === 1 ? [source.key] : []),
          ...(at === points.length - 1 ? [target.key] : [])
        ],
        index,
        budget
      )
  )
}

/** Whether a line goes through the inside of a box. Its sides are free. */
export function crossesBox(a: Point, b: Point, box: Sides): boolean {
  const part = partInBox(a, b, box)
  return part !== undefined && part[1] - part[0] > 1e-9
}

/** The part of a line inside a box, from 0 at its start to 1 at its end. */
export function partInBox(
  a: Point,
  b: Point,
  box: Sides
): readonly [start: number, end: number] | undefined {
  let start = 0,
    end = 1
  for (const [from, to, low, high] of [
    [a.x, b.x, box.left, box.right],
    [a.y, b.y, box.top, box.bottom]
  ]) {
    const length = to - from
    if (length === 0) {
      if (from <= low || from >= high) return undefined
      continue
    }
    const first = (low - from) / length,
      second = (high - from) / length
    start = Math.max(start, Math.min(first, second))
    end = Math.min(end, Math.max(first, second))
  }
  return [start, end]
}
