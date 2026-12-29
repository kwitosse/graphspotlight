import type { Point } from '@graphspotlight/core'

type Axis = 'x' | 'y'

const isSame = (a: Point, b: Point, axis: Axis) =>
  Math.abs(a[axis] - b[axis]) < 0.01
const across = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x')
/** The axis along which a straight part runs. */
const axisOf = (a: Point, b: Point): Axis | undefined =>
  isSame(a, b, 'y') ? 'x' : isSame(a, b, 'x') ? 'y' : undefined
const corner = (along: Axis, from: Point, to: Point): Point =>
  along === 'x' ? { x: to.x, y: from.y } : { x: from.x, y: to.y }

export const hasRightAngles = (line: readonly Point[]): boolean =>
  line.every((point, at) => at === 0 || axisOf(line[at - 1], point))

/** Leaves out points between two others on the same straight part. */
function simplify(points: readonly Point[]): Point[] {
  const result: Point[] = []
  for (const point of points) {
    const [before, last] = [result.at(-2), result.at(-1)]
    if (last && isSame(last, point, 'x') && isSame(last, point, 'y')) continue
    if (
      before &&
      (['x', 'y'] as const).some(
        (axis) => isSame(before, last!, axis) && isSame(last!, point, axis)
      )
    )
      result.pop()
    result.push(point)
  }
  return result
}

/**
 * The whole line with right angles only. The parts between `bends` stay where
 * they are, and both ends follow the nodes. `leave` is the axis along which the
 * line leaves the source and the target.
 */
export function squareLine(
  source: Point,
  bends: readonly Point[],
  target: Point,
  leave: readonly [source?: Axis, target?: Axis] = []
): Point[] {
  let inner = [...bends]
  const last = inner.length - 1
  if (last > 0) {
    inner[0] = follow(inner[0], inner[1], source)
    inner[last] = follow(inner[last], inner[last - 1], target)
  } else if (last === 0) {
    const [a, b] = (['x', 'y'] as const).map((axis) => {
      const point = corner(axis, source, target)
      return {
        point,
        far: Math.hypot(point.x - inner[0].x, point.y - inner[0].y)
      }
    })
    inner = [(a.far <= b.far ? a : b).point]
  } else {
    const isWide =
      Math.abs(target.x - source.x) >= Math.abs(target.y - source.y)
    const first = leave[0] ?? leave[1] ?? (isWide ? 'x' : 'y')
    const middle = {
      x: (source.x + target.x) / 2,
      y: (source.y + target.y) / 2
    }
    inner =
      first === (leave[1] ?? first)
        ? [corner(first, source, middle), corner(first, target, middle)]
        : [corner(first, source, target)]
  }
  const result = [source]
  let axis: Axis | undefined
  for (const point of [...inner, target]) {
    const from = result.at(-1)!
    // After a level part, a corner goes up or down first, and so on.
    if (!axisOf(from, point))
      result.push(corner(across(axis ?? 'y'), from, point))
    axis = axisOf(result.at(-1)!, point)
    result.push(point)
  }
  return simplify(result)
}

/** Slides the first bend along its part until it is beside the node. */
function follow(bend: Point, next: Point, end: Point): Point {
  const axis = axisOf(next, bend)
  return axis ? corner(axis, bend, end) : bend
}
