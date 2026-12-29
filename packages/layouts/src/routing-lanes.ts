import type { Point } from '@graphspotlight/core'
import {
  isBundled,
  isClearLine,
  mayShareLine,
  RoutingWorkLimit,
  simplifyRoute,
  spendCheck,
  type BoxIndex,
  type RoutingBox,
  type RoutingBudget,
  type RoutingEnds
} from './routing-grid.js'

export interface SeparableRoute {
  readonly ends: RoutingEnds
  readonly points: readonly Point[]
  /** The nodes on whose sides this edge can move away from the middle. */
  readonly sourceRoom?: RoutingBox | undefined
  readonly targetRoom?: RoutingBox | undefined
}

/** Share of a side that edges use. The rest keeps them off round corners. */
const SIDE_SHARE = 0.75

/** A route line can move sideways by at most this many lane widths. */
const REACH = 12
const SQUEEZE_ROUNDS = 6
/** How far a shared line moves away from its nodes, in lane widths. */
const AWAY = 2

/** Routes or lanes to finish between two looks at the clock. */
const BATCH = 32

type Axis = 'x' | 'y'

/** One line, or the common first lines of several edges at one node. */
interface Lane {
  readonly members: { readonly route: number; readonly at: number }[]
  readonly ends: RoutingEnds[]
  /** Place across the line, and how far it may go to both sides. */
  place: number
  low: number
  high: number
  /** The stretch along the line. */
  from: number
  to: number
  /** Side to which the route turns at each end: -1, 1 or 0. */
  turnFrom: number
  turnTo: number
  spacing: number
}

/**
 * Moves lines of unrelated edges apart where they lie on top of each other or
 * closer than `spacing`. Lines at a node center stay. A narrow passage gets a
 * smaller distance. No line moves into or across a box. `placed` routes only
 * take up room.
 */
export async function separateRoutes(
  routes: readonly SeparableRoute[],
  placed: readonly SeparableRoute[],
  boxes: BoxIndex,
  spacing: number,
  separate: boolean,
  budget: RoutingBudget
): Promise<readonly (readonly Point[])[]> {
  const all = [...routes, ...placed]
  const moved = all.map(({ points }, at) =>
    at < routes.length ? points.map((point) => ({ ...point })) : points
  )
  if (spacing > 0 && routes.length > 0)
    try {
      for (const [pass, across] of (['x', 'y', 'x', 'y'] as const).entries()) {
        const lanes = await collectLanes(
          all,
          moved,
          routes.length,
          across,
          boxes,
          spacing * REACH,
          separate,
          pass < 2,
          budget
        )
        for (const { lane, place } of await placeLanes(
          lanes,
          spacing,
          separate,
          budget
        ))
          for (const { route, at } of lane.members)
            if (route < routes.length && lane.low < lane.high) {
              const points = moved[route] as { x: number; y: number }[]
              points[at][across] = place
              points[at + 1][across] = place
            }
      }
    } catch (error) {
      // Each finished pass is a complete result, so keep what is there.
      if (!(error instanceof RoutingWorkLimit)) throw error
    }
  return routes.map(({ sourceRoom, targetRoom }, at) =>
    // Each route still starts and ends in the middle of its nodes.
    simplifyRoute([
      ...(sourceRoom ? [sourceRoom.center] : []),
      ...moved[at],
      ...(targetRoom ? [targetRoom.center] : [])
    ])
  )
}

/** The part of a side where edges may start and end. */
function sideOf(
  { center, half }: RoutingBox,
  across: Axis
): readonly [low: number, high: number] {
  const room = half[across] * SIDE_SHARE
  return [center[across] - room, center[across] + room]
}

/**
 * Leaves out a step beside a node when the edge can start or end at another
 * place of the same side instead.
 */
export function straightenEnds(
  { points, sourceRoom, targetRoom }: SeparableRoute,
  boxes: BoxIndex,
  budget: RoutingBudget
): readonly Point[] {
  const nodes = [sourceRoom, targetRoom].flatMap((node) => node ?? [])
  let path = points
  if (sourceRoom && targetRoom && path.length === 4) {
    const across: Axis = path[0].x === path[1].x ? 'x' : 'y'
    const [a, b] = [sideOf(sourceRoom, across), sideOf(targetRoom, across)]
    const [low, high] = [Math.max(a[0], b[0]), Math.min(a[1], b[1])]
    const place = (low + high) / 2
    const line = [path[0], path[3]].map((end) => ({ ...end, [across]: place }))
    if (
      path[2][across] === path[3][across] &&
      low <= high &&
      isClearLine(line[0], line[1], boxes, budget, nodes)
    )
      return line
  }
  for (const node of [sourceRoom, targetRoom]) {
    if (node && path.length > 3) {
      const [end, turn, next, after] = path
      const across: Axis = end.x === turn.x ? 'x' : 'y'
      const along: Axis = across === 'x' ? 'y' : 'x'
      const [low, high] = sideOf(node, across)
      const start = { ...end, [across]: next[across] }
      if (
        next[across] === after[across] &&
        next[across] >= low &&
        next[across] <= high &&
        (turn[along] - end[along]) * (after[along] - next[along]) > 0 &&
        isClearLine(
          start,
          after,
          boxes,
          budget,
          path.length === 4 ? nodes : [node]
        )
      )
        path = [start, ...path.slice(3)]
    }
    path = [...path].reverse()
  }
  return path
}

async function collectLanes(
  routes: readonly SeparableRoute[],
  moved: readonly (readonly Point[])[],
  movable: number,
  across: Axis,
  boxes: BoxIndex,
  reach: number,
  separate: boolean,
  /** Give shared lines a good place first. */
  settle: boolean,
  budget: RoutingBudget
): Promise<Lane[]> {
  const along: Axis = across === 'x' ? 'y' : 'x'
  const lanes: Lane[] = []
  const shared: { lane: Lane; keys: string[] }[] = []
  const popularity = new Map<string, number>()
  /** The lines of routes that belong together, by the key of their line. */
  const bundled = new Map<string, Lane[]>()
  /** Where the lines are that can move. Others matter only close to them. */
  let near: ((place: number, from: number, to: number) => boolean) | undefined
  for (const [route, { ends, sourceRoom, targetRoom }] of routes.entries()) {
    if (route % BATCH === 0) await budget.checkpoint()
    const points = moved[route]
    const last = points.length - 2
    for (let at = 0; at <= last; at++) {
      const a = points[at],
        b = points[at + 1]
      if (a[across] !== b[across] || a[along] === b[along]) continue
      const place = a[across]
      if (route >= movable) {
        near ??= findNear(lanes, reach * 2 + reach / REACH)
        if (!near(place, a[along], b[along])) continue
      }
      const turn = (point: Point | undefined) =>
        point === undefined ? 0 : Math.sign(point[across] - place)
      const before = points[at - 1],
        after = points[at + 2]
      const forward = a[along] < b[along]
      const lane: Lane = {
        members: [{ route, at }],
        ends: [ends],
        place,
        low: place,
        high: place,
        from: Math.min(a[along], b[along]),
        to: Math.max(a[along], b[along]),
        turnFrom: turn(forward ? before : after),
        turnTo: turn(forward ? after : before),
        spacing: 0
      }
      lanes.push(lane)
      for (const group of [ends.sourceGroup, ends.targetGroup]) {
        if (group === undefined) continue
        const list = bundled.get(group)
        if (list) list.push(lane)
        else bundled.set(group, [lane])
      }
      if (
        route >= movable ||
        (at === 0 && !sourceRoom) ||
        (at === last && !targetRoom)
      )
        continue
      lane.low = place - reach
      lane.high = place + reach
      for (const node of [at === 0 && sourceRoom, at === last && targetRoom]) {
        if (!node) continue
        const [low, high] = sideOf(node, across)
        lane.low = Math.max(lane.low, low)
        lane.high = Math.min(lane.high, high)
      }
      // Keep the lines before and after this one in their direction.
      for (const [point, fixed] of [
        [before, at === 1 && !sourceRoom],
        [after, at === last - 1 && !targetRoom]
      ] as const) {
        if (!point) continue
        const other = point[across]
        const limit = fixed ? other : (other + place) / 2
        if (other < place) lane.low = Math.max(lane.low, limit)
        else lane.high = Math.min(lane.high, limit)
      }
      const boxesNear =
        across === 'x'
          ? boxes.near(lane.low, lane.from, lane.high, lane.to)
          : boxes.near(lane.from, lane.low, lane.to, lane.high)
      const [start, end, first, second] =
        across === 'x'
          ? (['left', 'right', 'top', 'bottom'] as const)
          : (['top', 'bottom', 'left', 'right'] as const)
      for (const box of boxesNear) {
        spendCheck(budget)
        if (box[first] >= lane.to || box[second] <= lane.from) continue
        if (box[end] <= place) lane.low = Math.max(lane.low, box[end])
        else if (box[start] >= place)
          lane.high = Math.min(lane.high, box[start])
      }
      if (separate) continue
      const pathKey = (key: string, path: readonly Point[]) =>
        JSON.stringify([
          key,
          path,
          b[along] > a[along] === (path[0] === points[0])
        ])
      const keys = [
        pathKey(ends.sourceKey, points.slice(0, at + 1)),
        pathKey(ends.targetKey, points.slice(at + 1).reverse())
      ]
      for (const key of keys)
        popularity.set(key, (popularity.get(key) ?? 0) + 1)
      shared.push({ lane, keys })
    }
  }
  // Edges that leave or enter a node along the same path move together.
  const groups = new Map<string, Lane>()
  const merged = new Map<Lane, Lane>()
  const merge = (group: Lane, lane: Lane) => {
    merged.set(lane, group)
    group.members.push(...lane.members)
    group.ends.push(...lane.ends)
    group.low = Math.max(group.low, lane.low)
    group.high = Math.min(group.high, lane.high)
    if (lane.from < group.from) {
      group.from = lane.from
      group.turnFrom = lane.turnFrom
    }
    if (lane.to > group.to) {
      group.to = lane.to
      group.turnTo = lane.turnTo
    }
  }
  for (const { lane, keys } of shared) {
    const key =
      popularity.get(keys[0])! >= popularity.get(keys[1])! ? keys[0] : keys[1]
    const group = groups.get(key)
    if (!group) groups.set(key, lane)
    else if (group.ends.every((ends) => mayShareLine(ends, lane.ends[0])))
      merge(group, lane)
  }
  // Lines on top of each other stay so, where their edges share a line.
  const rootOf = (lane: Lane) => {
    while (merged.has(lane)) lane = merged.get(lane)!
    return lane
  }
  for (const list of bundled.values()) {
    list.sort((a, b) => a.place - b.place || a.from - b.from)
    let before: Lane | undefined
    let end = -Infinity
    for (const lane of list) {
      const { place, from, to } = lane
      if (before?.place === place && from <= end) {
        const [root, other] = [rootOf(before), rootOf(lane)]
        if (root !== other) merge(root, other)
        end = Math.max(end, to)
      } else {
        before = lane
        end = to
      }
    }
  }
  if (settle) {
    // Away from the nodes, so that each edge shows a part of its own.
    const room = (AWAY * reach) / REACH
    for (const lane of new Set([...bundled.values()].flat().map(rootOf))) {
      const { route } = lane.members[0]
      if (
        !(lane.low < lane.high) ||
        lane.members.every((member) => member.route === route)
      )
        continue
      const aside = (lane.low + lane.high) / 2 - lane.place
      lane.place += Math.max(-room, Math.min(room, aside))
    }
  }
  return lanes.filter((lane) => !merged.has(lane))
}

/** Tells whether a line comes close enough to one of these lanes. */
function findNear(
  lanes: readonly Lane[],
  reach: number
): (place: number, a: number, b: number) => boolean {
  const movable = [...lanes]
  let [first, last, start, end] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { place, from, to } of movable) {
    first = Math.min(first, place - reach)
    last = Math.max(last, place + reach)
    start = Math.min(start, from)
    end = Math.max(end, to)
  }
  return (place, a, b) => {
    const from = Math.min(a, b)
    const to = Math.max(a, b)
    return (
      place >= first &&
      place <= last &&
      from < end &&
      to > start &&
      movable.some(
        (lane) =>
          lane.from < to &&
          from < lane.to &&
          Math.abs(lane.place - place) <= reach
      )
    )
  }
}

/** Finds a new place for each lane with the least movement. */
async function placeLanes(
  lanes: Lane[],
  spacing: number,
  separate: boolean,
  budget: RoutingBudget
): Promise<{ readonly lane: Lane; readonly place: number }[]> {
  lanes.sort((a, b) => a.place - b.place)
  const order: Lane[] = []
  for (let start = 0; start < lanes.length;) {
    await budget.checkpoint()
    let end = start + 1
    while (end < lanes.length && lanes[end].place === lanes[start].place) end++
    order.push(...untangle(lanes.slice(start, end), separate, budget))
    start = end
  }
  const reach = spacing * (2 * REACH + 1)
  /** Lanes before each one that need a distance from it. */
  const neighbors: number[][] = []
  /** Two lanes that both have to stay need no look at each other. */
  const every: number[] = []
  const movable: number[] = []
  for (const [at, lane] of order.entries()) {
    if (at % BATCH === 0) await budget.checkpoint()
    const canMove = lane.low < lane.high
    const before = canMove ? every : movable
    const found: number[] = []
    for (let index = before.length - 1; index >= 0; index--) {
      const other = before[index]
      if (lane.place - order[other].place > reach) break
      spendCheck(budget)
      if (conflicts(order[other], lane, separate)) found.push(other)
    }
    neighbors.push(found)
    every.push(at)
    if (canMove) movable.push(at)
  }
  for (const lane of order) lane.spacing = spacing
  const gap = (a: number, b: number) =>
    Math.min(order[a].spacing, order[b].spacing)
  const count = order.length
  const low = new Float64Array(count)
  const high = new Float64Array(count)
  const lowFrom = new Int32Array(count)
  const highFrom = new Int32Array(count)
  for (let round = 0; ; round++) {
    await budget.checkpoint()
    for (let at = 0; at < count; at++) {
      low[at] = order[at].low
      lowFrom[at] = -1
      for (const other of neighbors[at]) {
        const limit = low[other] + gap(other, at)
        if (limit > low[at]) {
          low[at] = limit
          lowFrom[at] = other
        }
      }
    }
    for (let at = 0; at < count; at++) {
      high[at] = order[at].high
      highFrom[at] = -1
    }
    for (let at = count - 1; at >= 0; at--)
      for (const other of neighbors[at]) {
        const limit = high[at] - gap(other, at)
        if (limit < high[other]) {
          high[other] = limit
          highFrom[other] = at
        }
      }
    if (round === SQUEEZE_ROUNDS) break
    // Too many lanes for the room between two boxes: bring them closer.
    const squeezed = new Float64Array(count).fill(Infinity)
    let squeeze = false
    for (let at = 0; at < count; at++) {
      if (low[at] <= high[at] + 1e-6) continue
      const chain = [at]
      let first = at,
        last = at
      while (lowFrom[first] >= 0) chain.push((first = lowFrom[first]))
      while (highFrom[last] >= 0) chain.push((last = highFrom[last]))
      const room = Math.max(0, order[last].high - order[first].low)
      const share = room / Math.max(1, chain.length - 1)
      for (const lane of chain) squeezed[lane] = Math.min(squeezed[lane], share)
      squeeze = true
    }
    if (!squeeze) break
    order.forEach((lane, at) => {
      lane.spacing = Math.min(lane.spacing, squeezed[at])
    })
  }
  const places = new Float64Array(count)
  const result = order.map((lane, at) => {
    let place = lane.place
    for (const other of neighbors[at])
      place = Math.max(place, places[other] + gap(other, at))
    place = Math.max(lane.low, Math.min(lane.high, high[at], place))
    places[at] = place
    return { lane, place }
  })
  if (!separate) return result
  // The same from the other end. The middle of both keeps every distance and
  // spreads the edges evenly around the middle of a side.
  const others = Float64Array.from(order, ({ place }) => place)
  for (let at = count - 1; at >= 0; at--) {
    const lane = order[at]
    others[at] = Math.min(lane.high, Math.max(lane.low, low[at], others[at]))
    for (const other of neighbors[at])
      others[other] = Math.min(others[other], others[at] - gap(other, at))
  }
  return result.map(({ lane, place }, at) => ({
    lane,
    place: (place + others[at]) / 2
  }))
}

function conflicts(a: Lane, b: Lane, separate: boolean): boolean {
  return (
    (a.low < a.high || b.low < b.high) &&
    a.from < b.to &&
    b.from < a.to &&
    a.ends.some((first) =>
      b.ends.some((second) =>
        separate ? !isBundled(first, second) : !mayShareLine(first, second)
      )
    )
  )
}

/** Orders lanes at the same place so that few of their routes cross. */
function untangle(
  lanes: Lane[],
  separate: boolean,
  budget: RoutingBudget
): readonly Lane[] {
  if (lanes.length < 2) return lanes
  const scores = new Map<Lane, number>(lanes.map((lane) => [lane, 0]))
  for (let i = 1; i < lanes.length; i++)
    for (let j = 0; j < i; j++) {
      spendCheck(budget)
      const a = lanes[i],
        b = lanes[j]
      if (!conflicts(a, b, separate)) continue
      const score = crossings(a, b) - crossings(b, a)
      scores.set(a, scores.get(a)! + score)
      scores.set(b, scores.get(b)! - score)
    }
  return lanes.sort((a, b) => scores.get(a)! - scores.get(b)!)
}

/** Cost of placing the first lane before the second. */
function crossings(a: Lane, b: Lane): number {
  const end = (inner: number, turnA: number, turnB: number) =>
    (inner >= 0 && turnA > 0 ? 1 : 0) + (inner <= 0 && turnB < 0 ? 1 : 0)
  return (
    end(a.from - b.from, a.turnFrom, b.turnFrom) +
    end(b.to - a.to, a.turnTo, b.turnTo) +
    // Only one of the two orders is possible beside a box.
    (a.low === a.place && b.high === b.place ? 100 : 0)
  )
}
