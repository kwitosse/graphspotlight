import type { GraphBounds, Point } from '@graphora/core'

import type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'

export const DEFAULT_CIRCULAR_LAYOUT_RADIUS = 100

export type CircularLayoutDirection = 'clockwise' | 'counterclockwise'

export interface CircularLayoutOptions {
  readonly radius?: number
  readonly center?: Point
  readonly startAngle?: number
  readonly direction?: CircularLayoutDirection
  readonly preserveExistingPositions?: boolean
}

export interface ResolvedCircularLayoutOptions {
  readonly radius: number
  readonly center: Point
  readonly startAngle: number
  readonly direction: CircularLayoutDirection
  readonly preserveExistingPositions: boolean
}

export class CircularLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'circular'

  readonly options: ResolvedCircularLayoutOptions

  constructor(options: CircularLayoutOptions = {}) {
    this.options = normalizeCircularLayoutOptions(options)
  }

  run(snapshot: LayoutInput<NodeData, EdgeData>): LayoutResult {
    const nodes = snapshot.nodes

    if (nodes.length === 0) {
      return freezeLayoutResult([], null)
    }

    if (nodes.length === 1) {
      const node = nodes[0]
      const position =
        this.options.preserveExistingPositions && node.position !== null
          ? node.position
          : this.options.center

      return freezeLayoutResult(
        [
          {
            id: node.id,
            key: node.key,
            position: clonePoint(position)
          }
        ],
        boundsFromPoints([position])
      )
    }

    const directionMultiplier = this.options.direction === 'clockwise' ? -1 : 1
    const step = (Math.PI * 2) / nodes.length
    const positions = nodes.map((node, index): LayoutNodePosition => {
      const position =
        this.options.preserveExistingPositions && node.position !== null
          ? node.position
          : pointOnCircle(
              this.options.center,
              this.options.radius,
              this.options.startAngle + step * index * directionMultiplier
            )

      return {
        id: node.id,
        key: node.key,
        position: clonePoint(position)
      }
    })

    return freezeLayoutResult(
      positions,
      boundsFromPoints(positions.map((position) => position.position))
    )
  }
}

export function createCircularLayout<NodeData = unknown, EdgeData = unknown>(
  options: CircularLayoutOptions = {}
): CircularLayout<NodeData, EdgeData> {
  return new CircularLayout<NodeData, EdgeData>(options)
}

function normalizeCircularLayoutOptions(
  options: CircularLayoutOptions
): ResolvedCircularLayoutOptions {
  const radius = options.radius ?? DEFAULT_CIRCULAR_LAYOUT_RADIUS
  const center = options.center ?? { x: 0, y: 0 }
  const startAngle = options.startAngle ?? 0
  const direction = options.direction ?? 'counterclockwise'
  const preserveExistingPositions = options.preserveExistingPositions ?? false

  validateFiniteNumber(radius, 'Circular layout radius')
  validatePoint(center, 'Circular layout center')
  validateFiniteNumber(startAngle, 'Circular layout start angle')

  if (radius < 0) {
    throw new RangeError(
      'Circular layout radius must be greater than or equal to 0.'
    )
  }

  return Object.freeze({
    radius,
    center: freezePoint(center),
    startAngle,
    direction,
    preserveExistingPositions
  })
}

function pointOnCircle(center: Point, radius: number, angle: number): Point {
  return freezePoint({
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius
  })
}

function boundsFromPoints(points: readonly Point[]): GraphBounds | null {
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

function freezeLayoutResult(
  positions: readonly LayoutNodePosition[],
  bounds: GraphBounds | null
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
    bounds
  })
}

function clonePoint(point: Point): Point {
  return freezePoint({ x: point.x, y: point.y })
}

function freezePoint(point: Point): Point {
  return Object.freeze({ x: point.x, y: point.y })
}

function validatePoint(point: Point, label: string): void {
  validateFiniteNumber(point.x, `${label} x`)
  validateFiniteNumber(point.y, `${label} y`)
}

function validateFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be finite.`)
  }
}
