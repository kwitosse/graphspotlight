import type { Point } from '@graphspotlight/core'
import type { RoutingBox, RoutingEnds } from './routing-grid.js'
import { partInBox } from './routing-slants.js'

/** Shares of the longest possible diagonal to try where something is close. */
const SHARES = [1, 0.7, 0.45, 0.25, 0.12]
/** Shorter diagonals look like a mistake. */
const SHORTEST = 3
/** Parallel lines keep this share of the usual distance. */
const NEAR = 0.6

/** @internal */
export interface SquareRoute {
  readonly ends: RoutingEnds
  readonly points: readonly Point[]
  /** The nodes with the room that lines leave around them. */
  readonly source: RoutingBox
  readonly target: RoutingBox
}

/** @internal */
export interface DiagonalOptions {
  /** Whether nothing is on a diagonal line. */
  readonly isClear: (a: Point, b: Point, ends: RoutingEnds) => boolean
  /** Lines that stay as they are. */
  readonly placed?: readonly {
    readonly ends: RoutingEnds
    readonly points: readonly Point[]
  }[]
  /** Usual distance between two parallel lines. */
  readonly spacing: number
  /** Edges of one node must not share a line either. */
  readonly separate: boolean
}

const length = (a: Point, b: Point) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
/** A point on the way from `a` to `b`. */
const toward = (a: Point, b: Point, far: number): Point => {
  const share = far / length(a, b)
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }
}

/**
 * Replaces the corners of right-angled routes by lines at 45 degrees. Each one
 * is as long as the straight parts beside it allow. A step sideways becomes one
 * diagonal. A diagonal never touches a node, crosses no line that its corner did
 * not cross, and keeps away from parallel lines. A corner without room for one
 * stays as it is.
 *
 * @internal
 */
export function* drawDiagonals(
  routes: readonly SquareRoute[],
  options: DiagonalOptions
): Generator<void, readonly (readonly Point[])[]> {
  const { isClear, spacing, separate } = options
  const lines = new Lines(spacing)
  const decided = new Map<string, number>()
  for (const { ends, points } of options.placed ?? []) {
    lines.set(ends, points)
    // New edges on a shared line turn like the ones that are there.
    for (const corner of withCorners(points).slice(1, -1)) {
      const cut = Math.min(
        ...points
          .filter(({ x, y }) => near(x, corner.x) || near(y, corner.y))
          .map((point) => length(point, corner))
      )
      for (const name of namesOf(ends, corner)) decided.set(name, cut)
    }
  }
  const cuts = routes.map((route) => {
    lines.set(route.ends, route.points)
    return longestCuts(route)
  })
  yield
  // Edges on a shared line turn together, so the shortest one decides.
  const shared = new Map<string, number>()
  for (const [index, route] of routes.entries())
    for (let at = 1; at < route.points.length - 1; at++)
      for (const name of namesOf(route.ends, route.points[at]))
        shared.set(
          name,
          Math.min(shared.get(name) ?? Infinity, cuts[index][at])
        )
  const result: (readonly Point[])[] = []
  for (const route of routes) {
    const { ends, points } = route
    const next = [points[0]]
    for (let at = 1; at < points.length - 1; at++) {
      const [before, corner, after] = points.slice(at - 1, at + 2)
      const names = namesOf(ends, corner)
      const longest = Math.min(...names.map((name) => shared.get(name)!))
      let cut = names
        .map((name) => decided.get(name))
        .find((size) => size !== undefined)
      cut ??= SHARES.map((share) => share * longest).find((size) => {
        if (size < SHORTEST) return false
        const a = toward(corner, before, size)
        const b = toward(corner, after, size)
        return isClear(a, b, ends) && lines.accept(ends, a, corner, b, separate)
      })
      cut = Math.min(cut ?? 0, longest)
      for (const name of names) decided.set(name, cut)
      if (cut === 0) next.push(corner)
      else next.push(toward(corner, before, cut), toward(corner, after, cut))
    }
    next.push(points[points.length - 1])
    const drawn = Object.freeze(
      withoutPointsBetween(next).map((point) => Object.freeze(point))
    )
    lines.set(ends, drawn)
    result.push(drawn)
    yield
  }
  return result
}

/**
 * The right-angled way of a route with diagonals. A step sideways gets its
 * straight part back in the middle.
 *
 * @internal
 */
export function withCorners(points: readonly Point[]): Point[] {
  const result: Point[] = []
  for (const [at, a] of points.entries()) {
    result.push(a)
    const b = points[at + 1]
    const before = points[at - 1]
    const after = points[at + 2]
    if (!before || !after) continue
    const [x, y] = [b.x - a.x, b.y - a.y]
    if (near(x, 0) || !near(Math.abs(x), Math.abs(y))) continue
    const across = near(before.y, a.y)
    if (!across && !near(before.x, a.x)) continue
    if (across ? near(b.x, after.x) : near(b.y, after.y))
      result.push(across ? { x: b.x, y: a.y } : { x: a.x, y: b.y })
    else if (across)
      result.push({ x: a.x + x / 2, y: a.y }, { x: a.x + x / 2, y: b.y })
    else result.push({ x: a.x, y: a.y + y / 2 }, { x: b.x, y: a.y + y / 2 })
  }
  return withoutPointsBetween(result)
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

/** Edges of one node with the same name at a corner share the line there. */
const namesOf = ({ sourceKey, targetKey }: RoutingEnds, { x, y }: Point) =>
  [sourceKey, targetKey].map((key) => `${key} ${x.toFixed(3)} ${y.toFixed(3)}`)

/** How long the diagonal at each corner can be, measured along its legs. */
function longestCuts({ points, source, target }: SquareRoute): number[] {
  const last = points.length - 1
  const room = points.slice(1).map((point, at) => length(points[at], point))
  // A line leaves and enters its node straight.
  if (last > 0) {
    room[0] *= 1 - (partInBox(points[0], points[1], source)?.[1] ?? 0)
    room[last - 1] *=
      1 - (partInBox(points[last], points[last - 1], target)?.[1] ?? 0)
  }
  const turn = (at: number) => {
    const [a, b, c] = points.slice(at - 1, at + 2)
    return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x))
  }
  const turns = points.map((_, at) => (at > 0 && at < last ? turn(at) : 0))
  /** The part of a leg that both of its corners can use. */
  const usable = (leg: number) =>
    // Two turns to the same side need a straight part between them.
    room[leg] * (turns[leg] === turns[leg + 1] ? 2 / 3 : 1)
  const cuts = points.map((_, at) =>
    turns[at] === 0
      ? 0
      : Math.min(
          usable(at - 1) / (turns[at - 1] === 0 ? 1 : 2),
          usable(at) / (turns[at + 1] === 0 ? 1 : 2)
        )
  )
  // A corner can have what its neighbor does not need.
  for (let at = 1; at < last; at++)
    if (turns[at] !== 0)
      cuts[at] = Math.max(
        cuts[at],
        Math.min(usable(at - 1) - cuts[at - 1], usable(at) - cuts[at + 1])
      )
  return cuts
}

function withoutPointsBetween(points: readonly Point[]): Point[] {
  const result: Point[] = []
  for (const point of points) {
    for (;;) {
      const last = result.at(-1)
      const before = result.at(-2)
      if (last && length(last, point) < 1e-6) result.pop()
      else if (
        last &&
        before &&
        Math.abs(
          (last.x - before.x) * (point.y - last.y) -
            (last.y - before.y) * (point.x - last.x)
        ) <
          1e-6 * length(before, last) * length(last, point)
      )
        result.pop()
      else break
    }
    result.push(point)
  }
  return result
}

/** The lines of all edges by place, as they are drawn now. */
class Lines {
  private readonly paths = new Map<RoutingEnds, readonly Point[]>()
  private readonly cells = new Map<string, Set<RoutingEnds>>()
  private readonly size: number

  constructor(private readonly spacing: number) {
    this.size = Math.max(40, spacing * 6)
  }

  /** Old places stay in the cells. `accept` looks at the current path. */
  set(ends: RoutingEnds, points: readonly Point[]): void {
    this.paths.set(ends, points)
    for (let at = 1; at < points.length; at++)
      for (const key of this.cellsOf(points[at - 1], points[at], 0)) {
        const cell = this.cells.get(key)
        if (cell) cell.add(ends)
        else this.cells.set(key, new Set([ends]))
      }
  }

  /** Whether a diagonal can replace the corner between `a` and `b`. */
  accept(
    ends: RoutingEnds,
    a: Point,
    corner: Point,
    b: Point,
    separate: boolean
  ): boolean {
    const others = new Set<RoutingEnds>()
    for (const key of this.cellsOf(a, b, this.spacing))
      for (const other of this.cells.get(key) ?? [])
        if (other !== ends) others.add(other)
    for (const other of others) {
      const path = this.paths.get(other)!
      const mayShare = !separate && sharesNode(ends, other)
      let crossings = 0
      for (let at = 1; at < path.length; at++) {
        const [c, d] = [path[at - 1], path[at]]
        if (crosses(a, b, c, d)) crossings++
        if (crosses(a, corner, c, d)) crossings--
        if (crosses(corner, b, c, d)) crossings--
        if (!mayShare && isBeside(a, b, c, d, this.spacing * NEAR)) return false
      }
      if (crossings > 0) return false
    }
    return true
  }

  private *cellsOf(a: Point, b: Point, reach: number): Generator<string> {
    const { size } = this
    const at = (value: number) => Math.floor(value / size)
    // Along a slanted line, the cells of each column are enough.
    const [first, last] = a.x <= b.x ? [a, b] : [b, a]
    const slope =
      last.x === first.x ? 0 : (last.y - first.y) / (last.x - first.x)
    for (let x = at(first.x - reach); x <= at(last.x + reach); x++) {
      const inside = (value: number) =>
        Math.min(last.x, Math.max(first.x, value))
      const ys =
        last.x === first.x
          ? [first.y, last.y]
          : [inside(x * size - reach), inside((x + 1) * size + reach)].map(
              (value) => first.y + (value - first.x) * slope
            )
      for (
        let y = at(Math.min(...ys) - reach);
        y <= at(Math.max(...ys) + reach);
        y++
      )
        yield `${x} ${y}`
    }
  }
}

function sharesNode(a: RoutingEnds, b: RoutingEnds): boolean {
  return (
    a.sourceKey === b.sourceKey ||
    a.sourceKey === b.targetKey ||
    a.targetKey === b.sourceKey ||
    a.targetKey === b.targetKey
  )
}

const side = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** Whether two parallel lines run closer to each other than `distance`. */
function isBeside(
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  distance: number
): boolean {
  const long = Math.hypot(b.x - a.x, b.y - a.y)
  const other = Math.hypot(d.x - c.x, d.y - c.y)
  if (other === 0) return false
  const [x, y] = [(b.x - a.x) / long, (b.y - a.y) / long]
  if (Math.abs(x * (d.y - c.y) - y * (d.x - c.x)) > 0.1 * other) return false
  if (Math.abs(side(a, b, c)) / long >= distance) return false
  const along = [c, d].map((p) => (p.x - a.x) * x + (p.y - a.y) * y)
  return Math.max(...along) > 0 && Math.min(...along) < long
}
