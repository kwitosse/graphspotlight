import type { GraphEdge } from '@graphspotlight/core'
import type { ScreenPoint } from '@graphspotlight/renderer'
import { MERCATOR_LATITUDE_LIMIT } from './anchors.js'
import type { GeoRouteIssue } from './maplibre-types.js'

/** Points closer than this to the drawn line, in CSS pixels, are left out. */
const TOLERANCE = 0.5
/** More points than this in view make the line coarser instead of slower. */
const MAX_POINTS = 250
/** The last pixels before a node are straight, so that its arrow lies on the line. */
const STRAIGHT_END = 12
/** What a line can show outside the view: its width, glow and name. */
const MARGIN = 64
/** Keeps the way around the view within the numbers that the renderer accepts. */
const MAX_DETOUR = 5e7
const MAX_ISSUES = 100

/** The points that are visible at one zoom. */
interface Level {
  readonly xs: Float64Array
  readonly ys: Float64Array
  /** For each full block of points its bounds and the length of its line. */
  blocks?: Float64Array
}
/** Points in a block. A block outside the view is one step instead of many. */
const BLOCK = 64
const BLOCK_FIELDS = 5

/**
 * One route in Web Mercator. The world is a square with sides of 1. `xs` runs on
 * past the date line, so that neighbors in the list are neighbors on the map.
 */
export interface EdgeRoute extends Level {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  /** How far the line moves, in world units, when a point is left out. */
  ranks?: Float64Array
  readonly levels: Map<number, Level>
}

/** Where the map shows the world now. */
export interface RouteFrame {
  /** Screen position of longitude -180 and latitude 85, and the size of the world. */
  readonly left: number
  readonly top: number
  readonly scale: number
  /** The world copy that is drawn begins here. */
  readonly west: number
  readonly width: number
  readonly height: number
}

export interface RouteEnd {
  readonly point: ScreenPoint
  /** Half the size of the node. */
  readonly halfWidth: number
  readonly halfHeight: number
}

export type EdgeRouteReader<E> = (edge: GraphEdge<E>) => unknown

export interface EdgeRoutes {
  readonly byKey: ReadonlyMap<string, EdgeRoute>
  readonly pointCount: number
  readonly issues: readonly GeoRouteIssue[]
}

/** Reads the routes of a graph. An edge that did not change is not read again. */
export function createRouteReader<E>(read: EdgeRouteReader<E>) {
  let known = new WeakMap<GraphEdge<E>, EdgeRoute | string | null>()
  return {
    forget() {
      known = new WeakMap()
    },
    readAll(edges: readonly GraphEdge<E>[]): EdgeRoutes {
      const byKey = new Map<string, EdgeRoute>(),
        issues: GeoRouteIssue[] = []
      let pointCount = 0
      for (const edge of edges) {
        let route = known.get(edge)
        if (route === undefined) {
          try {
            route = parseRoute(read(edge))
          } catch {
            route = 'The edgeRoute function threw an error for this edge.'
          }
          known.set(edge, route)
        }
        if (typeof route === 'string') {
          if (issues.length < MAX_ISSUES)
            issues.push(
              Object.freeze({ id: edge.id, key: edge.key, message: route })
            )
        } else if (route) {
          byKey.set(edge.key, route)
          pointCount += route.xs.length
        }
      }
      return { byKey, pointCount, issues: Object.freeze(issues) }
    }
  }
}

/** A string says what is wrong with the route. */
function parseRoute(input: unknown): EdgeRoute | string | null {
  if (input === undefined || input === null) return null
  if (!Array.isArray(input))
    return 'A route must be a list of [longitude, latitude] pairs. Of a GeoJSON line, pass geometry.coordinates.'
  const count = input.length
  if (count === 0) return null
  const xs = new Float64Array(count),
    ys = new Float64Array(count)
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  for (let at = 0; at < count; at++) {
    const position = input[at] as ArrayLike<unknown> | null | undefined,
      longitude = position?.[0],
      latitude = position?.[1]
    if (
      typeof longitude !== 'number' ||
      typeof latitude !== 'number' ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude)
    )
      return `Point ${at} of the route must be [longitude, latitude] with two finite numbers.`
    // Lines across the date line are often written with longitudes past 180.
    if (
      Math.abs(longitude) > 360 ||
      Math.abs(latitude) > MERCATOR_LATITUDE_LIMIT
    )
      return `Point ${at} of the route is outside the map: longitude ${longitude}, latitude ${latitude}. The longitude comes first, and the map ends at latitude 85.`
    let x = longitude / 360 + 0.5
    if (at > 0) x += Math.round(xs[at - 1]! - x)
    const y =
      0.5 - Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI)
    xs[at] = x
    ys[at] = y
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return { xs, ys, minX, maxX, minY, maxY, levels: new Map() }
}

/**
 * How much each point matters, after Douglas and Peucker. No point ranks above
 * the one that split its part, so each tolerance is one comparison per point.
 */
function rankPoints({ xs, ys }: Level): Float64Array {
  const count = xs.length,
    ranks = new Float64Array(count).fill(0)
  ranks[0] = ranks[count - 1] = Infinity
  const parts: [number, number, number][] = [[0, count - 1, Infinity]]
  while (parts.length) {
    const [first, last, limit] = parts.pop()!
    if (last - first < 2) continue
    const x = xs[first]!,
      y = ys[first]!,
      dx = xs[last]! - x,
      dy = ys[last]! - y,
      lengthSquared = dx * dx + dy * dy
    let farthest = first + 1,
      distance = -1
    for (let at = first + 1; at < last; at++) {
      const px = xs[at]! - x,
        py = ys[at]! - y,
        along = lengthSquared
          ? Math.min(1, Math.max(0, (px * dx + py * dy) / lengthSquared))
          : 0,
        offX = px - along * dx,
        offY = py - along * dy,
        squared = offX * offX + offY * offY
      if (squared > distance) {
        distance = squared
        farthest = at
      }
    }
    const rank = Math.min(limit, Math.sqrt(distance))
    ranks[farthest] = rank
    if (rank > 0) parts.push([first, farthest, rank], [farthest, last, rank])
  }
  return ranks
}

/** The route without the points that move the line by less than `2 ** -step`. */
function levelAt(route: EdgeRoute, step: number): Level {
  const known = route.levels.get(step)
  if (known) return known
  const ranks = (route.ranks ??= rankPoints(route)),
    tolerance = 2 ** -step
  let count = 0
  for (const rank of ranks) if (rank > tolerance) count++
  let level: Level = route
  if (count < ranks.length) {
    const xs = new Float64Array(count),
      ys = new Float64Array(count)
    let next = 0
    for (let at = 0; at < ranks.length; at++)
      if (ranks[at]! > tolerance) {
        xs[next] = route.xs[at]!
        ys[next++] = route.ys[at]!
      }
    level = { xs, ys }
  }
  // A few zooms back and forth. The oldest one goes first.
  if (route.levels.size >= 8)
    route.levels.delete(route.levels.keys().next().value!)
  route.levels.set(step, level)
  return level
}

function blocksOf(level: Level): Float64Array {
  if (level.blocks) return level.blocks
  const { xs, ys } = level,
    count = Math.floor(xs.length / BLOCK),
    blocks = new Float64Array(count * BLOCK_FIELDS)
  for (let block = 0; block < count; block++) {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity,
      length = 0
    const first = block * BLOCK
    for (let at = first; at < first + BLOCK; at++) {
      const x = xs[at]!,
        y = ys[at]!
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (at > first) length += Math.hypot(x - xs[at - 1]!, y - ys[at - 1]!)
    }
    blocks.set([minX, maxX, minY, maxY, length], block * BLOCK_FIELDS)
  }
  return (level.blocks = blocks)
}

/**
 * The line from one node to the other along the route, cut at the edge of the
 * drawn world. Null when the nodes cover all of the route at this zoom.
 */
export function placeRoute(
  route: EdgeRoute,
  frame: RouteFrame,
  source: RouteEnd,
  target: RouteEnd
): readonly (readonly ScreenPoint[])[] | null {
  const { left, scale } = frame,
    last = route.xs.length - 1,
    /** Distance to a node in the nearest copy of the world. */
    distance = (at: number, { point }: RouteEnd) => {
      const x = (point.x - left) / scale - route.xs[at]!
      return Math.hypot(
        x - Math.round(x),
        (point.y - frame.top) / scale - route.ys[at]!
      )
    }
  // Data often has a route once, whichever way the edge points.
  const reversed =
    distance(0, target) + distance(last, source) <
    distance(0, source) + distance(last, target)
  const start = route.xs[reversed ? last : 0]!,
    offset = left + scale * Math.round((source.point.x - left) / scale - start)
  if (isAside(route, frame, offset, source.point, target.point)) return null
  for (let step = Math.ceil(Math.log2(scale / TOLERANCE)); ; step--) {
    const level = levelAt(route, step),
      { xs, ys } = level,
      x = (at: number) =>
        offset + xs[reversed ? xs.length - 1 - at : at]! * scale,
      y = (at: number) =>
        frame.top + ys[reversed ? ys.length - 1 - at : at]! * scale,
      end = x(xs.length - 1),
      // Without a turn around the world this is the very point of the node.
      goal = target.point.x + scale * Math.round((end - target.point.x) / scale)
    let first = 0,
      last = xs.length - 1
    while (first <= last && covers(source, source.point.x, x(first), y(first)))
      first++
    while (last >= first && covers(target, goal, x(last), y(last))) last--
    if (first > last) return null
    const pen = new RoutePen(frame)
    pen.lineTo(source.point.x, source.point.y)
    const blocks = blocksOf(level)
    for (let at = first; at <= last; at++) {
      const stored = reversed ? xs.length - at : at,
        end = at + BLOCK - 1
      if (stored % BLOCK === 0 && end <= last) {
        const field = (stored / BLOCK - (reversed ? 1 : 0)) * BLOCK_FIELDS
        if (
          pen.skipTo(
            offset + blocks[field]! * scale,
            offset + blocks[field + 1]! * scale,
            frame.top + blocks[field + 2]! * scale,
            frame.top + blocks[field + 3]! * scale,
            x(at),
            y(at),
            x(end),
            y(end),
            blocks[field + 4]! * scale
          )
        ) {
          at = end
          continue
        }
      }
      pen.lineTo(x(at), y(at))
    }
    pen.lineTo(goal, target.point.y)
    const pieces = pen.finish()
    if (
      step <= 1 ||
      pieces.reduce((sum, piece) => sum + piece.length, 0) <= MAX_POINTS
    )
      return pieces
  }
}

/** Whether a point is so near to a node that the line can go straight there. */
const covers = (
  { point, halfWidth, halfHeight }: RouteEnd,
  nodeX: number,
  x: number,
  y: number
) =>
  Math.abs(x - nodeX) <= halfWidth + STRAIGHT_END &&
  Math.abs(y - point.y) <= halfHeight + STRAIGHT_END

/** Whether all of the route lies past the same side of the view. */
function isAside(
  route: EdgeRoute,
  { top, scale, west, width, height }: RouteFrame,
  offset: number,
  source: ScreenPoint,
  target: ScreenPoint
): boolean {
  const minX = offset + route.minX * scale,
    maxX = offset + route.maxX * scale,
    // Past the date line, a part shows up on the other side.
    wraps = minX < west || maxX > west + scale
  return (
    (!wraps &&
      (Math.min(minX, source.x, target.x) > width + MARGIN ||
        Math.max(maxX, source.x, target.x) < -MARGIN)) ||
    Math.min(top + route.minY * scale, source.y, target.y) > height + MARGIN ||
    Math.max(top + route.maxY * scale, source.y, target.y) < -MARGIN
  )
}

/**
 * Draws one line into the visible copy of the world, in a new piece after each
 * crossing of its border.
 *
 * Each part outside the view becomes two lines of the same length, also
 * outside. So a long route costs little when only a part of it is visible, and
 * its dashes and its name stay in place while the map moves.
 */
class RoutePen {
  private readonly pieces: ScreenPoint[][] = []
  private piece: ScreenPoint[] = []
  private world: number | null = null
  /** The last point before it was moved into the drawn world. */
  private fromX = 0
  private fromY = 0
  /** The end of the hidden part since the last point of the piece. */
  private hiddenX = 0
  private hiddenY = 0
  private hiddenCount = 0
  private hiddenLength = 0
  private sides = 0

  constructor(private readonly frame: RouteFrame) {}

  lineTo(x: number, y: number): void {
    const { west, scale } = this.frame,
      world = Math.floor((x - west) / scale)
    this.world ??= world
    while (world !== this.world) {
      const toEast = world > this.world,
        seam = west + (this.world + (toEast ? 1 : 0)) * scale,
        seamY =
          this.fromY +
          ((y - this.fromY) * (seam - this.fromX)) / (x - this.fromX)
      this.add(toEast ? west + scale : west, seamY)
      this.endPiece()
      this.add(toEast ? west : west + scale, seamY)
      this.world += toEast ? 1 : -1
    }
    this.add(x - world * scale, y)
    this.fromX = x
    this.fromY = y
  }

  /** Takes many points at once if all of them are hidden. */
  skipTo(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    length: number
  ): boolean {
    const { west, scale } = this.frame
    if (
      this.world !== 0 ||
      minX < west ||
      maxX >= west + scale ||
      !(this.sides & this.sidesOf(minX, minY) & this.sidesOf(maxX, maxY))
    )
      return false
    this.lineTo(fromX, fromY)
    // The first point can end the hidden part, so look again.
    const sides =
      this.sides & this.sidesOf(minX, minY) & this.sidesOf(maxX, maxY)
    this.hide(toX, toY, length, sides)
    this.fromX = toX
    this.fromY = toY
    return true
  }

  finish(): readonly (readonly ScreenPoint[])[] {
    this.endPiece()
    return this.pieces
  }

  private endPiece(): void {
    this.endHidden()
    const [start] = this.piece
    if (this.piece.some(({ x, y }) => x !== start!.x || y !== start!.y))
      this.pieces.push(this.piece)
    this.piece = []
  }

  private add(x: number, y: number): void {
    const sides = this.sidesOf(x, y)
    if (this.piece.length) {
      if (!(this.sides & sides)) this.endHidden()
      if (this.sides & sides) {
        const last = this.piece.at(-1)!,
          fromX = this.hiddenCount ? this.hiddenX : last.x,
          fromY = this.hiddenCount ? this.hiddenY : last.y
        this.hide(x, y, Math.hypot(x - fromX, y - fromY), this.sides & sides)
        return
      }
    }
    this.piece.push({ x, y })
    this.sides = sides
  }

  private hide(x: number, y: number, length: number, sides: number): void {
    this.sides = sides
    this.hiddenLength += length
    this.hiddenCount++
    this.hiddenX = x
    this.hiddenY = y
  }

  private endHidden(): void {
    if (!this.hiddenCount) return
    const end = { x: this.hiddenX, y: this.hiddenY }
    if (this.hiddenCount > 1)
      this.piece.push(
        detour(this.piece.at(-1)!, end, this.hiddenLength, this.sides)
      )
    this.piece.push(end)
    this.sides = this.sidesOf(end.x, end.y)
    this.hiddenCount = this.hiddenLength = 0
  }

  /** One bit for each side of the view that the point is past. */
  private sidesOf(x: number, y: number): number {
    const { width, height } = this.frame
    return (
      (x < -MARGIN ? 1 : x > width + MARGIN ? 2 : 0) |
      (y < -MARGIN ? 4 : y > height + MARGIN ? 8 : 0)
    )
  }
}

/** The corner of a way of this length from a to b that leads away from the view. */
function detour(
  a: ScreenPoint,
  b: ScreenPoint,
  length: number,
  sides: number
): ScreenPoint {
  const outX = sides & 1 ? -1 : sides & 2 ? 1 : 0,
    outY = outX ? 0 : sides & 4 ? -1 : 1,
    direct = Math.hypot(b.x - a.x, b.y - a.y),
    height = Math.min(
      MAX_DETOUR,
      Math.sqrt(Math.max(0, length * length - direct * direct)) / 2
    )
  let x = direct ? (a.y - b.y) / direct : outX,
    y = direct ? (b.x - a.x) / direct : outY
  if (x * outX + y * outY < 0) {
    x = -x
    y = -y
  }
  return {
    x: (a.x + b.x) / 2 + x * height,
    y: (a.y + b.y) / 2 + y * height
  }
}
