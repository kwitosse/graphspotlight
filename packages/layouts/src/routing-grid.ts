import type { Point } from '@graphspotlight/core'
import type { LineGroups } from './shared-lines.js'

export interface RoutingBox {
  readonly key: string
  readonly center: Point
  /** Half the size of the node itself, without padding and clearance. */
  readonly half: Point
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export class RoutingWorkLimit extends Error {}

/** Memory that all searches of a run share, one after the other. */
interface RoutingScratch {
  readonly flags: Uint8Array
  /** How many unrelated lines cover the way to the right or down. */
  readonly usedRight: Int16Array
  readonly usedDown: Int16Array
  /** How many of them lie between two grid lines on that way. */
  readonly betweenRight: Int16Array
  readonly betweenDown: Int16Array
  readonly distance: Float64Array
  readonly previous: Int32Array
}

export interface RoutingBudget {
  scratch?: RoutingScratch
  checks: number
  visited: number
  readonly maxChecks: number
  readonly maxVisited: number
  readonly maxGridPoints: number
  checkpoint(): Promise<void>
}

/** What a route accepts to save a bend or a crossing, in mean box sides. */
const BEND_COST = 1
const CROSSING_COST = 0.5
/** After this many points, one search accepts a slightly worse route. */
const PATIENCE = 1000
const GREED = 2
/** Cost factors for a line that another edge uses already. */
const USED_LINE = 1.5
const FIXED_LINE = 20
/** Cost factor for the way along a line that the edge has to share. */
const SHARED_LINE = 0.3

export function clearSegment(
  a: Point,
  b: Point,
  boxes: readonly RoutingBox[],
  budget: RoutingBudget,
  skip: readonly string[] = []
): boolean {
  const vertical = a.x === b.x
  if (!vertical && a.y !== b.y) return false

  const hasExclusions = skip.length > 0
  if (vertical) {
    const x = a.x
    const top = Math.min(a.y, b.y)
    const bottom = Math.max(a.y, b.y)
    for (const box of boxes) {
      if (budget.checks >= budget.maxChecks) throw new RoutingWorkLimit()
      budget.checks++
      if (
        x > box.left &&
        x < box.right &&
        bottom > box.top &&
        top < box.bottom &&
        (!hasExclusions || !skip.includes(box.key))
      )
        return false
    }
  } else {
    const y = a.y
    const left = Math.min(a.x, b.x)
    const right = Math.max(a.x, b.x)
    for (const box of boxes) {
      if (budget.checks >= budget.maxChecks) throw new RoutingWorkLimit()
      budget.checks++
      if (
        y > box.top &&
        y < box.bottom &&
        right > box.left &&
        left < box.right &&
        (!hasExclusions || !skip.includes(box.key))
      )
        return false
    }
  }
  return true
}

/** Counts one unit of work and stops the run at its limit. */
export function spendCheck(budget: RoutingBudget): void {
  if (budget.checks >= budget.maxChecks) throw new RoutingWorkLimit()
  budget.checks++
}

/** Finds the boxes near a rectangle without looking at all of them. */
export class BoxIndex {
  readonly left: number
  readonly top: number
  /** Mean side of a box, the scale for the cost of a bend. */
  readonly unit: number
  private readonly size: number
  private readonly width: number
  private readonly height: number
  private readonly cells = new Map<number, number[]>()

  constructor(readonly boxes: readonly RoutingBox[]) {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity,
      sides = 0
    for (const box of boxes) {
      left = Math.min(left, box.left)
      top = Math.min(top, box.top)
      right = Math.max(right, box.right)
      bottom = Math.max(bottom, box.bottom)
      sides += (box.right - box.left + box.bottom - box.top) / boxes.length / 2
    }
    this.left = left
    this.top = top
    this.unit = sides || 1
    this.size = Math.ceil(Math.sqrt(boxes.length))
    this.width = (right - left) / this.size || 1
    this.height = (bottom - top) / this.size || 1
    boxes.forEach((box, at) =>
      this.visit(box.left, box.top, box.right, box.bottom, (key) => {
        const cell = this.cells.get(key)
        if (cell) cell.push(at)
        else this.cells.set(key, [at])
      })
    )
  }

  near(
    left: number,
    top: number,
    right: number,
    bottom: number
  ): readonly RoutingBox[] {
    const found = new Set<number>()
    this.visit(left, top, right, bottom, (key) =>
      this.cells.get(key)?.forEach((at) => found.add(at))
    )
    return [...found].map((at) => this.boxes[at])
  }

  /** Calls `use` with each cell that a rectangle touches. */
  visit(
    left: number,
    top: number,
    right: number,
    bottom: number,
    use: (key: number) => void
  ): void {
    const cell = (value: number) =>
      Math.max(0, Math.min(this.size - 1, Math.floor(value)))
    const x1 = cell((right - this.left) / this.width)
    const y1 = cell((bottom - this.top) / this.height)
    for (let y = cell((top - this.top) / this.height); y <= y1; y++)
      for (let x = cell((left - this.left) / this.width); x <= x1; x++)
        use(y * this.size + x)
  }
}

/** Checks a line against the boxes near it. */
function clearLine(
  a: Point,
  b: Point,
  index: BoxIndex,
  budget: RoutingBudget,
  skip?: readonly string[]
): boolean {
  spendCheck(budget)
  const near = index.near(
    Math.min(a.x, b.x),
    Math.min(a.y, b.y),
    Math.max(a.x, b.x),
    Math.max(a.y, b.y)
  )
  return clearSegment(a, b, near, budget, skip)
}

/**
 * The nodes of an edge that the line before this point may touch. An edge with
 * its own place on a side first goes there inside its node.
 */
export function ownNodes(
  points: readonly Point[],
  at: number,
  source: Pick<RoutingBox, 'key' | 'center' | 'half'>,
  target: Pick<RoutingBox, 'key' | 'center' | 'half'>
): readonly string[] {
  const last = points.length - 1
  return [
    ...(at === 1 || (at === 2 && isInside(points[1], source))
      ? [source.key]
      : []),
    ...(at === last || (at === last - 1 && isInside(points[at], target))
      ? [target.key]
      : [])
  ]
}

export function validRoute(
  points: readonly Point[],
  source: RoutingBox,
  target: RoutingBox,
  boxes: BoxIndex,
  budget: RoutingBudget
): boolean {
  if (
    points.length < 2 ||
    !samePoint(points[0], source.center) ||
    !samePoint(points[points.length - 1], target.center)
  )
    return false
  for (let i = 1; i < points.length; i++) {
    const skip = ownNodes(points, i, source, target)
    if (!clearLine(points[i - 1], points[i], boxes, budget, skip)) return false
  }
  return true
}

/** Whether a line is clear, apart from the nodes of its edge. */
export function isClearLine(
  a: Point,
  b: Point,
  boxes: BoxIndex,
  budget: RoutingBudget,
  ends: readonly RoutingBox[]
): boolean {
  return clearLine(
    a,
    b,
    boxes,
    budget,
    ends.map(({ key }) => key)
  )
}

function isInside(
  { x, y }: Point,
  { center, half }: Pick<RoutingBox, 'center' | 'half'>
): boolean {
  return Math.abs(x - center.x) < half.x && Math.abs(y - center.y) < half.y
}

export function anchors(box: RoutingBox): readonly Point[] {
  return [
    { x: box.center.x, y: box.top },
    { x: box.right, y: box.center.y },
    { x: box.center.x, y: box.bottom },
    { x: box.left, y: box.center.y }
  ]
}

/** The two nodes of an edge, and the lines that it shares there. */
export interface RoutingEnds extends LineGroups {
  readonly sourceKey: string
  readonly targetKey: string
}

/** A line that an earlier edge of the same run already uses. */
export interface UsedLine {
  readonly ends: RoutingEnds
  readonly a: Point
  readonly b: Point
  /** The line starts or ends at a node center and cannot move sideways. */
  readonly fixed: boolean
}

/**
 * Edges that share one node may share a line near it, unless one of them belongs
 * to a shared line there and the other does not. Other edges and edges between
 * the same two nodes need their own lines.
 */
export function mayShareLine(a: RoutingEnds, b: RoutingEnds): boolean {
  return (
    !isSamePair(a, b) &&
    ((a.sourceKey === b.sourceKey && a.sourceGroup === b.sourceGroup) ||
      (a.sourceKey === b.targetKey && a.sourceGroup === b.targetGroup) ||
      (a.targetKey === b.sourceKey && a.targetGroup === b.sourceGroup) ||
      (a.targetKey === b.targetKey && a.targetGroup === b.targetGroup))
  )
}

/** Whether two edges have to use one line at a node that they share. */
export function isBundled(a: RoutingEnds, b: RoutingEnds): boolean {
  return (
    !isSamePair(a, b) &&
    ((a.sourceGroup !== undefined && a.sourceGroup === b.sourceGroup) ||
      (a.targetGroup !== undefined && a.targetGroup === b.targetGroup))
  )
}

function isSamePair(a: RoutingEnds, b: RoutingEnds): boolean {
  return (
    (a.sourceKey === b.sourceKey && a.targetKey === b.targetKey) ||
    (a.sourceKey === b.targetKey && a.targetKey === b.sourceKey)
  )
}

/** The lines of a run by place, to look only at those close to a search. */
export class UsedLines {
  private readonly lines: UsedLine[] = []
  private readonly cells = new Map<number, number[]>()
  /** The search that last found each line, so that it counts once. */
  private readonly foundBy: number[] = []
  private searches = 0

  constructor(private readonly index: BoxIndex) {}

  add(line: UsedLine): void {
    const { a, b } = line
    const at = this.lines.push(line) - 1
    this.foundBy.push(0)
    this.index.visit(
      Math.min(a.x, b.x),
      Math.min(a.y, b.y),
      Math.max(a.x, b.x),
      Math.max(a.y, b.y),
      (key) => {
        const cell = this.cells.get(key)
        if (cell) cell.push(at)
        else this.cells.set(key, [at])
      }
    )
  }

  near(
    left: number,
    top: number,
    right: number,
    bottom: number
  ): readonly UsedLine[] {
    const search = ++this.searches
    const found: UsedLine[] = []
    this.index.visit(left, top, right, bottom, (key) => {
      for (const at of this.cells.get(key) ?? [])
        if (this.foundBy[at] !== search) {
          this.foundBy[at] = search
          found.push(this.lines[at])
        }
    })
    return found
  }
}

// One entry per grid point: the way to the right and the way down.
const WALL_RIGHT = 1
const WALL_DOWN = 2
const FIXED_RIGHT = 4
const FIXED_DOWN = 8
/** A line of the search passes this point along or across. */
const ALONG = 16
const ACROSS = 32
/** The route can enter its target here. */
const GOAL = 64

/** A route of the same shared line, ending at the node that both share. */
export interface SharedRoute {
  readonly points: readonly Point[]
  /** The segments that no earlier route of the line has. */
  readonly own: number
}

export interface RouteRequest {
  readonly source: RoutingBox
  readonly target: RoutingBox
  readonly ends: RoutingEnds
  readonly boxes: BoxIndex
  readonly used: UsedLines
  /** Edges that share a node need their own lines as well. */
  readonly separate: boolean
  readonly budget: RoutingBudget
  /** Index among the self-loops of this node. */
  readonly lane: number
  readonly sourceSide?: number
  readonly targetSide?: number
  /** Lines that the edge can join instead of going to its node alone. */
  readonly sourceLines?: readonly SharedRoute[]
  readonly targetLines?: readonly SharedRoute[]
}

/**
 * Bounded rectilinear A* over the box sides near both nodes. It prefers short
 * routes with few bends and avoids lines of unrelated edges. The searched area
 * grows until it holds a route or every box.
 */
export async function searchRoute(
  request: RouteRequest
): Promise<readonly Point[] | null> {
  const { source, target, boxes, budget, lane, sourceSide, targetSide } =
    request
  const sourceAnchors = anchors(source)
  const targetAnchors = anchors(target)
  const loop = source.key === target.key
  const free = sourceSide === undefined && targetSide === undefined
  const startSide = loop && free ? lane % 4 : sourceSide
  const endSide = loop && free ? (lane + 1) % 4 : targetSide
  // A zero-length stub has no direction. A same-port loop would only retrace it.
  if (
    (sourceSide !== undefined &&
      samePoint(source.center, sourceAnchors[sourceSide])) ||
    (targetSide !== undefined &&
      samePoint(target.center, targetAnchors[targetSide])) ||
    (loop && !free && sourceSide === targetSide)
  )
    return null
  const starts: number[] = []
  const ends: number[] = []
  for (let side = 0; side < 4; side++) {
    if (
      (startSide ?? side) === side &&
      !(loop && side === endSide) &&
      clearLine(source.center, sourceAnchors[side], boxes, budget, [source.key])
    )
      starts.push(side)
    if (
      (endSide ?? side) === side &&
      !(loop && side === startSide) &&
      clearLine(targetAnchors[side], target.center, boxes, budget, [target.key])
    )
      ends.push(side)
  }
  if (!starts.length || !ends.length) return null
  const left = Math.min(source.left, target.left)
  const right = Math.max(source.right, target.right)
  const top = Math.min(source.top, target.top)
  const bottom = Math.max(source.bottom, target.bottom)
  let margin = boxes.unit
  for (;;) {
    const area = {
      left: left - margin,
      right: right + margin,
      top: top - margin,
      bottom: bottom + margin
    }
    const near = boxes.near(area.left, area.top, area.right, area.bottom)
    const complete = near.length === boxes.boxes.length
    const route = await searchArea(
      request,
      starts.map((side) => ({ point: sourceAnchors[side], across: side % 2 })),
      ends.map((side) => ({ point: targetAnchors[side], across: side % 2 })),
      near,
      complete
        ? { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity }
        : area
    )
    if (route || complete) return route
    margin *= 3
  }
}

/** Where a route leaves its node: `across` is 1 for the left and right side. */
interface Exit {
  readonly point: Point
  readonly across: number
}

async function searchArea(
  {
    source,
    target,
    ends,
    boxes,
    used,
    separate,
    budget,
    sourceSide,
    targetSide,
    sourceLines = [],
    targetLines = []
  }: RouteRequest,
  starts: readonly Exit[],
  exitsIn: readonly Exit[],
  near: readonly RoutingBox[],
  area: Pick<RoutingBox, 'left' | 'right' | 'top' | 'bottom'>
): Promise<readonly Point[] | null> {
  const exits = [...starts, ...exitsIn].map((exit) => exit.point)
  const across: number[] = []
  const along: number[] = []
  for (const box of near) {
    across.push(box.left, box.right)
    along.push(box.top, box.bottom)
  }
  for (const { x, y } of exits) {
    across.push(x)
    along.push(y)
  }
  for (const { points, own } of [...sourceLines, ...targetLines])
    for (const { x, y } of points.slice(0, own + 1)) {
      across.push(x)
      along.push(y)
    }
  const xs = gridLines(across, area.left, area.right)
  const ys = gridLines(along, area.top, area.bottom)
  const columns = xs.length
  const points = columns * ys.length
  if (points > budget.maxGridPoints) throw new RoutingWorkLimit()
  const { flags, usedRight, usedDown, betweenRight, betweenDown, distance } =
    prepareScratch(budget, points)
  const { previous } = budget.scratch!
  for (const box of near) {
    spendCheck(budget)
    const x0 = firstLine(xs, box.left)
    const x1 = firstLine(xs, box.right)
    const y0 = firstLine(ys, box.top)
    const y1 = firstLine(ys, box.bottom)
    // A route may follow the sides of a box but not cross its inside.
    const insideX = firstLine(xs, box.left, true)
    const insideY = firstLine(ys, box.top, true)
    for (let y = insideY; y < y1; y++)
      for (let x = x0; x < x1; x++) flags[y * columns + x] |= WALL_RIGHT
    for (let y = y0; y < y1; y++)
      for (let x = insideX; x < x1; x++) flags[y * columns + x] |= WALL_DOWN
  }
  // A line matters only from its box to the next one. Without the rest, there
  // are far fewer places to turn, and still a shortest way.
  const openRow = (from: number, to: number, y: number) => {
    const row = y * columns
    while (from > 0 && !(flags[row + from - 1] & WALL_RIGHT)) from--
    while (to + 1 < columns && !(flags[row + to] & WALL_RIGHT)) to++
    for (let x = from; x <= to; x++) flags[row + x] |= ALONG
  }
  const openColumn = (x: number, from: number, to: number) => {
    while (from > 0 && !(flags[(from - 1) * columns + x] & WALL_DOWN)) from--
    while (to + 1 < ys.length && !(flags[to * columns + x] & WALL_DOWN)) to++
    for (let y = from; y <= to; y++) flags[y * columns + x] |= ACROSS
  }
  for (const box of near) {
    const x0 = firstLine(xs, box.left)
    const x1 = Math.min(columns - 1, firstLine(xs, box.right))
    const y0 = firstLine(ys, box.top)
    const y1 = Math.min(ys.length - 1, firstLine(ys, box.bottom))
    if (ys[y0] === box.top) openRow(x0, x1, y0)
    if (ys[y1] === box.bottom) openRow(x0, x1, y1)
    if (xs[x0] === box.left) openColumn(x0, y0, y1)
    if (xs[x1] === box.right) openColumn(x1, y0, y1)
  }
  for (const { x, y } of exits) {
    const column = firstLine(xs, x)
    const row = firstLine(ys, y)
    openRow(column, column, row)
    openColumn(column, row, row)
  }
  const joints = (lines: readonly SharedRoute[], node: RoutingBox) => {
    const found = new Map<number, Joint>()
    for (const line of lines)
      for (const joint of jointsOn(line, xs, ys, node)) {
        spendCheck(budget)
        const { at, rest } = joint
        if (rest >= (found.get(at)?.rest ?? Infinity)) continue
        found.set(at, joint)
        const x = at % columns
        const y = Math.floor(at / columns)
        openRow(x, x, y)
        openColumn(x, y, y)
      }
    return found
  }
  const leaves = joints(sourceLines, source)
  const enters = joints(targetLines, target)

  const pair = ends
  const pinned = sourceSide !== undefined || targetSide !== undefined
  const [firstX, lastX] = [xs[0], xs[columns - 1]]
  const [firstY, lastY] = [ys[0], ys[ys.length - 1]]
  for (const line of used.near(firstX, firstY, lastX, lastY)) {
    const { a, b } = line
    // Cells are larger than the area, so some lines are outside.
    if (
      (a.x < firstX && b.x < firstX) ||
      (a.x > lastX && b.x > lastX) ||
      (a.y < firstY && b.y < firstY) ||
      (a.y > lastY && b.y > lastY) ||
      (!separate && mayShareLine(line.ends, pair)) ||
      isBundled(line.ends, pair)
    )
      continue
    // Two edges with the same given port cannot leave it on different lines.
    const fixed = line.fixed && !(pinned && isSamePair(line.ends, pair))
    if (a.y === b.y) {
      const from = firstLine(xs, Math.min(a.x, b.x))
      const to = firstLine(xs, Math.max(a.x, b.x), true) - 1
      const y = firstLine(ys, a.y)
      const isOn = ys[y] === a.y
      if (!isOn && (y === 0 || y === ys.length)) continue
      const row = (isOn ? y : y - 1) * columns
      if (from > to) continue
      if (!isOn) {
        betweenDown[row + from]++
        if (to + 1 < columns) betweenDown[row + to + 1]--
      } else if (from < to) {
        usedRight[row + from]++
        usedRight[row + to]--
        if (fixed)
          for (let at = row + from; at < row + to; at++)
            flags[at] |= FIXED_RIGHT
      }
    } else {
      const from = firstLine(ys, Math.min(a.y, b.y))
      const to = firstLine(ys, Math.max(a.y, b.y), true) - 1
      const x = firstLine(xs, a.x)
      const isOn = xs[x] === a.x
      if (!isOn && (x === 0 || x === columns)) continue
      if (from > to) continue
      const first = from * columns + (isOn ? x : x - 1)
      const last = first + (to - from) * columns
      if (!isOn) {
        betweenRight[first]++
        if (to + 1 < ys.length) betweenRight[last + columns]--
      } else if (from < to) {
        usedDown[first]++
        usedDown[last]--
        if (fixed)
          for (let at = first; at < last; at += columns) flags[at] |= FIXED_DOWN
      }
    }
  }
  // Only the ends of each line are marked. The sums are the counts.
  for (let row = 0; row < points; row += columns)
    for (let at = row + 1; at < row + columns; at++) {
      usedRight[at] += usedRight[at - 1]
      betweenDown[at] += betweenDown[at - 1]
    }
  for (let at = columns; at < points; at++) {
    usedDown[at] += usedDown[at - columns]
    betweenRight[at] += betweenRight[at - columns]
  }

  // A state is a grid point and the direction of the line that reaches it:
  // even for vertical, odd for horizontal. The last one is the target.
  const bend = boxes.unit * BEND_COST
  const crossing = boxes.unit * CROSSING_COST
  const goal = points * 2
  const begin = budget.visited
  const queue = new MinQueue()
  const { x: goalX, y: goalY } = target.center
  const reach = (state: number, cost: number, from: number) => {
    if (cost >= distance[state]) return
    distance[state] = cost
    previous[state] = from
    let rest = 0
    if (state !== goal) {
      const at = state >> 1
      const dx = Math.abs(xs[at % columns] - goalX)
      const dy = Math.abs(ys[Math.floor(at / columns)] - goalY)
      rest = dx + dy + ((state & 1 ? dy : dx) > 0 ? bend : 0)
      // The rest of the way can be cheaper along a shared line.
      if (enters.size > 0) rest *= SHARED_LINE
    }
    queue.push({
      index: state,
      cost,
      priority: cost + rest * (budget.visited - begin > PATIENCE ? GREED : 1)
    })
  }
  const stateOf = ({ point, across }: Exit) =>
    (firstLine(ys, point.y) * columns + firstLine(xs, point.x)) * 2 + across
  const goals = new Map<number, number>()
  for (const end of exitsIn) {
    const state = stateOf(end)
    const stub = manhattan(end.point, target.center)
    goals.set(state, Math.min(stub, goals.get(state) ?? Infinity))
    const turned = state ^ 1
    goals.set(turned, Math.min(stub + bend, goals.get(turned) ?? Infinity))
    flags[state >> 1] |= GOAL
  }
  for (const { at, rest } of enters.values()) {
    for (const state of [at * 2, at * 2 + 1])
      goals.set(
        state,
        Math.min(rest * SHARED_LINE, goals.get(state) ?? Infinity)
      )
    flags[at] |= GOAL
  }
  for (const start of starts)
    reach(stateOf(start), manhattan(source.center, start.point), -1)
  for (const { at, rest } of leaves.values())
    for (const state of [at * 2, at * 2 + 1])
      reach(state, rest * SHARED_LINE, -1)
  /** Follows a line to the next place where the route can turn. */
  const follow = (
    state: number,
    base: number,
    place: number,
    end: number,
    direction: 1 | -1,
    across: 0 | 1
  ) => {
    const stride = across ? 1 : columns
    const values = across ? xs : ys
    const [wall, fixedLine, open, turn] = across
      ? [WALL_RIGHT, FIXED_RIGHT, ALONG, ACROSS]
      : [WALL_DOWN, FIXED_DOWN, ACROSS, ALONG]
    const covered = across ? usedRight : usedDown
    const crossed = across ? usedDown : usedRight
    const side = across ? columns : 1
    const between = across ? betweenRight : betweenDown
    let at = state >> 1
    if (!(flags[at] & open)) return
    let cost = base + ((state & 1) === across ? 0 : bend)
    while (place !== end) {
      const step = direction > 0 ? at : at - stride
      const flag = flags[step]
      if (flag & wall) return
      cost +=
        Math.abs(values[place + direction] - values[place]) *
        (flag & fixedLine ? FIXED_LINE : covered[step] ? USED_LINE : 1)
      place += direction
      at += direction * stride
      cost +=
        (Math.max(crossed[at], at < side ? 0 : crossed[at - side]) +
          between[step]) *
        crossing
      if (flags[at] & (turn | GOAL)) {
        reach(at * 2 + across, cost, state)
        return
      }
    }
  }
  while (queue.size > 0) {
    if (budget.visited >= budget.maxVisited) throw new RoutingWorkLimit()
    const { index: state, cost } = queue.pop()!
    if (distance[state] !== cost) continue
    budget.visited++
    if (budget.visited % 128 === 0) await budget.checkpoint()
    if (state === goal) {
      const path: Point[] = []
      let first = goal
      for (let at = previous[goal]; at >= 0; at = previous[at]) {
        first = at
        path.push({
          x: xs[(at >> 1) % columns],
          y: ys[Math.floor((at >> 1) / columns)]
        })
      }
      return simplifyRoute([
        ...[...(leaves.get(first >> 1)?.way ?? [source.center])].reverse(),
        ...path.reverse(),
        ...(enters.get(previous[goal] >> 1)?.way ?? [target.center])
      ])
    }
    const stub = goals.get(state)
    // Every edge needs a part of its own between two shared lines.
    if (
      stub !== undefined &&
      !(previous[state] < 0 && leaves.has(state >> 1) && enters.has(state >> 1))
    )
      reach(goal, cost + stub, state)
    const x = (state >> 1) % columns
    const y = Math.floor((state >> 1) / columns)
    follow(state, cost, x, 0, -1, 1)
    follow(state, cost, x, columns - 1, 1, 1)
    follow(state, cost, y, 0, -1, 0)
    follow(state, cost, y, ys.length - 1, 1, 0)
  }
  return null
}

/** A grid point on a shared line, and how the line goes on to its node. */
interface Joint {
  readonly at: number
  readonly rest: number
  readonly way: readonly Point[]
}

function* jointsOn(
  { points, own }: SharedRoute,
  xs: readonly number[],
  ys: readonly number[],
  { left, right, top, bottom }: RoutingBox
): Generator<Joint> {
  const last = points.length - 1
  const rests = new Float64Array(points.length)
  for (let at = last; at > 0; at--)
    rests[at - 1] = rests[at] + manhattan(points[at - 1], points[at])
  for (let at = 0; at < own; at++) {
    const a = points[at],
      b = points[at + 1]
    const way = points.slice(at + 1)
    const level = a.y === b.y
    const [values, from, to] = level ? [xs, a.x, b.x] : [ys, a.y, b.y]
    const place = level ? firstLine(ys, a.y) : firstLine(xs, a.x)
    if ((level ? ys : xs)[place] !== (level ? a.y : a.x)) continue
    const end = firstLine(values, Math.max(from, to), true)
    for (let line = firstLine(values, Math.min(from, to)); line < end; line++) {
      const value = values[line]
      const x = level ? value : a.x
      const y = level ? a.y : value
      // Inside its node, a line has no place to join.
      if (x > left && x < right && y > top && y < bottom) continue
      yield {
        at: level ? place * xs.length + line : line * xs.length + place,
        rest: rests[at + 1] + Math.abs(to - value),
        way
      }
    }
  }
}

/** Sorted places of the grid lines inside an area, each once. */
function gridLines(values: number[], low: number, high: number): number[] {
  values.sort((a, b) => a - b)
  return values.filter(
    (value, at) => value >= low && value <= high && value !== values[at - 1]
  )
}

/** First grid line at or after a value, or strictly after it. */
function firstLine(
  values: readonly number[],
  value: number,
  after = false
): number {
  let low = 0,
    high = values.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (after ? values[middle] > value : values[middle] >= value) high = middle
    else low = middle + 1
  }
  return low
}

/** Clears the memory for a search, or gets more of it. */
function prepareScratch(budget: RoutingBudget, points: number): RoutingScratch {
  let { scratch } = budget
  if (!scratch || scratch.flags.length < points) {
    const size = points + (points >> 1)
    scratch = budget.scratch = {
      flags: new Uint8Array(size),
      usedRight: new Int16Array(size),
      usedDown: new Int16Array(size),
      betweenRight: new Int16Array(size),
      betweenDown: new Int16Array(size),
      distance: new Float64Array(size * 2 + 1),
      previous: new Int32Array(size * 2 + 1)
    }
  } else {
    scratch.flags.fill(0, 0, points)
    scratch.usedRight.fill(0, 0, points)
    scratch.usedDown.fill(0, 0, points)
    scratch.betweenRight.fill(0, 0, points)
    scratch.betweenDown.fill(0, 0, points)
  }
  scratch.distance.fill(Infinity, 0, points * 2 + 1)
  return scratch
}

export function simplifyRoute(points: readonly Point[]): readonly Point[] {
  const result: Point[] = []
  for (const point of points) {
    if (result.length && samePoint(result[result.length - 1], point)) continue
    while (result.length >= 2) {
      const a = result[result.length - 2],
        b = result[result.length - 1]
      const collinear =
        (a.x === b.x &&
          b.x === point.x &&
          (b.y - a.y) * (point.y - b.y) >= 0) ||
        (a.y === b.y && b.y === point.y && (b.x - a.x) * (point.x - b.x) >= 0)
      if (!collinear) break
      result.pop()
    }
    result.push(point)
  }
  return Object.freeze(result.map((point) => Object.freeze({ ...point })))
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}
function manhattan(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}
interface QueueEntry {
  index: number
  cost: number
  priority: number
}
export class MinQueue {
  private readonly entries: QueueEntry[] = []
  get size() {
    return this.entries.length
  }
  push(value: QueueEntry): void {
    let index = this.entries.length
    this.entries.push(value)
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (!less(value, this.entries[parent])) break
      this.entries[index] = this.entries[parent]
      index = parent
    }
    this.entries[index] = value
  }
  pop(): QueueEntry | undefined {
    const first = this.entries[0]
    const last = this.entries.pop()
    if (this.entries.length && last) {
      let index = 0
      while (index * 2 + 1 < this.entries.length) {
        let child = index * 2 + 1
        if (
          child + 1 < this.entries.length &&
          less(this.entries[child + 1], this.entries[child])
        )
          child++
        if (!less(this.entries[child], last)) break
        this.entries[index] = this.entries[child]
        index = child
      }
      this.entries[index] = last
    }
    return first
  }
}
function less(a: QueueEntry, b: QueueEntry): boolean {
  // Among equals, continue the route that is closest to its end.
  return (a.priority - b.priority || b.cost - a.cost || a.index - b.index) < 0
}
