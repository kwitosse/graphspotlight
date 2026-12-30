import type { Point } from '@graphspotlight/core'

import { isDue, runInSlices, type Work } from './slices.js'
import {
  runLayout,
  type GraphLayout,
  type LayoutEdgeRoute,
  type LayoutInput,
  type LayoutResult,
  type LayoutRunContext
} from './types.js'
import { moveBounds } from './utils.js'

/** How many nodes find a new place together. Small groups move the least. */
const SIZES = [6, 12, 24]

export interface TidyLayoutOptions {
  /**
   * How far all nodes may move on average, as a share of the mean edge length.
   * Defaults to 0.3.
   */
  readonly maxMove?: number
  /**
   * How many arrangements one run may try. It stops at the first one that is
   * better. Defaults to 90.
   */
  readonly maxTrials?: number
}

/** What one run has changed. */
export interface TidyLayoutReport {
  readonly crossingsBefore: number
  /** Equal to `crossingsBefore` when the run found nothing better. */
  readonly crossingsAfter: number
}

export interface TidyLayout<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphLayout<NodeData, EdgeData> {
  /** About the last run that is complete. */
  readonly report: TidyLayoutReport | undefined
}

/**
 * Improves a picture in one small step. A layout that keeps the order of the
 * picture before, such as `createHierarchicalLayout({ keepOrder: true })`,
 * collects crossings while the data changes. This takes a few nodes with many
 * crossings out and lets `layout` place them again like new ones, and keeps
 * the first result with fewer crossings. Pinned nodes are never among them. All other nodes keep their order. Run
 * it again for the next step.
 *
 * It has the name of `layout`, so both follow the same picture in an engine.
 */
export function createTidyLayout<NodeData = unknown, EdgeData = unknown>(
  layout: GraphLayout<NodeData, EdgeData>,
  { maxMove = 0.3, maxTrials = 90 }: TidyLayoutOptions = {}
): TidyLayout<NodeData, EdgeData> {
  if (layout?.capabilities?.previousPositions !== true)
    throw new TypeError(
      'createTidyLayout needs a layout that follows the picture before, such as createHierarchicalLayout({ keepOrder: true }).'
    )
  if (!Number.isFinite(maxMove) || maxMove <= 0)
    throw new RangeError('maxMove must be a positive finite number.')
  if (!Number.isSafeInteger(maxTrials) || maxTrials < 1)
    throw new RangeError('maxTrials must be a positive integer.')
  let report: TidyLayoutReport | undefined
  return {
    name: layout.name,
    capabilities: layout.capabilities,
    get report() {
      return report
    },
    async run(snapshot, context = {}) {
      const { signal, previousPositions = [] } = context
      const arrange = async (
        previous: LayoutRunContext['previousPositions']
      ): Promise<LayoutResult> =>
        runLayout(layout, snapshot, {
          ...context,
          // Crossings depend on the bends of the edges.
          output: { ...context.output, edgeRoutes: routeRequest(context) },
          previousPositions: previous
        })
      const count = (result: LayoutResult) =>
        runInSlices(
          countCrossings(snapshot.edges, result),
          signal,
          'Tidying up was cancelled.'
        )

      const finish = (result: LayoutResult): LayoutResult => {
        if (context.output && context.output.edgeRoutes !== 'ignore')
          return result
        const rest: {
          -readonly [Key in keyof LayoutResult]: LayoutResult[Key]
        } = { ...result }
        delete rest.edgeRoutes
        return Object.freeze(rest)
      }

      const now = await arrange(previousPositions)
      const before = await count(now)
      const neighbors = new Map(
        snapshot.nodes.map(({ key }) => [key as string, [] as string[]])
      )
      for (const { sourceKey, targetKey } of snapshot.edges) {
        neighbors.get(sourceKey)?.push(targetKey)
        neighbors.get(targetKey)?.push(sourceKey)
      }
      const limit = maxMove * meanLength(snapshot, now)
      const worst = [...before.byNode].sort((a, b) => b[1] - a[1])
      let trials = 0
      const fixed = new Set<string>(context.fixedNodes?.map(({ key }) => key))
      for (const [first] of previousPositions.length > 0 ? worst : [])
        for (const size of SIZES) {
          if (trials >= maxTrials || fixed.has(first)) break
          const moved = around(first, size, neighbors, fixed)
          if (moved === undefined) continue
          trials += 1
          const arranged = await arrange(
            previousPositions.filter(({ key }) => !moved.has(key))
          )
          const next = fixed.size > 0 ? arranged : stayInside(now, arranged)
          if (meanMove(now, next) > limit) continue
          const after = await count(next)
          if (after.total >= before.total) continue
          // The next run follows this picture. Without this check, a gain that
          // gets lost there would be found again and again.
          const followed = await count(await arrange(next.positions))
          if (followed.total >= before.total) continue
          report = {
            crossingsBefore: before.total,
            crossingsAfter: after.total
          }
          return finish(next)
        }
      report = {
        crossingsBefore: before.total,
        crossingsAfter: before.total
      }
      return finish(now)
    }
  }
}

function routeRequest({ output }: LayoutRunContext) {
  return output?.edgeRoutes === 'required' ? 'required' : 'if-supported'
}

/** The closest nodes, or undefined when there are too few for this size. */
function around(
  first: string,
  size: number,
  neighbors: ReadonlyMap<string, readonly string[]>,
  fixed: ReadonlySet<string>
): ReadonlySet<string> | undefined {
  const found = new Set([first])
  for (const key of found)
    for (const other of neighbors.get(key) ?? []) {
      if (found.size === size) return found
      if (!fixed.has(other)) found.add(other)
    }
  return size === SIZES[0] || found.size === size ? found : undefined
}

const placesOf = ({ positions }: LayoutResult) =>
  new Map<string, Point>(positions.map(({ key, position }) => [key, position]))

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function meanMove(before: LayoutResult, after: LayoutResult): number {
  const places = placesOf(before)
  return (
    after.positions.reduce(
      (sum, { key, position }) => sum + distance(places.get(key)!, position),
      0
    ) / Math.max(1, after.positions.length)
  )
}

function meanLength({ edges }: LayoutInput, result: LayoutResult): number {
  const places = placesOf(result)
  return (
    edges.reduce(
      (sum, { sourceKey, targetKey }) =>
        sum + distance(places.get(sourceKey)!, places.get(targetKey)!),
      0
    ) / Math.max(1, edges.length)
  )
}

/**
 * Moves a new picture back to where the old one was. A camera that shows the
 * whole graph then still shows it.
 */
function stayInside(before: LayoutResult, after: LayoutResult): LayoutResult {
  const { bounds, edgeRoutes, labelPlacements } = after
  if (!before.bounds || !bounds || labelPlacements) return after
  const dx = wayBack(
    before.bounds.minX,
    before.bounds.width,
    bounds.minX,
    bounds.width
  )
  const dy = wayBack(
    before.bounds.minY,
    before.bounds.height,
    bounds.minY,
    bounds.height
  )
  if (dx === 0 && dy === 0) return after
  const shift = ({ x, y }: Point) => Object.freeze({ x: x + dx, y: y + dy })
  return Object.freeze({
    ...after,
    bounds: moveBounds(bounds, { x: dx, y: dy }),
    positions: Object.freeze(
      after.positions.map((item) =>
        Object.freeze({ ...item, position: shift(item.position) })
      )
    ),
    ...(edgeRoutes?.mode === 'replace' && {
      edgeRoutes: Object.freeze({
        ...edgeRoutes,
        items: Object.freeze(
          edgeRoutes.items.map((item) =>
            Object.freeze({
              ...item,
              points: Object.freeze(item.points.map(shift))
            })
          )
        )
      })
    })
  })
}

/** The smallest move into the old range, or to its middle if too large. */
function wayBack(
  oldStart: number,
  oldSize: number,
  start: number,
  size: number
): number {
  const room = oldSize - size
  if (room < 0) return oldStart + room / 2 - start
  return Math.min(Math.max(start, oldStart), oldStart + room) - start
}

interface Segment {
  readonly a: Point
  readonly b: Point
  readonly edge: LayoutInput['edges'][number]
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** Counts crossings of edges that share no node, in all and at each node. */
export function* countCrossings(
  edges: LayoutInput['edges'],
  result: LayoutResult
): Work<{
  readonly total: number
  readonly byNode: ReadonlyMap<string, number>
}> {
  const places = placesOf(result)
  const items: readonly LayoutEdgeRoute[] =
    result.edgeRoutes?.mode === 'replace' ? result.edgeRoutes.items : []
  const routes = new Map(items.map(({ key, points }) => [key, points]))
  const segments: Segment[] = []
  for (const edge of edges) {
    const points = routes.get(edge.key) ?? [
      places.get(edge.sourceKey)!,
      places.get(edge.targetKey)!
    ]
    points.slice(1).forEach((b, at) => {
      const a = points[at]
      segments.push({
        a,
        b,
        edge,
        left: Math.min(a.x, b.x),
        right: Math.max(a.x, b.x),
        top: Math.min(a.y, b.y),
        bottom: Math.max(a.y, b.y)
      })
    })
  }
  segments.sort((a, b) => a.left - b.left)
  const byNode = new Map<string, number>()
  let total = 0
  let open: Segment[] = []
  for (const segment of segments) {
    if (isDue()) yield
    open = open.filter(({ right }) => right >= segment.left)
    for (const other of open) {
      if (
        other.top > segment.bottom ||
        other.bottom < segment.top ||
        shareNode(other.edge, segment.edge) ||
        !cross(other, segment)
      )
        continue
      total += 1
      for (const { sourceKey, targetKey } of [other.edge, segment.edge])
        for (const key of [sourceKey, targetKey])
          byNode.set(key, (byNode.get(key) ?? 0) + 1)
    }
    open.push(segment)
  }
  return { total, byNode }
}

function shareNode(a: Segment['edge'], b: Segment['edge']): boolean {
  return (
    a.sourceKey === b.sourceKey ||
    a.sourceKey === b.targetKey ||
    a.targetKey === b.sourceKey ||
    a.targetKey === b.targetKey
  )
}

function cross(one: Segment, two: Segment): boolean {
  const side = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  return (
    side(one.a, one.b, two.a) * side(one.a, one.b, two.b) < 0 &&
    side(two.a, two.b, one.a) * side(two.a, two.b, one.b) < 0
  )
}
