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
  readonly gridTooLarge: boolean
  checkpoint(): Promise<void>
}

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

export function validRoute(
  points: readonly Point[],
  source: RoutingBox,
  target: RoutingBox,
  boxes: readonly RoutingBox[],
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
    if (!clearSegment(points[i - 1], points[i], boxes, budget, skip))
      return false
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

/** Bounded rectilinear A*. Exact obstacle tests are memoized per search. */
export async function searchRoute(
  source: RoutingBox,
  target: RoutingBox,
  boxes: readonly RoutingBox[],
  budget: RoutingBudget,
  lane?: number,
  sourceSide?: number,
  targetSide?: number
): Promise<readonly Point[] | null> {
  if (budget.gridTooLarge) throw new RoutingWorkLimit()
  const sourceAnchors = anchors(source)
  const targetAnchors = anchors(target)
  const loop = source.key === target.key
  const constrained = sourceSide !== undefined || targetSide !== undefined
  const preferredLane = loop ? (lane ?? 3) : lane
  const startIndex = constrained ? sourceSide : preferredLane
  const endIndex = constrained
    ? targetSide
    : preferredLane === undefined
      ? undefined
      : preferredLane + 2
  const starts =
    startIndex === undefined ? sourceAnchors : [sourceAnchors[startIndex % 4]]
  const ends =
    endIndex === undefined ? targetAnchors : [targetAnchors[endIndex % 4]]
  // A zero-length stub has no direction. A same-port loop would only retrace it.
  if (
    (sourceSide !== undefined && samePoint(source.center, starts[0])) ||
    (targetSide !== undefined && samePoint(target.center, ends[0])) ||
    (loop && constrained && sourceSide === targetSide)
  )
    return null
  const xs = [
    ...new Set(
      boxes
        .flatMap((box) => [box.left, box.right])
        .concat([...starts, ...ends].map((point) => point.x))
    )
  ].sort((a, b) => a - b)
  const ys = [
    ...new Set(
      boxes
        .flatMap((box) => [box.top, box.bottom])
        .concat([...starts, ...ends].map((point) => point.y))
    )
  ].sort((a, b) => a - b)
  if (xs.length * ys.length > budget.maxGridPoints) throw new RoutingWorkLimit()
  const xIndex = new Map(xs.map((value, index) => [value, index]))
  const yIndex = new Map(ys.map((value, index) => [value, index]))
  const id = (point: Point) =>
    yIndex.get(point.y)! * xs.length + xIndex.get(point.x)!
  const point = (index: number): Point => ({
    x: xs[index % xs.length],
    y: ys[Math.floor(index / xs.length)]
  })
  const goals = new Set(
    ends
      .filter(
        (anchor) =>
          !loop ||
          sourceSide === undefined ||
          !samePoint(anchor, sourceAnchors[sourceSide])
      )
      .filter((anchor) =>
        clearSegment(anchor, target.center, boxes, budget, [target.key])
      )
      .map(id)
  )
  const distance = new Map<number, number>()
  const previous = new Map<number, number>()
  const queue = new MinQueue()
  for (const start of starts) {
    if (
      loop &&
      targetSide !== undefined &&
      samePoint(start, targetAnchors[targetSide])
    )
      continue
    if (!clearSegment(source.center, start, boxes, budget, [source.key]))
      continue
    const index = id(start)
    const cost = manhattan(source.center, start)
    distance.set(index, cost)
    queue.push({
      index,
      cost,
      priority: cost + manhattan(start, target.center)
    })
  }
  const visibility = new Map<string, boolean>()
  while (queue.size > 0) {
    if (budget.visited >= budget.maxVisited) throw new RoutingWorkLimit()
    budget.visited++
    if (budget.visited % 128 === 0) await budget.checkpoint()
    const current = queue.pop()!
    if (distance.get(current.index) !== current.cost) continue
    if (goals.has(current.index)) {
      const path = [point(current.index)]
      let cursor = current.index
      while (previous.has(cursor)) {
        cursor = previous.get(cursor)!
        path.push(point(cursor))
      }
      path.reverse()
      return simplifyRoute([source.center, ...path, target.center])
    }
    const x = current.index % xs.length
    const y = Math.floor(current.index / xs.length)
    const neighbors = [
      ...(x > 0 ? [current.index - 1] : []),
      ...(x + 1 < xs.length ? [current.index + 1] : []),
      ...(y > 0 ? [current.index - xs.length] : []),
      ...(y + 1 < ys.length ? [current.index + xs.length] : [])
    ]
    const from = point(current.index)
    for (const next of neighbors) {
      const to = point(next)
      const cost = current.cost + manhattan(from, to)
      if (cost >= (distance.get(next) ?? Infinity)) continue
      const key = `${Math.min(current.index, next)}:${Math.max(current.index, next)}`
      let clear = visibility.get(key)
      if (clear === undefined) {
        clear = clearSegment(from, to, boxes, budget)
        visibility.set(key, clear)
      }
      if (!clear) continue
      distance.set(next, cost)
      previous.set(next, current.index)
      queue.push({
        index: next,
        cost,
        priority: cost + manhattan(to, target.center)
      })
    }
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
  return (
    a.priority < b.priority || (a.priority === b.priority && a.index < b.index)
  )
}
