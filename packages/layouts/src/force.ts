import { createLayoutAbortError } from './abort-error.js'
import { createProfileTick } from './force-mass.js'
import type {
  GraphBounds,
  GraphId,
  InternalGraphId,
  Point
} from '@graphspotlight/core'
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
  LayoutResult,
  LayoutRunContext,
  LayoutCapabilities
} from './types.js'
import {
  normalizeForceAccessors,
  compileForceProfile,
  validateForceProfile,
  validateAccessorPosition,
  validateAccessorCoordinates,
  assertAccessorIterations,
  assertAccessorOptions,
  assertCurrent,
  type ForceAccessors,
  type CompiledForceProfile
} from './force-accessors.js'

export const DEFAULT_FORCE_LAYOUT_ITERATIONS = 120
export const DEFAULT_FORCE_LAYOUT_LINK_DISTANCE = 80
export const DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH = -120
export const DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH = 0.08
export const DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS = 0
export const DEFAULT_FORCE_LAYOUT_SEED = 1

export type ForceLayoutSpacing = 'compact' | 'labels'

const COMPACT_SPACING = {
  linkDistance: DEFAULT_FORCE_LAYOUT_LINK_DISTANCE,
  chargeStrength: DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH,
  collisionRadius: DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS
} as const

/**
 * Distances for small graphs with visible labels: enough room for default
 * node bodies and the names below them.
 */
const LABEL_SPACING = {
  linkDistance: 90,
  chargeStrength: -320,
  collisionRadius: 34
} as const

export interface ForceLayoutBaseOptions {
  /**
   * How much room nodes get when `linkDistance`, `chargeStrength` or
   * `collisionRadius` is not set. `'compact'` (default) suits large graphs.
   * `'labels'` keeps the nodes of a small graph far enough apart to read their
   * labels. Distances you set yourself always win.
   */
  readonly spacing?: ForceLayoutSpacing
  readonly iterations?: number
  readonly center?: Point
  readonly linkDistance?: number
  readonly chargeStrength?: number
  readonly centerStrength?: number
  readonly collisionRadius?: number
  readonly seed?: number
}
export interface ForceLayoutOptions<
  N = unknown,
  E = unknown
> extends ForceLayoutBaseOptions {
  readonly accessors?: ForceAccessors<N, E>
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

type ForceSimulationLink = SimulationLinkDatum<ForceSimulationNode>

export class ForceLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'force'

  readonly options: ResolvedForceLayoutOptions
  readonly capabilities?: LayoutCapabilities
  private readonly accessors?: Readonly<ForceAccessors<NodeData, EdgeData>>
  private runGeneration = 0

  constructor(options: ForceLayoutOptions<NodeData, EdgeData> = {}) {
    this.options = normalizeForceLayoutOptions(options)
    this.accessors = normalizeForceAccessors(options.accessors)
    if (this.accessors) {
      assertAccessorOptions(this.options)
      this.capabilities = Object.freeze({ abortSignal: true })
    }
  }

  get configurationKey(): string | undefined {
    return this.accessors ? undefined : JSON.stringify(this.options)
  }

  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    if (this.accessors === undefined)
      return runForceKernel(snapshot, this.options)
    if (context?.signal?.aborted)
      throw createLayoutAbortError(
        'Force accessor request was superseded or cancelled.',
        'cancelled'
      )
    const generation = ++this.runGeneration
    const current = (): boolean =>
      generation === this.runGeneration && context?.signal?.aborted !== true
    assertAccessorIterations(this.options.iterations)
    const profile = compileForceProfile(snapshot, this.accessors, current)
    return runWithCompiledForces(snapshot, this.options, profile, current)
  }
}

/** Internal Worker/kernel bridge; profiles are not a public package API. */
export function runWithCompiledForces<N, E>(
  snapshot: LayoutInput<N, E>,
  options: ResolvedForceLayoutOptions,
  profile: CompiledForceProfile,
  current: () => boolean = () => true
): LayoutResult {
  assertCurrent(current)
  assertAccessorIterations(options.iterations)
  assertAccessorOptions(options)
  validateForceProfile(snapshot, profile)
  return runForceKernel(snapshot, options, profile, current)
}

/** The fields consumed by the one-shot solver, in input order. */
export interface ForceKernelInput {
  readonly nodes: readonly Pick<
    LayoutInput['nodes'][number],
    'id' | 'key' | 'position'
  >[]
  readonly edges: readonly Pick<
    LayoutInput['edges'][number],
    'sourceKey' | 'targetKey'
  >[]
}

export function runForceKernel(
  snapshot: ForceKernelInput,
  options: ResolvedForceLayoutOptions,
  profile?: CompiledForceProfile,
  current: () => boolean = () => true
): LayoutResult {
  const graphNodes = snapshot.nodes

  if (graphNodes.length === 0) {
    return freezeLayoutResult([], null)
  }

  if (graphNodes.length === 1 && profile === undefined) {
    const node = graphNodes[0]

    return freezeLayoutResult(
      [
        {
          id: node.id,
          key: node.key,
          position: clonePoint(options.center)
        }
      ],
      boundsFromPoints([options.center])
    )
  }

  const simulationNodes: ForceSimulationNode[] = graphNodes.map(
    (node, index) => {
      const position =
        node.position !== null && isFinitePoint(node.position)
          ? node.position
          : fallbackPosition(index, graphNodes.length, options)
      if (profile) validateAccessorPosition(position)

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
      source: edge.sourceKey,
      target: edge.targetKey
    }))

  assertCurrent(current)
  const links = forceLink<ForceSimulationNode, ForceSimulationLink>(
    simulationLinks
  )
    .id((node) => node.key)
    .distance(
      profile?.values.linkDistance
        ? (_link, index) => profile.values.linkDistance![index]
        : options.linkDistance
    )
  if (profile?.values.linkStrength)
    links.strength((_link, index) => profile.values.linkStrength![index])
  const simulation = forceSimulation<ForceSimulationNode, ForceSimulationLink>(
    simulationNodes
  )
    .stop()
    .randomSource(createSeededRandom(options.seed))
    .alpha(1)
    .force('link', links)
    .force(
      'charge',
      forceManyBody<ForceSimulationNode>().strength(
        profile?.values.nodeCharge
          ? (node) => profile.values.nodeCharge![node.layoutIndex]
          : options.chargeStrength
      )
    )
    .force(
      'x',
      forceX<ForceSimulationNode>(options.center.x).strength(
        profile?.values.nodeCenterStrength
          ? (node) => profile.values.nodeCenterStrength![node.layoutIndex]
          : options.centerStrength
      )
    )
    .force(
      'y',
      forceY<ForceSimulationNode>(options.center.y).strength(
        profile?.values.nodeCenterStrength
          ? (node) => profile.values.nodeCenterStrength![node.layoutIndex]
          : options.centerStrength
      )
    )

  if (
    profile?.values.nodeCollisionRadius
      ? profile.values.nodeCollisionRadius.some((radius) => radius > 0)
      : options.collisionRadius > 0
  ) {
    simulation.force(
      'collision',
      forceCollide<ForceSimulationNode>(
        profile?.values.nodeCollisionRadius
          ? (node) => profile.values.nodeCollisionRadius![node.layoutIndex]
          : options.collisionRadius
      ).strength(0.7)
    )
  }

  if (profile) {
    const step = createProfileTick(simulation, profile.values.nodeMass)
    try {
      for (let tick = 0; tick < options.iterations; tick++) {
        step()
        for (const node of simulationNodes)
          validateAccessorCoordinates(node.x, node.y)
      }
    } finally {
      simulation.stop()
    }
  } else simulation.tick(options.iterations).stop()
  assertCurrent(current)

  const positions = simulationNodes
    .slice()
    .sort((a, b) => a.layoutIndex - b.layoutIndex)
    .map((node): LayoutNodePosition => {
      const position = pointFromSimulationNode(node)
      if (profile) validateAccessorPosition(position)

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

/**
 * Creates a force-directed layout: edges pull nodes together and nodes push
 * each other apart. Suits general networks without a clear direction.
 */
export function createForceLayout<NodeData = unknown, EdgeData = unknown>(
  options: ForceLayoutOptions<NodeData, EdgeData> = {}
): ForceLayout<NodeData, EdgeData> {
  return new ForceLayout<NodeData, EdgeData>(options)
}

function normalizeForceLayoutOptions(
  options: ForceLayoutBaseOptions
): ResolvedForceLayoutOptions {
  const iterations = options.iterations ?? DEFAULT_FORCE_LAYOUT_ITERATIONS
  const center = options.center ?? { x: 0, y: 0 }
  const { spacing = 'compact' } = options
  if (spacing !== 'compact' && spacing !== 'labels')
    throw new TypeError('Force layout spacing must be "compact" or "labels".')
  const distances = spacing === 'labels' ? LABEL_SPACING : COMPACT_SPACING
  const linkDistance = options.linkDistance ?? distances.linkDistance
  const chargeStrength = options.chargeStrength ?? distances.chargeStrength
  const centerStrength =
    options.centerStrength ?? DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH
  const collisionRadius = options.collisionRadius ?? distances.collisionRadius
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
