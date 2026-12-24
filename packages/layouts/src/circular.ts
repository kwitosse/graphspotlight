import type { Point } from '@graphspotlight/core'

import type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'
import {
  boundsFromPoints,
  clonePoint,
  freezeLayoutResult,
  freezePoint,
  validateFiniteNumber,
  validatePoint
} from './utils.js'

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

  get configurationKey(): string {
    return JSON.stringify(this.options)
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

/** Creates a layout that places all nodes on one circle. */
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
