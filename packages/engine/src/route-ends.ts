import type { Point } from '@graphspotlight/core'

/** Moves one end of a route. The next bend follows a right angle. */
export function stretchRoute(
  points: readonly Point[],
  to: Point,
  atEnd = false
): readonly Point[] {
  const end = atEnd ? points.length - 1 : 0
  const next = atEnd ? end - 1 : 1
  const from = points[end]
  if (from.x === to.x && from.y === to.y) return points
  const moved = [...points]
  moved[end] = to
  if (points.length > 2)
    moved[next] = {
      x: points[next].x === from.x ? to.x : points[next].x,
      y: points[next].y === from.y ? to.y : points[next].y
    }
  return moved
}
