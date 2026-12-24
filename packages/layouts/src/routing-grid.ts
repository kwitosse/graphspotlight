import type { Point } from '@graphspotlight/core'

export interface RoutingBox {
  readonly key: string
  readonly center: Point
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export class RoutingWorkLimit extends Error {}

export interface RoutingBudget {
  checks: number
  visited: number
  readonly maxChecks: number
  readonly maxVisited: number
  readonly maxGridPoints: number
  checkpoint(): Promise<void>
}

/** What a route accepts to save a bend or a crossing, in mean box sides. */
const BEND_COST = 1
const CROSSING_COST = 0.25
/** After this many points, one search accepts a slightly worse route. */
const PATIENCE = 1000
const GREED = 2
/** Cost factors for a line that another edge uses already. */
const USED_LINE = 1.5
const FIXED_LINE = 20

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

  private visit(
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
    const skip = [
      ...(i === 1 ? [source.key] : []),
      ...(i === points.length - 1 ? [target.key] : [])
    ]
    if (!clearLine(points[i - 1], points[i], boxes, budget, skip)) return false
  }
  return true
}

export function anchors(box: RoutingBox): readonly Point[] {
  return [
    { x: box.center.x, y: box.top },
    { x: box.right, y: box.center.y },
    { x: box.center.x, y: box.bottom },
    { x: box.left, y: box.center.y }
  ]
}

/** The two nodes of an edge. */
export interface RoutingEnds {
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
 * Edges that share one node may share a line near it. Other edges and edges
 * between the same two nodes need their own lines.
 */
export function mayShareLine(a: RoutingEnds, b: RoutingEnds): boolean {
  return (
    !isSamePair(a, b) &&
    (a.sourceKey === b.sourceKey ||
      a.sourceKey === b.targetKey ||
      a.targetKey === b.sourceKey ||
      a.targetKey === b.targetKey)
  )
}

function isSamePair(a: RoutingEnds, b: RoutingEnds): boolean {
  return (
    (a.sourceKey === b.sourceKey && a.targetKey === b.targetKey) ||
    (a.sourceKey === b.targetKey && a.targetKey === b.sourceKey)
  )
}

// One entry per grid point: the way to the right and the way down.
const WALL_RIGHT = 1
const WALL_DOWN = 2
const USED_RIGHT = 4
const USED_DOWN = 8
const FIXED_RIGHT = 16
const FIXED_DOWN = 32

export interface RouteRequest {
  readonly source: RoutingBox
  readonly target: RoutingBox
  readonly boxes: BoxIndex
  readonly used: readonly UsedLine[]
  readonly budget: RoutingBudget
  /** Index among the self-loops of this node. */
  readonly lane: number
  readonly sourceSide?: number
  readonly targetSide?: number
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
  let margin = 2 * boxes.unit + (right - left + bottom - top) / 8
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
  { source, target, boxes, used, budget, sourceSide, targetSide }: RouteRequest,
  starts: readonly Exit[],
  ends: readonly Exit[],
  near: readonly RoutingBox[],
  area: Pick<RoutingBox, 'left' | 'right' | 'top' | 'bottom'>
): Promise<readonly Point[] | null> {
  const lines = (values: number[], low: number, high: number) =>
    [...new Set(values)]
      .filter((value) => value >= low && value <= high)
      .sort((a, b) => a - b)
  const exits = [...starts, ...ends].map((exit) => exit.point)
  const xs = lines(
    [...near.flatMap((box) => [box.left, box.right]), ...exits.map((p) => p.x)],
    area.left,
    area.right
  )
  const ys = lines(
    [...near.flatMap((box) => [box.top, box.bottom]), ...exits.map((p) => p.y)],
    area.top,
    area.bottom
  )
  const columns = xs.length
  const points = columns * ys.length
  if (points > budget.maxGridPoints) throw new RoutingWorkLimit()
  const flags = new Uint8Array(points)
  /** First grid line at or after a value, or strictly after it. */
  const firstLine = (
    values: readonly number[],
    value: number,
    after = false
  ) => {
    let low = 0,
      high = values.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (after ? values[middle] > value : values[middle] >= value)
        high = middle
      else low = middle + 1
    }
    return low
  }
  // Marks the grid steps inside a box, or on a line that has no width.
  const mark = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    right: number,
    down: number
  ) => {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        flags[y * columns + x] |= (x < x1 ? right : 0) | (y < y1 ? down : 0)
  }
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
  const pair = { sourceKey: source.key, targetKey: target.key }
  const pinned = sourceSide !== undefined || targetSide !== undefined
  for (const line of used) {
    if (mayShareLine(line.ends, pair)) continue
    const { a, b } = line
    // Two edges with the same given port cannot leave it on different lines.
    const fixed = line.fixed && !(pinned && isSamePair(line.ends, pair))
    if (a.y === b.y) {
      const y = firstLine(ys, a.y)
      if (ys[y] !== a.y) continue
      mark(
        firstLine(xs, Math.min(a.x, b.x)),
        firstLine(xs, Math.max(a.x, b.x), true) - 1,
        y,
        y,
        USED_RIGHT | (fixed ? FIXED_RIGHT : 0),
        0
      )
    } else {
      const x = firstLine(xs, a.x)
      if (xs[x] !== a.x) continue
      mark(
        x,
        x,
        firstLine(ys, Math.min(a.y, b.y)),
        firstLine(ys, Math.max(a.y, b.y), true) - 1,
        0,
        USED_DOWN | (fixed ? FIXED_DOWN : 0)
      )
    }
  }

  // A state is a grid point and the direction of the line that reaches it:
  // even for vertical, odd for horizontal. The last one is the target.
  const bend = boxes.unit * BEND_COST
  const crossing = boxes.unit * CROSSING_COST
  const goal = points * 2
  const begin = budget.visited
  const distance = new Float64Array(goal + 1).fill(Infinity)
  const previous = new Int32Array(goal + 1).fill(-1)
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
  for (const end of ends) {
    const state = stateOf(end)
    const stub = manhattan(end.point, target.center)
    goals.set(state, Math.min(stub, goals.get(state) ?? Infinity))
    const turned = state ^ 1
    goals.set(turned, Math.min(stub + bend, goals.get(turned) ?? Infinity))
  }
  for (const start of starts)
    reach(stateOf(start), manhattan(source.center, start.point), -1)
  while (queue.size > 0) {
    if (budget.visited >= budget.maxVisited) throw new RoutingWorkLimit()
    const { index: state, cost } = queue.pop()!
    if (distance[state] !== cost) continue
    budget.visited++
    if (budget.visited % 128 === 0) await budget.checkpoint()
    if (state === goal) {
      const path = [target.center]
      for (let at = previous[goal]; at >= 0; at = previous[at])
        path.push({
          x: xs[(at >> 1) % columns],
          y: ys[Math.floor((at >> 1) / columns)]
        })
      return simplifyRoute([...path, source.center].reverse())
    }
    const stub = goals.get(state)
    if (stub !== undefined) reach(goal, cost + stub, state)
    const at = state >> 1
    const x = at % columns
    const y = Math.floor(at / columns)
    const step = (
      next: number,
      across: number,
      length: number,
      flag: number,
      wall: number,
      usedLine: number,
      fixedLine: number
    ) => {
      if (flag & wall) return
      const crossed = flags[next] & (across ? USED_DOWN : USED_RIGHT)
      reach(
        next * 2 + across,
        cost +
          length *
            (flag & fixedLine ? FIXED_LINE : flag & usedLine ? USED_LINE : 1) +
          ((state & 1) === across ? 0 : bend) +
          (crossed ? crossing : 0),
        state
      )
    }
    if (x > 0)
      step(
        at - 1,
        1,
        xs[x] - xs[x - 1],
        flags[at - 1],
        WALL_RIGHT,
        USED_RIGHT,
        FIXED_RIGHT
      )
    if (x + 1 < columns)
      step(
        at + 1,
        1,
        xs[x + 1] - xs[x],
        flags[at],
        WALL_RIGHT,
        USED_RIGHT,
        FIXED_RIGHT
      )
    if (y > 0)
      step(
        at - columns,
        0,
        ys[y] - ys[y - 1],
        flags[at - columns],
        WALL_DOWN,
        USED_DOWN,
        FIXED_DOWN
      )
    if (y + 1 < ys.length)
      step(
        at + columns,
        0,
        ys[y + 1] - ys[y],
        flags[at],
        WALL_DOWN,
        USED_DOWN,
        FIXED_DOWN
      )
  }
  return null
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
class MinQueue {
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
