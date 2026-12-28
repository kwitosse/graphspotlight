import type { GraphNode, Point } from '@graphspotlight/core'
import type {
  LayoutEdgeRoute,
  LayoutGeometrySnapshot,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import { resolveObstacleRouterOptions } from '@graphspotlight/layouts/runtime'

import { assertActive } from './engine-lifecycle-events.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import type { EngineState } from './engine-state.js'
import type { GraphLayoutArtifacts } from './layout-artifacts.js'
import type { GraphViewSnapshot } from './view.js'

/** The picture for which a layout made its routes. */
export interface RoutedPicture {
  readonly nodes: readonly GraphNode[]
  readonly geometry: LayoutGeometrySnapshot | null
}

/** The routes for each arrangement since the last layout, so for undo too. */
export interface RerouteHistory {
  /** Knows the pictures before this one. */
  before: RerouteHistory | null
  /** Undefined when nobody has routed the edges for these places. */
  find(
    view: Pick<GraphViewSnapshot<unknown, unknown>, 'nodes'>
  ): GraphLayoutArtifacts | undefined
}

// Kept after loading, so that later moves need not wait for it.
let kernel: typeof import('./reroute-edges-kernel.js') | undefined

/** Turns `rerouteOnDrag` on or off. Rejects invalid router options. */
export function setRerouteOnDrag<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: boolean | ObstacleRouterOptions
): void {
  assertActive(runtime)
  if (typeof options !== 'boolean' && (!options || typeof options !== 'object'))
    throw new TypeError('rerouteOnDrag must be boolean or router options.')
  runtime.rerouteOnDrag = options
    ? resolveObstacleRouterOptions(options === true ? {} : options)
    : null
  if (options && runtime.layoutArtifacts.edgeRoutes !== null)
    runtime.keepsUnmovedRoutes = true
}

/** Routes the edges again after a person has moved nodes. */
export async function rerouteMovedEdges<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): Promise<void> {
  if (
    runtime.rerouteOnDrag === null ||
    runtime.layoutArtifacts.edgeRoutes === null ||
    runtime.simulation !== null
  )
    return
  holdRoutes(runtime)
  kernel ??= await import('./reroute-edges-kernel.js')
  if (!runtime.destroyed) await kernel.rerouteMovedEdges(runtime)
}

export function setHeldRoutes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  routes: ReadonlyMap<string, LayoutEdgeRoute> | null
): void {
  if (runtime.heldRoutes === routes) return
  runtime.heldRoutes = routes
  runtime.routesCheckedFor = null
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'layout')
}

/**
 * A step with the keyboard moves a node between two frames. Its edges keep
 * their bends until the new routes are there, or straight lines would flash.
 */
function holdRoutes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const drawn = new Set(
    runtime.lastDrawn?.edges.flatMap(({ key, route }) => (route ? key : []))
  )
  if (drawn.size === 0) return
  const view = runtime.engine.viewSnapshot()
  const places = new Map(view.nodes.map(({ key, position }) => [key, position]))
  const edges = new Map(view.edges.map((edge) => [edge.key, edge]))
  const held = new Map<string, LayoutEdgeRoute>()
  for (const route of runtime.layoutArtifacts.edgeRoutes ?? []) {
    const edge = drawn.has(route.key) ? edges.get(route.key) : undefined
    const source = edge && places.get(edge.sourceKey)
    const target = edge && places.get(edge.targetKey)
    if (!source || !target || edge.sourceKey === edge.targetKey) continue
    const points = stretch(stretch(route.points, source), target, true)
    if (points !== route.points) held.set(route.key, { ...route, points })
  }
  setHeldRoutes(runtime, held.size > 0 ? held : null)
}

/** Moves one end of a route. The next bend follows a right angle. */
function stretch(
  points: readonly Point[],
  to: Point,
  atEnd = false
): readonly Point[] {
  const end = atEnd ? points.length - 1 : 0
  const next = atEnd ? end - 1 : 1
  const from = points[end]
  if (from.x === to.x && from.y === to.y) return points
  const moved = [...points]
  moved[end] = to
  if (points.length > 2)
    moved[next] = {
      x: points[next].x === from.x ? to.x : points[next].x,
      y: points[next].y === from.y ? to.y : points[next].y
    }
  return moved
}
