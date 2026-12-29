import type { GraphId, Point } from '@graphspotlight/core'
import type {
  ObstaclePortSide,
  ObstacleRouterOptions,
  ResolvedObstacleRouterOptions
} from './obstacle-router-options.js'
import {
  RoutingWorkLimit,
  UsedLines,
  searchRoute,
  validRoute,
  type BoxIndex,
  type RoutingBox,
  type RoutingBudget,
  type RoutingEnds,
  type SharedRoute
} from './routing-grid.js'
import { routeCurves } from './routing-curves.js'
import {
  separateRoutes,
  straightenEnds,
  type SeparableRoute
} from './routing-lanes.js'
import { drawDiagonals, withCorners } from './routing-diagonals.js'
import { isClearSlant } from './routing-slants.js'
import type { LineGroups } from './shared-lines.js'
import type { LayoutEdgeRoute, LayoutPadding, LayoutSize } from './types.js'

const sideNames: readonly ObstaclePortSide[] = [
  'top',
  'right',
  'bottom',
  'left'
]

/** Without a limit of the application, each edge adds this much to the limits. */
const VISITED_PER_EDGE = 1000
const CHECKS_PER_EDGE = 5000
/** Enough for a search over a whole picture with about 200 nodes. */
const GRID_POINTS = 160_000

/** Routes to finish between two looks at the clock. */
const BATCH = 32

/** Longest work between two chances for the page to respond. */
const YIELD_MS = 8

function sideIndex(side: ObstaclePortSide | undefined): number | undefined {
  if (side === undefined) return undefined
  const index = sideNames.indexOf(side)
  if (index < 0) throw new RangeError('Unknown obstacle port side.')
  return index
}

export interface RoutedEdge extends RoutingEnds {
  readonly id: GraphId
  readonly key: string
  readonly sourceSide: number | undefined
  readonly targetSide: number | undefined
}

/** One edge that needs a route, and what became of it. */
export interface RouteJob {
  readonly edge: RoutedEdge
  readonly source: RoutingBox
  readonly target: RoutingBox
  /** All edges between the same two nodes, in a fixed order. */
  readonly siblings: readonly string[]
  readonly length: number
  status: 'routed' | 'reused' | 'no-path' | 'work-limit'
  route: LayoutEdgeRoute | undefined
}

/** The edge with its fixed sides, which the application may choose. */
export function readRoutedEdge(
  { id, key, sourceKey, targetKey }: Omit<RoutedEdge, `${string}Side`>,
  { portSides }: Pick<ResolvedObstacleRouterOptions, 'portSides'>,
  groups?: LineGroups
): RoutedEdge {
  const sides = portSides?.(id)
  return {
    sourceSide: sideIndex(sides?.source),
    targetSide: sideIndex(sides?.target),
    id,
    key,
    sourceKey,
    targetKey,
    ...groups
  }
}

/** The route over the bends that the application has set, if there are any. */
export function readFixedRoute(
  { id, key }: Pick<RoutedEdge, 'id' | 'key'>,
  source: Point,
  target: Point,
  { fixedBends }: Pick<ResolvedObstacleRouterOptions, 'fixedBends'>
): LayoutEdgeRoute | undefined {
  const bends = fixedBends?.(id)
  // A loop without bends would be a point.
  if (!bends || (source === target && bends.length === 0)) return undefined
  const points = [source, ...bends, target].map(({ x, y }) => {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new RangeError('Fixed bends must be finite points.')
    return Object.freeze({ x, y })
  })
  return Object.freeze({
    id,
    key,
    kind: 'polyline',
    points: Object.freeze(points)
  })
}

/** The same key for all edges between two nodes, in both directions. */
export function pairOf({ sourceKey, targetKey }: RoutingEnds): string {
  return JSON.stringify([sourceKey, targetKey].sort())
}

export function createRouteJob(
  edge: RoutedEdge,
  source: RoutingBox,
  target: RoutingBox,
  siblings: readonly string[]
): RouteJob {
  return {
    edge,
    source,
    target,
    siblings,
    length:
      Math.abs(source.center.x - target.center.x) +
      Math.abs(source.center.y - target.center.y),
    status: 'no-path',
    route: undefined
  }
}

/** The measured node with its padding and the clearance around it. */
export function createRoutingBox(
  node: {
    readonly key: string
    readonly position: Point
    readonly size: LayoutSize
    readonly padding: LayoutPadding
  },
  clearance: number
): RoutingBox {
  const { key, position, size, padding } = node
  const box = {
    key,
    center: Object.freeze({ ...position }),
    half: Object.freeze({ x: size.width / 2, y: size.height / 2 }),
    left: position.x - size.width / 2 - padding.left - clearance,
    right: position.x + size.width / 2 + padding.right + clearance,
    top: position.y - size.height / 2 - padding.top - clearance,
    bottom: position.y + size.height / 2 + padding.bottom + clearance
  }
  if (
    ![box.left, box.right, box.top, box.bottom].every(Number.isFinite) ||
    (size.width + padding.left + padding.right + clearance * 2 > 0 &&
      box.left === box.right) ||
    (size.height + padding.top + padding.bottom + clearance * 2 > 0 &&
      box.top === box.bottom)
  )
    throw new RangeError('Routing bounds are not representable.')
  return Object.freeze(box)
}

/** The work limits for this many edges, unless the application has set its own. */
export function limitsFor(
  resolved: ResolvedObstacleRouterOptions,
  given: ObstacleRouterOptions,
  edges: number
): ResolvedObstacleRouterOptions {
  return {
    ...resolved,
    maxGridPoints: given.maxGridPoints ?? GRID_POINTS,
    maxVisited:
      given.maxVisited ??
      Math.max(resolved.maxVisited, edges * VISITED_PER_EDGE),
    maxSegmentChecks:
      given.maxSegmentChecks ??
      Math.max(resolved.maxSegmentChecks, edges * CHECKS_PER_EDGE)
  }
}

/** Browsers wait 4 ms for each timer, so newer ones offer a way without that. */
function letPageRespond(): Promise<void> {
  const { scheduler } = globalThis as {
    scheduler?: { yield?: () => Promise<void> }
  }
  return (
    scheduler?.yield?.() ?? new Promise((resolve) => setTimeout(resolve, 0))
  )
}

/** Counts the work of one run and lets the page respond in between. */
export function createRoutingBudget(
  options: ResolvedObstacleRouterOptions,
  check: () => void
): RoutingBudget {
  let yielded = performance.now()
  return {
    checks: 0,
    visited: 0,
    maxChecks: options.maxSegmentChecks,
    maxVisited: options.maxVisited,
    maxGridPoints: options.maxGridPoints,
    checkpoint: async () => {
      check()
      if (performance.now() - yielded < YIELD_MS) return
      await letPageRespond()
      yielded = performance.now()
      check()
    }
  }
}

/** Runs one step for an edge, which misses out when the work limit is reached. */
export async function attemptRoute(
  job: RouteJob,
  budget: RoutingBudget,
  work: () => void | Promise<void>
): Promise<void> {
  try {
    if (
      budget.checks >= budget.maxChecks ||
      budget.visited >= budget.maxVisited
    )
      throw new RoutingWorkLimit()
    await work()
  } catch (error) {
    if (!(error instanceof RoutingWorkLimit)) throw error
    job.status = 'work-limit'
  }
}

/** The routes of each shared line so far. */
class SharedRoutes {
  private readonly lines = new Map<string, SharedRoute[]>()

  /** The routes that this edge can join. */
  of(ends: RoutingEnds, end: 'source' | 'target'): readonly SharedRoute[] {
    const group = ends[`${end}Group`]
    return (group !== undefined && this.lines.get(group)) || []
  }

  add(ends: RoutingEnds, points: readonly Point[]): void {
    for (const [group, way] of [
      [ends.sourceGroup, [...points].reverse()],
      [ends.targetGroup, points]
    ] as const) {
      if (group === undefined) continue
      const lines = this.lines.get(group) ?? []
      this.lines.set(group, lines)
      let common = 0
      for (const { points: other } of lines) {
        let same = 0
        while (
          same < Math.min(other.length, way.length) &&
          other[other.length - 1 - same].x === way[way.length - 1 - same].x &&
          other[other.length - 1 - same].y === way[way.length - 1 - same].y
        )
          same++
        common = Math.max(common, same)
      }
      // Behind the first common corner, others have the same way already.
      lines.push({ points: way, own: way.length - Math.max(1, common) })
    }
  }
}

/**
 * Finds a way for each of these edges around the boxes. Routes that are already
 * `placed` stay where they are, and the new ones keep a distance from them.
 */
export async function routeJobs(
  open: RouteJob[],
  placed: readonly SeparableRoute[],
  index: BoxIndex,
  {
    laneSpacing,
    ends,
    lines
  }: Pick<ResolvedObstacleRouterOptions, 'laneSpacing' | 'ends' | 'lines'>,
  budget: RoutingBudget
): Promise<void> {
  if (lines === 'curved')
    return routeCurves(open, placed, index, laneSpacing, budget)
  const separate = ends === 'separate' && laneSpacing > 0
  const used = new UsedLines(index)
  const use = ({ ends, points, sourceRoom, targetRoom }: SeparableRoute) => {
    for (let at = 1; at < points.length; at++) {
      const a = points[at - 1],
        b = points[at]
      // The grid has no place for a slanted line.
      if (a.x !== b.x && a.y !== b.y) continue
      used.add({
        ends,
        a,
        b,
        fixed:
          (at === 1 && !sourceRoom) || (at === points.length - 1 && !targetRoom)
      })
    }
  }
  // The search only knows right angles.
  const square =
    lines === 'octilinear'
      ? placed.map((route) => ({
          ...route,
          points: withCorners(route.points)
        }))
      : placed
  square.forEach(use)
  const shared = new SharedRoutes()
  for (const { ends, points } of square) shared.add(ends, points)
  // Short edges have the fewest ways to go, so they choose first.
  open.sort((a, b) => a.length - b.length)
  const found: (SeparableRoute & {
    readonly job: RouteJob
    readonly direct: readonly Point[]
  })[] = []
  for (const job of open) {
    const { edge, source, target, siblings } = job
    job.status = 'no-path'
    await budget.checkpoint()
    await attemptRoute(job, budget, async () => {
      const points = await searchRoute({
        source,
        target,
        ends: edge,
        sourceLines: shared.of(edge, 'source'),
        targetLines: shared.of(edge, 'target'),
        boxes: index,
        used,
        separate,
        budget,
        lane: siblings.indexOf(edge.key),
        sourceSide: edge.sourceSide,
        targetSide: edge.targetSide
      })
      if (!points || !validRoute(points, source, target, index, budget)) return
      job.status = 'routed'
      // A side that the application has chosen keeps its middle.
      const sourceRoom =
        separate && edge.sourceSide === undefined ? source : undefined
      const targetRoom =
        separate && edge.targetSide === undefined ? target : undefined
      const route = {
        job,
        ends: edge,
        direct: points,
        points: separate
          ? straightenEnds(
              {
                ends: edge,
                points,
                // A shared line keeps its place until all of its edges have it.
                sourceRoom: edge.sourceGroup ? undefined : sourceRoom,
                targetRoom: edge.targetGroup ? undefined : targetRoom
              },
              index,
              budget
            )
          : points,
        sourceRoom,
        targetRoom
      }
      use(route)
      shared.add(edge, route.points)
      found.push(route)
    })
  }
  const separated = await separateRoutes(
    found,
    square,
    index,
    laneSpacing,
    separate,
    budget
  )
  for (const [at, { job, direct }] of found.entries()) {
    if (at % BATCH === 0) await budget.checkpoint()
    const { edge, source, target } = job
    let final = separated[at]
    try {
      if (!validRoute(final, source, target, index, budget)) final = direct
    } catch (error) {
      if (!(error instanceof RoutingWorkLimit)) throw error
      final = direct
    }
    job.route = Object.freeze({
      id: edge.id,
      key: edge.key,
      kind: 'polyline',
      points: final
    })
  }
  if (lines === 'octilinear')
    await turnAtHalfAngles(found, placed, index, laneSpacing, separate, budget)
}

async function turnAtHalfAngles(
  found: readonly { readonly job: RouteJob }[],
  placed: readonly SeparableRoute[],
  index: BoxIndex,
  laneSpacing: number,
  separate: boolean,
  budget: RoutingBudget
): Promise<void> {
  const jobs = found.flatMap(({ job }) => (job.route ? [job] : []))
  const work = drawDiagonals(
    jobs.map(({ edge, source, target, route }) => ({
      ends: edge,
      points: route!.points,
      source,
      target
    })),
    {
      placed,
      spacing: laneSpacing,
      separate,
      isClear(a, b) {
        try {
          return isClearSlant(a, b, [], index, budget)
        } catch (error) {
          // Without the checks, the right angle stays.
          if (error instanceof RoutingWorkLimit) return false
          throw error
        }
      }
    }
  )
  for (;;) {
    const { done, value } = work.next()
    if (done) {
      value.forEach((points, at) => {
        jobs[at].route = Object.freeze({ ...jobs[at].route!, points })
      })
      return
    }
    await budget.checkpoint()
  }
}
