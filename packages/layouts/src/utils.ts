import type { GraphBounds, Point } from '@graphspotlight/core'

import type {
  LayoutGeometryProvenance,
  LayoutNodeGeometry,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
import { freezeLayoutGeometryProvenance } from './geometry.js'

const floatBits = new DataView(new ArrayBuffer(8))

function adjacentFloat(value: number, upward: boolean): number {
  if (value === 0) return upward ? Number.MIN_VALUE : -Number.MIN_VALUE
  floatBits.setFloat64(0, value)
  const bits = floatBits.getBigUint64(0)
  floatBits.setBigUint64(0, bits + (value > 0 === upward ? 1n : -1n))
  return floatBits.getFloat64(0)
}

/**
 * The bounds after a move. Their size is computed again from the moved sides,
 * because rounding can change it and the engine rejects bounds that disagree.
 */
export function moveBounds(bounds: GraphBounds, by: Point): GraphBounds {
  const minX = bounds.minX + by.x
  const minY = bounds.minY + by.y
  const maxX = bounds.maxX + by.x
  const maxY = bounds.maxY + by.y
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

export function boundsFromPoints(points: readonly Point[]): GraphBounds | null {
  if (points.length === 0) {
    return null
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }

  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

export function boundsFromGeometryBoxes(
  nodes: readonly {
    readonly key?: string
    readonly position: Point
    readonly size: LayoutNodeGeometry['size']
    readonly padding: LayoutNodeGeometry['padding']
  }[],
  reservedWidths?: ReadonlyMap<string, number>
): GraphBounds | null {
  if (nodes.length === 0) return null

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const node of nodes) {
    const reservedWidth =
      node.key === undefined ? undefined : reservedWidths?.get(node.key)
    if (reservedWidth === undefined) {
      minX = Math.min(
        minX,
        node.position.x - node.size.width / 2 - node.padding.left
      )
      maxX = Math.max(
        maxX,
        node.position.x + node.size.width / 2 + node.padding.right
      )
    } else {
      const before = node.size.width / 2 + node.padding.left
      const after = reservedWidth - before
      // Anchor the edge farther from zero and derive its opposite from the local span.
      // Advance that opposite edge outward when the world grid would shrink the span.
      if (node.position.x <= before - reservedWidth / 2) {
        const left = node.position.x - before
        const right = left + reservedWidth
        minX = Math.min(minX, left)
        maxX = Math.max(
          maxX,
          right - left < reservedWidth ? adjacentFloat(right, true) : right
        )
      } else {
        const right = node.position.x + after
        const left = right - reservedWidth
        minX = Math.min(
          minX,
          right - left < reservedWidth ? adjacentFloat(left, false) : left
        )
        maxX = Math.max(maxX, right)
      }
    }
    minY = Math.min(
      minY,
      node.position.y - node.size.height / 2 - node.padding.top
    )
    maxY = Math.max(
      maxY,
      node.position.y + node.size.height / 2 + node.padding.bottom
    )
  }

  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

export function freezeLayoutResult(
  positions: readonly LayoutNodePosition[],
  bounds: GraphBounds | null,
  provenance?: LayoutGeometryProvenance
): LayoutResult {
  return Object.freeze({
    positions: Object.freeze(
      positions.map((nodePosition) =>
        Object.freeze({
          id: nodePosition.id,
          key: nodePosition.key,
          position: freezePoint(nodePosition.position),
          ...(nodePosition.outward === undefined
            ? {}
            : { outward: nodePosition.outward })
        })
      )
    ),
    bounds,
    ...(provenance === undefined
      ? {}
      : { provenance: freezeLayoutGeometryProvenance(provenance) })
  })
}

/**
 * Adds the direction away from a center to each node that has one. A node in the
 * center has no direction.
 */
export function withOutward(
  result: LayoutResult,
  centerOf: (key: string) => Point | undefined
): LayoutResult {
  return Object.freeze({
    ...result,
    positions: Object.freeze(
      result.positions.map((node) => {
        const center = centerOf(node.key)
        if (!center) return node
        const x = node.position.x - center.x,
          y = node.position.y - center.y
        return Math.hypot(x, y) < 1e-6
          ? node
          : Object.freeze({ ...node, outward: Math.atan2(y, x) })
      })
    )
  })
}

export function clonePoint(point: Point): Point {
  return freezePoint({ x: point.x, y: point.y })
}

export function freezePoint(point: Point): Point {
  return Object.freeze({ x: point.x, y: point.y })
}

export function validatePoint(point: Point, label: string): void {
  validateFiniteNumber(point.x, `${label} x`)
  validateFiniteNumber(point.y, `${label} y`)
}

export function validateInteger(value: number, label: string): void {
  validateFiniteNumber(value, label)

  if (!Number.isInteger(value)) {
    throw new RangeError(`${label} must be an integer.`)
  }
}

export function validateFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be finite.`)
  }
}
