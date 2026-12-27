import {
  getSourceNodeSize,
  type GraphId,
  type Point
} from '@graphspotlight/core'
import type {
  LayoutEdgeRoute,
  LayoutLabelPlacement,
  LayoutNodePosition,
  LayoutResult
} from '@graphspotlight/layouts'

import { completeLayoutResult } from './engine-layout-artifacts.js'
import { emitLifecycle, assertActive } from './engine-lifecycle-events.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import type { EngineState } from './engine-state.js'
import { describeOpenGroups } from './layout-groups.js'
import {
  partsOf,
  pushAside,
  type AsideGroup,
  type AsideNode
} from './push-aside.js'
import type { GraphViewSnapshot } from './view.js'

const DEFAULT_SIZE = { width: 32, height: 32 }
/** Room for a usual label below a node. */
const LABEL_ROOM = 20

/** The nodes that no layout moves. */
export class PinnedNodes {
  private readonly idByKey = new Map<string, GraphId>()
  private list: readonly GraphId[] = Object.freeze([])

  /** The same array until something changes. */
  get ids(): readonly GraphId[] {
    return this.list
  }

  has(key: string): boolean {
    return this.idByKey.has(key)
  }

  /** Returns false when these nodes are pinned already. */
  set(ids: readonly GraphId[]): boolean {
    const next = readIds(ids)
    if (
      next.size === this.idByKey.size &&
      [...next.keys()].every((key) => this.idByKey.has(key))
    )
      return false
    this.idByKey.clear()
    for (const [key, id] of next) this.idByKey.set(key, id)
    this.list = Object.freeze([...next.values()])
    return true
  }
}

function readIds(ids: readonly GraphId[]): Map<string, GraphId> {
  if (!Array.isArray(ids)) throw new TypeError('Pinned nodes must be an array.')
  const byKey = new Map<string, GraphId>()
  for (const id of ids) {
    if (
      typeof id !== 'string' &&
      (typeof id !== 'number' || !Number.isFinite(id))
    )
      throw new TypeError('Pinned node IDs must be strings or finite numbers.')
    if (!byKey.has(String(id))) byKey.set(String(id), id)
  }
  return byKey
}

export function setPinnedNodeIds<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  ids: readonly GraphId[]
): boolean {
  assertActive(runtime)
  if (!runtime.pins.set(ids)) return false
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'manual')
  emitLifecycle(runtime, {
    type: 'pins:changed',
    snapshotVersion: runtime.engine.store.getVersion(),
    pinnedNodeIds: runtime.pins.ids
  })
  return true
}

export function changePins<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  ids: readonly GraphId[],
  pinned: boolean
): boolean {
  const changed = readIds(ids)
  const { pins } = runtime
  return setPinnedNodeIds(
    runtime,
    pinned
      ? [...pins.ids, ...changed.values()]
      : pins.ids.filter((id) => !changed.has(String(id)))
  )
}

/** Where the pinned nodes in view are. A node without a place has none yet. */
export function pinnedPlaces<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { nodes }: Pick<GraphViewSnapshot<NodeData, EdgeData>, 'nodes'>
): readonly LayoutNodePosition[] | undefined {
  if (runtime.pins.ids.length === 0) return undefined
  const places = nodes.flatMap(({ id, key, position }) =>
    position && runtime.pins.has(key)
      ? Object.freeze({ id, key, position })
      : []
  )
  return places.length > 0 ? Object.freeze(places) : undefined
}

/**
 * Fits the result of a layout around the pinned nodes. The picture moves to
 * where most of them are, each group follows its own, and nodes that end up
 * under a pinned one make room.
 */
export function holdPins<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: LayoutResult,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  pins: readonly LayoutNodePosition[]
): LayoutResult {
  const targets = new Map(pins.map(({ key, position }) => [key, position]))
  const isHeld = ({ key, position }: LayoutNodePosition) => {
    const target = targets.get(key)
    return !target || (target.x === position.x && target.y === position.y)
  }
  if (result.positions.every(isHeld)) return result

  const before = new Map(
    result.positions.map(({ key, position }) => [key, position])
  )
  const after = new Map<string, Point>()
  // A result for some of the nodes was made to fit the others.
  if (result.positions.length < view.nodes.length)
    for (const { key, position } of result.positions)
      after.set(key, targets.get(key) ?? position)
  else {
    const nodes = asideNodes(runtime, view, before)
    followPins(nodes, 0, targets)
    pushAside(nodes, new Set(targets.keys()))
    for (const { key, x, y } of nodes)
      after.set(key, targets.get(key) ?? { x, y })
  }

  /** How far these nodes moved, if they all moved the same way. */
  const commonMove = (keys: readonly (string | undefined)[]): Point | null => {
    let move: Point | null = null
    for (const key of keys) {
      const from = key === undefined ? undefined : before.get(key)
      const to = key === undefined ? undefined : after.get(key)
      if (!from || !to) return null
      const next = { x: to.x - from.x, y: to.y - from.y }
      if (move && Math.hypot(move.x - next.x, move.y - next.y) > 1e-6)
        return null
      move ??= next
    }
    return move
  }
  const edges = new Map(view.edges.map((edge) => [edge.key, edge]))
  const moveRoute = (route: LayoutEdgeRoute): LayoutEdgeRoute[] => {
    const edge = edges.get(route.key)
    const move = commonMove([edge?.sourceKey, edge?.targetKey])
    if (!edge || !move) return []
    const points = route.points.map((point) => shift(point, move))
    // The ends must be exactly where the nodes are.
    points[0] = after.get(edge.sourceKey)!
    points[points.length - 1] = after.get(edge.targetKey)!
    return [{ ...route, points }]
  }
  const moveLabel = (label: LayoutLabelPlacement): LayoutLabelPlacement[] => {
    const edge = edges.get(label.ownerKey)
    const move = commonMove(
      label.ownerType === 'edge'
        ? [edge?.sourceKey, edge?.targetKey]
        : [label.ownerKey]
    )
    return move ? [{ ...label, center: shift(label.center, move) }] : []
  }
  const { edgeRoutes, labelPlacements, provenance } = result
  return completeLayoutResult(runtime, {
    ...(provenance && { provenance }),
    positions: result.positions.map((node) => ({
      ...node,
      position: after.get(node.key)!
    })),
    ...(edgeRoutes && {
      edgeRoutes:
        edgeRoutes.mode === 'clear'
          ? edgeRoutes
          : { ...edgeRoutes, items: edgeRoutes.items.flatMap(moveRoute) }
    }),
    ...(labelPlacements && {
      labelPlacements:
        labelPlacements.mode === 'clear'
          ? labelPlacements
          : {
              ...labelPlacements,
              items: labelPlacements.items.flatMap(moveLabel)
            }
    })
  })
}

function shift({ x, y }: Point, move: Point): Point {
  return { x: x + move.x, y: y + move.y }
}

/** The nodes of the view with their sizes and groups, at these places. */
export function asideNodes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  view: GraphViewSnapshot<NodeData, EdgeData>,
  places: ReadonlyMap<string, Point>
): AsideNode[] {
  const measured = new Map(
    runtime.layoutGeometry?.nodes.map(({ key, size }) => [key, size])
  )
  const groups = groupsAround(view)
  return view.nodes.flatMap(({ key, label, attributes }) => {
    const place = places.get(key)
    if (!place) return []
    const size =
      getSourceNodeSize(attributes) ??
      runtime.nodeMeasurements.get(key) ??
      runtime.fittedNodes.get(key)?.size ??
      measured.get(key) ??
      DEFAULT_SIZE
    return {
      key,
      x: place.x,
      y: place.y,
      width: size.width,
      height: size.height,
      below: label && !runtime.fittedNodes.has(key) ? LABEL_ROOM : 0,
      groups: groups.get(key)
    }
  })
}

/** The open groups around each node, from the inside out. */
function groupsAround(
  view: Pick<GraphViewSnapshot, 'groups'>
): ReadonlyMap<string, readonly AsideGroup[]> {
  const open = new Map(
    describeOpenGroups(view.groups)?.map((group) => [group.id, group])
  )
  const around = new Map<string, { groups: AsideGroup[]; depth: number }>()
  const chainOf = (id: string): AsideGroup[] => {
    const chain: AsideGroup[] = []
    let next: string | undefined = id
    while (next !== undefined) {
      const group = open.get(next)
      if (!group) break
      chain.push(group)
      next = group.parentId
    }
    return chain
  }
  for (const group of open.values()) {
    const groups = chainOf(group.id)
    // A node can count for the outer groups too. The innermost one is its own.
    for (const key of group.nodeKeys)
      if ((around.get(key)?.depth ?? 0) < groups.length)
        around.set(key, { groups, depth: groups.length })
  }
  return new Map([...around].map(([key, { groups }]) => [key, groups]))
}

/** Moves everything, and then each group, to where its pinned nodes are. */
function followPins(
  nodes: readonly AsideNode[],
  depth: number,
  targets: ReadonlyMap<string, Point>
): void {
  let x = 0
  let y = 0
  let count = 0
  for (const node of nodes) {
    const target = targets.get(node.key)
    if (!target) continue
    x += target.x - node.x
    y += target.y - node.y
    count++
  }
  if (count === 0) return
  for (const node of nodes) {
    node.x += x / count
    node.y += y / count
  }
  for (const { group, members } of partsOf(nodes, depth))
    if (group) followPins(members, depth + 1, targets)
    else
      for (const node of members) {
        const target = targets.get(node.key)
        if (!target) continue
        node.x = target.x
        node.y = target.y
      }
}
