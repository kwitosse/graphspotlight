import type { GraphId, Point } from '@graphspotlight/core'
import { freezeLayoutGeometrySnapshot } from './geometry.js'
import { resolveMeasuredNodes } from './no-overlap.js'
import {
  anchors,
  RoutingWorkLimit,
  searchRoute,
  simplifyRoute,
  validRoute,
  type RoutingBox,
  type RoutingBudget
} from './routing-grid.js'
import type {
  GraphLayout,
  LayoutEdgeRoute,
  LayoutInput,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import { freezeLayoutResult } from './utils.js'

export type ObstaclePortSide = 'top' | 'right' | 'bottom' | 'left'

export interface ObstaclePortSides {
  readonly source?: ObstaclePortSide
  readonly target?: ObstaclePortSide
}

const sideNames: readonly ObstaclePortSide[] = [
  'top',
  'right',
  'bottom',
  'left'
]

function sideIndex(side: ObstaclePortSide | undefined): number | undefined {
  if (side === undefined) return undefined
  const index = sideNames.indexOf(side)
  if (index < 0) throw new RangeError('Unknown obstacle port side.')
  return index
}

export interface ObstacleRouterOptions {
  /** Resolve application-owned constraints once per edge at the start of each run. */
  readonly portSides?: (edgeId: GraphId) => ObstaclePortSides | undefined
  readonly clearance?: number
  readonly laneSpacing?: number
  readonly maxGridPoints?: number
  readonly maxVisited?: number
  readonly maxSegmentChecks?: number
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
    labelPlacements: false
  })
  readonly options: Required<Omit<ObstacleRouterOptions, 'portSides'>> &
    Pick<ObstacleRouterOptions, 'portSides'>
  private generation = 0
  private disposed = false
  private cache = new Map<string, CachedRoute>()
  private groups = new Map<string, readonly string[]>()
  private diagnostics: ObstacleRoutingDiagnostics | null = null

  constructor(options: ObstacleRouterOptions = {}) {
    this.options = Object.freeze({
      ...options,
      clearance: options.clearance ?? 8,
      laneSpacing: options.laneSpacing ?? 12,
      maxGridPoints: options.maxGridPoints ?? 40000,
      maxVisited: options.maxVisited ?? 100000,
      maxSegmentChecks: options.maxSegmentChecks ?? 2000000
    })
    for (const field of ['clearance', 'laneSpacing'] as const) {
      if (!Number.isFinite(this.options[field]) || this.options[field] < 0)
        throw new RangeError(`${field} must be nonnegative and finite.`)
    }
    for (const field of [
      'maxGridPoints',
      'maxVisited',
      'maxSegmentChecks'
    ] as const) {
      if (!Number.isSafeInteger(this.options[field]) || this.options[field] < 1)
        throw new RangeError(`${field} must be a positive safe integer.`)
    }
  }

  getDiagnostics(): ObstacleRoutingDiagnostics | null {
    return this.diagnostics
  }
  cancel(): void {
    this.generation++
  }
  dispose(): void {
    this.cancel()
    this.disposed = true
    this.cache.clear()
    this.groups.clear()
    this.diagnostics = null
  }

  async run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: ObstacleRoutingContext
  ): Promise<LayoutResult> {
    if (this.disposed) throw new Error('ObstacleRouter has been disposed.')
    const generation = ++this.generation
    const signal = context?.signal
    const check = () => {
      if (generation !== this.generation || signal?.aborted || this.disposed) {
        const error = new Error('Obstacle routing was cancelled or superseded.')
        error.name = 'AbortError'
        throw error
      }
    }
    check()
    if (context?.output?.edgeRoutes === 'ignore')
      return freezeLayoutResult([], snapshot.bounds)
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
    const lanes = new Map<string, number>()
    for (const edge of edges) {
      if (!byKey.has(edge.sourceKey) || !byKey.has(edge.targetKey))
        throw new Error('Routing edge has unknown endpoint.')
      const pair = JSON.stringify([edge.sourceKey, edge.targetKey].sort())
      const group = groups.get(pair) ?? []
      lanes.set(edge.key, group.length)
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
    const budget: RoutingBudget = {
      checks: 0,
      visited: 0,
      maxChecks: this.options.maxSegmentChecks,
      maxVisited: this.options.maxVisited,
      maxGridPoints: this.options.maxGridPoints,
      gridTooLarge:
        new Set(boxes.flatMap((box) => [box.left, box.right])).size *
          new Set(boxes.flatMap((box) => [box.top, box.bottom])).size >
        this.options.maxGridPoints,
      checkpoint: async () => {
        check()
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
        check()
      }
    }
    const nextCache = new Map<string, CachedRoute>()
    const diagnostics: ObstacleEdgeDiagnostic[] = []
    const routes: LayoutEdgeRoute[] = []
    const bounds =
      snapshot.bounds === null ? null : Object.freeze({ ...snapshot.bounds })
    await budget.checkpoint()
    for (const edge of edges) {
      check()
      const source = byKey.get(edge.sourceKey)!,
        target = byKey.get(edge.targetKey)!
      const siblings = nextGroups.get(
        JSON.stringify([edge.sourceKey, edge.targetKey].sort())
      )!
      const lane = lanes.get(edge.key)!
      const identity = JSON.stringify([
        edge.id,
        source,
        target,
        edge.sourceSide,
        edge.targetSide
      ])
      let status: ObstacleEdgeDiagnostic['status'] = 'no-path'
      try {
        if (
          budget.checks >= budget.maxChecks ||
          budget.visited >= budget.maxVisited
        )
          throw new RoutingWorkLimit()
        const cached = this.cache.get(edge.key)
        let route: LayoutEdgeRoute | undefined
        if (
          cached?.identity === identity &&
          cached.siblings === siblings &&
          validRoute(cached.route.points, source, target, boxes, budget)
        ) {
          route = cached.route
          status = 'reused'
        } else {
          let points: readonly Point[] | null = null
          if (
            edge.sourceSide === undefined &&
            edge.targetSide === undefined &&
            (siblings.length > 1 || source.key === target.key)
          ) {
            const top = minY - this.options.laneSpacing * (lane + 1)
            const start = anchors(source)[0]
            const end =
              source.key === target.key
                ? anchors(target)[1]
                : anchors(target)[0]
            const candidate = simplifyRoute(
              source.key === target.key
                ? [
                    source.center,
                    start,
                    { x: start.x, y: top },
                    {
                      x: target.right + this.options.laneSpacing * (lane + 1),
                      y: top
                    },
                    {
                      x: target.right + this.options.laneSpacing * (lane + 1),
                      y: end.y
                    },
                    end,
                    target.center
                  ]
                : [
                    source.center,
                    start,
                    { x: start.x, y: top },
                    { x: end.x, y: top },
                    end,
                    target.center
                  ]
            )
            if (
              candidate.every(
                (point) => Number.isFinite(point.x) && Number.isFinite(point.y)
              ) &&
              validRoute(candidate, source, target, boxes, budget)
            )
              points = candidate
          }
          points ??= await searchRoute(
            source,
            target,
            boxes,
            budget,
            siblings.length > 1 ? lane : undefined,
            edge.sourceSide,
            edge.targetSide
          )
          if (points && validRoute(points, source, target, boxes, budget)) {
            route = Object.freeze({
              id: edge.id,
              key: edge.key,
              kind: 'polyline',
              points
            })
            status = 'routed'
          }
        }
        if (route) {
          routes.push(route)
          nextCache.set(edge.key, { identity, route, siblings })
        }
      } catch (error) {
        if (!(error instanceof RoutingWorkLimit)) throw error
        status = 'work-limit'
      }
      diagnostics.push(Object.freeze({ id: edge.id, key: edge.key, status }))
      if (diagnostics.length % 16 === 0) await budget.checkpoint()
    }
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

export function createObstacleRouter<NodeData = unknown, EdgeData = unknown>(
  options: ObstacleRouterOptions = {}
): ObstacleRouter<NodeData, EdgeData> {
  return new ObstacleRouter<NodeData, EdgeData>(options)
}
