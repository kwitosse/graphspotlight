import { createLayoutAbortError } from './abort-error.js'
import { arrangeLargeForces, LARGE_FORCE_NODE_COUNT } from './force-large.js'
import { separateNodes } from './arrangements/separate.js'
import { runAtOnce } from './slices.js'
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
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult,
  LayoutRunContext,
  LayoutCapabilities
} from './types.js'
import { applyMeasuredNoOverlap } from './no-overlap.js'
import { MEASURED_NODE_GAP } from './measured-nodes.js'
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
  /**
   * Steps of the simulation. Without positions, a graph of more than 5,000 nodes
   * starts from a good arrangement and takes at most 40.
   */
  readonly iterations?: number
  readonly center?: Point
  /** With measured nodes, two linked nodes get more room when they need it. */
  readonly linkDistance?: number
  readonly chargeStrength?: number
  readonly centerStrength?: number
  /** With measured nodes, a node gets a larger radius when it needs one. */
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

/** Passes over all measured nodes before the picture grows to make room. */
const SEPARATION_PASSES = 8
const SEPARATION_GROWTH = 1.1
/** Beyond this, the nodes are more than twenty times as far apart as before. */
const MAX_GROWTHS = 32

type ForceSimulationLink = SimulationLinkDatum<ForceSimulationNode>

export class ForceLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'force'

  readonly options: ResolvedForceLayoutOptions
  readonly capabilities: LayoutCapabilities
  private readonly accessors?: Readonly<ForceAccessors<NodeData, EdgeData>>
  private runGeneration = 0

  constructor(options: ForceLayoutOptions<NodeData, EdgeData> = {}) {
    this.options = normalizeForceLayoutOptions(options)
    this.accessors = normalizeForceAccessors(options.accessors)
    if (this.accessors) assertAccessorOptions(this.options)
    this.capabilities = Object.freeze({
      nodeGeometry: 'optional',
      measuresNodes: 'sized',
      ...(this.accessors ? { abortSignal: true } : {})
    })
  }

  get configurationKey(): string | undefined {
    return this.accessors ? undefined : JSON.stringify(this.options)
  }

  run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): LayoutResult {
    if (this.accessors === undefined)
      return runForceKernel(
        snapshot,
        this.options,
        undefined,
        undefined,
        context?.geometry,
        context?.fixedNodes
      )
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
    return runWithCompiledForces(
      snapshot,
      this.options,
      profile,
      current,
      context?.geometry
    )
  }
}

/** Internal Worker/kernel bridge; profiles are not a public package API. */
export function runWithCompiledForces<N, E>(
  snapshot: LayoutInput<N, E>,
  options: ResolvedForceLayoutOptions,
  profile: CompiledForceProfile,
  current: () => boolean = () => true,
  geometry?: LayoutGeometrySnapshot
): LayoutResult {
  assertCurrent(current)
  assertAccessorIterations(options.iterations)
  assertAccessorOptions(options)
  validateForceProfile(snapshot, profile)
  return runForceKernel(snapshot, options, profile, current, geometry)
}

/** The fields consumed by the one-shot solver, in input order. */
export interface ForceKernelInput {
  /** Needed with measured nodes, to check that they belong to this graph. */
  readonly version?: number
  readonly view?: LayoutInput['view']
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
  current: () => boolean = () => true,
  geometry?: LayoutGeometrySnapshot,
  fixedNodes: readonly LayoutNodePosition[] = []
): LayoutResult {
  const fixed = new Map(fixedNodes.map(({ key, position }) => [key, position]))
  if (geometry === undefined)
    return simulateForces(snapshot, options, profile, current, fixed)
  // Large nodes cannot pass each other. So they find their place as points
  // first, which leaves fewer crossings, and take up their room afterwards.
  // A large graph without places starts from an arrangement that knows the sizes.
  let settled = snapshot
  if (
    profile ||
    fixed.size > 0 ||
    snapshot.nodes.length <= LARGE_FORCE_NODE_COUNT ||
    snapshot.nodes.some(({ position }) => position !== null)
  ) {
    const { positions } = simulateForces(
      snapshot,
      options,
      profile,
      current,
      fixed
    )
    settled = {
      ...snapshot,
      nodes: snapshot.nodes.map(({ id, key }, index) => ({
        id,
        key,
        position: positions[index].position
      }))
    }
  }
  const result = separateMeasuredNodes(
    snapshot,
    simulateForces(
      settled,
      options,
      profile,
      current,
      fixed,
      bodyRadii(snapshot, geometry)
    ),
    geometry,
    options.center,
    fixed
  )
  assertCurrent(current)
  if (profile)
    for (const { position } of result.positions)
      validateAccessorPosition(position)
  return result
}

/**
 * Moves nodes apart that still overlap. Where a dense part has no room left, the
 * whole picture grows a little and the search goes on, within a bound on the work.
 */
export function separateMeasuredNodes(
  snapshot: ForceKernelInput,
  candidate: LayoutResult,
  geometry: LayoutGeometrySnapshot,
  center: Point,
  fixed: ReadonlyMap<string, Point> = new Map()
): LayoutResult {
  const count = snapshot.nodes.length
  // Every pass compares a node with the others above and below it. Their number
  // grows with the height of the picture.
  const perPass = count * Math.max(32, 8 * Math.sqrt(count))
  let result =
    count > LARGE_FORCE_NODE_COUNT && fixed.size === 0
      ? separateManyNodes(candidate, geometry)
      : candidate
  for (let round = 0; ; round++) {
    const separation = applyMeasuredNoOverlap(
      snapshot as LayoutInput,
      result,
      geometry,
      {
        ...(fixed.size > 0 && { fixedNodeKeys: [...fixed.keys()] }),
        maxIterations: SEPARATION_PASSES,
        maxPairChecks: Math.ceil(perPass * (SEPARATION_PASSES + 1))
      }
    )
    result = separation.result
    if (separation.diagnostics.status === 'separated' || round === MAX_GROWTHS)
      return result
    result = {
      positions: result.positions.map(({ id, key, position }) => ({
        id,
        key,
        position: fixed.get(key) ?? {
          x: center.x + (position.x - center.x) * SEPARATION_GROWTH,
          y: center.y + (position.y - center.y) * SEPARATION_GROWTH
        }
      })),
      bounds: null
    }
  }
}

/**
 * Does most of the same with a grid instead of comparisons across the whole
 * picture, so that a large graph passes the check above at once.
 */
function separateManyNodes(
  { positions }: LayoutResult,
  geometry: LayoutGeometrySnapshot
): LayoutResult {
  const measured = new Map(geometry.nodes.map((node) => [node.key, node]))
  const bodies = positions.map(({ key }) => measured.get(key))
  // Room on one side only moves the middle of a box away from its node.
  const shiftX = bodies.map((body) =>
    body ? (body.padding.right - body.padding.left) / 2 : 0
  )
  const shiftY = bodies.map((body) =>
    body ? (body.padding.bottom - body.padding.top) / 2 : 0
  )
  const x = Float64Array.from(
    positions,
    ({ position }, node) => position.x + shiftX[node]
  )
  const y = Float64Array.from(
    positions,
    ({ position }, node) => position.y + shiftY[node]
  )
  runAtOnce(
    separateNodes(
      x,
      y,
      Float64Array.from(bodies, (body) =>
        body ? body.size.width + body.padding.left + body.padding.right : 0
      ),
      Float64Array.from(bodies, (body) =>
        body ? body.size.height + body.padding.top + body.padding.bottom : 0
      ),
      0
    )
  )
  return {
    positions: positions.map(({ id, key }, node) => ({
      id,
      key,
      position: { x: x[node] - shiftX[node], y: y[node] - shiftY[node] }
    })),
    bounds: null
  }
}

/** Radius of the circle around each measured node, or 0 without a measurement. */
function bodyRadii(
  { nodes }: ForceKernelInput,
  geometry: LayoutGeometrySnapshot
): number[] {
  const measured = new Map(
    geometry.nodes.map(({ key, size, padding }) => [
      key,
      MEASURED_NODE_GAP / 2 +
        Math.hypot(
          size.width / 2 + Math.max(padding.left, padding.right),
          size.height / 2 + Math.max(padding.top, padding.bottom)
        )
    ])
  )
  return nodes.map(({ key }) => measured.get(key) ?? 0)
}

function simulateForces(
  snapshot: ForceKernelInput,
  options: ResolvedForceLayoutOptions,
  profile: CompiledForceProfile | undefined,
  current: () => boolean,
  fixed: ReadonlyMap<string, Point>,
  bodies?: readonly number[]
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
          position: clonePoint(fixed.get(node.key) ?? options.center)
        }
      ],
      boundsFromPoints([fixed.get(node.key) ?? options.center])
    )
  }

  const simulationNodes: ForceSimulationNode[] = graphNodes.map(
    (node, index) => {
      const pin = fixed.get(node.key)
      const position =
        pin ??
        (node.position !== null && isFinitePoint(node.position)
          ? node.position
          : fallbackPosition(index, graphNodes.length, options))
      if (profile) validateAccessorPosition(position)

      return {
        id: node.id,
        key: node.key,
        layoutIndex: index,
        x: position.x,
        y: position.y,
        vx: 0,
        vy: 0,
        ...(pin && { fx: pin.x, fy: pin.y })
      }
    }
  )
  const nodeKeys = new Set(simulationNodes.map((node) => node.key))
  const edges = snapshot.edges.filter(
    (edge) => nodeKeys.has(edge.sourceKey) && nodeKeys.has(edge.targetKey)
  )
  const simulationLinks = edges.map((edge): ForceSimulationLink => ({
    source: edge.sourceKey,
    target: edge.targetKey
  }))

  const linkDistance = (index: number): number =>
    profile?.values.linkDistance?.[index] ?? options.linkDistance
  const collisionRadius = (index: number): number =>
    profile?.values.nodeCollisionRadius?.[index] ?? options.collisionRadius
  const indexes = new Map(
    bodies && simulationNodes.map(({ key }, index) => [key, index])
  )

  assertCurrent(current)
  const radii = simulationNodes.map((_node, index) =>
    Math.max(collisionRadius(index), bodies?.[index] ?? 0)
  )
  if (
    !profile &&
    simulationNodes.length > LARGE_FORCE_NODE_COUNT &&
    options.iterations > 0 &&
    fixed.size === 0
  )
    return simulateLarge(
      graphNodes,
      simulationNodes,
      edges,
      radii,
      options,
      bodies
    )
  const links = forceLink<ForceSimulationNode, ForceSimulationLink>(
    simulationLinks
  )
    .id((node) => node.key)
    .distance((_link, index) => {
      if (!bodies) return linkDistance(index)
      const { sourceKey, targetKey } = edges[index]
      return Math.max(
        linkDistance(index),
        bodies[indexes.get(sourceKey)!] + bodies[indexes.get(targetKey)!]
      )
    })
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

  if (radii.some((radius) => radius > 0))
    simulation.force(
      'collision',
      forceCollide<ForceSimulationNode>(
        ({ layoutIndex }) => radii[layoutIndex]
      ).strength(0.7)
    )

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

function simulateLarge(
  graphNodes: ForceKernelInput['nodes'],
  start: readonly ForceSimulationNode[],
  edges: ForceKernelInput['edges'],
  radii: readonly number[],
  options: ResolvedForceLayoutOptions,
  bodies: readonly number[] | undefined
): LayoutResult {
  const indexes = new Map(start.map(({ key }, index) => [key, index]))
  const source = Uint32Array.from(edges, (edge) => indexes.get(edge.sourceKey)!)
  const target = Uint32Array.from(edges, (edge) => indexes.get(edge.targetKey)!)
  const x = Float64Array.from(start, (node) => node.x!)
  const y = Float64Array.from(start, (node) => node.y!)
  const length = Float64Array.from(source, (node, link) =>
    Math.max(
      options.linkDistance,
      bodies ? bodies[node] + bodies[target[link]] : 0
    )
  )
  arrangeLargeForces(
    x,
    y,
    { source, target, length },
    Float64Array.from(radii),
    options,
    graphNodes.every(({ position }) => position === null)
      ? 'new'
      : bodies
        ? 'settled'
        : 'placed'
  )
  const points = start.map((_, index) => ({ x: x[index], y: y[index] }))
  return freezeLayoutResult(
    start.map(({ id, key }, index) => ({ id, key, position: points[index] })),
    boundsFromPoints(points)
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
