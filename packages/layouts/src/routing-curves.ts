import type { Point } from '@graphspotlight/core'
import {
  anchors,
  isBundled,
  MinQueue,
  RoutingWorkLimit,
  searchRoute,
  UsedLines,
  type BoxIndex,
  type RoutingBox,
  type RoutingBudget,
  type RoutingEnds
} from './routing-grid.js'
import type { SeparableRoute } from './routing-lanes.js'
import { attemptRoute, type RouteJob } from './routing-search.js'
import { isClearPath, isClearSlant, partInBox } from './routing-slants.js'

/** What a way accepts to save a turn, in mean box sides. */
const TURN_COST = 0.25
/** How far a curve follows its direction at a corner, by share of the way. */
const SOFTNESS = [0.4, 0.2, 0.1]
/** Largest distance between a curve and the lines that draw it. */
const TOLERANCE = 0.2
/** Places for a line at a corner, in lane widths. The last ones are for gaps. */
const BESIDE = [0, 1, 2, 3, 4, 0.5, 0.25]
/** Length of a shared line before its node, in mean box sides. */
const STEM = 0.6
/** Reach of a loop, in mean box sides. */
const LOOP = 0.7

/** Directions out of a node, in the order of its anchors. */
const OUTWARD: readonly Point[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 }
]

/** Where the search for a way starts or ends. */
interface End {
  readonly point: Point
  /** The direction away from the node. Without one, the way chooses it. */
  readonly outward?: Point
  /** The node, when the way starts inside it. */
  readonly inside?: string
}

/** A point where a way turns, and the direction away from the box there. */
interface Corner extends Point {
  readonly aside: Point
}

/** A shared line in front of one side of a node. */
interface Stem {
  readonly side: number
  readonly others: readonly RoutingBox[]
  end: End | undefined
}

/**
 * Finds a short way in any direction for each of these edges, and rounds it off
 * where it turns. A way without obstacles is a straight line.
 */
export async function routeCurves(
  open: readonly RouteJob[],
  placed: readonly SeparableRoute[],
  index: BoxIndex,
  laneSpacing: number,
  budget: RoutingBudget
): Promise<void> {
  const used = new UsedLines(index)
  const use = (ends: RoutingEnds, points: readonly Point[]) => {
    for (let at = 1; at < points.length; at++)
      used.add({ ends, a: points[at - 1], b: points[at], fixed: true })
  }
  for (const { ends, points } of placed) use(ends, points)
  const stems = collectStems(open, placed, index)
  for (const job of [...open].sort((a, b) => a.length - b.length)) {
    const { edge, source, target } = job
    job.status = 'no-path'
    await budget.checkpoint()
    await attemptRoute(job, budget, async () => {
      const points =
        source === target
          ? await routeLoop(job, index, laneSpacing, budget)
          : await routeCurve(job, stems, used, index, laneSpacing, budget)
      if (!points || !isClearPath(points, source, target, index, budget)) return
      job.status = 'routed'
      job.route = Object.freeze({
        id: edge.id,
        key: edge.key,
        kind: 'polyline',
        points: Object.freeze(points.map(({ x, y }) => Object.freeze({ x, y })))
      })
      use(edge, points)
    })
  }
}

async function routeCurve(
  job: RouteJob,
  stems: ReadonlyMap<string, Stem>,
  used: UsedLines,
  index: BoxIndex,
  laneSpacing: number,
  budget: RoutingBudget
): Promise<readonly Point[] | null> {
  const { edge, source, target } = job
  const endAt = (end: 'source' | 'target'): End | null => {
    const node = job[end]
    const side = edge[`${end}Side`]
    const stem = stems.get(`${end} ${edge.key}`)
    if (stem) {
      stem.end ??= growStem(node, stem, index, laneSpacing, budget)
      if (stem.end) return stem.end
    }
    if (side === undefined) return { point: node.center, inside: node.key }
    const point = anchors(node)[side]
    return isSame(point, node.center) ||
      !isClearSlant(node.center, point, [node.key], index, budget)
      ? null
      : { point, outward: OUTWARD[side] }
  }
  const start = endAt('source')
  const end = endAt('target')
  if (!start || !end) return null
  let turns = await findWay(start, end, index, budget)
  if (!turns) return null
  if (turns.length === 0 && start.inside && end.inside) {
    const beside = besideSiblings(job, used, index, laneSpacing, budget)
    if (!beside) return [source.center, target.center]
    turns = [beside]
  } else if (laneSpacing > 0)
    turns = keepApart(turns, start, end, edge, used, index, laneSpacing, budget)
  return drawCurve(
    source.center,
    [...leave(start, source, turns[0] ?? end.point), ...turns].concat(
      leave(end, target, turns[turns.length - 1] ?? start.point)
    ),
    target.center,
    start.outward,
    end.outward,
    index,
    budget
  )
}

/** The point where a way leaves its node, unless it turns right there. */
function leave(
  { point, inside }: End,
  node: RoutingBox,
  next: Point
): Corner[] {
  const none = { x: 0, y: 0 }
  if (!inside) return [{ ...point, aside: none }]
  const share = partInBox(point, next, node)?.[1] ?? 0
  if (share <= 0 || share >= 1) return []
  return [
    {
      x: point.x + (next.x - point.x) * share,
      y: point.y + (next.y - point.y) * share,
      aside: none
    }
  ]
}

/** Shortest way around the corners of the boxes, or null without one. */
async function findWay(
  start: End,
  end: End,
  index: BoxIndex,
  budget: RoutingBudget
): Promise<Corner[] | null> {
  const from = start.point,
    to = end.point
  const isClear = (a: Point, b: Point) =>
    isClearSlant(
      a,
      b,
      [
        ...(a === from && start.inside ? [start.inside] : []),
        ...(b === to && end.inside ? [end.inside] : [])
      ],
      index,
      budget
    )
  if (isClear(from, to)) return []
  let margin = index.unit
  for (;;) {
    const boxes = index.near(
      Math.min(from.x, to.x) - margin,
      Math.min(from.y, to.y) - margin,
      Math.max(from.x, to.x) + margin,
      Math.max(from.y, to.y) + margin
    )
    const way = await searchCorners(from, to, boxes, isClear, index, budget)
    if (way || boxes.length === index.boxes.length) return way
    margin *= 3
  }
}

async function searchCorners(
  from: Point,
  to: Point,
  boxes: readonly RoutingBox[],
  isClear: (a: Point, b: Point) => boolean,
  index: BoxIndex,
  budget: RoutingBudget
): Promise<Corner[] | null> {
  const corners = boxes.flatMap(({ left, right, top, bottom }): Corner[] => [
    { x: left, y: top, aside: { x: -1, y: -1 } },
    { x: right, y: top, aside: { x: 1, y: -1 } },
    { x: right, y: bottom, aside: { x: 1, y: 1 } },
    { x: left, y: bottom, aside: { x: -1, y: 1 } }
  ])
  // The last two places are the start and the end.
  const first = corners.length
  const goal = first + 1
  const points: readonly Point[] = [...corners, from, to]
  const turn = index.unit * TURN_COST
  const costs = new Float64Array(points.length).fill(Infinity)
  const before = new Int32Array(points.length).fill(-1)
  const queue = new MinQueue()
  /** Lines to look at. Each one is checked only when it is the best. */
  const steps: { readonly from: number; readonly to: number }[] = []
  const expand = (at: number) => {
    for (let next = 0; next < points.length; next++) {
      if (
        next === first ||
        costs[next] < Infinity ||
        !wraps(corners[at], points[at], points[next]) ||
        !wraps(corners[next], points[at], points[next])
      )
        continue
      const cost =
        costs[at] +
        distance(points[at], points[next]) +
        (at === first ? 0 : turn)
      queue.push({
        index: steps.push({ from: at, to: next }) - 1,
        cost,
        priority: cost + distance(points[next], to)
      })
    }
  }
  costs[first] = 0
  expand(first)
  while (queue.size > 0) {
    const { index: step, cost } = queue.pop()!
    const { from: at, to: next } = steps[step]
    if (costs[next] < Infinity) continue
    if (budget.visited >= budget.maxVisited) throw new RoutingWorkLimit()
    if (++budget.visited % 128 === 0) await budget.checkpoint()
    if (!isClear(points[at], points[next])) continue
    costs[next] = cost
    before[next] = at
    if (next !== goal) {
      expand(next)
      continue
    }
    const way: Corner[] = []
    for (let place = at; place !== first; place = before[place])
      way.push(corners[place])
    return way.reverse()
  }
  return null
}

/** Whether a line only touches the box at its corner. Others are detours. */
function wraps(corner: Corner | undefined, a: Point, b: Point): boolean {
  return (
    !corner || (b.x - a.x) * corner.aside.x * (b.y - a.y) * corner.aside.y <= 0
  )
}

/** A place beside the straight line for each of several parallel edges. */
function besideSiblings(
  { edge, siblings, source, target }: RouteJob,
  used: UsedLines,
  index: BoxIndex,
  laneSpacing: number,
  budget: RoutingBudget
): Corner | undefined {
  const outer = (siblings.length + 1) / 2
  const lane = siblings.indexOf(edge.key) + 1 - outer
  const [a, b] = [source.center, target.center]
  const length = distance(a, b)
  if (lane === 0 || laneSpacing === 0 || length === 0) return undefined
  // Seen from the same node for both directions.
  const aside = (2 * laneSpacing * (source.key < target.key ? 1 : -1)) / length
  for (const place of [lane, lane / 2, lane / 4, outer, -outer]) {
    const middle = {
      x: (a.x + b.x) / 2 - (b.y - a.y) * aside * place,
      y: (a.y + b.y) / 2 + (b.x - a.x) * aside * place,
      aside: { x: 0, y: 0 }
    }
    if (
      !isTaken(middle, unit(a, b), edge, used, laneSpacing / 5) &&
      isClearPath([a, middle, b], source, target, index, budget)
    )
      return middle
  }
  return undefined
}

/** Moves a turn away from its box where another edge turns there already. */
function keepApart(
  turns: readonly Corner[],
  start: End,
  end: End,
  ends: RoutingEnds,
  used: UsedLines,
  index: BoxIndex,
  spacing: number,
  budget: RoutingBudget
): Corner[] {
  const result = [...turns]
  for (const [at, corner] of turns.entries()) {
    const before = result[at - 1] ?? start.point
    const after = turns[at + 1] ?? end.point
    const along = unit(before, after)
    for (const beside of BESIDE) {
      const place: Corner = {
        x: corner.x + corner.aside.x * beside * spacing * Math.SQRT1_2,
        y: corner.y + corner.aside.y * beside * spacing * Math.SQRT1_2,
        aside: corner.aside
      }
      if (
        beside > 0 &&
        !(
          isClearSlant(
            before,
            place,
            at === 0 && start.inside ? [start.inside] : [],
            index,
            budget
          ) &&
          isClearSlant(
            place,
            after,
            at === turns.length - 1 && end.inside ? [end.inside] : [],
            index,
            budget
          )
        )
      )
        continue
      const reach = spacing * (Number.isInteger(beside) ? 0.6 : 0.2)
      if (!isTaken(place, along, ends, used, reach)) {
        result[at] = place
        break
      }
    }
  }
  return result
}

/** Whether another line runs past this point in about the same direction. */
function isTaken(
  { x, y }: Point,
  along: Point,
  ends: RoutingEnds,
  used: UsedLines,
  reach: number
): boolean {
  return used
    .near(x - reach, y - reach, x + reach, y + reach)
    .some(({ a, b, ends: other }) => {
      if (isBundled(ends, other)) return false
      const line = unit(a, b)
      const share = Math.max(
        0,
        Math.min(distance(a, b), (x - a.x) * line.x + (y - a.y) * line.y)
      )
      return (
        Math.hypot(a.x + line.x * share - x, a.y + line.y * share - y) <
          reach && Math.abs(line.x * along.y - line.y * along.x) < 0.7
      )
    })
}

/**
 * Draws a way with soft turns. At each turn, the curve has the direction between
 * the lines before and after it, so it stays outside of the box there. Where it
 * would touch another box, it gets closer to the straight lines.
 */
function drawCurve(
  source: Point,
  turns: readonly Point[],
  target: Point,
  outOfSource: Point | undefined,
  outOfTarget: Point | undefined,
  index: BoxIndex,
  budget: RoutingBudget
): readonly Point[] {
  const all = [source, ...turns, target]
  const last = turns.length - 1
  const directions = turns.map((turn, at): Point => {
    if (at === 0 && outOfSource) return outOfSource
    if (at === last && outOfTarget)
      return { x: -outOfTarget.x, y: -outOfTarget.y }
    const before = unit(all[at], turn)
    const after = unit(turn, all[at + 2])
    const sum = { x: before.x + after.x, y: before.y + after.y }
    // Straight back: any direction beside the line will do.
    return Math.hypot(sum.x, sum.y) < 1e-6
      ? { x: -before.y, y: before.x }
      : unit({ x: 0, y: 0 }, sum)
  })
  const points: Point[] = [source, ...turns.slice(0, 1)]
  for (let at = 1; at <= last; at++)
    points.push(
      ...bend(
        turns[at - 1],
        directions[at - 1],
        turns[at],
        directions[at],
        index,
        budget
      )
    )
  points.push(target)
  return withoutStraight(points)
}

/** The points after `a` of a curve to `b` that touches no box. */
function bend(
  a: Point,
  fromA: Point,
  b: Point,
  toB: Point,
  index: BoxIndex,
  budget: RoutingBudget
): readonly Point[] {
  const length = distance(a, b)
  for (const softness of SOFTNESS) {
    const by = length * softness
    const curve = sampleCurve(
      a,
      { x: a.x + fromA.x * by, y: a.y + fromA.y * by },
      { x: b.x - toB.x * by, y: b.y - toB.y * by },
      b
    )
    if (
      curve.every((point, at) =>
        isClearSlant(at === 0 ? a : curve[at - 1], point, [], index, budget)
      )
    )
      return curve
  }
  return [b]
}

/** The points of a cubic Bézier curve after its start. */
function sampleCurve(a: Point, c: Point, d: Point, b: Point): Point[] {
  const off = Math.max(
    Math.hypot(a.x - 2 * c.x + d.x, a.y - 2 * c.y + d.y),
    Math.hypot(c.x - 2 * d.x + b.x, c.y - 2 * d.y + b.y)
  )
  const count = Math.max(1, Math.ceil(Math.sqrt((0.75 * off) / TOLERANCE)))
  return Array.from({ length: count }, (_, at) => {
    if (at === count - 1) return b
    const t = (at + 1) / count
    const s = 1 - t
    const [p, q, r, u] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
    return {
      x: p * a.x + q * c.x + r * d.x + u * b.x,
      y: p * a.y + q * c.y + r * d.y + u * b.y
    }
  })
}

function withoutStraight(points: readonly Point[]): readonly Point[] {
  return points.filter((point, at) => {
    if (at === 0 || at === points.length - 1) return true
    const before = unit(points[at - 1], point)
    const after = unit(point, points[at + 1])
    return (
      Math.abs(before.x * after.y - before.y * after.x) > 1e-9 ||
      before.x * after.x + before.y * after.y < 0
    )
  })
}

/** A round loop on a free side of its node. */
async function routeLoop(
  { edge, source, siblings }: RouteJob,
  index: BoxIndex,
  laneSpacing: number,
  budget: RoutingBudget
): Promise<readonly Point[] | null> {
  const { sourceSide, targetSide } = edge
  const lane = siblings.indexOf(edge.key)
  if (
    sourceSide !== undefined &&
    targetSide !== undefined &&
    sourceSide !== targetSide
  ) {
    const way = await searchRoute({
      source,
      target: source,
      ends: edge,
      boxes: index,
      used: new UsedLines(index),
      separate: false,
      budget,
      lane,
      sourceSide,
      targetSide
    })
    return (
      way &&
      drawCurve(
        source.center,
        way.slice(1, -1),
        source.center,
        undefined,
        undefined,
        index,
        budget
      )
    )
  }
  const given = sourceSide ?? targetSide
  const level = given === undefined ? Math.floor(lane / 4) : lane
  const sides =
    given === undefined
      ? [0, 1, 2, 3].map((side) => (side + lane) % 4)
      : [given]
  for (const share of [1, 0.6, 0.3])
    for (const side of sides) {
      const { x, y } = anchors(source)[side]
      const out = OUTWARD[side]
      const across = { x: Math.abs(out.y), y: Math.abs(out.x) }
      const width =
        0.4 * (out.y === 0 ? source.half.y : source.half.x) + level * 2
      const reach = (index.unit * LOOP + level * laneSpacing) * share
      const place = (aside: number, away: number): Point => ({
        x: x + across.x * aside + out.x * away,
        y: y + across.y * aside + out.y * away
      })
      const start = place(-width, 0)
      const points = [
        source.center,
        start,
        ...sampleCurve(
          start,
          place(-width * 1.6, reach * (4 / 3)),
          place(width * 1.6, reach * (4 / 3)),
          place(width, 0)
        ),
        source.center
      ]
      if (isClearPath(points, source, source, index, budget)) return points
    }
  return null
}

/** The sides of a node beyond which another one lies, or the closest to that. */
function sidesToward(node: RoutingBox, other: RoutingBox): readonly number[] {
  const x = other.center.x - node.center.x
  const y = other.center.y - node.center.y
  const beside = Math.abs(x) - (node.half.x + other.half.x)
  const above = Math.abs(y) - (node.half.y + other.half.y)
  const sides = [
    { side: x > 0 ? 1 : 3, room: beside },
    { side: y > 0 ? 2 : 0, room: above }
  ].sort((a, b) => b.room - a.room)
  return sides
    .filter(({ room }, at) => at === 0 || room > 0)
    .map(({ side }) => side)
}

/** An edge at the node where it shares a line. */
interface Member {
  readonly key: string
  readonly node: RoutingBox
  readonly other: RoutingBox
  readonly sides: readonly number[]
  /** Next to the node on a route that stays. */
  readonly point: Point | undefined
}

/**
 * The shared lines by edge and end. All edges that can come to the same side of
 * their node do so.
 */
function collectStems(
  open: readonly RouteJob[],
  placed: readonly SeparableRoute[],
  index: BoxIndex
): ReadonlyMap<string, Stem> {
  const nodes = new Map(index.boxes.map((box) => [box.key, box]))
  const groups = new Map<string, Member[]>()
  const add = (
    ends: RoutingEnds,
    key: string,
    points: readonly Point[] = [],
    given: Partial<Pick<RouteJob['edge'], 'sourceSide' | 'targetSide'>> = {}
  ) => {
    for (const end of ['source', 'target'] as const) {
      const group = ends[`${end}Group`]
      if (group === undefined) continue
      const node = nodes.get(ends[`${end}Key`])!
      const other = nodes.get(
        end === 'source' ? ends.targetKey : ends.sourceKey
      )!
      const side = given[`${end}Side`]
      const members = groups.get(group) ?? []
      groups.set(group, members)
      members.push({
        key: `${end} ${key}`,
        node,
        other,
        sides: side === undefined ? sidesToward(node, other) : [side],
        point:
          points.length > 2
            ? points[end === 'source' ? 1 : points.length - 2]
            : undefined
      })
    }
  }
  for (const { edge } of open) add(edge, edge.key, undefined, edge)
  placed.forEach(({ ends, points }, at) => add(ends, `placed ${at}`, points))
  const stems = new Map<string, Stem>()
  for (const members of groups.values())
    for (let left = members; left.length > 1;) {
      const counts = [0, 0, 0, 0]
      for (const { sides } of left) for (const side of sides) counts[side]++
      const side = counts.indexOf(Math.max(...counts))
      const here = left.filter(({ sides }) => sides.includes(side))
      left = left.filter(({ sides }) => !sides.includes(side))
      if (here.length < 2) continue
      const stem: Stem = {
        side,
        others: here.map(({ other }) => other),
        end: here
          .map(({ node, point }) => endOfStem(node, side, point))
          .find((end) => end !== undefined)
      }
      for (const { key } of here) stems.set(key, stem)
    }
  return stems
}

/** The end of the shared line that a route already uses at this side. */
function endOfStem(
  node: RoutingBox,
  side: number,
  point: Point | undefined
): End | undefined {
  if (!point) return undefined
  const anchor = anchors(node)[side]
  const outward = OUTWARD[side]
  const [x, y] = [point.x - anchor.x, point.y - anchor.y]
  return Math.abs(x * outward.y - y * outward.x) < 1e-6 &&
    x * outward.x + y * outward.y > 1
    ? { point, outward }
    : undefined
}

function growStem(
  node: RoutingBox,
  { side, others }: Stem,
  index: BoxIndex,
  laneSpacing: number,
  budget: RoutingBudget
): End | undefined {
  const anchor = anchors(node)[side]
  const outward = OUTWARD[side]
  const room = Math.min(
    ...others.map((other) =>
      side % 2 === 1
        ? Math.abs(other.center.x - anchor.x) - other.half.x
        : Math.abs(other.center.y - anchor.y) - other.half.y
    )
  )
  let length = Math.max(laneSpacing, Math.min(index.unit * STEM, room * 0.4))
  for (; length > 2; length /= 2) {
    const point = {
      x: anchor.x + outward.x * length,
      y: anchor.y + outward.y * length
    }
    if (isClearSlant(node.center, point, [node.key], index, budget))
      return { point, outward }
  }
  return undefined
}

function isSame(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function unit(a: Point, b: Point): Point {
  const length = distance(a, b) || 1
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
}
