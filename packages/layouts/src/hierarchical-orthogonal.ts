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
  type Frame,
  type Obstacle,
  type RankedBox,
  type RankedEdge,
  type RankedRouteOptions,
  type Spot
} from './hierarchical-routes.js'
import { isDue, type Work } from './slices.js'

/** What a route accepts to save one sideways step, in world units. */
const STEP_COST = 150
/** What it costs to cross a group that an edge has nothing to do with. */
const FRAME_COST = 5_000
/** Prefers the gap next to the node with more edges, where they share a line. */
const LATE_COST = 1
/** An edge this close to a straight line leaves its node beside the middle. */
const MAX_PORT_SHIFT = 12
/** Smallest room for each line between two ranks. Ranks move apart for it. */
const MIN_TRACK_ROOM = 8
/** More lines than this in one gap keep the order in which they start. */
const MAX_SORTED_TRUNKS = 160

/** What it costs to go along a line that an edge shares, by share of the way. */
const SHARED_COST = 0.25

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

  const lanes = placeSharedLines(
    edges,
    (key) => nodes.get(key),
    (key) => rankAt(ranks, nodes.get(key)!.center.along)
  )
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
    const from = lanes.get(laneKey(edge, 'source')) ?? 0
    const to = lanes.get(laneKey(edge, 'target')) ?? 0
    // A straight line inside a rank has right angles, too.
    if (
      alone &&
      first === last &&
      Math.abs(source.center.along - target.center.along) < 1e-6 &&
      from === to &&
      isClear(ranks[first], source, target)
    )
      return []
    return [
      {
        edge,
        source,
        target,
        first,
        last,
        start: source.center.across + (alone || edge.sourceGroup ? from : lane),
        end: target.center.across + (alone || edge.targetGroup ? to : lane),
        alone
      }
    ]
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
  /** Where each shared line passes the ranks on its way to its node. */
  const joined = new Map<string, Map<number, Shared[]>>()
  const members = new Map<string, number>()
  for (const { sourceGroup, targetGroup } of edges)
    for (const group of [sourceGroup, targetGroup])
      if (group) members.set(group, (members.get(group) ?? 0) + 1)
  const plan = (job: (typeof jobs)[number]) => {
    const { edge, source, target, first, last, start, end, alone } = job
    const direction = first <= last ? 1 : -1
    // An edge that shares both of its ends follows the line with more edges.
    const leads =
      (members.get(edge.sourceGroup ?? '') ?? 0) >
      (members.get(edge.targetGroup ?? '') ?? 0)
    const group = leads ? edge.sourceGroup : edge.targetGroup
    const way = leads
      ? passRanks(last, first, end, start, reverseEdge(edge), group)
      : passRanks(first, last, start, end, edge, group)
    const passed = leads ? [...way.places].reverse() : way.places
    const places = [start, ...passed, end]
    if (alone && first !== last && !way.joins)
      straighten(places, (at) => first + direction * at, edge, source, target)
    if (group !== undefined) {
      const line = joined.get(group) ?? new Map<number, Shared[]>()
      joined.set(group, line)
      const toward = leads ? -direction : direction
      const inside = places.map((_, at) => at).slice(1, -1)
      let rest = 0
      let to = leads ? start : end
      const way: number[] = []
      for (const at of leads ? inside : inside.reverse()) {
        const across = places[at]
        rest += Math.abs(across - to) + (across === to ? 0 : STEP_COST)
        const rank = first + direction * at
        const shared = line.get(rank) ?? []
        line.set(rank, shared)
        if (
          !shared.some(
            (other) => other.across === across && other.direction === toward
          )
        )
          shared.push({ across, direction: toward, rest, way: [...way] })
        way.unshift(across)
        to = across
      }
    }
    const steps = places.slice(1).map((to, index): Step => {
      const rank = first + direction * index
      return {
        // Gap n lies behind rank n. Between nodes of one rank, use the next one.
        gap: direction > 0 ? rank : rank - 1,
        from: places[index],
        to
      }
    })
    return { ...job, places, steps, leads, forward: direction > 0 }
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
  /** All edges that come to the same place of a shared line, or leave it. */
  const sharedKey = (
    { sourceGroup, targetGroup }: RankedEdge,
    leads: boolean,
    { gap, from, to }: Step,
    at: number,
    count: number
  ) => {
    const isFirst = at === 0
    const isLast = at === count - 1
    const leaves = leads
      ? isFirst || !isLast || targetGroup === undefined
      : isFirst && !isLast && sourceGroup !== undefined
    const group = leaves ? sourceGroup : targetGroup
    return group ? JSON.stringify([group, gap, leaves, leaves ? from : to]) : ''
  }
  for (const { edge, steps, leads, alone } of planned) {
    if (edge.sourceGroup ?? edge.targetGroup)
      steps.forEach((step, at) => {
        if (step.from === step.to) return
        const key = sharedKey(edge, leads, step, at, steps.length)
        if (key) families.set(key, (families.get(key) ?? 0) + 1)
      })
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
  for (const { edge, first, last, steps, leads, forward, alone } of planned)
    steps.forEach((step, index) => {
      const { gap, from, to } = step
      if (from === to) return
      const shared = sharedKey(edge, leads, step, index, steps.length)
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
      const key =
        (families.get(shared) ?? 0) > 1
          ? shared
          : names.reduce(
              (a, b) =>
                (families.get(b) ?? 0) > Math.max(1, families.get(a) ?? 0)
                  ? b
                  : a,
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
    const wanted = options.fixed
      ? room
      : Math.max(room, (count + 1) * MIN_TRACK_ROOM)
    shifts.push(shifts[gap] + (next ? wanted - room : 0))
    const distance = Math.min(spacing, Math.max(0, wanted) / (count + 1))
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
    edge: RankedEdge,
    source: { readonly half: number },
    target: { readonly half: number }
  ): void {
    const { sourceGroup, targetGroup } = edge
    const foreign = foreignFrames(frames, edge)
    const end = places.length - 1
    const move = (at: number, to: number): boolean => {
      if (at === 0 || at === end) {
        // The other edges of a shared line start at this place, too.
        if ((at === 0 ? sourceGroup : targetGroup) !== undefined) return false
        const { half } = at === 0 ? source : target
        if (Math.abs(places[at] - to) > Math.min(MAX_PORT_SHIFT, half / 2))
          return false
      } else {
        const rank = rankOfPlace(at)
        const own = used[rank].indexOf(places[at])
        const { start, end: stop } = ranks[rank]
        if (
          !gaps[rank].some(({ low, high }) => low <= to && to <= high) ||
          foreign.some(
            (frame) =>
              frame.start < stop &&
              frame.end > start &&
              to > frame.low &&
              to < frame.high
          ) ||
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
    edge: RankedEdge,
    group: string | undefined
  ): { readonly places: number[]; readonly joins: boolean } {
    const { points, sourceKey, targetKey } = edge
    const foreign = foreignFrames(frames, edge)
    const direction = first < last ? 1 : -1
    /** The groups that a line across the gap between two ranks could cross. */
    const framesBetween = (one: number, other: number) => {
      const from = ranks[Math.min(one, other)].end
      const to = ranks[Math.max(one, other)].start
      return foreign.filter(({ start, end }) => start < to && end > from)
    }
    const late =
      degree.get(sourceKey)! >= degree.get(targetKey)! ? LATE_COST : -LATE_COST
    let stepCost = STEP_COST
    let ways: Way[] = [{ across: start, cost: 0, before: undefined }]
    const line = group === undefined ? undefined : joined.get(group)
    let join: { cost: number; way: Way; rank: number; to: Shared } | undefined
    for (
      let index = first + direction;
      first !== last && index !== last;
      index += direction
    ) {
      const between = framesBetween(index - direction, index)
      for (const to of line?.get(index) ?? []) {
        if (to.direction !== direction) continue
        const way = cheapest(ways, to.across, stepCost, between)
        const cost = way.cost + to.rest * SHARED_COST
        if (!join || cost < join.cost - 1e-6)
          join = { cost, way, rank: index, to }
      }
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
        .map((across) => cheapest(ways, across, stepCost, between))
        .sort(
          (a, b) =>
            a.cost +
            Math.abs(a.across - end) -
            b.cost -
            Math.abs(b.across - end)
        )
        .slice(0, 12)
      stepCost += late
    }
    const passed: number[] = []
    const alone = cheapest(
      ways,
      end,
      stepCost,
      first === last ? [] : framesBetween(last - direction, last)
    )
    // Sharing is the wish, so an edge accepts a small detour for it.
    const joins = join !== undefined && join.cost <= alone.cost + STEP_COST / 3
    let way = (joins ? join!.way : alone).before
    for (
      let index = (joins ? join!.rank : last) - direction;
      way?.before !== undefined;
      index -= direction
    ) {
      passed.push(way.across)
      const places = used[index]
      const at = places.findIndex((place) => place >= way!.across)
      places.splice(at < 0 ? places.length : at, 0, way.across)
      way = way.before
    }
    passed.reverse()
    return {
      places: joins ? [...passed, join!.to.across, ...join!.to.way] : passed,
      joins
    }
  }
}

/** A place where a shared line passes a rank, and its way from there. */
interface Shared {
  readonly across: number
  /** Whether the line goes to higher or to lower ranks from here. */
  readonly direction: number
  readonly rest: number
  readonly way: readonly number[]
}

function reverseEdge(edge: RankedEdge): RankedEdge {
  return {
    ...edge,
    sourceKey: edge.targetKey,
    targetKey: edge.sourceKey
  }
}

function laneKey({ key }: RankedEdge, end: 'source' | 'target'): string {
  return `${end} ${key}`
}

/**
 * Gives each shared line its own place where several meet at one side of a node.
 * Edges without a shared line stay in the middle.
 */
function placeSharedLines(
  edges: readonly RankedEdge[],
  nodeOf: (key: string) => (Obstacle & { readonly half: number }) | undefined,
  rankOf: (key: string) => number
): ReadonlyMap<string, number> {
  const lanes = new Map<string, number>()
  if (!edges.some(({ sourceGroup, targetGroup }) => sourceGroup ?? targetGroup))
    return lanes
  interface Bundle {
    readonly group: string | undefined
    readonly keys: string[]
    readonly places: number[]
  }
  const sides = new Map<string, Map<string | undefined, Bundle>>()
  for (const edge of edges) {
    const { sourceKey, targetKey } = edge
    if (sourceKey === targetKey) continue
    const [source, target] = [nodeOf(sourceKey), nodeOf(targetKey)]
    if (!source || !target) continue
    const [first, last] = [rankOf(sourceKey), rankOf(targetKey)]
    for (const [end, nodeKey, other, after] of [
      ['source', sourceKey, target, first <= last],
      ['target', targetKey, source, first >= last]
    ] as const) {
      if (edge[`${end}Port`] !== undefined) continue
      const side = JSON.stringify([nodeKey, after])
      const bundles = sides.get(side) ?? new Map<string | undefined, Bundle>()
      sides.set(side, bundles)
      const group = edge[`${end}Group`]
      const bundle = bundles.get(group) ?? { group, keys: [], places: [] }
      bundles.set(group, bundle)
      bundle.keys.push(laneKey(edge, end))
      bundle.places.push(other.center.across)
    }
  }
  const mean = ({ places }: Bundle) =>
    places.reduce((sum, place) => sum + place, 0) / places.length
  for (const [side, bundles] of sides) {
    if (bundles.size < 2) continue
    const [nodeKey] = JSON.parse(side) as [string]
    const order = [...bundles.values()].sort((a, b) => mean(a) - mean(b))
    const free = order.findIndex(({ group }) => group === undefined)
    const middle = free < 0 ? (order.length - 1) / 2 : free
    const room = nodeOf(nodeKey)!.half * 0.6
    const spacing = Math.min(
      MAX_LANE_SPACING,
      room / Math.max(middle, order.length - 1 - middle)
    )
    order.forEach(({ keys }, at) => {
      for (const key of keys) lanes.set(key, (at - middle) * spacing)
    })
  }
  return lanes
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

function cheapest(
  ways: readonly Way[],
  across: number,
  stepCost: number,
  frames: readonly Frame[]
): Way {
  let best = ways[0]
  let cost = Infinity
  for (const way of ways) {
    const aside = Math.abs(across - way.across)
    let next = way.cost + aside + (aside > 1e-6 ? stepCost : 0)
    if (next >= cost) continue
    for (const { low, high } of frames)
      if (
        Math.min(across, way.across) < high &&
        Math.max(across, way.across) > low
      )
        next += FRAME_COST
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
