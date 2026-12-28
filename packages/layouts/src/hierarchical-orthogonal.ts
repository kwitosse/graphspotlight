import type { Point } from '@graphspotlight/core'
import {
  collectFrames,
  collectRanks,
  foreignFrames,
  freeGaps,
  isClear,
  MAX_CLEARANCE,
  MAX_LANE_SPACING,
  passages,
  portsOf,
  rankAt,
  type Obstacle,
  type RankedBox,
  type RankedEdge,
  type RankedRouteOptions,
  type Spot
} from './hierarchical-routes.js'
import { isDue, type Work } from './slices.js'

/** What a route accepts to save one sideways step, in world units. */
const STEP_COST = 150
/** Prefers the gap next to the node with more edges, where they share a line. */
const LATE_COST = 1
/** An edge this close to a straight line leaves its node beside the middle. */
const MAX_PORT_SHIFT = 12
/** Smallest room for each line between two ranks. Ranks move apart for it. */
const MIN_TRACK_ROOM = 8
/** More lines than this in one gap keep the order in which they start. */
const MAX_SORTED_TRUNKS = 160

/** The part of a route between two neighboring ranks. */
interface Step {
  readonly gap: number
  readonly from: number
  readonly to: number
  /** The line across the gap, or undefined when the route goes straight on. */
  trunk?: Trunk
}

/** A line across the ranks. All edges of a fan-out or a fan-in share one. */
interface Trunk {
  readonly key: string
  low: number
  high: number
  /** Where lines join from the rank before and from the rank after. */
  readonly before: number[]
  readonly after: number[]
  track: number
}

export interface OrthogonalRoutes {
  /** Bend points with both node centers. Straight edges are left out. */
  readonly routes: ReadonlyMap<string, Point[]>
  /** How far a node moves along the ranks to make room for the lines. */
  readonly shift: (key: string) => number
}

/**
 * Right-angled routes between ranks. Every edge leaves its node in the reading
 * direction, crosses over in the middle between two ranks and passes other
 * ranks through free gaps between the nodes.
 */
export function* routeOrthogonalEdges(
  boxes: readonly RankedBox[],
  edges: readonly RankedEdge[],
  options: RankedRouteOptions
): Work<OrthogonalRoutes> {
  const { horizontal, rankSpacing, edgeSpacing } = options
  const clearance = Math.min(MAX_CLEARANCE, edgeSpacing / 2)
  const rankClearance = Math.min(clearance, rankSpacing / 4)
  const nodes = new Map<string, Obstacle & { readonly half: number }>()
  for (const { key, box, boxSize, center, bodySize } of boxes) {
    const [along, across, length, breadth] = horizontal
      ? [box.x, box.y, boxSize.width, boxSize.height]
      : [box.y, box.x, boxSize.height, boxSize.width]
    nodes.set(key, {
      key,
      center: horizontal
        ? { along: center.x, across: center.y }
        : { along: center.y, across: center.x },
      start: along - length / 2 - rankClearance,
      end: along + length / 2 + rankClearance,
      low: across - breadth / 2 - clearance,
      high: across + breadth / 2 + clearance,
      half: (horizontal ? bodySize.height : bodySize.width) / 2
    })
  }
  if (isDue()) yield
  const ranks = collectRanks([...nodes.values()])
  const gaps = ranks.map(({ boxes: row }) => freeGaps(row))
  const spacing = Math.min(MAX_LANE_SPACING, edgeSpacing)
  // Lines between two ranks keep out of the borders of the groups there.
  const frames = collectFrames(options.frames, ranks, horizontal)

  const siblings = new Map<string, string[]>()
  const pairOf = ({
    sourceKey,
    targetKey,
    sourcePort,
    targetPort
  }: RankedEdge) =>
    JSON.stringify([
      ...[sourceKey, targetKey].sort(),
      ...portsOf(sourcePort, targetPort)
    ])
  for (const edge of edges) {
    const pair = pairOf(edge)
    const keys = siblings.get(pair)
    if (keys) keys.push(edge.key)
    else siblings.set(pair, [edge.key])
  }

  const degree = new Map<string, number>()
  for (const { sourceKey, targetKey } of edges)
    for (const key of [sourceKey, targetKey])
      degree.set(key, (degree.get(key) ?? 0) + 1)

  const jobs = edges.flatMap((edge) => {
    if (edge.sourceKey === edge.targetKey) return []
    const source = atPort(nodes.get(edge.sourceKey), edge.sourcePort)
    const target = atPort(nodes.get(edge.targetKey), edge.targetPort)
    if (!source || !target) return []
    const first = rankAt(ranks, source.center.along)
    const last = rankAt(ranks, target.center.along)
    if (first < 0 || last < 0) return []
    const keys = siblings.get(pairOf(edge))!
    const lane =
      (keys.indexOf(edge.key) - (keys.length - 1) / 2) *
      Math.min(
        MAX_LANE_SPACING,
        (1.2 * Math.min(source.half, target.half)) / keys.length
      )
    const alone = keys.length < 2
    // A straight line inside a rank has right angles, too.
    if (
      alone &&
      first === last &&
      Math.abs(source.center.along - target.center.along) < 1e-6 &&
      isClear(ranks[first], source, target)
    )
      return []
    return [{ edge, source, target, first, last, lane, alone }]
  })
  // Short routes have the fewest ways to go, so they choose first.
  jobs.sort(
    (a, b) =>
      Number(b.edge.isMain ?? false) - Number(a.edge.isMain ?? false) ||
      Math.abs(a.last - a.first) - Math.abs(b.last - b.first)
  )

  /** Where routes pass each rank, in order. */
  const used = ranks.map((): number[] => [])
  const trunks = ranks.map(() => new Map<string, Trunk>())
  if (isDue()) yield
  const plan = (job: (typeof jobs)[number]) => {
    const { edge, source, target, first, last, lane, alone } = job
    const start = source.center.across + lane
    const end = target.center.across + lane
    const places = [start, ...passRanks(first, last, start, end, edge), end]
    const direction = first <= last ? 1 : -1
    if (alone && first !== last)
      straighten(places, (at) => first + direction * at, source, target)
    const steps = places.slice(1).map((to, index): Step => {
      const rank = first + direction * index
      return {
        // Gap n lies behind rank n. Between nodes of one rank, use the next one.
        gap: direction > 0 ? rank : rank - 1,
        from: places[index],
        to
      }
    })
    return { ...job, places, steps, forward: direction > 0 }
  }
  const planned: ReturnType<typeof plan>[] = []
  for (const job of jobs) {
    if (isDue()) yield
    planned.push(plan(job))
  }

  // The larger family of an edge decides whose line it joins.
  const families = new Map<string, number>()
  const familyKey = (
    key: string,
    port: number | undefined,
    gap: number,
    leaves: boolean
  ) => JSON.stringify([key, gap, leaves, ...portsOf(port, undefined)])
  for (const { edge, steps, alone } of planned) {
    if (!alone) continue
    for (const key of [
      familyKey(edge.sourceKey, edge.sourcePort, steps[0].gap, true),
      familyKey(
        edge.targetKey,
        edge.targetPort,
        steps[steps.length - 1].gap,
        false
      )
    ])
      families.set(key, (families.get(key) ?? 0) + 1)
  }
  for (const { edge, first, last, steps, forward, alone } of planned)
    steps.forEach((step, index) => {
      const { gap, from, to } = step
      if (from === to) return
      const names = alone
        ? [
            ...(index === 0
              ? [familyKey(edge.sourceKey, edge.sourcePort, gap, true)]
              : []),
            ...(index === steps.length - 1
              ? [familyKey(edge.targetKey, edge.targetPort, gap, false)]
              : [])
          ]
        : []
      const key = names.reduce(
        (a, b) =>
          (families.get(b) ?? 0) > Math.max(1, families.get(a) ?? 0) ? b : a,
        names[0] ?? JSON.stringify([edge.key, gap])
      )
      let trunk = trunks[gap].get(key)
      if (trunk === undefined) {
        trunk = {
          key,
          low: Infinity,
          high: -Infinity,
          before: [],
          after: [],
          track: 0
        }
        trunks[gap].set(key, trunk)
      }
      trunk.low = Math.min(trunk.low, from, to)
      trunk.high = Math.max(trunk.high, from, to)
      if (first === last) trunk.before.push(from, to)
      else {
        trunk.before.push(forward ? from : to)
        trunk.after.push(forward ? to : from)
      }
      step.trunk = trunk
    })

  // Ranks move apart where many lines share a gap.
  const shifts = [0]
  const trackPlace: ((track: number) => number)[] = []
  for (const [gap, rank] of ranks.entries()) {
    if (isDue()) yield
    const next = ranks[gap + 1]
    const room = next ? next.start - rank.end : rankSpacing - 2 * rankClearance
    const count = assignTracks([...trunks[gap].values()], spacing)
    const wanted = Math.max(room, (count + 1) * MIN_TRACK_ROOM)
    shifts.push(shifts[gap] + (next ? wanted - room : 0))
    const distance = Math.min(spacing, wanted / (count + 1))
    const middle = shifts[gap] + rank.end + wanted / 2
    trackPlace.push((track) => middle + (track - (count - 1) / 2) * distance)
  }
  if (isDue()) yield

  const point = (along: number, across: number): Point =>
    horizontal ? { x: along, y: across } : { x: across, y: along }
  const routes = new Map<string, Point[]>()
  for (const { edge, source, target, first, last, places, steps } of planned) {
    const start = source.center.along + shifts[first]
    const end = target.center.along + shifts[last]
    const spots: Spot[] = [
      { along: start, across: source.center.across },
      { along: start, across: places[0] }
    ]
    for (const { gap, from, to, trunk } of steps) {
      if (trunk === undefined) continue
      const along = trackPlace[gap](trunk.track)
      spots.push({ along, across: from }, { along, across: to })
    }
    spots.push(
      { along: end, across: places[places.length - 1] },
      { along: end, across: target.center.across }
    )
    const route = withoutStraightPoints(spots)
    if (route.length > 2)
      routes.set(
        edge.key,
        route.map(({ along, across }) => point(along, across))
      )
  }
  return {
    routes,
    shift: (key) => shifts[rankAt(ranks, nodes.get(key)!.center.along)] ?? 0
  }

  /**
   * Takes out small steps, which look like mistakes. A node has room beside its
   * middle, and a line can move within its gap.
   */
  function straighten(
    places: number[],
    rankOfPlace: (at: number) => number,
    source: { readonly half: number },
    target: { readonly half: number }
  ): void {
    const end = places.length - 1
    const move = (at: number, to: number): boolean => {
      if (at === 0 || at === end) {
        const { half } = at === 0 ? source : target
        if (Math.abs(places[at] - to) > Math.min(MAX_PORT_SHIFT, half / 2))
          return false
      } else {
        const rank = rankOfPlace(at)
        const own = used[rank].indexOf(places[at])
        if (
          !gaps[rank].some(({ low, high }) => low <= to && to <= high) ||
          used[rank].some(
            (other, index) =>
              index !== own && Math.abs(other - to) < spacing - 1e-6
          )
        )
          return false
        used[rank].splice(own, 1, to)
        used[rank].sort((a, b) => a - b)
      }
      places[at] = to
      return true
    }
    for (let at = 1; at <= end; at++) {
      const from = places[at - 1]
      const to = places[at]
      if (from === to || Math.abs(from - to) > MAX_PORT_SHIFT) continue
      // Move everything on one side of the step, or everything on the other.
      const before = [...places]
      const taken = used.map((row) => [...row])
      const undo = () => {
        places.splice(0, places.length, ...before)
        taken.forEach((row, rank) => used[rank].splice(0, Infinity, ...row))
      }
      let index = at - 1
      while (index >= 0 && before[index] === from && move(index, to)) index--
      if (index < 0 || before[index] !== from) continue
      undo()
      index = at
      while (index <= end && before[index] === to && move(index, from)) index++
      if (index > end || before[index] !== to) continue
      undo()
    }
  }

  /** Finds a free place in every rank between the two ends. */
  function passRanks(
    first: number,
    last: number,
    start: number,
    end: number,
    edge: RankedEdge
  ): number[] {
    const { points, sourceKey, targetKey } = edge
    const foreign = foreignFrames(frames, edge)
    const direction = first < last ? 1 : -1
    const late =
      degree.get(sourceKey)! >= degree.get(targetKey)! ? LATE_COST : -LATE_COST
    let stepCost = STEP_COST
    let ways: Way[] = [{ across: start, cost: 0, before: undefined }]
    for (
      let index = first + direction;
      first !== last && index !== last;
      index += direction
    ) {
      const { start: from, end: to } = ranks[index]
      const reserved = options.moved
        ? undefined
        : points
            ?.map(({ x, y }) => (horizontal ? [x, y] : [y, x]))
            .find(([along]) => along >= from && along <= to)?.[1]
      const wishes = [start, end, ...ways.map(({ across }) => across)]
      if (reserved !== undefined) wishes.push(reserved)
      const inTheWay = foreign.filter(
        (frame) => frame.start < to && frame.end > from
      )
      for (const { low, high } of inTheWay)
        wishes.push(low - clearance, high + clearance)
      const free = [...new Set(wishes)].flatMap((wish) =>
        passages(gaps[index], used[index], wish, spacing)
      )
      const outside = free.filter((across) =>
        inTheWay.every(({ low, high }) => across <= low || across >= high)
      )
      const places = new Set(outside.length > 0 ? outside : free)
      if (places.size === 0) places.add(reserved ?? end)
      ways = [...places]
        .map((across) => cheapest(ways, across, stepCost))
        .sort((a, b) => a.cost - b.cost)
        .slice(0, 12)
      stepCost += late
    }
    const passed: number[] = []
    let way = cheapest(ways, end, stepCost).before
    for (
      let index = last - direction;
      way?.before !== undefined;
      index -= direction
    ) {
      passed.push(way.across)
      const places = used[index]
      const at = places.findIndex((place) => place >= way!.across)
      places.splice(at < 0 ? places.length : at, 0, way.across)
      way = way.before
    }
    return passed.reverse()
  }
}

/** The same node with its edge at another place across the ranks. */
function atPort<T extends Obstacle & { readonly half: number }>(
  node: T | undefined,
  port: number | undefined
): T | undefined {
  if (node === undefined || port === undefined) return node
  return { ...node, center: { ...node.center, across: port }, half: 0 }
}

interface Way {
  readonly across: number
  readonly cost: number
  readonly before: Way | undefined
}

function cheapest(ways: readonly Way[], across: number, stepCost: number): Way {
  let best = ways[0]
  let cost = Infinity
  for (const way of ways) {
    const aside = Math.abs(across - way.across)
    const next = way.cost + aside + (aside > 1e-6 ? stepCost : 0)
    if (next < cost) {
      best = way
      cost = next
    }
  }
  return { across, cost, before: best }
}

/**
 * Gives lines that would touch different tracks and returns their number. The
 * order of the lines avoids crossings, and above all a line that ends where
 * another one starts.
 */
function assignTracks(trunks: Trunk[], spacing: number): number {
  trunks.sort((a, b) => a.low - b.low || a.high - b.high)
  const touches = (a: Trunk, b: Trunk) =>
    a.low < b.high + spacing && b.low < a.high + spacing
  if (trunks.length <= MAX_SORTED_TRUNKS) {
    const costs = trunks.map((a) =>
      trunks.map((b) => (a !== b && touches(a, b) ? orderCost(a, b) : 0))
    )
    const order = trunks.map((_, index) => index)
    // Move each line to its best place until nothing changes.
    for (let round = 0, moved = true; moved && round < 8; round++) {
      moved = false
      for (const line of [...order]) {
        const from = order.indexOf(line)
        let best = from
        let lowest = 0
        for (const direction of [-1, 1]) {
          let cost = 0
          for (
            let at = from + direction;
            at >= 0 && at < order.length;
            at += direction
          ) {
            const other = order[at]
            const change = costs[line][other] - costs[other][line]
            cost += direction < 0 ? change : -change
            if (cost < lowest) {
              lowest = cost
              best = at
            }
          }
        }
        if (best === from) continue
        order.splice(from, 1)
        order.splice(best, 0, line)
        moved = true
      }
    }
    const sorted = order.map((index) => trunks[index])
    trunks.splice(0, trunks.length, ...sorted)
  }
  let count = 0
  trunks.forEach((trunk, at) => {
    for (let other = 0; other < at; other++)
      if (touches(trunk, trunks[other]))
        trunk.track = Math.max(trunk.track, trunks[other].track + 1)
    count = Math.max(count, trunk.track + 1)
  })
  return count
}

/** Crossings when the first line lies before the second one. */
function orderCost(first: Trunk, second: Trunk): number {
  let cost = 0
  for (const place of first.after)
    if (place > second.low && place < second.high) cost++
  for (const place of second.before)
    if (place > first.low && place < first.high) cost++
  for (const place of first.after)
    if (second.before.some((other) => Math.abs(other - place) < 3)) cost += 50
  return cost
}

export function withoutStraightPoints(spots: readonly Spot[]): Spot[] {
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6
  const route: Spot[] = []
  for (const spot of spots) {
    const last = route[route.length - 1]
    if (last && same(last.along, spot.along) && same(last.across, spot.across))
      continue
    const before = route[route.length - 2]
    if (
      before &&
      ((same(before.along, last.along) && same(last.along, spot.along)) ||
        (same(before.across, last.across) && same(last.across, spot.across)))
    )
      route.pop()
    route.push(spot)
  }
  return route
}
