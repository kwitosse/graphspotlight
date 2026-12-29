import type { EngineState } from './engine-state.js'
import { layoutProvenanceEquals } from './layout-geometry.js'
import type {
  CustomLayoutNodePosition,
  CustomLayoutResult,
  LayoutGeometrySnapshot,
  LayoutResult
} from '@graphspotlight/layouts'
import type { GraphViewSnapshot } from './view.js'
import type {
  GraphBounds,
  GraphSnapshot,
  InternalGraphId,
  Point,
  GraphId
} from '@graphspotlight/core'

export function validateResultProvenance(
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot | null
): void {
  if (result.provenance === undefined) return
  if (
    geometry === null ||
    !layoutProvenanceEquals(result.provenance, geometry.provenance)
  ) {
    throw new Error('Layout result geometry provenance is not current.')
  }
}

export function validateGeometryAwareBounds<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphSnapshot<NodeData, EdgeData>
): void {
  if (result.provenance === undefined || result.bounds !== null) return
  const positionedKeys = new Set(result.positions.map((item) => item.key))
  const leavesPositionedNode = snapshot.nodes.some(
    (node) => positionedKeys.has(node.key) || node.position !== null
  )
  if (leavesPositionedNode) {
    throw new Error(
      'A geometry-aware layout result cannot use null bounds while active nodes remain positioned.'
    )
  }
}

/** Fills in what a custom layout may leave out. Complete results stay as is. */
export function completeLayoutResult<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: CustomLayoutResult
): LayoutResult {
  if (typeof result !== 'object' || result === null)
    throw new TypeError('Layout result must be an object.')
  // Anything else is reported by the validation that follows.
  if (!Array.isArray(result.positions)) return result as LayoutResult
  let { positions } = result
  if (positions.some((item) => item?.key === undefined))
    positions = positions.map((item) =>
      item?.key === undefined ? { ...item, key: String(item?.id) } : item
    )
  const { bounds = positionBounds(runtime, result, positions) } = result
  return positions === result.positions && bounds === result.bounds
    ? (result as LayoutResult)
    : ({ ...result, positions, bounds } as LayoutResult)
}

/** Every placed node counts, because a layout may move only some of them. */
function positionBounds<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { provenance }: CustomLayoutResult,
  positions: readonly CustomLayoutNodePosition[]
): GraphBounds | null {
  const points = new Map(positions.map(({ key, position }) => [key, position]))
  for (const { key, position } of runtime.engine.viewSnapshot().nodes)
    if (position && !points.has(key)) points.set(key, position)
  const boxes = new Map(
    provenance && runtime.layoutGeometry?.nodes.map((node) => [node.key, node])
  )
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const [key, point] of points) {
    const { size, padding } = boxes.get(key!) ?? {}
    const x = (size?.width ?? 0) / 2
    const y = (size?.height ?? 0) / 2
    minX = Math.min(minX, point?.x - x - (padding?.left ?? 0))
    minY = Math.min(minY, point?.y - y - (padding?.top ?? 0))
    maxX = Math.max(maxX, point?.x + x + (padding?.right ?? 0))
    maxY = Math.max(maxY, point?.y + y + (padding?.bottom ?? 0))
  }
  // Invalid positions are reported by the validation that follows.
  if (!Number.isFinite(maxX - minX) || !Number.isFinite(maxY - minY))
    return null
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

export function validateLayoutResultForView<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): void {
  if (typeof result !== 'object' || result === null) {
    throw new TypeError('Layout result must be an object.')
  }
  if (!Array.isArray(result.positions)) {
    throw new TypeError('Layout result positions must be an array.')
  }
  validateLayoutBounds(result.bounds)
  if (
    result.positions.some((node) =>
      [node?.outward, node?.nodeSize?.width, node?.nodeSize?.height].some(
        (value) => value !== undefined && !Number.isFinite(value)
      )
    )
  )
    throw new TypeError('outward and nodeSize of a node must be finite.')
  const seenKeys = new Set<InternalGraphId>()
  const nodesByKey = new Map(snapshot.nodes.map((node) => [node.key, node]))

  for (const nodePosition of result.positions) {
    validateLayoutNodePosition(nodePosition.position, nodePosition.id)

    if (seenKeys.has(nodePosition.key)) {
      throw new Error(
        `Layout result contains duplicate node key ${JSON.stringify(nodePosition.key)}.`
      )
    }

    seenKeys.add(nodePosition.key)

    const node = nodesByKey.get(nodePosition.key)

    if (!node || node.id !== nodePosition.id) {
      throw new Error(
        `Layout result references unknown node ${JSON.stringify(nodePosition.id)}.`
      )
    }
  }
}

function validateLayoutBounds(bounds: LayoutResult['bounds']): void {
  if (bounds === null) return
  if (typeof bounds !== 'object') {
    throw new TypeError('Layout result bounds must be an object or null.')
  }
  for (const field of [
    'minX',
    'minY',
    'maxX',
    'maxY',
    'width',
    'height'
  ] as const) {
    if (!Number.isFinite(bounds[field])) {
      throw new Error(`Layout result bounds ${field} must be finite.`)
    }
  }
  if (
    bounds.maxX < bounds.minX ||
    bounds.maxY < bounds.minY ||
    bounds.width !== bounds.maxX - bounds.minX ||
    bounds.height !== bounds.maxY - bounds.minY
  ) {
    throw new Error('Layout result bounds are inconsistent.')
  }
}

export function validateLayoutNodePosition(
  position: Point,
  nodeId: GraphId
): void {
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) {
    throw new Error(
      `Layout result position for node ${JSON.stringify(nodeId)} must contain finite x and y numbers.`
    )
  }
}
