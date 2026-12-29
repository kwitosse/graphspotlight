import type { Point } from '@graphspotlight/core'
import type {
  LayoutEdgeRoute,
  LayoutPadding,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import {
  isRightAngledPicture,
  rerouteEdges
} from '@graphspotlight/layouts/internal'

import type { EngineState } from './engine-state.js'
import { scheduleRenderIfMounted, setHeldRoutes } from './engine-rendering.js'
import type { GraphLayoutArtifacts } from './layout-artifacts.js'
import type { RerouteHistory, RoutedPicture } from './reroute-edges.js'
import type { GraphViewSnapshot } from './view.js'

/** How many arrangements undo can go back to with their old routes. */
const MAX_ENTRIES = 100
/** Data that keeps changing must not keep the router busy forever. */
const MAX_RESTARTS = 5
const NO_PADDING: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }

type Nodes = Pick<GraphViewSnapshot<unknown, unknown>, 'nodes'>
type Earlier = ReadonlyMap<string, LayoutEdgeRoute | null>

interface Entry {
  /** Where the nodes are that left their place in the layout. */
  readonly moved: ReadonlyMap<string, Point>
  readonly artifacts: GraphLayoutArtifacts
  readonly earlier: Earlier
}

class Superseded extends Error {}

class RouteHistory implements RerouteHistory {
  readonly rightAngled: boolean
  /** The routes that were last in view. */
  last: Entry
  private readonly places = new Map<string, Point>()
  private readonly entries: Entry[]

  constructor(
    readonly picture: RoutedPicture,
    edges: GraphViewSnapshot<unknown, unknown>['edges'],
    artifacts: GraphLayoutArtifacts,
    fixedBends: ObstacleRouterOptions['fixedBends'],
    public before: RerouteHistory | null
  ) {
    for (const { key, position } of picture.nodes)
      if (position) this.places.set(key, position)
    this.rightAngled = isRightAngledPicture(
      [...this.places].map(([key, position]) => ({ key, position })),
      edges,
      // A person can draw slanted lines in a picture with right angles.
      (artifacts.edgeRoutes ?? []).filter(({ id }) => !fixedBends?.(id))
    )
    this.last = { moved: new Map(), artifacts, earlier: new Map() }
    this.entries = [this.last]
  }

  movedIn({ nodes }: Nodes): Map<string, Point> {
    const moved = new Map<string, Point>()
    for (const { key, position } of nodes) {
      const place = this.places.get(key)
      if (place && position && !isSame(place, position))
        moved.set(key, position)
    }
    return moved
  }

  isNew(key: string): boolean {
    return !this.places.has(key)
  }

  find(view: Nodes): GraphLayoutArtifacts | undefined {
    const moved = this.movedIn(view)
    const entry = this.entries.find(
      (entry) =>
        entry.moved.size === moved.size &&
        [...moved].every(([key, place]) => {
          const before = entry.moved.get(key)
          return before !== undefined && isSame(before, place)
        })
    )
    if (entry) this.last = entry
    return entry?.artifacts ?? this.before?.find(view)
  }

  add(entry: Entry): void {
    this.entries.push(entry)
    // The arrangement of the layout itself always stays.
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(1, 1)
    this.last = entry
  }
}

function isSame(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

const runs = new WeakMap<object, object>()

export async function rerouteMovedEdges<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): Promise<void> {
  const run = {}
  runs.set(runtime, run)
  const isCurrent = () => runs.get(runtime) === run && !runtime.destroyed
  try {
    for (let round = 0; round < MAX_RESTARTS; round++)
      if (await reroute(runtime, isCurrent)) return
  } catch (error) {
    if (!(error instanceof Superseded)) throw error
  } finally {
    if (isCurrent()) setHeldRoutes(runtime, null)
  }
}

/** Returns false when the graph changed in the meantime. */
async function reroute<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  isCurrent: () => boolean
): Promise<boolean> {
  const { routedFor: picture, rerouteOnDrag: options } = runtime
  const state = runtime.viewRuntime.getState()
  if (
    !isCurrent() ||
    picture === null ||
    options === null ||
    runtime.simulation !== null ||
    state.status === 'stale'
  )
    return true
  const view = state.snapshot
  const isUnchanged = () => {
    const now = runtime.viewRuntime.getState()
    return now.status === 'current' && now.snapshot === view
  }
  let history = runtime.reroutes as RouteHistory | null
  if (history?.picture !== picture)
    runtime.reroutes = history = new RouteHistory(
      picture,
      view.edges,
      runtime.layoutArtifacts,
      options.fixedBends,
      runtime.reroutes
    )
  // Back at an earlier arrangement, whose routes are known.
  if (history.find(view)) {
    refresh(runtime)
    return true
  }
  const moved = history.movedIn(view)
  const { last } = history
  const padding = new Map(
    picture.geometry?.nodes.map((node) => [node.key, node.padding])
  )
  const usual = picture.geometry?.nodes[0]?.padding ?? NO_PADDING
  const sizes = new Map(
    runtime.engine
      .createLayoutGeometry()
      .nodes.map((node) => [node.key, node.size])
  )
  const result = await rerouteEdges({
    nodes: view.nodes.flatMap(({ key, position }) => {
      const size = sizes.get(key)
      return position && size
        ? { key, position, size, padding: padding.get(key) ?? usual }
        : []
    }),
    edges: view.edges,
    routes: last.artifacts.edgeRoutes ?? [],
    earlier: last.earlier,
    movedKeys: new Set([
      ...moved.keys(),
      ...view.nodes.flatMap(({ key }) => (history.isNew(key) ? key : []))
    ]),
    rightAngled: history.rightAngled,
    options,
    check() {
      if (!isCurrent() || runtime.routedFor !== picture) throw new Superseded()
    }
  })
  if (!isUnchanged()) return false
  const artifacts = Object.freeze({
    provenance: null,
    labelPlacements: null,
    edgeRoutes: result.routes
  })
  history.add({ moved, artifacts, earlier: result.earlier })
  runtime.layoutArtifacts = artifacts
  refresh(runtime)
  return true
}

function refresh<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'layout')
}

/**
 * A step with the keyboard moves a node between two frames. Its edges keep
 * their bends until the new routes are there, or straight lines would flash.
 */
export function holdRoutes<NodeData, EdgeData>(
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
