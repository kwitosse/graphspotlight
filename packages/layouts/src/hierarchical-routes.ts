import type { Point } from '@graphspotlight/core'
import type { LineGroups } from './shared-lines.js'
import { isDue, type Work } from './slices.js'

/** World units between a route and a node, unless the spacing is smaller. */
export const MAX_CLEARANCE = 10
/** A straight line this close to a node body still counts as clear. */
const STRAIGHT_CLEARANCE = 4
/** Distance between routes that connect the same two nodes. */
export const MAX_LANE_SPACING = 10
/** Bounds the shortcut search of an edge that spans very many ranks. */
const MAX_SHORTCUT = 48
/** Free gaps to try in each rank, counted from the straight line. */
const NEAR_GAPS = 2
/** A line behind a node is worse than one through any number of groups. */
const NODE_HIT = 1e6
/** Between a line across the ranks and the border of a group. */
const FRAME_CLEARANCE = 4
/** Extra cost of a sideways step, so that a route does not weave. */
const STEP_COST = 30
/** What a route accepts to save one bend or one crossing, in world units. */
const BEND_COST = 150
const CROSSING_COST = 100
/** Lines closer than this over a longer stretch look like one line. */
const SAME_LINE = 3
const SAME_LINE_LENGTH = 20
/** Where a bend may move on the way to the next one, as shares of that way. */
const BEND_MOVES = [0.6, 0.3, 0.1]
/** Where a bend may move across the ranks, in world units. */
const BEND_SHIFTS = [16, -16]
/** A bend stays where it is if an angle grows by less than this, in radians. */
const WIDER_ANGLE = 0.01

interface Size {
  readonly width: number
  readonly height: number
}

export interface RankedBox {
  readonly key: string
  /** Center of the box that Dagre placed, including padding. */
  readonly box: Point
  readonly boxSize: Size
  /** Center of the node body, where its edges start and end. */
  readonly center: Point
  readonly bodySize: Size
  /** Stands for a whole group, so its padding is on screen as well. */
  readonly isGroup?: boolean
}

export interface RankedEdge extends LineGroups {
  readonly key: string
  readonly sourceKey: string
  readonly targetKey: string
  /** Dagre's points from border to border, or undefined without a path. */
  readonly points: readonly Point[] | undefined
  /** Where the edge meets its node across the ranks, instead of the middle. */
  readonly sourcePort?: number | undefined
  readonly targetPort?: number | undefined
  /** Belongs to the main path, so that others have to make room for it. */
  readonly isMain?: boolean
}

/** The box of an open group. Only edges of its own nodes may enter it. */
export interface GroupFrame {
  readonly box: Point
  readonly boxSize: Size
  readonly nodeKeys: ReadonlySet<string>
}

export interface RankedRouteOptions {
  readonly frames?: readonly GroupFrame[] | undefined
  readonly horizontal: boolean
  readonly rankSpacing: number
  readonly edgeSpacing: number
  /** The nodes are no longer where Dagre put them, so its points are useless. */
  readonly moved?: boolean
  /** No node may move to make room for lines, because some are pinned. */
  readonly fixed?: boolean
}

/** A point by its position along the rank direction and across it. */
export interface Spot {
  readonly along: number
  readonly across: number
}

export interface Obstacle {
  readonly key: string
  readonly center: Spot
  readonly start: number
  readonly end: number
  readonly low: number
  readonly high: number
}

/** A group in the way, by its position along the ranks and across them. */
export interface Frame {
  readonly start: number
  readonly end: number
  readonly low: number
  readonly high: number
  readonly nodeKeys: ReadonlySet<string>
}

/** The frames of groups that hold neither end of an edge. */
export function foreignFrames(
  frames: readonly Frame[],
  { sourceKey, targetKey }: RankedEdge
): readonly Frame[] {
  return frames.length === 0
    ? frames
    : frames.filter(
        ({ nodeKeys }) => !nodeKeys.has(sourceKey) && !nodeKeys.has(targetKey)
      )
}

/**
 * Turns the boxes of groups into frames. A rank grows by the borders that begin
 * or end at it, so that routes only move sideways where no border is.
 */
export function collectFrames(
  frames: readonly GroupFrame[] | undefined,
  ranks: readonly Rank[],
  horizontal: boolean
): Frame[] {
  return (frames ?? []).map(({ box, boxSize, nodeKeys }) => {
    const [along, across, length, breadth] = horizontal
      ? [box.x, box.y, boxSize.width, boxSize.height]
      : [box.y, box.x, boxSize.height, boxSize.width]
    const start = along - length / 2
    const end = along + length / 2
    const first = ranks[firstIndex(ranks.length, (at) => ranks[at].end > start)]
    const last =
      ranks[firstIndex(ranks.length, (at) => ranks[at].start >= end) - 1]
    if (first) first.start = Math.min(first.start, start - FRAME_CLEARANCE)
    if (last) last.end = Math.max(last.end, end + FRAME_CLEARANCE)
    return {
      start,
      end,
      low: across - breadth / 2,
      high: across + breadth / 2,
      nodeKeys
    }
  })
}

/** Number of frames that a segment touches. */
function countFrames(frames: readonly Frame[], a: Spot, b: Spot): number {
  let count = 0
  const first = Math.min(a.along, b.along)
  const last = Math.max(a.along, b.along)
  const left = Math.min(a.across, b.across)
  const right = Math.max(a.across, b.across)
  for (const { start, end, low, high } of frames) {
    // Most frames are far away from the segment.
    if (start > last || end < first || low >= right || high <= left) continue
    const isLevel = first === last
    const one = isLevel ? left : acrossAt(a, b, Math.max(start, first))
    const other = isLevel ? right : acrossAt(a, b, Math.min(end, last))
    if (Math.min(one, other) < high && Math.max(one, other) > low) count += 1
  }
  return count
}

const ANYWHERE: readonly Gap[] = [{ low: -Infinity, high: Infinity }]

/** All nodes of one rank, with their clearance, in order across the rank. */
export interface Rank {
  start: number
  end: number
  readonly boxes: Obstacle[]
}

export interface Gap {
  readonly low: number
  readonly high: number
}

/**
 * Bend points for the edges whose straight line would pass behind a node. Every
 * route first follows the gaps that Dagre reserved for its edge. A shorter way
 * through other free gaps replaces it if the drawing does not get more
 * crossings. Every route cuts the corners that it does not need. Edges with a
 * clear straight line and self-loops are left out. A route includes both node
 * centers.
 */
export function* routeRankedEdges(
  boxes: readonly RankedBox[],
  edges: readonly RankedEdge[],
  options: RankedRouteOptions
): Work<Map<string, Point[]>> {
  const spot = (point: Point): Spot =>
    options.horizontal
      ? { along: point.x, across: point.y }
      : { along: point.y, across: point.x }
  const clearance = Math.min(MAX_CLEARANCE, options.edgeSpacing / 2)
  // Neighboring ranks must keep a gap in which a route can move sideways.
  const rankClearance = Math.min(clearance, options.rankSpacing / 4)
  const obstacles = new Map<string, Obstacle>()
  const bodies: Obstacle[] = []
  for (const { key, box, boxSize, center, bodySize, isGroup } of boxes) {
    const obstacle = (
      middle: Point,
      size: Size,
      alongMargin: number,
      acrossMargin: number
    ): Obstacle => {
      const { along, across } = spot(middle)
      const [halfAlong, halfAcross] = options.horizontal
        ? [size.width / 2, size.height / 2]
        : [size.height / 2, size.width / 2]
      return {
        key,
        center: spot(center),
        start: along - halfAlong - alongMargin,
        end: along + halfAlong + alongMargin,
        low: across - halfAcross - acrossMargin,
        high: across + halfAcross + acrossMargin
      }
    }
    obstacles.set(key, obstacle(box, boxSize, rankClearance, clearance))
    const margin = Math.min(STRAIGHT_CLEARANCE, rankClearance, clearance)
    bodies.push(
      isGroup
        ? obstacle(box, boxSize, margin, margin)
        : obstacle(center, bodySize, margin, margin)
    )
  }
  if (isDue()) yield
  const ranks = collectRanks([...obstacles.values()])
  const bodyRanks = collectRanks(bodies)
  const allFrames = collectFrames(options.frames, ranks, options.horizontal)

  const siblings = new Map<string, string[]>()
  for (const edge of edges) {
    const keys = siblings.get(pairKey(edge))
    if (keys) keys.push(edge.key)
    else siblings.set(pairKey(edge), [edge.key])
  }
  /** Edges by the ranks they touch, to compare only those that can meet. */
  const lines: Line[] = []
  const linesByRank = ranks.map((): Line[] => [])
  const linesByNode = new Map<string, NodeEnd[]>()
  /** Edges inside a rank that have to go around a node. */
  const aside: LevelJob[] = []
  const bent: { readonly line: Line; readonly job: RouteJob }[] = []
  /** Edges that pass a rank, with the way that the order of the ranks gave. */
  const long: OwnWay[] = []
  for (const edge of edges) {
    if (isDue()) yield
    if (!edge.points || edge.sourceKey === edge.targetKey) continue
    const [from, to] = [edge.sourceKey, edge.targetKey].map((key) =>
      obstacles.get(key)
    )
    if (!from || !to) continue
    const source = atPort(from, edge.sourcePort, to)
    const target = atPort(to, edge.targetPort, from)
    const line: Line = { route: routeOf([source.center, target.center]) }
    const first = rankAt(ranks, source.center.along)
    const last = rankAt(ranks, target.center.along)
    lines.push(line)
    addEnd(edge.sourceKey, { line, isEnd: false })
    addEnd(edge.targetKey, { line, isEnd: true })
    for (
      let index = Math.max(0, Math.min(first, last));
      index <= Math.max(first, last);
      index++
    )
      linesByRank[index].push(line)
    if (first >= 0 && first === last) {
      if (!isClear(ranks[first], source, target))
        aside.push({ edge, line, source, target, rank: first })
      continue
    }
    const frames = foreignFrames(allFrames, edge)
    const blocked =
      countBlocking(bodyRanks, source.center, target.center, source, target) *
        NODE_HIT +
      countFrames(frames, source.center, target.center)
    if (first < 0 || last < 0) continue
    if (blocked === 0 && (options.moved || Math.abs(first - last) < 2)) continue
    const keys = siblings.get(pairKey(edge))!
    const job: RouteJob = {
      edge,
      source,
      target,
      frames,
      blocked,
      first,
      last,
      lane:
        (keys.indexOf(edge.key) - (keys.length - 1) / 2) *
        Math.min(MAX_LANE_SPACING, options.edgeSpacing / keys.length)
    }
    if (options.moved) {
      // The search for a shorter way below finds the first way as well.
      bent.push({ line, job })
      continue
    }
    const reserved: Spot[] = [source.center, rankSide(job, first, false)]
    for (const point of edge.points) {
      const { along, across } = spot(point)
      const index = rankAt(ranks, along)
      if (index < 0 || index === first || index === last) continue
      reserved.push(...crossRank(job, index, across + job.lane))
    }
    reserved.push(rankSide(job, last, true), target.center)
    if (Math.abs(first - last) > 1) long.push({ line, job, way: reserved })
    if (blocked === 0) continue
    const route = cutCorners(reserved, job)
    if (route !== undefined) line.route = routeOf(route)
    bent.push({ line, job })
  }

  const spacing = Math.min(MAX_LANE_SPACING, options.edgeSpacing)
  goAround(aside)
  const gaps = ranks.map((rank) => freeGaps(rank.boxes))
  /** Where edges pass each rank, in order. */
  const used = ranks.map((): number[] => [])
  for (const { route } of lines) {
    if (isDue()) yield
    passRanks(route.points, true)
  }
  // Short routes have the fewest ways to go, so they choose first.
  bent.sort(
    (a, b) =>
      Math.abs(a.job.last - a.job.first) - Math.abs(b.job.last - b.job.first)
  )
  let added = 0
  for (const { line, job } of bent) {
    if (isDue()) yield
    passRanks(line.route.points, false)
    const points = cutCorners(shortestWay(job), job)
    // Often the line has this way already.
    if (points !== undefined && !isSameWay(points, line.route.points)) {
      const rivals = rivalsOf(line, job)
      const route = routeOf(points)
      const before = countMeetings(line.route, rivals)
      const after = countMeetings(route, rivals)
      const more = after.crossings - before.crossings
      // No line on top of another one, and no more crossings in the whole drawing.
      const isStraight = line.route.points.length < 3
      const hits = hitsOf(points, job)
      const hitsBefore = isStraight ? 0 : hitsOf(line.route.points, job)
      if (
        isStraight ||
        hits < hitsBefore ||
        (hits === hitsBefore &&
          enters(points, job) <= enters(line.route.points, job) &&
          after.shared <= before.shared &&
          added + more <= 0 &&
          routeCost(route, after) < routeCost(line.route, before))
      ) {
        line.route = route
        if (!isStraight) added += more
      }
    }
    passRanks(line.route.points, true)
  }
  for (const edge of long) {
    if (isDue()) yield
    takeOwnWay(edge)
  }
  const jobs = new Map([...bent, ...long].map(({ line, job }) => [line, job]))
  // The second time, every edge sees where the others at its nodes ended up.
  let changed: Set<string> | undefined
  for (let pass = 0; pass < 2; pass++) {
    const next = new Set<string>()
    for (const [line, job] of jobs) {
      if (isDue()) yield
      for (const isEnd of [false, true]) {
        const key = isEnd ? job.edge.targetKey : job.edge.sourceKey
        if (changed?.has(key) === false) continue
        if (widenAngle(line, job, isEnd)) next.add(key)
      }
    }
    changed = next
  }
  return new Map(
    [...aside, ...Array.from(jobs, ([line, { edge }]) => ({ line, edge }))]
      .filter(({ line }) => line.route.points.length > 2)
      .map(({ line, edge }) => [
        edge.key,
        line.route.points.map(({ along, across }) =>
          options.horizontal ? { x: along, y: across } : { x: across, y: along }
        )
      ])
  )

  function addEnd(key: string, end: NodeEnd): void {
    const ends = linesByNode.get(key)
    if (ends) ends.push(end)
    else linesByNode.set(key, [end])
  }

  /** All other edges that can meet this one between two ranks. */
  function rivalsOf(
    line: Line,
    { first, last }: Pick<RouteJob, 'first' | 'last'>
  ): Line[] {
    const rivals: Line[] = []
    const seen = {}
    for (
      let index = Math.min(first, last);
      index <= Math.max(first, last);
      index++
    )
      for (const other of linesByRank[index])
        if (other !== line && other.seenBy !== seen) {
          other.seenBy = seen
          rivals.push(other)
        }
    return rivals
  }

  /**
   * A shorter line can cross edges that the order of the ranks had kept apart.
   * Where that costs more than the bends, the edge goes back to its own way.
   */
  function takeOwnWay({ line, job, way }: OwnWay): void {
    const rivals = rivalsOf(line, job)
    const now = countMeetings(line.route, rivals)
    if (now.crossings * CROSSING_COST <= BEND_COST) return
    let points = way.filter(
      (point, at) =>
        at === 0 ||
        at === way.length - 1 ||
        !isBetween(way[at - 1], point, way[at + 1])
    )
    let met = countMeetings(routeOf(points), rivals)
    if ((now.crossings - met.crossings) * CROSSING_COST <= BEND_COST) return
    for (let at = points.length - 2; at > 0; at--) {
      if (
        countFrames(job.frames, points[at - 1], points[at + 1]) > 0 ||
        countBlocking(
          ranks,
          points[at - 1],
          points[at + 1],
          job.source,
          job.target,
          1
        ) > 0
      )
        continue
      const fewer = points.filter((_, index) => index !== at)
      const after = countMeetings(routeOf(fewer), rivals)
      if (
        after.shared > met.shared ||
        routeCost(routeOf(fewer), after) > routeCost(routeOf(points), met)
      )
        continue
      points = fewer
      met = after
    }
    const route = routeOf(points)
    if (
      met.shared <= now.shared &&
      routeCost(route, met) < routeCost(line.route, now) &&
      hitsOf(points, job) <= hitsOf(line.route.points, job)
    )
      line.route = route
  }

  /**
   * Edges that leave a node side by side are hard to tell apart. The first bend
   * moves where that opens the angle to the other edges of the node: on towards
   * the next bend, or a little across the ranks if the line does not turn more.
   * The rest of the route stays, so only this part is compared.
   */
  function widenAngle(line: Line, job: RouteJob, isEnd: boolean): boolean {
    const { points } = line.route
    if (points.length < 3) return false
    const order = isEnd ? -1 : 1
    const at = isEnd ? points.length - 2 : 1
    const [node, bend, next] = [
      points[at - order],
      points[at],
      points[at + order]
    ]
    const { edge, source, target, frames } = job
    const angles = linesByNode
      .get(isEnd ? edge.targetKey : edge.sourceKey)!
      .filter((end) => end.line !== line)
      .map((end) => angleAt(end))
    if (angles.length === 0) return false
    const roomAt = (spot: Spot) => {
      const own = angleOf(node, spot)
      let least = Math.PI
      for (const other of angles)
        least = Math.min(least, turnBetween(own, other))
      return least
    }
    const least = roomAt(bend) + WIDER_ANGLE
    const beyond = points[at + 2 * order]
    const turnsAt = (spot: Spot) => {
      const first = turnBetween(angleOf(node, spot), angleOf(spot, next))
      const second = beyond
        ? turnBetween(angleOf(spot, next), angleOf(next, beyond))
        : 0
      return { sharpest: Math.max(first, second), total: first + second }
    }
    const turns = turnsAt(bend)
    const isCalm = (spot: Spot) => {
      const { sharpest, total } = turnsAt(spot)
      return sharpest <= turns.sharpest && total <= turns.total + 1e-6
    }
    const choices = [
      ...BEND_MOVES.map((share) => ({
        along: bend.along + share * (next.along - bend.along),
        across: bend.across + share * (next.across - bend.across)
      })),
      ...BEND_SHIFTS.map((shift) => ({
        along: bend.along,
        across: bend.across + shift
      })).filter(isCalm)
    ]
      .map((spot) => ({ spot, room: roomAt(spot) }))
      .filter(({ room }) => room > least)
      .sort((a, b) => b.room - a.room)
    if (choices.length === 0) return false
    const hitsBefore = countBlocking(ranks, bend, next, source, target)
    const framesBefore =
      countFrames(frames, node, bend) + countFrames(frames, bend, next)
    let rivals: Line[] | undefined
    let before: Meetings | undefined
    for (const { spot } of choices) {
      if (
        countBlocking(ranks, node, spot, source, target, 1) > 0 ||
        countBlocking(ranks, spot, next, source, target) > hitsBefore ||
        countFrames(frames, node, spot) + countFrames(frames, spot, next) >
          framesBefore
      )
        continue
      if (!rivals) {
        const reached = rankAt(ranks, next.along)
        rivals = rivalsOf(line, {
          first: isEnd ? job.last : job.first,
          last: reached < 0 ? (isEnd ? job.first : job.last) : reached
        })
      }
      before ??= countMeetings(routeOf([node, bend, next]), rivals)
      const after = countMeetings(routeOf([node, spot, next]), rivals, before)
      if (after.crossings > before.crossings || after.shared > before.shared)
        continue
      line.route = routeOf(
        points.map((point, index) => (index === at ? spot : point))
      )
      return true
    }
    return false
  }

  /** Other nodes that a route runs through. */
  function hitsOf(
    points: readonly Spot[],
    { source, target }: RouteJob
  ): number {
    let hits = 0
    for (let at = 1; at < points.length; at++)
      hits += countBlocking(
        bodyRanks,
        points[at - 1],
        points[at],
        source,
        target
      )
    return hits
  }

  /**
   * Leads edges inside a rank through the space next to it, short ones closest
   * to the nodes. The first rank has free space on its outer side.
   */
  function goAround(jobs: readonly LevelJob[]): void {
    const lengthOf = ({ source, target }: LevelJob) =>
      Math.abs(source.center.across - target.center.across)
    const lanes = ranks.map(() => [] as [low: number, high: number][][])
    for (const job of [...jobs].sort((a, b) => lengthOf(a) - lengthOf(b))) {
      const { source, target, rank, line } = job
      const [low, high] = [source.center.across, target.center.across].sort(
        (a, b) => a - b
      )
      const isFree = (taken: readonly (readonly [number, number])[]) =>
        taken.every(([from, to]) => to < low || from > high)
      let lane = lanes[rank].findIndex(isFree)
      if (lane < 0) lane = lanes[rank].push([]) - 1
      lanes[rank][lane].push([low, high])
      const room = options.rankSpacing / 2
      const away = Math.min(room, clearance + lane * (spacing / 2))
      const along =
        rank === 0 && ranks.length > 1
          ? ranks[rank].start - away
          : ranks[rank].end + away
      line.route = routeOf([
        source.center,
        { along, across: source.center.across },
        { along, across: target.center.across },
        target.center
      ])
    }
  }

  /** Where a route enters or leaves the rank of one of its own nodes. */
  function rankSide(job: RouteJob, index: number, entering: boolean): Spot {
    const { start, end } = ranks[index]
    const node = entering ? job.target : job.source
    return {
      along: job.first < job.last === entering ? start : end,
      across: node.center.across + job.lane
    }
  }

  /** Crosses a rank at a right angle, so that wide nodes stay clear. */
  function crossRank(job: RouteJob, index: number, across: number): Spot[] {
    const { start, end } = ranks[index]
    const [enter, leave] = job.first < job.last ? [start, end] : [end, start]
    return [
      { along: enter, across },
      { along: leave, across }
    ]
  }

  /** The shortest way through the free gaps near the straight line. */
  function shortestWay(job: RouteJob): Spot[] {
    const { source, target, first, last } = job
    const step = first < last ? 1 : -1
    const from = rankSide(job, first, false)
    const to = rankSide(job, last, true)
    let ways: Way[] = [{ across: from.across, cost: 0, before: undefined }]
    let along = from.along
    for (let index = first + step; index !== last; index += step) {
      const { start, end } = ranks[index]
      const line =
        from.across +
        ((to.across - from.across) * ((start + end) / 2 - from.along)) /
          (to.along - from.along || 1)
      let places = passages(gaps[index], used[index], line, spacing)
      if (places.length === 0)
        places = passages(ANYWHERE, used[index], line, spacing)
      const [enter, leave] = step > 0 ? [start, end] : [end, start]
      const length = enter - along
      ways = places.map((across) => cheapest(ways, across, length))
      along = leave
    }
    const path: Spot[] = [target.center, to]
    let way = cheapest(ways, to.across, to.along - along).before
    for (let index = last - step; index !== first; index -= step) {
      path.push(...crossRank(job, index, way!.across).reverse())
      way = way!.before
    }
    path.push(from, source.center)
    return path.reverse()
  }

  /**
   * Leaves out every point that the route does not need. Returns undefined for a
   * route that is no better than the straight line.
   */
  function cutCorners(
    path: readonly Spot[],
    { source, target, blocked, frames }: RouteJob
  ): Spot[] | undefined {
    // No line between two points of the path gets out of its box.
    let [low, high] = [Infinity, -Infinity]
    for (const { across } of path) {
      low = Math.min(low, across)
      high = Math.max(high, across)
    }
    const near = frames.filter((frame) => frame.low < high && frame.high > low)
    // The cheapest way to each point, over straight lines that are clear.
    const costs = new Float64Array(path.length)
    const before = new Int32Array(path.length).fill(-1)
    for (let at = 1; at < path.length; at++) {
      let best = Infinity
      let from = at - 1
      for (
        let other = at - 1;
        other >= Math.max(0, at - MAX_SHORTCUT);
        other--
      ) {
        const cost = costs[other] + distance(path[other], path[at]) + BEND_COST
        if (
          cost < best &&
          (other === at - 1 ||
            (countFrames(near, path[other], path[at]) === 0 &&
              countBlocking(ranks, path[other], path[at], source, target, 1) ===
                0))
        ) {
          best = cost
          from = other
        }
      }
      costs[at] = best
      before[at] = from
    }
    const route: Spot[] = []
    let stillBlocked = 0
    for (let at = path.length - 1; at >= 0; at = before[at]) {
      route.push(path[at])
      if (at > 0 && before[at] === at - 1)
        stillBlocked +=
          countBlocking(bodyRanks, path[at - 1], path[at], source, target) *
            NODE_HIT +
          countFrames(near, path[at - 1], path[at])
    }
    route.reverse()
    return route.length < 3 || stillBlocked >= blocked ? undefined : route
  }

  /** Adds or removes the places where a route passes the ranks between its ends. */
  function passRanks(route: readonly Spot[], add: boolean): void {
    const forward = route[0].along < route[route.length - 1].along
    const path = forward ? route : [...route].reverse()
    const last = rankAt(ranks, path[path.length - 1].along)
    let at = 1
    for (
      let index = rankAt(ranks, path[0].along) + 1;
      index > 0 && index < last;
      index++
    ) {
      const middle = (ranks[index].start + ranks[index].end) / 2
      while (at < path.length - 1 && path[at].along < middle) at++
      const place = acrossAt(path[at - 1], path[at], middle)
      const places = used[index]
      const position = firstIndex(
        places.length,
        (item) => places[item] >= place
      )
      if (add) places.splice(position, 0, place)
      else places.splice(position, 1)
    }
  }
}

/** An edge between two nodes of one rank with another node between them. */
interface LevelJob {
  readonly edge: RankedEdge
  readonly line: Line
  readonly source: Obstacle
  readonly target: Obstacle
  readonly rank: number
}

/** The same node, with its edge at a place on the side of the other node. */
function atPort(
  node: Obstacle,
  port: number | undefined,
  other: Obstacle
): Obstacle {
  if (port === undefined) return node
  const isAfter = node.center.along > other.center.along
  const along = isAfter ? node.start : node.end
  return { ...node, center: { along, across: port } }
}

/** Whether no other node lies between two nodes of a rank. */
export function isClear(rank: Rank, a: Obstacle, b: Obstacle): boolean {
  const low = Math.min(a.center.across, b.center.across)
  const high = Math.max(a.center.across, b.center.across)
  return !rank.boxes.some(
    (box) =>
      box.key !== a.key && box.key !== b.key && box.low < high && box.high > low
  )
}

interface Route {
  readonly points: readonly Spot[]
  /** The stretch that the route covers across the ranks. */
  readonly low: number
  readonly high: number
}

function routeOf(points: readonly Spot[]): Route {
  let low = Infinity
  let high = -Infinity
  for (const { across } of points) {
    low = Math.min(low, across)
    high = Math.max(high, across)
  }
  return { points, low, high }
}

/** The current route of an edge, in rank coordinates. */
interface Line {
  route: Route
  /** The edge that last listed this one, so that each is listed once. */
  seenBy?: object
}

/** How often a route touches a group that it has to stay out of. */
function enters(points: readonly Spot[], { frames }: RouteJob): number {
  if (frames.length === 0) return 0
  let count = 0
  for (let at = 1; at < points.length; at++)
    count += countFrames(frames, points[at - 1], points[at])
  return count
}

/** An edge whose straight line passes behind other nodes. */
interface RouteJob {
  readonly edge: RankedEdge
  readonly source: Obstacle
  readonly target: Obstacle
  /** Groups that the edge has to stay out of. */
  readonly frames: readonly Frame[]
  readonly blocked: number
  readonly first: number
  readonly last: number
  /** Offset that keeps edges between the same two nodes side by side. */
  readonly lane: number
}

interface OwnWay {
  readonly line: Line
  readonly job: RouteJob
  readonly way: readonly Spot[]
}

/** One end of a line, at its first or its last point. */
interface NodeEnd {
  readonly line: Line
  readonly isEnd: boolean
  /** The direction in which this route leaves the node. */
  known?: { readonly route: Route; readonly angle: number }
}

function angleAt(end: NodeEnd): number {
  const { route } = end.line
  if (end.known?.route !== route) {
    const { points } = route
    const [from, to] = end.isEnd
      ? [points[points.length - 1], points[points.length - 2]]
      : points
    end.known = { route, angle: angleOf(from, to) }
  }
  return end.known.angle
}

function angleOf(from: Spot, to: Spot): number {
  return Math.atan2(to.across - from.across, to.along - from.along)
}

function isSameWay(one: readonly Spot[], other: readonly Spot[]): boolean {
  return (
    one.length === other.length &&
    one.every(
      ({ along, across }, at) =>
        along === other[at].along && Math.abs(across - other[at].across) < 1e-6
    )
  )
}

/** The smaller turn from one direction to another, up to half a circle. */
function turnBetween(one: number, other: number): number {
  const turn = Math.abs(one - other)
  return Math.min(turn, 2 * Math.PI - turn)
}

/** Whether a point lies on the straight line between two others. */
function isBetween(a: Spot, point: Spot, b: Spot): boolean {
  return Math.abs(acrossAt(a, b, point.along) - point.across) < 1e-6
}

function acrossAt(a: Spot, b: Spot, along: number): number {
  const length = b.along - a.along
  return length === 0
    ? a.across
    : a.across + ((b.across - a.across) * (along - a.along)) / length
}

function distance(a: Spot, b: Spot): number {
  const along = b.along - a.along
  const across = b.across - a.across
  return Math.sqrt(along * along + across * across)
}

function routeCost({ points }: Route, met: Meetings): number {
  let cost = (points.length - 2) * BEND_COST + met.crossings * CROSSING_COST
  for (let at = 1; at < points.length; at++)
    cost += distance(points[at - 1], points[at])
  return cost
}

interface Meetings {
  /** Lines that the route crosses. */
  readonly crossings: number
  /** Longer stretches on top of another line. */
  readonly shared: number
}

/** Stops early once there are more meetings than `most` allows. */
function countMeetings(
  route: Route,
  others: readonly Line[],
  most?: Meetings
): Meetings {
  let crossings = 0
  let shared = 0
  for (const { route: other } of others) {
    if (
      other.low > route.high + SAME_LINE ||
      other.high < route.low - SAME_LINE
    )
      continue
    for (let at = 1; at < route.points.length; at++) {
      const a = route.points[at - 1]
      const b = route.points[at]
      const low = Math.min(a.along, b.along)
      const high = Math.max(a.along, b.along)
      const left = Math.min(a.across, b.across) - SAME_LINE
      const right = Math.max(a.across, b.across) + SAME_LINE
      for (let index = 1; index < other.points.length; index++) {
        const c = other.points[index - 1]
        const d = other.points[index]
        if (
          (c.across < left && d.across < left) ||
          (c.across > right && d.across > right)
        )
          continue
        // Both lines run along the ranks: compare them where both exist.
        const start = Math.max(low, Math.min(c.along, d.along))
        const end = Math.min(high, Math.max(c.along, d.along))
        if (start >= end) continue
        const before = acrossAt(a, b, start) - acrossAt(c, d, start)
        const after = acrossAt(a, b, end) - acrossAt(c, d, end)
        const nearest = Math.min(Math.abs(before), Math.abs(after))
        if (before * after < 0 && nearest > 1e-6) crossings++
        else if (
          end - start > SAME_LINE_LENGTH &&
          Math.max(Math.abs(before), Math.abs(after)) < SAME_LINE
        )
          shared++
      }
    }
    if (most && (crossings > most.crossings || shared > most.shared)) break
  }
  return { crossings, shared }
}

/** The cheapest way to one place in a rank. */
interface Way {
  readonly across: number
  readonly cost: number
  readonly before: Way | undefined
}

function cheapest(ways: readonly Way[], across: number, distance: number): Way {
  let best = ways[0]
  let cost = Infinity
  for (const way of ways) {
    const aside = across - way.across
    const next =
      way.cost +
      Math.sqrt(aside * aside + distance * distance) +
      (Math.abs(aside) > 1e-6 ? STEP_COST : 0)
    if (next < cost) {
      best = way
      cost = next
    }
  }
  return { across, cost, before: best }
}

/** Free stretches between the boxes of one rank. */
export function freeGaps(boxes: readonly Obstacle[]): Gap[] {
  const gaps: Gap[] = []
  let low = -Infinity
  for (const box of boxes) {
    if (box.low >= low) gaps.push({ low, high: box.low })
    low = Math.max(low, box.high)
  }
  gaps.push({ low, high: Infinity })
  return gaps
}

/** Places near a line where a route can pass a rank beside earlier routes. */
export function passages(
  gaps: readonly Gap[],
  used: readonly number[],
  line: number,
  spacing: number
): number[] {
  const places: number[] = []
  const next = firstIndex(gaps.length, (index) => gaps[index].high >= line)
  const near = Math.min(next, gaps.length - 1)
  for (
    let index = Math.max(0, near - NEAR_GAPS);
    index <= Math.min(gaps.length - 1, near + NEAR_GAPS);
    index++
  ) {
    const { low, high } = gaps[index]
    // Start at the side that is closest to the line and step away from it.
    const start = Math.max(low, Math.min(high, line))
    for (const direction of [1, -1]) {
      let place = start
      for (
        let at =
          direction > 0
            ? firstIndex(used.length, (item) => used[item] > start - spacing)
            : firstIndex(used.length, (item) => used[item] >= start + spacing) -
              1;
        at >= 0 &&
        at < used.length &&
        (used[at] - place) * direction < spacing - 1e-6;
        at += direction
      )
        place = used[at] + direction * spacing
      if (place >= low && place <= high && !places.includes(place))
        places.push(place)
    }
  }
  return places
}

/** Edges between other places of the same nodes do not share a way. */
export function portsOf(
  source: number | undefined,
  target: number | undefined
): readonly number[] {
  return [source, target].flatMap((port) => port ?? [])
}

function pairKey(edge: RankedEdge): string {
  const { sourceKey, targetKey, sourcePort, targetPort } = edge
  return JSON.stringify([
    ...(sourceKey < targetKey
      ? [sourceKey, targetKey]
      : [targetKey, sourceKey]),
    ...portsOf(sourcePort, targetPort)
  ])
}

export function collectRanks(obstacles: readonly Obstacle[]): Rank[] {
  const ranks: Rank[] = []
  for (const box of [...obstacles].sort(
    (a, b) => a.start + a.end - (b.start + b.end)
  )) {
    const rank = ranks[ranks.length - 1]
    // Dagre centers the nodes of a rank on one line.
    if (rank && (box.start + box.end) / 2 < rank.end) {
      rank.start = Math.min(rank.start, box.start)
      rank.end = Math.max(rank.end, box.end)
      rank.boxes.push(box)
    } else ranks.push({ start: box.start, end: box.end, boxes: [box] })
  }
  for (const rank of ranks) rank.boxes.sort((a, b) => a.low - b.low)
  return ranks
}

/** Index of the rank that contains this position, or -1 in a gap. */
export function rankAt(ranks: readonly Rank[], along: number): number {
  const index = firstIndex(ranks.length, (at) => ranks[at].end >= along)
  return index < ranks.length && ranks[index].start <= along ? index : -1
}

/**
 * Number of nodes that a segment touches, apart from the edge's own ends. This
 * runs thousands of times per layout, so it creates no objects or functions.
 */
function countBlocking(
  ranks: readonly Rank[],
  a: Spot,
  b: Spot,
  source: Obstacle,
  target: Obstacle,
  /** Enough nodes to stop at. */
  most = Infinity
): number {
  const isForward = a.along <= b.along
  const from = isForward ? a.along : b.along
  const to = isForward ? b.along : a.along
  const across = isForward ? a.across : b.across
  const slope =
    from === to ? 0 : ((isForward ? b.across : a.across) - across) / (to - from)
  let count = 0
  let at = 0
  for (let end = ranks.length; at < end;) {
    const middle = (at + end) >> 1
    if (ranks[middle].end > from) end = middle
    else at = middle + 1
  }
  for (; at < ranks.length && ranks[at].start < to; at += 1) {
    const { start, end, boxes } = ranks[at]
    // Where the segment enters and leaves the rank.
    const enter = across + slope * (Math.max(start, from) - from)
    const leave = across + slope * (Math.min(end, to) - from)
    const low = Math.min(enter, leave)
    const high = Math.max(enter, leave)
    let index = 0
    for (let last = boxes.length; index < last;) {
      const middle = (index + last) >> 1
      if (boxes[middle].high > low) last = middle
      else index = middle + 1
    }
    for (; index < boxes.length && boxes[index].low < high; index += 1) {
      const box = boxes[index]
      if (box.start >= to || box.end <= from) continue
      const first = across + slope * (Math.max(box.start, from) - from)
      const last = across + slope * (Math.min(box.end, to) - from)
      if (Math.min(first, last) >= box.high || Math.max(first, last) <= box.low)
        continue
      if (box.key === source.key || box.key === target.key) continue
      count += 1
      if (count >= most) return count
    }
  }
  return count
}

function firstIndex(length: number, matches: (index: number) => boolean) {
  let low = 0
  let high = length
  while (low < high) {
    const middle = (low + high) >> 1
    if (matches(middle)) high = middle
    else low = middle + 1
  }
  return low
}
