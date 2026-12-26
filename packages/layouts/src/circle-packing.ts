import type { GraphId, Point } from '@graphspotlight/core'
import { compareKeys, structuralGap, structuralPoint } from './structural.js'

/** One circle. It holds every circle that names it as `parentId`. */
export interface CirclePackItem {
  readonly id: GraphId
  /** Leave it out, or use null, for an outermost circle. */
  readonly parentId?: GraphId | null
  /** Needed for a circle with nothing inside. Other circles fit their content. */
  readonly radius?: number
}
export interface CirclePackSpacing {
  /** Center of the whole packing. Default 0, 0. */
  readonly origin?: Point
  /** Space between circles next to each other. Default 4. */
  readonly nodeGap?: number
  /** Space between a circle and the circles inside it. Default 8. */
  readonly padding?: number
}
export interface PackedCircle {
  readonly id: GraphId
  readonly x: number
  readonly y: number
  readonly radius: number
  /** 0 for an outermost circle, 1 for the circles inside it, and so on. */
  readonly depth: number
}
export type ResolvedCirclePackSpacing = Required<CirclePackSpacing>

export function normalizeCirclePackSpacing(
  options: CirclePackSpacing
): ResolvedCirclePackSpacing {
  const origin = options.origin ?? { x: 0, y: 0 }
  return Object.freeze({
    origin: structuralPoint(origin.x, origin.y),
    nodeGap: structuralGap(options.nodeGap ?? 4, 'Node gap'),
    padding: structuralGap(options.padding ?? 8, 'Circle padding')
  })
}

export function circleRadius(value: unknown, key: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new TypeError(
      `Circle ${key} has nothing inside and needs a finite, nonnegative radius.`
    )
  return value
}

/**
 * Packs circles inside circles and returns the center and radius of each one.
 * Outer circles come first, so drawing them in this order keeps inner circles
 * on top. The order of `items` does not change the result.
 */
export function packCircles(
  items: readonly CirclePackItem[],
  options: CirclePackSpacing = {}
): readonly PackedCircle[] {
  const spacing = normalizeCirclePackSpacing(options)
  const sorted = [...items].sort((a, b) =>
    compareKeys(String(a.id), String(b.id))
  )
  const ids = sorted.map(({ id }) => id)
  const parents = resolveParents(ids, (index) => sorted[index].parentId)
  return packCircleForest(
    ids,
    parents,
    (index) => circleRadius(sorted[index].radius, String(ids[index])),
    spacing
  )
}

/** Indexes of the parents, or -1 for an outermost circle. */
export function resolveParents(
  ids: readonly GraphId[],
  parentId: (index: number) => GraphId | null | undefined
): readonly number[] {
  const indexById = new Map(ids.map((id, index) => [String(id), index]))
  if (indexById.size !== ids.length)
    throw new Error('Packed circles need unique IDs.')
  return ids.map((id, index) => {
    const parent = parentId(index)
    if (parent === null || parent === undefined) return -1
    const at = indexById.get(String(parent))
    if (at === undefined)
      throw new Error(
        `Circle ${String(id)} names the parent ${String(parent)}, which is missing. Use null for an outermost circle.`
      )
    return at
  })
}

/** Expects `ids` in canonical order. Works without recursion. */
export function packCircleForest(
  ids: readonly GraphId[],
  parents: readonly number[],
  leafRadius: (index: number) => number,
  { origin, nodeGap, padding }: ResolvedCirclePackSpacing
): readonly PackedCircle[] {
  const children = ids.map((): number[] => [])
  const roots: number[] = []
  parents.forEach((parent, index) =>
    (parent < 0 ? roots : children[parent]).push(index)
  )
  const order = [...roots]
  for (let at = 0; at < order.length; at++)
    for (const child of children[order[at]]) order.push(child)
  if (order.length < ids.length) {
    const reached = new Set(order)
    const stuck = ids.find((_, index) => !reached.has(index))
    throw new Error(
      `Circle packing rejects a cycle of parents at ${String(stuck)}.`
    )
  }

  const radius = new Float64Array(ids.length)
  const x = new Float64Array(ids.length)
  const y = new Float64Array(ids.length)
  /** Places siblings around 0, 0 and returns the radius around them. */
  const arrange = (siblings: number[]): number => {
    siblings.sort((a, b) => radius[b] - radius[a] || a - b)
    const r = Float64Array.from(siblings, (index) => radius[index])
    const spots = packSiblings(r.map((value) => value + nodeGap / 2))
    const around = smallestCircle(spots.x, spots.y, r)
    siblings.forEach((index, at) => {
      x[index] = spots.x[at] - around.x
      y[index] = spots.y[at] - around.y
    })
    return around.r
  }
  for (let at = order.length - 1; at >= 0; at--) {
    const index = order[at]
    radius[index] = children[index].length
      ? structuralGap(arrange(children[index]) + padding, 'Circle radius')
      : structuralGap(leafRadius(index), 'Circle radius')
  }
  arrange(roots)

  const depth = new Uint32Array(ids.length)
  const placed: number[] = [...roots]
  for (const index of roots) {
    x[index] += origin.x
    y[index] += origin.y
  }
  for (let at = 0; at < placed.length; at++) {
    const parent = placed[at]
    for (const child of children[parent]) {
      x[child] += x[parent]
      y[child] += y[parent]
      depth[child] = depth[parent] + 1
      placed.push(child)
    }
  }
  return Object.freeze(
    placed.map((index) =>
      Object.freeze({
        id: ids[index],
        ...structuralPoint(x[index], y[index]),
        radius: radius[index],
        depth: depth[index]
      })
    )
  )
}

/**
 * Front-chain packing after Wang, Wang, Dai and Wang, "Visualization of large
 * hierarchical data by circle packing" (CHI 2006). The front chain is the ring
 * of circles on the outside. Each new circle touches the pair of neighbors on
 * the chain that is nearest to the middle. If it would cover another circle of
 * the chain, the part of the chain between them moves inside and drops out.
 */
function packSiblings(r: Float64Array): { x: Float64Array; y: Float64Array } {
  const x = new Float64Array(r.length)
  const y = new Float64Array(r.length)
  if (r.length < 2) return { x, y }
  x[0] = -r[1]
  x[1] = r[0]
  if (r.length === 2) return { x, y }

  const next = new Int32Array(r.length)
  const previous = new Int32Array(r.length)
  // Distance from the middle to the point between a circle and its next one.
  const score = new Float64Array(r.length)
  const link = (a: number, b: number) => {
    next[a] = b
    previous[b] = a
    const share = r[a] + r[b] > 0 ? r[a] / (r[a] + r[b]) : 0
    score[a] = Math.hypot(
      x[a] + (x[b] - x[a]) * share,
      y[a] + (y[b] - y[a]) * share
    )
  }
  const covers = (a: number, b: number) => {
    const reach = (r[a] + r[b]) * (1 - 1e-9)
    const dx = x[a] - x[b]
    const dy = y[a] - y[b]
    return dx * dx + dy * dy < reach * reach
  }
  /** Puts c where it touches a and b, on the right of the way from a to b. */
  const touch = (c: number, a: number, b: number) => {
    // Measure from the smaller circle, which keeps small circles exact.
    const [from, to, side] = r[a] <= r[b] ? [a, b, 1] : [b, a, -1]
    const dx = x[to] - x[from]
    const dy = y[to] - y[from]
    const distance = Math.hypot(dx, dy)
    const near = r[from] + r[c]
    const far = r[to] + r[c]
    if (!(distance > 0)) {
      // Only circles without a size share a center.
      x[c] = x[from] + near
      y[c] = y[from]
      return
    }
    const along =
      ((distance - far) * (distance + far) + near * near) / (2 * distance)
    const aside = side * Math.sqrt(Math.max(0, (near - along) * (near + along)))
    x[c] = x[from] + (dx * along + dy * aside) / distance
    y[c] = y[from] + (dy * along - dx * aside) / distance
  }

  // The chain runs so that the outside lies on the right of each link.
  touch(2, 1, 0)
  link(0, 1)
  link(1, 2)
  link(2, 0)
  let start = 0
  for (let c = 3; c < r.length; c++) {
    let a = start
    for (let at = next[start]; at !== start; at = next[at])
      if (score[at] < score[a]) a = at
    let b = next[a]
    for (;;) {
      touch(c, a, b)
      // Look both ways from the pair, so that the shorter part drops out.
      let after = next[b]
      let before = previous[a]
      let hit = false
      let afterReach = r[b]
      let beforeReach = r[a]
      let left = after !== a
      while (left) {
        left = after !== before
        if (afterReach <= beforeReach) {
          if (covers(after, c)) {
            b = after
            hit = true
            break
          }
          afterReach += r[after]
          after = next[after]
        } else {
          if (covers(before, c)) {
            a = before
            hit = true
            break
          }
          beforeReach += r[before]
          before = previous[before]
        }
      }
      if (!hit) break
      link(a, b)
    }
    link(a, c)
    link(c, b)
    start = c
  }
  return { x, y }
}

interface Disk {
  readonly x: number
  readonly y: number
  readonly r: number
}

/**
 * Smallest circle around circles. It starts with one of them and takes in the
 * one that sticks out most until none does. At most three circles decide the
 * result, and each step makes it larger, so this ends after a few steps.
 */
export function smallestCircle(
  x: Float64Array,
  y: Float64Array,
  r: Float64Array
): Disk {
  if (r.length === 0) return { x: 0, y: 0, r: 0 }
  const disk = (index: number): Disk => ({
    x: x[index],
    y: y[index],
    r: r[index]
  })
  const farthest = (from: Disk): { index: number; reach: number } => {
    let index = 0
    let reach = -1
    for (let at = 0; at < r.length; at++) {
      const there = Math.hypot(x[at] - from.x, y[at] - from.y) + r[at]
      if (there > reach) {
        reach = there
        index = at
      }
    }
    return { index, reach }
  }
  let around = disk(0)
  let edge: readonly Disk[] = [around]
  let { index, reach } = farthest(around)
  for (;;) {
    if (reach <= around.r * (1 + 1e-12)) break
    const step = extend(edge, disk(index))
    const outside = farthest(step.around)
    // Rounding can stop the growth. The circle below still holds everything.
    if (!(step.around.r > around.r)) break
    around = step.around
    edge = step.edge
    index = outside.index
    reach = outside.reach
  }
  return { ...around, r: reach }
}

/** Smallest circle around up to three circles and one that sticks out. */
function extend(
  edge: readonly Disk[],
  added: Disk
): { around: Disk; edge: readonly Disk[] } {
  const all = [...edge, added]
  let best: { around: Disk; edge: readonly Disk[] } | undefined
  const consider = (center: Point, touching: readonly Disk[]) => {
    let reach = 0
    for (const disk of all)
      reach = Math.max(
        reach,
        Math.hypot(disk.x - center.x, disk.y - center.y) + disk.r
      )
    if (!best || reach < best.around.r)
      best = { around: { x: center.x, y: center.y, r: reach }, edge: touching }
  }
  consider(added, [added])
  edge.forEach((one, index) => {
    const distance = Math.hypot(one.x - added.x, one.y - added.y)
    if (distance > Math.abs(one.r - added.r)) {
      const share = (distance + one.r - added.r) / (2 * distance)
      consider(
        {
          x: added.x + (one.x - added.x) * share,
          y: added.y + (one.y - added.y) * share
        },
        [added, one]
      )
    }
    for (const two of edge.slice(index + 1))
      for (const center of centersAround(added, one, two))
        consider(center, [added, one, two])
  })
  return best!
}

/** Centers of the circles that touch three circles from outside of them. */
function centersAround(a: Disk, b: Disk, c: Disk): Point[] {
  // With a in the middle and s = R - a.r, subtracting |p|² = s² from the
  // equations of b and c leaves two linear ones: p = u + v * s.
  const [bx, by, br] = [b.x - a.x, b.y - a.y, b.r - a.r]
  const [cx, cy, cr] = [c.x - a.x, c.y - a.y, c.r - a.r]
  const area = 2 * (bx * cy - cx * by)
  if (area === 0) return []
  const bb = bx * bx + by * by - br * br
  const cc = cx * cx + cy * cy - cr * cr
  const ux = (bb * cy - cc * by) / area
  const uy = (cc * bx - bb * cx) / area
  const vx = (2 * (br * cy - cr * by)) / area
  const vy = (2 * (cr * bx - br * cx)) / area
  const square = vx * vx + vy * vy - 1
  const half = ux * vx + uy * vy
  const rest = ux * ux + uy * uy
  const root = Math.sqrt(Math.max(0, half * half - square * rest))
  // This form of the quadratic formula also covers square = 0.
  const sum = half < 0 ? half - root : half + root
  return [-sum / square, -rest / sum]
    .map((s) => ({ x: a.x + ux + vx * s, y: a.y + uy + vy * s }))
    .filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))
}
