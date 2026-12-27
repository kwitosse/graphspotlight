import type { GraphId, Point } from '@graphspotlight/core'
import type { ResolvedObstacleRouterOptions } from './obstacle-router-options.js'
import {
  BoxIndex,
  RoutingWorkLimit,
  spendCheck,
  type RoutingBox,
  type RoutingBudget,
  type RoutingEnds
} from './routing-grid.js'
import type { SeparableRoute } from './routing-lanes.js'
import {
  createRouteJob,
  createRoutingBox,
  createRoutingBudget,
  pairOf,
  readFixedRoute,
  readRoutedEdge,
  routeJobs,
  type RouteJob
} from './routing-search.js'
import type { LayoutEdgeRoute, LayoutPadding, LayoutSize } from './types.js'

/** A slanted line this close to a node still counts as clear. */
const NEAR = 4
/** The clearance where nodes are too close to each other for the usual one. */
const NARROW = 2
/** Share of right-angled lines from which the whole picture counts as such. */
const MOSTLY = 0.8

/** @internal */
export interface RerouteEdge extends RoutingEnds {
  readonly id: GraphId
  readonly key: string
}

/** @internal */
export interface ReroutePlace {
  readonly key: string
  readonly position: Point
}

/** @internal */
export interface RerouteNode extends ReroutePlace {
  readonly size: LayoutSize
  readonly padding: LayoutPadding
}

/** @internal */
export interface RerouteInput {
  readonly nodes: readonly RerouteNode[]
  readonly edges: readonly RerouteEdge[]
  /** The routes before the move. Those of moved nodes no longer fit. */
  readonly routes: readonly LayoutEdgeRoute[]
  /** The nodes that are no longer where the layout put them. */
  readonly movedKeys: ReadonlySet<string>
  /** How the edges looked that made way for a node. `null` is a direct line. */
  readonly earlier: ReadonlyMap<string, LayoutEdgeRoute | null>
  /** Draw right angles, and not the shortest lines. */
  readonly rightAngled: boolean
  readonly options: ResolvedObstacleRouterOptions
  /** Throws when nobody waits for the result any more. */
  readonly check: () => void
}

/** @internal */
export interface RerouteResult {
  readonly routes: readonly LayoutEdgeRoute[]
  readonly earlier: ReadonlyMap<string, LayoutEdgeRoute | null>
}

/**
 * Whether a picture draws its edges with right angles.
 *
 * @internal
 */
export function isRightAngledPicture(
  nodes: readonly ReroutePlace[],
  edges: readonly RerouteEdge[],
  routes: readonly LayoutEdgeRoute[]
): boolean {
  if (routes.length === 0) return false
  const slanted = (points: readonly Point[]) =>
    points.some(
      (point, at) =>
        at > 0 &&
        Math.abs(point.x - points[at - 1].x) > 1 &&
        Math.abs(point.y - points[at - 1].y) > 1
    )
  if (routes.some(({ points }) => slanted(points))) return false
  const routed = new Set(routes.map(({ key }) => key))
  const places = new Map(nodes.map(({ key, position }) => [key, position]))
  const direct = edges.filter(({ key, sourceKey, targetKey }) => {
    const [a, b] = [places.get(sourceKey), places.get(targetKey)]
    return !routed.has(key) && a && b && slanted([a, b])
  })
  return direct.length <= edges.length * (1 - MOSTLY)
}

/**
 * New routes for the edges of moved nodes, and for the edges that a moved node
 * now covers. All other routes stay. An edge that made way for a node goes back
 * once the node is gone. The engine loads this on demand for `rerouteOnDrag`.
 *
 * @internal
 */
export async function rerouteEdges({
  nodes,
  edges,
  routes,
  movedKeys,
  earlier: before,
  rightAngled,
  options,
  check
}: RerouteInput): Promise<RerouteResult> {
  const near = rightAngled
    ? options.clearance
    : Math.min(NEAR, options.clearance)
  const bodies = nodes.map((node) => createRoutingBox(node, near))
  const all = new BoxIndex(bodies)
  const moved = new BoxIndex(bodies.filter(({ key }) => movedKeys.has(key)))
  const byKey = new Map(bodies.map((box) => [box.key, box]))
  const budget = createRoutingBudget(options, check)
  const next = new Map(routes.map((route) => [route.key, route]))
  const earlier = new Map(before)
  const siblings = new Map<string, string[]>()
  const open: RerouteEdge[] = []

  await budget.checkpoint()
  for (const edge of edges) {
    const { key, sourceKey, targetKey } = edge
    const source = byKey.get(sourceKey)
    const target = byKey.get(targetKey)
    if (!source || !target) continue
    const fixed = readFixedRoute(edge, source.center, target.center, options)
    if (fixed) {
      next.set(key, fixed)
      earlier.delete(key)
      continue
    }
    const isLoop = source === target
    const hasMoved = movedKeys.has(sourceKey) || movedKeys.has(targetKey)
    const direct = [source.center, target.center]
    const isFree = (points: readonly Point[], index: BoxIndex) =>
      isClearPath(points, source, target, index, budget)

    const first = earlier.get(key)
    if (first !== undefined) {
      const isBack = first
        ? fits(first, source, target) && isFree(first.points, moved)
        : !hasMoved && isFree(direct, moved)
      if (isBack) {
        if (first) next.set(key, first)
        else next.delete(key)
        earlier.delete(key)
        continue
      }
      if (hasMoved) earlier.delete(key)
    }

    let route = next.get(key)
    if (isLoop) {
      if (!route) continue
      route = moveRoute(route, source.center)
      next.set(key, route)
    }
    if (route && fits(route, source, target)) {
      if (isFree(route.points, moved)) continue
      if (!earlier.has(key) && !hasMoved) earlier.set(key, route)
      open.push(edge)
      continue
    }
    next.delete(key)
    if (!hasMoved) {
      if (isFree(direct, moved)) continue
      if (!earlier.has(key)) earlier.set(key, null)
    } else if (!rightAngled && isFree(direct, all)) continue
    open.push(edge)
  }

  const ends = new Set(open.flatMap((edge) => [edge.sourceKey, edge.targetKey]))
  for (const edge of edges) {
    if (!ends.has(edge.sourceKey) || !ends.has(edge.targetKey)) continue
    const pair = pairOf(edge)
    const keys = siblings.get(pair)
    if (keys) keys.push(edge.key)
    else siblings.set(pair, [edge.key])
  }
  for (const keys of siblings.values()) keys.sort()

  let left = open
  for (const clearance of new Set([
    options.clearance,
    Math.min(NARROW, options.clearance)
  ])) {
    if (left.length === 0) break
    const boxes = nodes.map((node) => createRoutingBox(node, clearance))
    const index = new BoxIndex(boxes)
    const places = new Map(boxes.map((box) => [box.key, box]))
    const jobs = left.map((edge) =>
      createRouteJob(
        readRoutedEdge(edge, options),
        places.get(edge.sourceKey)!,
        places.get(edge.targetKey)!,
        siblings.get(pairOf(edge))!
      )
    )
    const waiting = new Set(left.map(({ key }) => key))
    const placed = edges.flatMap((edge): SeparableRoute[] => {
      const route = waiting.has(edge.key) ? undefined : next.get(edge.key)
      return route ? [{ ends: edge, points: route.points }] : []
    })
    await routeJobs(
      [...jobs],
      placed,
      index,
      rightAngled ? options : { laneSpacing: options.laneSpacing },
      budget
    )
    for (const job of jobs) {
      if (!job.route) continue
      const points = rightAngled
        ? job.route.points
        : shortenPath(job, index, budget)
      if (points.length > 2 || rightAngled)
        next.set(job.edge.key, Object.freeze({ ...job.route, points }))
      else next.delete(job.edge.key)
    }
    left = left.filter((_, at) => jobs[at].status === 'no-path')
  }
  check()
  return {
    routes: Object.freeze([...next.values()]),
    earlier
  }
}

function fits(
  { points }: LayoutEdgeRoute,
  source: RoutingBox,
  target: RoutingBox
): boolean {
  const last = points[points.length - 1]
  return (
    points[0].x === source.center.x &&
    points[0].y === source.center.y &&
    last.x === target.center.x &&
    last.y === target.center.y
  )
}

/** The loop at its node, wherever that is now. */
function moveRoute(route: LayoutEdgeRoute, center: Point): LayoutEdgeRoute {
  const [start] = route.points
  const x = center.x - start.x,
    y = center.y - start.y
  if (x === 0 && y === 0) return route
  const last = route.points.length - 1
  return Object.freeze({
    ...route,
    points: Object.freeze(
      route.points.map((point, at) =>
        Object.freeze(
          at === 0 || at === last
            ? { ...center }
            : { x: point.x + x, y: point.y + y }
        )
      )
    )
  })
}

/** Leaves out the bends that the lines do not need. */
function shortenPath(
  { route, source, target }: RouteJob,
  index: BoxIndex,
  budget: RoutingBudget
): readonly Point[] {
  const { points } = route!
  const last = points.length - 1
  const costs = [0]
  const before = [-1]
  try {
    for (let at = 1; at <= last; at++) {
      let best = Infinity
      let from = at - 1
      for (let other = at - 1; other >= 0; other--) {
        const a = points[other],
          b = points[at]
        const cost = costs[other] + Math.hypot(b.x - a.x, b.y - a.y)
        if (cost + index.unit >= best) continue
        const skip = [
          ...(other === 0 ? [source.key] : []),
          ...(at === last ? [target.key] : [])
        ]
        if (other < at - 1 && !isClearLine(a, b, skip, index, budget)) continue
        best = cost + index.unit
        from = other
      }
      costs.push(best)
      before.push(from)
    }
  } catch (error) {
    if (!(error instanceof RoutingWorkLimit)) throw error
    return points
  }
  const path: Point[] = []
  for (let at = last; at >= 0; at = before[at]) path.push(points[at])
  return Object.freeze(path.reverse())
}

/** Without work left, a line counts as clear, so that it stays as it is. */
function isClearPath(
  points: readonly Point[],
  source: RoutingBox,
  target: RoutingBox,
  index: BoxIndex,
  budget: RoutingBudget
): boolean {
  try {
    return points.every(
      (point, at) =>
        at === 0 ||
        isClearLine(
          points[at - 1],
          point,
          [
            ...(at === 1 ? [source.key] : []),
            ...(at === points.length - 1 ? [target.key] : [])
          ],
          index,
          budget
        )
    )
  } catch (error) {
    if (!(error instanceof RoutingWorkLimit)) throw error
    return true
  }
}

function isClearLine(
  a: Point,
  b: Point,
  skip: readonly string[],
  index: BoxIndex,
  budget: RoutingBudget
): boolean {
  if (index.boxes.length === 0) return true
  spendCheck(budget)
  return index
    .near(
      Math.min(a.x, b.x),
      Math.min(a.y, b.y),
      Math.max(a.x, b.x),
      Math.max(a.y, b.y)
    )
    .every((box) => {
      spendCheck(budget)
      return skip.includes(box.key) || !crossesBox(a, b, box)
    })
}

/** Whether a line goes through the inside of a box. Its sides are free. */
function crossesBox(a: Point, b: Point, box: RoutingBox): boolean {
  let start = 0,
    end = 1
  for (const [from, to, low, high] of [
    [a.x, b.x, box.left, box.right],
    [a.y, b.y, box.top, box.bottom]
  ]) {
    const length = to - from
    if (length === 0) {
      if (from <= low || from >= high) return false
      continue
    }
    const first = (low - from) / length,
      second = (high - from) / length
    start = Math.max(start, Math.min(first, second))
    end = Math.min(end, Math.max(first, second))
  }
  return end - start > 1e-9
}
