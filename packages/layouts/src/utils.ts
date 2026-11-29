import type { GraphBounds, Point } from '@graphspotlight/core'

import type {
  LayoutGeometryProvenance,
  LayoutNodeGeometry,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
import { freezeLayoutGeometryProvenance } from './geometry.js'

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
    readonly position: Point
    readonly size: LayoutNodeGeometry['size']
    readonly padding: LayoutNodeGeometry['padding']
  }[]
): GraphBounds | null {
  if (nodes.length === 0) return null

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const node of nodes) {
    minX = Math.min(
      minX,
      node.position.x - node.size.width / 2 - node.padding.left
    )
    minY = Math.min(
      minY,
      node.position.y - node.size.height / 2 - node.padding.top
    )
    maxX = Math.max(
      maxX,
      node.position.x + node.size.width / 2 + node.padding.right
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
          position: freezePoint(nodePosition.position)
        })
      )
    ),
    bounds,
    ...(provenance === undefined
      ? {}
      : { provenance: freezeLayoutGeometryProvenance(provenance) })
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
