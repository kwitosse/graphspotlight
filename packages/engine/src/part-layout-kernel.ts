import type { GraphId, Point } from '@graphspotlight/core'
import type {
  CustomGraphLayout,
  CustomLayoutResult,
  LayoutEdgeRoute,
  LayoutInput,
  LayoutPadding,
  LayoutRunContext
} from '@graphspotlight/layouts'
import {
  isRightAngledPicture,
  rerouteEdges
} from '@graphspotlight/layouts/internal'
import { resolveObstacleRouterOptions } from '@graphspotlight/layouts/runtime'

import { visibleNodeKeys } from './engine-camera.js'
import {
  completeLayoutResult,
  validateLayoutNodePosition
} from './layout-result.js'
import { currentLayoutArtifacts } from './engine-layout-artifacts.js'
import type { EngineState } from './engine-state.js'
import { findFreeMove, type Obstacle, type PlaceBox } from './free-place.js'
import type { GraphLayoutArtifacts } from './layout-artifacts.js'
import type { PartLayout } from './part-layout.js'
import { asideNodes } from './held-pins.js'
import type { AsideGroup, AsideNode } from './push-aside.js'
import type { RerouteHistory } from './reroute-edges.js'
import type { GraphViewSnapshot } from './view.js'

/** Room between an arranged node and one that stays. */
const GAP = 16
/** How many arrangements undo can go back to with their old routes. */
const MAX_ENTRIES = 20
const NO_PADDING: LayoutPadding = { top: 0, right: 0, bottom: 0, left: 0 }

type Edge = LayoutInput['edges'][number]
type Places = ReadonlyMap<string, Point>

/** Knows the routes of the picture before each arrangement, for undo. */
class ArrangedRoutes implements RerouteHistory {
  private readonly entries: {
    readonly places: Places
    readonly artifacts: GraphLayoutArtifacts
  }[] = []

  constructor(public before: RerouteHistory | null) {}

  add(places: Places, artifacts: GraphLayoutArtifacts): void {
    this.entries.push({ places, artifacts })
    if (this.entries.length > MAX_ENTRIES) this.entries.shift()
  }

  find(
    view: Pick<GraphViewSnapshot<unknown, unknown>, 'nodes'>
  ): GraphLayoutArtifacts | undefined {
    const entry = [...this.entries].reverse().find(({ places }) =>
      view.nodes.every(({ key, position }) => {
        const place = places.get(key)
        return !place || (place.x === position?.x && place.y === position?.y)
      })
    )
    return entry?.artifacts ?? this.before?.find(view)
  }
}

/** Dragging between two arrangements adds a history each time. */
function forgetOldest(history: RerouteHistory): void {
  let last: RerouteHistory | null = history
  for (let count = 1; last && count < MAX_ENTRIES; count++) last = last.before
  if (last) last.before = null
}

export async function runPartLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  part: PartLayout<NodeData, EdgeData>,
  layout: CustomGraphLayout<NodeData, EdgeData>,
  nodeIds: readonly GraphId[],
  input: LayoutInput<NodeData, EdgeData>,
  context: LayoutRunContext = {}
): Promise<CustomLayoutResult> {
  const { signal } = context
  const view = runtime.engine.viewSnapshot()
  const wanted = visibleNodeKeys(runtime, nodeIds)
  // Pinned nodes keep their place in every layout.
  const nodes = input.nodes.filter(
    ({ key, position }) =>
      wanted.has(key) && !(position && runtime.pins.has(key))
  )
  const keys = new Set(nodes.map(({ key }) => key))
  const isInner = ({ sourceKey, targetKey }: Edge) =>
    keys.has(sourceKey) && keys.has(targetKey)
  const provenance = context.geometry?.provenance
  if (keys.size === 0)
    return { positions: [], ...(provenance && { provenance }) }

  const returned = await layout.run(
    {
      ...input,
      nodes: nodes.map((node, index) => ({ ...node, index })),
      edges: input.edges
        .filter(isInner)
        .map((edge, index) => ({ ...edge, index })),
      bounds: null
    } as LayoutInput<NodeData, EdgeData>,
    contextFor(
      context,
      keys,
      new Set(input.edges.flatMap((edge) => (isInner(edge) ? edge.key : []))),
      layout.capabilities?.abortSignal === true
    )
  )
  stopIfAborted(signal)
  const result = completeLayoutResult(runtime, returned)
  // The engine explains what is wrong with a result like this.
  if (!Array.isArray(result.positions)) return result
  for (const { id, position } of result.positions)
    validateLayoutNodePosition(position, id)

  const before = new Map(
    input.nodes.flatMap(({ key, position }) =>
      position ? [[key, position] as const] : []
    )
  )
  const move = findMove(
    runtime,
    view,
    before,
    new Map(result.positions.map(({ key, position }) => [key, position])),
    keys
  )
  const positions = result.positions.map((node) => ({
    ...node,
    position: shift(node.position, move)
  }))
  const after = new Map(before)
  for (const { key, position } of positions) after.set(key, position)

  const old = currentLayoutArtifacts(runtime)
  const routes = await routeEdges(
    runtime,
    input,
    { before, after, keys },
    old.edgeRoutes ?? [],
    (result.edgeRoutes?.mode === 'replace' ? result.edgeRoutes.items : []).map(
      (route) => ({
        ...route,
        points: route.points.map((point) => shift(point, move))
      })
    ),
    isInner,
    signal
  )
  if (routes) {
    const earlier = runtime.reroutes
    const history =
      earlier instanceof ArrangedRoutes ? earlier : new ArrangedRoutes(earlier)
    part.applied = () => {
      forgetOldest(history)
      history.add(before, old)
      history.add(after, runtime.layoutArtifacts)
      runtime.reroutes = history
    }
  }
  part.reportMove = () => {
    runtime.engine.reportMove(
      nodes.map(({ id, position }) => ({ id, position }))
    )
  }
  const current =
    returned.provenance ??
    (context.geometry ? undefined : runtime.layoutGeometry?.provenance)
  return {
    positions,
    ...(current && { provenance: current }),
    ...(routes && { edgeRoutes: { mode: 'replace', items: routes } })
  }
}

/** What the layout may know about the nodes that it arranges. */
function contextFor(
  { signal, ...context }: LayoutRunContext,
  keys: ReadonlySet<string>,
  edgeKeys: ReadonlySet<string>,
  takesSignal: boolean
): LayoutRunContext {
  const { geometry, groups, labelSizes, closedGroups, output } = context
  const ownsLabel = ({
    ownerType,
    ownerKey
  }: {
    readonly ownerType: 'node' | 'edge'
    readonly ownerKey: string
  }) => (ownerType === 'node' ? keys : edgeKeys).has(ownerKey)
  const openGroups = groups?.flatMap((group) => {
    const nodeKeys = group.nodeKeys.filter((key) => keys.has(key))
    return nodeKeys.length > 0 ? [{ ...group, nodeKeys }] : []
  })
  return {
    ...(geometry && {
      geometry: {
        ...geometry,
        nodes: geometry.nodes.filter(({ key }) => keys.has(key)),
        labels: geometry.labels.filter(ownsLabel)
      }
    }),
    ...(openGroups?.length && { groups: openGroups }),
    ...(labelSizes && { labelSizes: labelSizes.filter(ownsLabel) }),
    ...(context.previousPositions && {
      previousPositions: context.previousPositions.filter(({ key }) =>
        keys.has(key)
      )
    }),
    ...(closedGroups && {
      closedGroups: closedGroups.filter(({ nodeKey }) => keys.has(nodeKey))
    }),
    output: { ...output, labelPlacements: 'ignore' },
    ...(takesSignal && signal && { signal })
  }
}

/** From where the layout put the part to its old center, or to free room near it. */
function findMove<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  before: Places,
  arranged: Places,
  keys: ReadonlySet<string>
): Point {
  const placed = [...keys].flatMap((key) => before.get(key) ?? [])
  const from = surround([...arranged.values()].map(pointBox))
  const to = placed.length > 0 ? surround(placed.map(pointBox)) : from
  const center = {
    x: (to.left + to.right - from.left - from.right) / 2,
    y: (to.top + to.bottom - from.top - from.bottom) / 2
  }
  const sizes = new Map(
    runtime.engine
      .createLayoutGeometry()
      .nodes.map(({ key, size }) => [key, size])
  )
  const places = new Map(before)
  for (const [key, point] of arranged) places.set(key, shift(point, center))
  const all = asideNodes(runtime, view, places).map((node) => ({
    ...node,
    ...sizes.get(node.key)
  }))
  const own = all.filter(({ key }) => keys.has(key)).map(bodyBox)
  if (own.length === 0) return center
  const box = surround(own)
  const free = findFreeMove(
    own,
    findObstacles(all, keys),
    Math.max(
      box.right - box.left,
      box.bottom - box.top,
      to.right - to.left,
      to.bottom - to.top
    )
  )
  return { x: center.x + free.x, y: center.y + free.y }
}

/** The other nodes. A group without any arranged node counts as a whole. */
function findObstacles(
  nodes: readonly AsideNode[],
  keys: ReadonlySet<string>
): Obstacle[] {
  const partly = new Set<string>()
  let common: readonly AsideGroup[] | undefined
  for (const { key, groups = [] } of nodes) {
    if (!keys.has(key)) continue
    for (const { id } of groups) partly.add(id)
    common = common
      ? common.filter(({ id }) => groups.some((group) => group.id === id))
      : groups
  }
  // The box around the arranged nodes grows with them.
  const around = common?.[0]
  const room = around ? Math.max(...Object.values(around.padding)) : 0
  const single: Obstacle[] = []
  const boxes = new Map<string, { group: AsideGroup; members: PlaceBox[] }>()
  for (const node of nodes) {
    if (keys.has(node.key)) continue
    const { groups = [] } = node
    const isInside = groups.some(({ id }) => id === around?.id)
    const gap = GAP + (isInside ? 0 : room)
    const group = [...groups].reverse().find(({ id }) => !partly.has(id))
    if (!group) {
      single.push({ ...bodyBox(node), gap })
      continue
    }
    const known = boxes.get(group.id)
    if (known) known.members.push(bodyBox(node))
    else boxes.set(group.id, { group, members: [bodyBox(node)] })
  }
  return [
    ...single,
    ...[...boxes.values()].map(({ group: { padding }, members }) => {
      const { left, right, top, bottom } = surround(members)
      return {
        left: left - padding.left,
        right: right + padding.right,
        top: top - padding.top,
        bottom: bottom + padding.bottom,
        gap: GAP + room
      }
    })
  ]
}

/**
 * All routes of the new picture, or undefined for one that only has direct
 * lines. Edges inside the part look as its layout wants. The other edges of
 * the part, and those that it covers now, follow the rest of the picture.
 */
async function routeEdges<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { nodes, edges }: LayoutInput<NodeData, EdgeData>,
  {
    before,
    after,
    keys
  }: {
    readonly before: Places
    readonly after: Places
    readonly keys: ReadonlySet<string>
  },
  old: readonly LayoutEdgeRoute[],
  inner: readonly LayoutEdgeRoute[],
  isInner: (edge: Edge) => boolean,
  signal: AbortSignal | undefined
): Promise<readonly LayoutEdgeRoute[] | undefined> {
  if (old.length + inner.length === 0) return undefined
  const routes = new Map<string, LayoutEdgeRoute>()
  if (old.length > 0) {
    const geometry = runtime.engine.createLayoutGeometry().nodes
    const sizes = new Map(geometry.map(({ key, size }) => [key, size]))
    const padding = new Map(
      runtime.layoutGeometry?.nodes.map((node) => [node.key, node.padding])
    )
    const outer = edges.filter((edge) => !isInner(edge))
    const outerKeys = new Set(outer.map(({ key }) => key))
    const result = await rerouteEdges({
      nodes: nodes.flatMap(({ key }) => {
        const position = after.get(key)
        const size = sizes.get(key)
        return position && size
          ? [{ key, position, size, padding: padding.get(key) ?? NO_PADDING }]
          : []
      }),
      edges: outer,
      routes: old.filter(({ key }) => outerKeys.has(key)),
      movedKeys: keys,
      earlier: new Map(),
      rightAngled: isRightAngledPicture(
        [...before].map(([key, position]) => ({ key, position })),
        edges,
        old
      ),
      options: runtime.rerouteOnDrag ?? resolveObstacleRouterOptions(),
      check: () => stopIfAborted(signal)
    })
    for (const route of result.routes) routes.set(route.key, route)
  }
  // A loop goes with its node when the layout has no route for it.
  const loops = old.flatMap((route) => {
    const start = route.points[0]
    const edge = edges.find(({ key }) => key === route.key)
    const center = edge && after.get(edge.sourceKey)
    if (!center || edge.sourceKey !== edge.targetKey || !isInner(edge))
      return []
    const move = { x: center.x - start.x, y: center.y - start.y }
    return [{ ...route, points: route.points.map((at) => shift(at, move)) }]
  })
  for (const route of [...loops, ...inner]) routes.set(route.key, route)
  return edges.flatMap(({ key, sourceKey, targetKey }) => {
    const route = routes.get(key)
    const start = after.get(sourceKey)
    const end = after.get(targetKey)
    if (!route || !start || !end) return []
    // Rounding must not keep a route from ending at its nodes.
    return isNear(route.points[0], start) &&
      isNear(route.points[route.points.length - 1], end)
      ? [{ ...route, points: [start, ...route.points.slice(1, -1), end] }]
      : []
  })
}

function stopIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason
}

function isNear(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.y - b.y) < 1e-3
}

function shift({ x, y }: Point, move: Point): Point {
  return { x: x + move.x, y: y + move.y }
}

function pointBox({ x, y }: Point): PlaceBox {
  return { left: x, right: x, top: y, bottom: y }
}

function bodyBox({ x, y, width, height, below = 0 }: AsideNode): PlaceBox {
  return {
    left: x - width / 2,
    right: x + width / 2,
    top: y - height / 2,
    bottom: y + height / 2 + below
  }
}

function surround(boxes: readonly PlaceBox[]): PlaceBox {
  return boxes.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom)
  }))
}
