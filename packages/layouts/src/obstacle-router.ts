import type { GraphId } from '@graphspotlight/core'
import {
  createLayoutAbortError,
  type LayoutAbortReason
} from './abort-error.js'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import { resolveMeasuredNodes } from './no-overlap.js'
import { BoxIndex, validRoute } from './routing-grid.js'
import type { SeparableRoute } from './routing-lanes.js'
import { isClearPath } from './routing-slants.js'
import { attemptRoute, type RouteJob } from './routing-job.js'
import {
  createRouteJob,
  createRoutingBox,
  createRoutingBudget,
  limitsFor,
  pairOf,
  readFixedRoute,
  readRoutedEdge,
  routeJobs
} from './routing-search.js'
import { groupEdges, normalizeSharedLines } from './shared-lines.js'
import type {
  GraphLayout,
  LayoutEdgeRoute,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import {
  resolveObstacleRouterOptions,
  type ObstacleRouterOptions,
  type ResolvedObstacleRouterOptions
} from './obstacle-router-options.js'
import { freezeLayoutResult } from './utils.js'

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
/** Edges to prepare or finish between two looks at the clock. */
const BATCH = 256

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
  private readonly given: ObstacleRouterOptions
  private disposed = false
  private cache = new Map<string, CachedRoute>()
  private groups = new Map<string, readonly string[]>()
  private diagnostics: ObstacleRoutingDiagnostics | null = null

  constructor(options: ObstacleRouterOptions = {}) {
    const { lines, sharedLines } = options
    if (![undefined, 'orthogonal', 'curved', 'octilinear'].includes(lines))
      throw new TypeError('lines must be orthogonal, curved or octilinear.')
    this.given = {
      ...options,
      ...(sharedLines && {
        sharedLines: normalizeSharedLines(sharedLines, 'Router')
      })
    }
    this.options = resolveObstacleRouterOptions(this.given)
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
    const boxes = measured.map((node) =>
      createRoutingBox(node, this.options.clearance)
    )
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
    const lines = groupEdges(snapshot.edges, this.options.sharedLines)
    const edges = snapshot.edges
      .map((edge) => readRoutedEdge(edge, this.options, lines.get(edge.key)))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    const fixed = new Map<string, LayoutEdgeRoute>()
    const groups = new Map<string, string[]>()
    for (const edge of edges) {
      if (!byKey.has(edge.sourceKey) || !byKey.has(edge.targetKey))
        throw new Error('Routing edge has unknown endpoint.')
      const kept = readFixedRoute(
        edge,
        byKey.get(edge.sourceKey)!.center,
        byKey.get(edge.targetKey)!.center,
        this.options
      )
      if (kept) fixed.set(edge.key, kept)
      const pair = pairOf(edge)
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
    const budget = createRoutingBudget(
      limitsFor(this.options, this.given, edges.length),
      check
    )
    const jobs: (RouteJob & { readonly identity: string })[] = []
    for (const [count, edge] of edges.entries()) {
      if (count % BATCH === 0) await budget.checkpoint()
      const source = byKey.get(edge.sourceKey)!,
        target = byKey.get(edge.targetKey)!
      jobs.push({
        ...createRouteJob(edge, source, target, nextGroups.get(pairOf(edge))!),
        identity: JSON.stringify([
          edge.id,
          source,
          target,
          edge.sourceSide,
          edge.targetSide,
          edge.sourceGroup,
          edge.targetGroup
        ])
      })
    }
    await budget.checkpoint()
    // Accepted routes stay where they are. New routes go around them.
    const open: RouteJob[] = []
    const placed: SeparableRoute[] = []
    for (const [count, job] of jobs.entries()) {
      const { edge, source, target } = job
      const kept = fixed.get(edge.key)
      const cached = this.cache.get(edge.key)
      if (kept) {
        job.route = kept
        job.status = 'reused'
        placed.push({ ends: edge, points: kept.points })
      } else if (
        cached?.identity === job.identity &&
        cached.siblings === job.siblings
      )
        await attemptRoute(job, budget, () => {
          const { points } = cached.route
          const fits =
            (this.options.lines ?? 'orthogonal') === 'orthogonal'
              ? validRoute
              : isClearPath
          if (!fits(points, source, target, index, budget)) return
          job.route = cached.route
          job.status = 'reused'
          placed.push({ ends: edge, points: cached.route.points })
        })
      if (!job.route) open.push(job)
      if (count % 16 === 15) await budget.checkpoint()
    }
    await routeJobs(open, placed, index, this.options, budget)
    const nextCache = new Map<string, CachedRoute>()
    const diagnostics: ObstacleEdgeDiagnostic[] = []
    const routes: LayoutEdgeRoute[] = []
    for (const [count, job] of jobs.entries()) {
      if (count % BATCH === 0) await budget.checkpoint()
      const { edge, identity, siblings, route, status } = job
      diagnostics.push(Object.freeze({ id: edge.id, key: edge.key, status }))
      if (!route) continue
      routes.push(route)
      // Without its fixed bends, the edge looks for a way of its own again.
      if (!fixed.has(edge.key))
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
