import type { Point } from '@graphspotlight/core'

type Axis = 'x' | 'y'
/** The line, and how far each node covers its end of it. */
export interface SquareEdge {
  readonly line: readonly Point[]
  readonly reach: readonly [source: Point, target: Point]
}

/** Straight part between a node and the first corner of a moved segment. */
const STUB = 16

const isSame = (a: Point, b: Point, axis: Axis) =>
  Math.abs(a[axis] - b[axis]) < 0.01
const across = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x')
/** The axis along which a straight part runs. */
export const axisOf = (a: Point, b: Point): Axis | undefined =>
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

/**
 * Moves one straight part sideways to `to`. Its neighbors get longer or
 * shorter. A part that ends at a node keeps a short piece there. Returns the
 * bends without both ends.
 */
export function moveSegment(
  { line, reach }: SquareEdge,
  index: number,
  to: Point
): Point[] {
  const axis = axisOf(line[index], line[index + 1])!
  const ends = [line[index], line[index + 1]]
  const moved = ends.map((end, side) => {
    if (index + side > 0 && index + side < line.length - 1)
      return [corner(axis, to, end)]
    const length = ends[1 - side][axis] - end[axis]
    const covered = Math.min(reach[side][axis], Math.abs(length))
    const free = Math.abs(length) - covered
    const far = Math.sign(length) * (covered + Math.min(STUB, free / 3))
    const stub = { ...end, [axis]: end[axis] + far }
    return [end, stub, corner(axis, to, stub)]
  })
  return simplify([
    ...line.slice(0, index),
    ...moved[0],
    ...moved[1].reverse(),
    ...line.slice(index + 2)
  ]).slice(1, -1)
}

/**
 * The middle of what the nodes leave free of a part. Undefined when that is
 * shorter than `shortest`.
 */
export function visibleMiddle(
  { line, reach }: SquareEdge,
  index: number,
  shortest: number
): Point | undefined {
  const start = line[index]
  const axis = axisOf(start, line[index + 1])!
  const length = line[index + 1][axis] - start[axis]
  const before = index === 0 ? reach[0][axis] : 0
  const after = index === line.length - 2 ? reach[1][axis] : 0
  if (Math.abs(length) - before - after < shortest) return undefined
  const far = (length + Math.sign(length) * (before - after)) / 2
  return { ...start, [axis]: start[axis] + far }
}
