import type {
  GraphBounds,
  GraphId,
  InternalGraphId,
  Point
} from '@graphora/core'
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum
} from 'd3-force'

import type {
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'

export const DEFAULT_FORCE_LAYOUT_ITERATIONS = 120
export const DEFAULT_FORCE_LAYOUT_LINK_DISTANCE = 80
export const DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH = -120
export const DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH = 0.08
export const DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS = 0
export const DEFAULT_FORCE_LAYOUT_SEED = 1

export interface ForceLayoutOptions {
  readonly iterations?: number
  readonly center?: Point
  readonly linkDistance?: number
  readonly chargeStrength?: number
  readonly centerStrength?: number
  readonly collisionRadius?: number
  readonly seed?: number
}

export interface ResolvedForceLayoutOptions {
  readonly iterations: number
  readonly center: Point
  readonly linkDistance: number
  readonly chargeStrength: number
  readonly centerStrength: number
  readonly collisionRadius: number
  readonly seed: number
}

interface ForceSimulationNode extends SimulationNodeDatum {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly layoutIndex: number
}

interface ForceSimulationLink extends SimulationLinkDatum<ForceSimulationNode> {
  readonly key: InternalGraphId
}

export class ForceLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'force'

  readonly options: ResolvedForceLayoutOptions

  constructor(options: ForceLayoutOptions = {}) {
    this.options = normalizeForceLayoutOptions(options)
  }

  run(snapshot: LayoutInput<NodeData, EdgeData>): LayoutResult {
    const graphNodes = snapshot.nodes

    if (graphNodes.length === 0) {
      return freezeLayoutResult([], null)
    }

    if (graphNodes.length === 1) {
      const node = graphNodes[0]

      return freezeLayoutResult(
        [
          {
            id: node.id,
            key: node.key,
            position: clonePoint(this.options.center)
          }
        ],
        boundsFromPoints([this.options.center])
      )
    }

    const simulationNodes: ForceSimulationNode[] = graphNodes.map(
      (node, index) => {
        const position =
          node.position !== null && isFinitePoint(node.position)
            ? node.position
            : fallbackPosition(index, graphNodes.length, this.options)

        return {
          id: node.id,
          key: node.key,
          layoutIndex: index,
          x: position.x,
          y: position.y,
          vx: 0,
          vy: 0
        }
      }
    )
    const nodeKeys = new Set(simulationNodes.map((node) => node.key))
    const simulationLinks: ForceSimulationLink[] = snapshot.edges
      .filter(
        (edge) => nodeKeys.has(edge.sourceKey) && nodeKeys.has(edge.targetKey)
      )
      .map((edge) => ({
        key: edge.key,
        source: edge.sourceKey,
        target: edge.targetKey
      }))

    const simulation = forceSimulation<
      ForceSimulationNode,
      ForceSimulationLink
    >(simulationNodes)
      .stop()
      .randomSource(createSeededRandom(this.options.seed))
      .alpha(1)
      .force(
        'link',
        forceLink<ForceSimulationNode, ForceSimulationLink>(simulationLinks)
          .id((node) => node.key)
          .distance(this.options.linkDistance)
      )
      .force(
        'charge',
        forceManyBody<ForceSimulationNode>().strength(
          this.options.chargeStrength
        )
      )
      .force(
        'x',
        forceX<ForceSimulationNode>(this.options.center.x).strength(
          this.options.centerStrength
        )
      )
      .force(
        'y',
        forceY<ForceSimulationNode>(this.options.center.y).strength(
          this.options.centerStrength
        )
      )

    if (this.options.collisionRadius > 0) {
      simulation.force(
        'collision',
        forceCollide<ForceSimulationNode>(
          this.options.collisionRadius
        ).strength(0.7)
      )
    }

    simulation.tick(this.options.iterations).stop()

    const positions = simulationNodes
      .slice()
      .sort((a, b) => a.layoutIndex - b.layoutIndex)
      .map((node): LayoutNodePosition => {
        const position = pointFromSimulationNode(node)

        return {
          id: node.id,
          key: node.key,
          position
        }
      })

    return freezeLayoutResult(
      positions,
      boundsFromPoints(positions.map((position) => position.position))
    )
  }
}

export function createForceLayout<NodeData = unknown, EdgeData = unknown>(
  options: ForceLayoutOptions = {}
): ForceLayout<NodeData, EdgeData> {
  return new ForceLayout<NodeData, EdgeData>(options)
}

function normalizeForceLayoutOptions(
  options: ForceLayoutOptions
): ResolvedForceLayoutOptions {
  const iterations = options.iterations ?? DEFAULT_FORCE_LAYOUT_ITERATIONS
  const center = options.center ?? { x: 0, y: 0 }
  const linkDistance =
    options.linkDistance ?? DEFAULT_FORCE_LAYOUT_LINK_DISTANCE
  const chargeStrength =
    options.chargeStrength ?? DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH
  const centerStrength =
    options.centerStrength ?? DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH
  const collisionRadius =
    options.collisionRadius ?? DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS
  const seed = options.seed ?? DEFAULT_FORCE_LAYOUT_SEED

  validateInteger(iterations, 'Force layout iterations')
  validatePoint(center, 'Force layout center')
  validateFiniteNumber(linkDistance, 'Force layout link distance')
  validateFiniteNumber(chargeStrength, 'Force layout charge strength')
  validateFiniteNumber(centerStrength, 'Force layout center strength')
  validateFiniteNumber(collisionRadius, 'Force layout collision radius')
  validateFiniteNumber(seed, 'Force layout seed')

  if (iterations < 0) {
    throw new RangeError(
      'Force layout iterations must be greater than or equal to 0.'
    )
  }

  if (linkDistance < 0) {
    throw new RangeError(
      'Force layout link distance must be greater than or equal to 0.'
    )
  }

  if (centerStrength < 0 || centerStrength > 1) {
    throw new RangeError(
      'Force layout center strength must be between 0 and 1.'
    )
  }

  if (collisionRadius < 0) {
    throw new RangeError(
      'Force layout collision radius must be greater than or equal to 0.'
    )
  }

  return Object.freeze({
    iterations,
    center: freezePoint(center),
    linkDistance,
    chargeStrength,
    centerStrength,
    collisionRadius,
    seed
  })
}

export function fallbackPosition(
  index: number,
  nodeCount: number,
  options: ResolvedForceLayoutOptions
): Point {
  const radius = options.linkDistance * Math.max(1, nodeCount / (Math.PI * 2))
  const angleOffset = createSeededRandom(options.seed)() * Math.PI * 2
  const angle = angleOffset + (index / nodeCount) * Math.PI * 2

  return {
    x: options.center.x + Math.cos(angle) * radius,
    y: options.center.y + Math.sin(angle) * radius
  }
}

function pointFromSimulationNode(node: ForceSimulationNode): Point {
  const x = node.x ?? Number.NaN
  const y = node.y ?? Number.NaN

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error(
      `Force layout produced a non-finite position for ${node.key}.`
    )
  }

  return { x, y }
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

function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
}

function validatePoint(point: Point, label: string): void {
  validateFiniteNumber(point.x, `${label} x`)
  validateFiniteNumber(point.y, `${label} y`)
}

function validateInteger(value: number, label: string): void {
  validateFiniteNumber(value, label)

  if (!Number.isInteger(value)) {
    throw new RangeError(`${label} must be an integer.`)
  }
}

function validateFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be finite.`)
  }
}

export function createSeededRandom(seed: number): () => number {
  let state = Math.trunc(seed) >>> 0

  if (state === 0) {
    state = DEFAULT_FORCE_LAYOUT_SEED
  }

  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
