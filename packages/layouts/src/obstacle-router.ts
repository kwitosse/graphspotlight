import type { GraphId, Point } from '@graphspotlight/core'
import {
  createLayoutAbortError,
  type LayoutAbortReason
} from './abort-error.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import { resolveMeasuredNodes } from './no-overlap.js'
import {
  BoxIndex,
  RoutingWorkLimit,
  searchRoute,
  validRoute,
  type RoutingBox,
  type RoutingBudget,
  type UsedLine
} from './routing-grid.js'
import { separateRoutes, type SeparableRoute } from './routing-lanes.js'
import type {
  GraphLayout,
  LayoutEdgeRoute,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import {
  resolveObstacleRouterOptions,
  type ObstaclePortSide,
  type ObstacleRouterOptions,
  type ResolvedObstacleRouterOptions
} from './obstacle-router-options.js'
import { freezeLayoutResult } from './utils.js'

const sideNames: readonly ObstaclePortSide[] = [
  'top',
  'right',
  'bottom',
  'left'
]

/** Longest work between two chances for the page to respond. */
const YIELD_MS = 8

function sideIndex(side: ObstaclePortSide | undefined): number | undefined {
  if (side === undefined) return undefined
  const index = sideNames.indexOf(side)
  if (index < 0) throw new RangeError('Unknown obstacle port side.')
  return index
}

export interface ObstacleRoutingContext extends LayoutRunContext {
  readonly signal?: AbortSignal
}
export interface ObstacleEdgeDiagnostic {
  readonly id: GraphId
  readonly key: string
  readonly status: 'routed' | 'reused' | 'no-path' | 'work-limit'
}
export interface ObstacleRoutingDiagnostics {
  readonly edges: readonly ObstacleEdgeDiagnostic[]
  readonly segmentChecks: number
  readonly visited: number
}
interface CachedRoute {
  readonly identity: string
  readonly route: LayoutEdgeRoute
  readonly siblings: readonly string[]
}

/** Bounded, cancellable obstacle routing over measured world rectangles. */
export class ObstacleRouter<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'obstacle-router'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'required' as const,
    edgeRoutes: true,
    edgeRoutesByDefault: true,
    labelPlacements: false
  })
  readonly options: ResolvedObstacleRouterOptions
  private activeRun?: { stopped?: LayoutAbortReason }
  private disposed = false
  private cache = new Map<string, CachedRoute>()
  private groups = new Map<string, readonly string[]>()
  private diagnostics: ObstacleRoutingDiagnostics | null = null

  constructor(options: ObstacleRouterOptions = {}) {
    this.options = resolveObstacleRouterOptions(options)
  }

  getDiagnostics(): ObstacleRoutingDiagnostics | null {
    return this.diagnostics
  }
  cancel(): void {
    this.stop('cancelled')
  }
  dispose(): void {
    this.stop('destroyed')
    this.disposed = true
    this.cache.clear()
    this.groups.clear()
    this.diagnostics = null
  }

  private stop(reason: LayoutAbortReason): void {
    if (this.activeRun) this.activeRun.stopped = reason
    this.activeRun = undefined
  }

  async run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: ObstacleRoutingContext
  ): Promise<LayoutResult> {
    if (this.disposed) throw new Error('ObstacleRouter has been disposed.')
    this.stop('superseded')
    const run: { stopped?: LayoutAbortReason } = (this.activeRun = {})
    const signal = context?.signal
    const check = () => {
      if (run.stopped || signal?.aborted)
        throw createLayoutAbortError(
          'Obstacle routing was cancelled or superseded.',
          run.stopped ?? 'cancelled'
        )
    }
    check()
    if (context?.output?.edgeRoutes === 'ignore')
      return freezeLayoutResult(
        [],
        snapshot.bounds,
        context.geometry?.provenance
      )
    if (!context?.geometry)
      throw new Error('Obstacle routing requires measured node geometry.')
    const geometry = freezeLayoutGeometrySnapshot(context.geometry)
    const positions = snapshot.nodes.map((node) => {
      if (node.position === null)
        throw new Error('Obstacle routing requires positioned nodes.')
      return { id: node.id, key: node.key, position: node.position }
    })
    if (geometry.nodes.length !== snapshot.nodes.length)
      throw new Error('Obstacle routing requires complete node geometry.')
    const measured = resolveMeasuredNodes(
      snapshot,
      { positions, bounds: snapshot.bounds },
      geometry
    )
    const boxes: RoutingBox[] = measured.map((node) => {
      const box = {
        key: node.key,
        center: Object.freeze({ ...node.position }),
        left:
          node.position.x -
          node.size.width / 2 -
          node.padding.left -
          this.options.clearance,
        right:
          node.position.x +
          node.size.width / 2 +
          node.padding.right +
          this.options.clearance,
        top:
          node.position.y -
          node.size.height / 2 -
          node.padding.top -
          this.options.clearance,
        bottom:
          node.position.y +
          node.size.height / 2 +
          node.padding.bottom +
          this.options.clearance
      }
      if (
        ![box.left, box.right, box.top, box.bottom].every(Number.isFinite) ||
        (node.size.width +
          node.padding.left +
          node.padding.right +
          this.options.clearance * 2 >
          0 &&
          box.left === box.right) ||
        (node.size.height +
          node.padding.top +
          node.padding.bottom +
          this.options.clearance * 2 >
          0 &&
          box.top === box.bottom)
      )
        throw new RangeError('Routing bounds are not representable.')
      return Object.freeze(box)
    })
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    for (const box of boxes) {
      minX = Math.min(minX, box.left)
      maxX = Math.max(maxX, box.right)
      minY = Math.min(minY, box.top)
      maxY = Math.max(maxY, box.bottom)
    }
    if (
      boxes.length &&
      (!Number.isFinite(maxX - minX) || !Number.isFinite(maxY - minY))
    )
      throw new RangeError('Routing coordinate span is not finite.')
    const index = new BoxIndex(boxes)
    const byKey = new Map(boxes.map((box) => [box.key, box]))
    const edges = snapshot.edges
      .map((edge) => {
        const sides = this.options.portSides?.(edge.id)
        return {
          sourceSide: sideIndex(sides?.source),
          targetSide: sideIndex(sides?.target),
          id: edge.id,
          key: edge.key,
          sourceKey: edge.sourceKey,
          targetKey: edge.targetKey
        }
      })
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    const groups = new Map<string, string[]>()
    for (const edge of edges) {
      if (!byKey.has(edge.sourceKey) || !byKey.has(edge.targetKey))
        throw new Error('Routing edge has unknown endpoint.')
      const pair = JSON.stringify([edge.sourceKey, edge.targetKey].sort())
      const group = groups.get(pair) ?? []
      group.push(edge.key)
      groups.set(pair, group)
    }
    const nextGroups = new Map<string, readonly string[]>()
    for (const [pair, keys] of groups) {
      const previous = this.groups.get(pair)
      nextGroups.set(
        pair,
        previous?.length === keys.length &&
          keys.every((key, index) => key === previous[index])
          ? previous
          : Object.freeze(keys)
      )
    }
    let yielded = 0
    const budget: RoutingBudget = {
      checks: 0,
      visited: 0,
      maxChecks: this.options.maxSegmentChecks,
      maxVisited: this.options.maxVisited,
      maxGridPoints: this.options.maxGridPoints,
      checkpoint: async () => {
        check()
        if (performance.now() - yielded < YIELD_MS) return
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
        yielded = performance.now()
        check()
      }
    }
    const jobs = edges.map((edge) => {
      const source = byKey.get(edge.sourceKey)!,
        target = byKey.get(edge.targetKey)!
      return {
        edge,
        source,
        target,
        siblings: nextGroups.get(
          JSON.stringify([edge.sourceKey, edge.targetKey].sort())
        )!,
        identity: JSON.stringify([
          edge.id,
          source,
          target,
          edge.sourceSide,
          edge.targetSide
        ]),
        length:
          Math.abs(source.center.x - target.center.x) +
          Math.abs(source.center.y - target.center.y),
        status: 'no-path' as ObstacleEdgeDiagnostic['status'],
        route: undefined as LayoutEdgeRoute | undefined
      }
    })
    type Job = (typeof jobs)[number]
    const used: UsedLine[] = []
    const use = ({ edge }: Job, points: readonly Point[]) => {
      for (let at = 1; at < points.length; at++)
        used.push({
          ends: edge,
          a: points[at - 1],
          b: points[at],
          fixed: at === 1 || at === points.length - 1
        })
    }
    const attempt = async (job: Job, work: () => void | Promise<void>) => {
      check()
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
    await budget.checkpoint()
    // Accepted routes stay where they are. New routes go around them.
    const open: Job[] = []
    for (const [count, job] of jobs.entries()) {
      const { edge, source, target } = job
      const cached = this.cache.get(edge.key)
      if (cached?.identity === job.identity && cached.siblings === job.siblings)
        await attempt(job, () => {
          if (!validRoute(cached.route.points, source, target, index, budget))
            return
          job.route = cached.route
          job.status = 'reused'
          use(job, cached.route.points)
        })
      if (!job.route) open.push(job)
      if (count % 16 === 15) await budget.checkpoint()
    }
    // Short edges have the fewest ways to go, so they choose first.
    open.sort((a, b) => a.length - b.length)
    const found: (SeparableRoute & { readonly job: Job })[] = []
    for (const job of open) {
      const { edge, source, target, siblings } = job
      job.status = 'no-path'
      await attempt(job, async () => {
        const points = await searchRoute({
          source,
          target,
          boxes: index,
          used,
          budget,
          lane: siblings.indexOf(edge.key),
          sourceSide: edge.sourceSide,
          targetSide: edge.targetSide
        })
        if (!points || !validRoute(points, source, target, index, budget))
          return
        job.status = 'routed'
        use(job, points)
        found.push({ job, ends: edge, points })
      })
      if (found.length % 16 === 0) await budget.checkpoint()
    }
    const separated = separateRoutes(
      found,
      jobs.flatMap(({ edge, route }) =>
        route ? [{ ends: edge, points: route.points }] : []
      ),
      index,
      this.options.laneSpacing,
      budget
    )
    found.forEach(({ job, points }, at) => {
      const { edge, source, target } = job
      let final = separated[at]
      try {
        if (!validRoute(final, source, target, index, budget)) final = points
      } catch (error) {
        if (!(error instanceof RoutingWorkLimit)) throw error
        final = points
      }
      job.route = Object.freeze({
        id: edge.id,
        key: edge.key,
        kind: 'polyline',
        points: final
      })
    })
    const nextCache = new Map<string, CachedRoute>()
    const diagnostics: ObstacleEdgeDiagnostic[] = []
    const routes: LayoutEdgeRoute[] = []
    for (const { edge, identity, siblings, route, status } of jobs) {
      diagnostics.push(Object.freeze({ id: edge.id, key: edge.key, status }))
      if (!route) continue
      routes.push(route)
      nextCache.set(edge.key, { identity, route, siblings })
    }
    const bounds =
      snapshot.bounds === null ? null : Object.freeze({ ...snapshot.bounds })
    check()
    this.cache = nextCache
    this.groups = nextGroups
    this.diagnostics = Object.freeze({
      edges: Object.freeze(diagnostics),
      segmentChecks: budget.checks,
      visited: budget.visited
    })
    return Object.freeze({
      ...freezeLayoutResult([], bounds, geometry.provenance),
      edgeRoutes: Object.freeze({
        mode: 'replace' as const,
        items: Object.freeze(routes)
      })
    })
  }
}

/**
 * Creates a layout that keeps the node positions and routes the edges around
 * the measured nodes.
 */
export function createObstacleRouter<NodeData = unknown, EdgeData = unknown>(
  options: ObstacleRouterOptions = {}
): ObstacleRouter<NodeData, EdgeData> {
  return new ObstacleRouter<NodeData, EdgeData>(options)
}
