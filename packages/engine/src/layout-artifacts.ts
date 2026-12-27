import type { GraphSnapshot, Point } from '@graphspotlight/core'
import type {
  LayoutArtifactUpdate,
  LayoutEdgeRoute,
  LayoutGeometryProvenance,
  LayoutGeometrySnapshot,
  LayoutLabelPlacement,
  LayoutResult
} from '@graphspotlight/layouts'
import { layoutProvenanceEquals } from './layout-geometry.js'

export interface GraphLayoutArtifacts {
  readonly provenance: LayoutGeometryProvenance | null
  readonly edgeRoutes: readonly LayoutEdgeRoute[] | null
  readonly labelPlacements: readonly LayoutLabelPlacement[] | null
}

export const EMPTY_LAYOUT_ARTIFACTS: GraphLayoutArtifacts = Object.freeze({
  provenance: null,
  edgeRoutes: null,
  labelPlacements: null
})

export interface ValidatedArtifactUpdates {
  readonly edgeRoutes?: LayoutArtifactUpdate<LayoutEdgeRoute>
  readonly labelPlacements?: LayoutArtifactUpdate<LayoutLabelPlacement>
}

export function validateLayoutArtifacts<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphSnapshot<NodeData, EdgeData>,
  geometry: LayoutGeometrySnapshot | null
): ValidatedArtifactUpdates {
  if (result.edgeRoutes === undefined && result.labelPlacements === undefined)
    return {}
  // New routes alone need no measured nodes: their ends must equal the centers.
  const unmeasured =
    geometry === null &&
    result.provenance === undefined &&
    result.edgeRoutes?.mode === 'replace' &&
    result.labelPlacements === undefined
  if (
    !unmeasured &&
    (geometry === null ||
      result.provenance === undefined ||
      geometry.provenance.graphVersion !== snapshot.version ||
      !layoutProvenanceEquals(result.provenance, geometry.provenance))
  ) {
    throw new Error('Layout artifacts require current geometry provenance.')
  }
  const positions = new Map(
    snapshot.nodes.map((node) => [node.key, node.position])
  )
  for (const node of result.positions) positions.set(node.key, node.position)
  const edges = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
  const labels = new Map(geometry?.labels.map((label) => [label.id, label]))
  const edgeRoutes = freezeUpdate(
    result.edgeRoutes,
    (route) => {
      const edge = edges.get(route.key)
      if (
        edge === undefined ||
        edge.id !== route.id ||
        route.kind !== 'polyline' ||
        !Array.isArray(route.points) ||
        route.points.length < 2
      ) {
        throw new Error(
          'Layout route must identify an active edge and contain at least two polyline points.'
        )
      }
      const points = Object.freeze(route.points.map(freezePoint))
      let length = 0
      for (let index = 1; index < points.length; index += 1) {
        length += Math.hypot(
          points[index].x - points[index - 1].x,
          points[index].y - points[index - 1].y
        )
      }
      if (!Number.isFinite(length))
        throw new RangeError('Layout route length must remain finite.')
      const source = positions.get(edge.sourceKey)
      const target = positions.get(edge.targetKey)
      if (
        !samePoint(points[0], source) ||
        !samePoint(points[points.length - 1], target)
      ) {
        throw new Error('Layout route endpoints must equal final node centers.')
      }
      if (
        edge.sourceKey === edge.targetKey &&
        points.every((point) => samePoint(point, source))
      ) {
        throw new Error(
          'Layout self-loop route must contain a non-zero segment.'
        )
      }
      return Object.freeze({
        id: route.id,
        key: route.key,
        kind: 'polyline' as const,
        points
      })
    },
    (route) => route.key
  )
  const labelPlacements = freezeUpdate(
    result.labelPlacements,
    (placement) => {
      const label = labels.get(placement.id)
      if (
        label === undefined ||
        label.ownerType !== placement.ownerType ||
        label.ownerId !== placement.ownerId ||
        label.ownerKey !== placement.ownerKey
      ) {
        throw new Error(
          'Layout label placement must identify a measured active label and its owner.'
        )
      }
      return Object.freeze({
        id: placement.id,
        ownerType: placement.ownerType,
        ownerId: placement.ownerId,
        ownerKey: placement.ownerKey,
        center: freezePoint(placement.center)
      })
    },
    (label) => label.id
  )
  return Object.freeze({
    ...(edgeRoutes === undefined ? {} : { edgeRoutes }),
    ...(labelPlacements === undefined ? {} : { labelPlacements })
  })
}

export function applyArtifactUpdates(
  previous: GraphLayoutArtifacts,
  updates: ValidatedArtifactUpdates,
  provenance: LayoutGeometryProvenance | null
): GraphLayoutArtifacts {
  const edgeRoutes = resolveUpdate(previous.edgeRoutes, updates.edgeRoutes)
  const labelPlacements = resolveUpdate(
    updates.edgeRoutes === undefined ? previous.labelPlacements : null,
    updates.labelPlacements
  )
  if (edgeRoutes === null && labelPlacements === null)
    return EMPTY_LAYOUT_ARTIFACTS
  return Object.freeze({ provenance, edgeRoutes, labelPlacements })
}

/**
 * Drops the routes whose edge is no longer visible or whose nodes are no longer
 * at the route's ends. A self-loop depends on one node only and moves with it.
 * Returns the same object when every route still fits.
 */
export function keepUnmovedRoutes<NodeData, EdgeData>(
  artifacts: GraphLayoutArtifacts,
  snapshot: GraphSnapshot<NodeData, EdgeData>
): GraphLayoutArtifacts {
  const { edgeRoutes } = artifacts
  if (!edgeRoutes?.length) return artifacts
  const positions = new Map(
    snapshot.nodes.map((node) => [node.key, node.position])
  )
  const edges = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
  let moved = false
  const kept = edgeRoutes.flatMap((route): LayoutEdgeRoute[] => {
    const { id, key, points } = route
    const edge = edges.get(key)
    if (edge?.id !== id) return []
    const source = positions.get(edge.sourceKey)
    if (
      samePoint(points[0], source) &&
      samePoint(points[points.length - 1], positions.get(edge.targetKey))
    )
      return [route]
    if (edge.sourceKey !== edge.targetKey || !source) return []
    moved = true
    return [moveLoop(route, source)]
  })
  if (!moved && kept.length === edgeRoutes.length) return artifacts
  if (kept.length === 0) return EMPTY_LAYOUT_ARTIFACTS
  return Object.freeze({ ...artifacts, edgeRoutes: Object.freeze(kept) })
}

function moveLoop(route: LayoutEdgeRoute, center: Point): LayoutEdgeRoute {
  const { points } = route
  const x = center.x - points[0].x,
    y = center.y - points[0].y
  return Object.freeze({
    ...route,
    points: Object.freeze(
      points.map((point, index) =>
        // The ends must equal the node center exactly.
        index === 0 || index === points.length - 1
          ? Object.freeze({ x: center.x, y: center.y })
          : Object.freeze({ x: point.x + x, y: point.y + y })
      )
    )
  })
}

function resolveUpdate<T>(
  previous: readonly T[] | null,
  update?: LayoutArtifactUpdate<T>
): readonly T[] | null {
  return update === undefined
    ? previous
    : update.mode === 'clear'
      ? null
      : update.items
}

function freezeUpdate<T>(
  update: LayoutArtifactUpdate<T> | undefined,
  freezeItem: (value: T) => T,
  keyOf: (value: T) => string
): LayoutArtifactUpdate<T> | undefined {
  if (update === undefined) return undefined
  if (typeof update !== 'object' || update === null)
    throw new TypeError('Invalid layout artifact update.')
  if (update.mode === 'clear') return Object.freeze({ mode: 'clear' })
  if (update.mode !== 'replace' || !Array.isArray(update.items))
    throw new TypeError('Invalid layout artifact update.')
  const keys = new Set<string>()
  const items = update.items.map((item) => {
    if (typeof item !== 'object' || item === null)
      throw new TypeError('Invalid layout artifact item.')
    const frozen = freezeItem(item)
    const key = keyOf(frozen)
    if (keys.has(key)) throw new Error('Duplicate layout artifact ID/key.')
    keys.add(key)
    return frozen
  })
  return Object.freeze({ mode: 'replace', items: Object.freeze(items) })
}

function freezePoint(point: Point): Point {
  if (
    typeof point !== 'object' ||
    point === null ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    throw new TypeError(
      'Layout artifact point must contain finite coordinates.'
    )
  }
  return Object.freeze({ x: point.x, y: point.y })
}

function samePoint(a: Point, b: Point | null | undefined): boolean {
  return b !== undefined && b !== null && a.x === b.x && a.y === b.y
}
