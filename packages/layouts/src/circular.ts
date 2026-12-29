import type { Point } from '@graphspotlight/core'

import type {
  GraphLayout,
  LayoutCapabilities,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult,
  LayoutRunContext
} from './types.js'
import { createCircleTreeLayout } from './arrangements/circles.js'
import {
  MEASURED_NODE_GAP,
  placeMeasuredNodes,
  type MeasuredBody
} from './measured-nodes.js'
import {
  boundsFromPoints,
  clonePoint,
  freezeLayoutResult,
  freezePoint,
  validateFiniteNumber,
  validatePoint,
  withOutward
} from './utils.js'

export const DEFAULT_CIRCULAR_LAYOUT_RADIUS = 100

export type CircularLayoutDirection = 'clockwise' | 'counterclockwise'

export interface CircularLayoutOptions {
  /**
   * Distance of the nodes from the center. Default 100. With measured nodes, the
   * circle gets larger when the nodes need more room.
   */
  readonly radius?: number
  readonly center?: Point
  readonly startAngle?: number
  readonly direction?: CircularLayoutDirection
  readonly preserveExistingPositions?: boolean
  /**
   * `'one'` places all nodes on one circle. `'parts'` gives each part that stays
   * connected when any one node is removed a circle of its own, with trees on
   * the outside. The circles are then as small as their nodes allow, so
   * `radius` and `preserveExistingPositions` cannot be set. Default `'one'`.
   */
  readonly circles?: 'one' | 'parts'
}

export interface ResolvedCircularLayoutOptions {
  readonly radius: number
  readonly center: Point
  readonly startAngle: number
  readonly direction: CircularLayoutDirection
  readonly preserveExistingPositions: boolean
  readonly circles: 'one' | 'parts'
}

export class CircularLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'circular'
  readonly capabilities: LayoutCapabilities

  readonly options: ResolvedCircularLayoutOptions
  readonly #parts: GraphLayout<NodeData, EdgeData> | undefined
  /** Without a start angle, the picture turns until it fits. */
  readonly #turns: boolean

  constructor(options: CircularLayoutOptions = {}) {
    this.options = normalizeCircularLayoutOptions(options)
    const { circles, center, direction } = this.options
    this.capabilities = Object.freeze({
      nodeGeometry: 'optional',
      measuresNodes: true,
      ...(circles === 'parts' && { labelRoom: true })
    })
    this.#turns = circles === 'parts' && options.startAngle === undefined
    if (circles === 'parts')
      this.#parts = createCircleTreeLayout<NodeData, EdgeData>({
        center,
        startAngle: options.startAngle,
        clockwise: direction === 'clockwise'
      })
  }

  get configurationKey(): string {
    return JSON.stringify(
      this.#turns ? { ...this.options, startAngle: 'fit' } : this.options
    )
  }

  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    if (this.#parts) return this.#parts.run(snapshot, context) as LayoutResult
    return withOutward(this.place(snapshot, context), () => this.options.center)
  }

  private place(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    const result = this.placePoints(snapshot)
    if (context?.geometry === undefined) return result
    const { center, preserveExistingPositions } = this.options
    return placeMeasuredNodes(
      snapshot,
      result,
      context.geometry,
      'Circular layout',
      (nodes) => {
        const keeps = snapshot.nodes.map(
          ({ position }) => preserveExistingPositions && position !== null
        )
        const angles = nodes.map((_node, index) =>
          this.angle(index, nodes.length)
        )
        const radius =
          nodes.length === 1
            ? 0
            : fittingRadius(nodes, angles, keeps, this.options.radius)
        return nodes.map((_node, index) =>
          keeps[index] ? null : pointOnCircle(center, radius, angles[index])
        )
      }
    )
  }

  private angle(index: number, count: number): number {
    const directionMultiplier = this.options.direction === 'clockwise' ? -1 : 1
    const step = (Math.PI * 2) / count
    return this.options.startAngle + step * index * directionMultiplier
  }

  private placePoints(snapshot: LayoutInput<NodeData, EdgeData>): LayoutResult {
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

    const positions = nodes.map((node, index): LayoutNodePosition => {
      const position =
        this.options.preserveExistingPositions && node.position !== null
          ? node.position
          : pointOnCircle(
              this.options.center,
              this.options.radius,
              this.angle(index, nodes.length)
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

/**
 * Creates a layout that places all nodes on one circle. With measured nodes, for
 * example from `measureNodes`, the circle grows so that they do not overlap.
 */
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
  const circles = options.circles ?? 'one'

  validateFiniteNumber(radius, 'Circular layout radius')
  validatePoint(center, 'Circular layout center')
  validateFiniteNumber(startAngle, 'Circular layout start angle')

  if (circles !== 'one' && circles !== 'parts')
    throw new TypeError(
      `Circular layout circles must be 'one' or 'parts', not ${String(circles)}.`
    )
  if (
    circles === 'parts' &&
    (options.radius !== undefined || preserveExistingPositions)
  )
    throw new TypeError(
      "With circles: 'parts', the circular layout finds its own radii and moves all nodes. Leave out radius and preserveExistingPositions."
    )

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
    preserveExistingPositions,
    circles
  })
}

/** The smallest radius, from `minimum` up, at which no two nodes overlap. */
function fittingRadius(
  nodes: readonly MeasuredBody[],
  angles: readonly number[],
  keeps: readonly boolean[],
  minimum: number
): number {
  const count = nodes.length
  const cos = angles.map(Math.cos)
  const sin = angles.map(Math.sin)
  let widest = 0
  let highest = 0
  for (const { width, height } of nodes) {
    widest = Math.max(widest, width)
    highest = Math.max(highest, height)
  }
  const reach = Math.hypot(
    widest + MEASURED_NODE_GAP,
    highest + MEASURED_NODE_GAP
  )
  let radius = minimum
  for (let steps = 1; steps <= count / 2; steps++) {
    // Nodes this far apart along the circle cannot touch any more.
    if (2 * radius * Math.sin((Math.PI * steps) / count) >= reach) break
    for (let first = 0; first < count; first++) {
      const second = (first + steps) % count
      if (keeps[first] || keeps[second]) continue
      const a = nodes[first]
      const b = nodes[second]
      const width = (a.width + b.width) / 2 + MEASURED_NODE_GAP
      const height = (a.height + b.height) / 2 + MEASURED_NODE_GAP
      radius = Math.max(
        radius,
        Math.min(
          width / Math.abs(cos[first] - cos[second]),
          height / Math.abs(sin[first] - sin[second])
        )
      )
    }
  }
  return radius
}

function pointOnCircle(center: Point, radius: number, angle: number): Point {
  return freezePoint({
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius
  })
}
