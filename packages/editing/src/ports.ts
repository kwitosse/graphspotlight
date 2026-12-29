import type {
  GraphAttributes,
  GraphAttributeValue,
  GraphEdge,
  GraphId
} from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphEdgeAnchors
} from '@graphspotlight/engine'
import {
  nodeBodyBoundary,
  nodeBodyExtent,
  paintedNodeShape,
  type RenderNode,
  type WorldPoint
} from '@graphspotlight/renderer'
import { hasRightAngles, squareLine } from './right-angles.js'

/** What a rule for right-angled edges can look at. */
type RuledEdge = Pick<GraphEdge, 'id' | 'attributes' | 'label' | 'data'>

/**
 * Node side on which a port sits.
 *
 * @experimental
 */
export type PortSide = 'top' | 'right' | 'bottom' | 'left'

/**
 * Which edge ends may attach. `out` accepts the source end of a directed
 * edge, `in` the target end. Undirected edges ignore direction.
 *
 * @experimental
 */
export type PortDirection = 'in' | 'out' | 'both'

/**
 * Serializable port declaration, stored on the node by default.
 *
 * @experimental
 */
export interface PortDefinition {
  /** Stable identity, unique within its node. */
  readonly id: string
  readonly side: PortSide
  /** Position along the side, 0 to 1 from top/left. Default 0.5. */
  readonly offset?: number
  /** Default `both`. */
  readonly direction?: PortDirection
  /** Maximum attached edge ends. Default unlimited. */
  readonly maxConnections?: number
  readonly label?: string
}

/**
 * A validated port with defaults applied.
 *
 * @experimental
 */
export interface ResolvedPort {
  readonly id: string
  readonly side: PortSide
  readonly offset: number
  readonly direction: PortDirection
  readonly maxConnections: number
  readonly label?: string
}

/**
 * Minimal node shape needed to read ports; both graph and render nodes fit.
 *
 * @experimental
 */
export interface PortOwner<NodeData = unknown> {
  readonly id: GraphId
  readonly attributes: Readonly<GraphAttributes>
  readonly data?: NodeData
}

/**
 * Where ports and edge port assignments live. All keys are attributes.
 *
 * @experimental
 */
export interface PortModelOptions<NodeData = unknown> {
  /** Node attribute holding a `PortDefinition[]`. Default `ports`. */
  readonly nodeAttribute?: string
  /** Edge attribute holding the source port id. Default `sourcePort`. */
  readonly sourceAttribute?: string
  /** Edge attribute holding the target port id. Default `targetPort`. */
  readonly targetAttribute?: string
  /** Edge attribute holding user bend points `{x,y}[]`. Default `bends`. */
  readonly bendsAttribute?: string
  /**
   * Draws edges with right angles only, also after a node has moved. Diagram
   * tools then offer the straight parts of a line instead of its bends. A way
   * that a layout or router found stays until someone moves a part of it. Pass a
   * function to choose the edges. Default false.
   */
  readonly rightAngles?: boolean | ((edge: RuledEdge) => boolean)
  /** Replace attribute reading, for example to derive ports from data. */
  readonly getPorts?: (
    node: PortOwner<NodeData>
  ) => readonly PortDefinition[] | undefined
  /** Override a rendered port's world position. Return undefined to use its side and offset. */
  readonly getPortPosition?: (
    node: RenderNode<NodeData>,
    port: ResolvedPort
  ) => WorldPoint | undefined
}

/**
 * The resolved, reusable port model shared by anchors, validation and UI.
 *
 * @experimental
 */
export interface PortModel<NodeData = unknown> {
  readonly sourceAttribute: string
  readonly targetAttribute: string
  readonly bendsAttribute: string
  /** Whether an edge keeps right angles. Missing when no edge does. */
  hasRightAngles?(edge: RuledEdge): boolean
  getPortPosition?(
    node: RenderNode<NodeData>,
    port: ResolvedPort
  ): WorldPoint | undefined
  /** Valid user bend points of an edge in world coordinates (empty if none). */
  getEdgeBends(edge: Pick<GraphEdge, 'attributes'>): readonly WorldPoint[]
  /** Valid ports of a node, in declaration order; invalid entries are skipped. */
  getPorts(node: PortOwner<NodeData>): readonly ResolvedPort[]
  getPort(
    node: PortOwner<NodeData>,
    portId: string | undefined
  ): ResolvedPort | undefined
  /** Port ids assigned to an edge's ends, if any. */
  getEdgePorts(edge: Pick<GraphEdge, 'attributes'>): {
    readonly source?: string
    readonly target?: string
  }
}

const SIDES: readonly PortSide[] = ['top', 'right', 'bottom', 'left']
const DIRECTIONS: readonly PortDirection[] = ['in', 'out', 'both']

function attributeKey(value: unknown, fallback: string, name: string): string {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || value.trim() === '')
    throw new TypeError(`${name} must be a nonempty string.`)
  return value
}

function resolvePortDefinition(value: unknown): ResolvedPort | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return undefined
  const port = value as Record<string, unknown>
  if (typeof port.id !== 'string' || port.id === '') return undefined
  if (!SIDES.includes(port.side as PortSide)) return undefined
  const offset = port.offset === undefined ? 0.5 : port.offset
  if (typeof offset !== 'number' || !(offset >= 0 && offset <= 1))
    return undefined
  const direction = port.direction === undefined ? 'both' : port.direction
  if (!DIRECTIONS.includes(direction as PortDirection)) return undefined
  const max = port.maxConnections === undefined ? Infinity : port.maxConnections
  if (typeof max !== 'number' || !(max >= 0) || Number.isNaN(max))
    return undefined
  if (max !== Infinity && !Number.isInteger(max)) return undefined
  return Object.freeze({
    id: port.id,
    side: port.side as PortSide,
    offset,
    direction: direction as PortDirection,
    maxConnections: max,
    ...(typeof port.label === 'string' ? { label: port.label } : {})
  })
}

/**
 * Create the port model. Ports are app data; nothing here mutates the graph.
 *
 * @experimental
 */
export function createPortModel<NodeData = unknown>(
  options: PortModelOptions<NodeData> = {}
): PortModel<NodeData> {
  const nodeAttribute = attributeKey(
    options.nodeAttribute,
    'ports',
    'nodeAttribute'
  )
  const sourceAttribute = attributeKey(
    options.sourceAttribute,
    'sourcePort',
    'sourceAttribute'
  )
  const targetAttribute = attributeKey(
    options.targetAttribute,
    'targetPort',
    'targetAttribute'
  )
  const bendsAttribute = attributeKey(
    options.bendsAttribute,
    'bends',
    'bendsAttribute'
  )
  if (sourceAttribute === targetAttribute)
    throw new TypeError('Source and target port attributes must differ.')
  if (options.getPorts !== undefined && typeof options.getPorts !== 'function')
    throw new TypeError('getPorts must be a function.')
  const getPortPosition = options.getPortPosition
  if (getPortPosition !== undefined && typeof getPortPosition !== 'function')
    throw new TypeError('getPortPosition must be a function.')
  const { rightAngles } = options
  if (
    rightAngles !== undefined &&
    !/^(boolean|function)$/.test(typeof rightAngles)
  )
    throw new TypeError('rightAngles must be true, false or a function.')
  // Port lists are derived per immutable attribute object; cache by identity.
  const cache = new WeakMap<object, readonly ResolvedPort[]>()
  const read = (node: PortOwner<NodeData>): readonly unknown[] => {
    if (options.getPorts) return options.getPorts(node) ?? []
    const value: GraphAttributeValue | undefined =
      node.attributes[nodeAttribute]
    return Array.isArray(value) ? value : []
  }
  const getPorts = (node: PortOwner<NodeData>): readonly ResolvedPort[] => {
    const cacheKey = options.getPorts ? undefined : node.attributes
    const cached = cacheKey && cache.get(cacheKey)
    if (cached) return cached
    const seen = new Set<string>()
    const ports: ResolvedPort[] = []
    for (const entry of read(node)) {
      const port = resolvePortDefinition(entry)
      if (port === undefined || seen.has(port.id)) continue
      seen.add(port.id)
      ports.push(port)
    }
    const frozen = Object.freeze(ports)
    if (cacheKey) cache.set(cacheKey, frozen)
    return frozen
  }
  const portId = (value: unknown) =>
    typeof value === 'string' && value !== '' ? value : undefined
  return Object.freeze({
    sourceAttribute,
    targetAttribute,
    bendsAttribute,
    ...(getPortPosition === undefined ? {} : { getPortPosition }),
    ...(rightAngles && {
      hasRightAngles: rightAngles === true ? () => true : rightAngles
    }),
    getEdgeBends(edge: Pick<GraphEdge, 'attributes'>) {
      const value = edge.attributes[bendsAttribute]
      if (!Array.isArray(value)) return []
      const points: WorldPoint[] = []
      for (const item of value) {
        if (typeof item !== 'object' || item === null || Array.isArray(item))
          return []
        const { x, y } = item as { x?: unknown; y?: unknown }
        if (
          typeof x !== 'number' ||
          typeof y !== 'number' ||
          !Number.isFinite(x) ||
          !Number.isFinite(y)
        )
          return []
        points.push({ x, y })
      }
      return points
    },
    getPorts,
    getPort(node: PortOwner<NodeData>, id: string | undefined) {
      if (id === undefined) return undefined
      return getPorts(node).find((port) => port.id === id)
    },
    getEdgePorts(edge: Pick<GraphEdge, 'attributes'>) {
      const source = portId(edge.attributes[sourceAttribute])
      const target = portId(edge.attributes[targetAttribute])
      return Object.freeze({
        ...(source === undefined ? {} : { source }),
        ...(target === undefined ? {} : { target })
      })
    }
  })
}

/**
 * Half extents of a render node's body in world units.
 *
 * @experimental
 */
export function nodeHalfExtent(node: RenderNode): {
  x: number
  y: number
  rectangular: boolean
} {
  const shape = paintedNodeShape(node)
  return {
    ...nodeBodyExtent(node),
    rectangular: shape === 'rounded-rect' || shape === 'square'
  }
}

const SIDE_ANGLE: Record<PortSide, number> = {
  top: -Math.PI / 2,
  right: 0,
  bottom: Math.PI / 2,
  left: Math.PI
}

/**
 * World position of a port. Uses the model's finite override when supplied.
 * By default, rectangular bodies place it along the side and all others
 * on the outline within the matching quarter turn.
 *
 * @experimental
 */
export function portPosition<NodeData = unknown>(
  node: RenderNode<NodeData>,
  port: ResolvedPort,
  model?: Pick<PortModel<NodeData>, 'getPortPosition'>
): WorldPoint {
  const override = model?.getPortPosition?.(node, port)
  if (override && Number.isFinite(override.x) && Number.isFinite(override.y))
    return override

  const { x: w, y: h, rectangular } = nodeHalfExtent(node)
  const { x, y } = node.position
  if (rectangular) {
    const along = port.offset * 2 - 1
    switch (port.side) {
      case 'top':
        return { x: x + along * w, y: y - h }
      case 'bottom':
        return { x: x + along * w, y: y + h }
      case 'left':
        return { x: x - w, y: y + along * h }
      case 'right':
        return { x: x + w, y: y + along * h }
    }
  }
  // Offset 0..1 spans the quarter arc centered on the side, clockwise for
  // top/right and in reading order (left to right, top to bottom) overall.
  const sweep = (port.offset - 0.5) * (Math.PI / 2)
  const angle =
    port.side === 'bottom' || port.side === 'left'
      ? SIDE_ANGLE[port.side] - sweep
      : SIDE_ANGLE[port.side] + sweep
  return nodeBodyBoundary(
    node,
    { x, y },
    { x: x + Math.cos(angle), y: y + Math.sin(angle) },
    1
  )
}

/**
 * Engine edge-anchor resolver that attaches edges to their assigned ports.
 * Edges without a (valid) port keep default boundary clipping at that end.
 * Usable in a plain viewer: `createGraphEngine({ edgeAnchors: ... })`.
 *
 * @experimental
 */
export function createPortAnchorResolver<
  NodeData = unknown,
  EdgeData = unknown
>(
  model: PortModel<NodeData> = createPortModel<NodeData>()
): GraphEdgeAnchorResolver<NodeData, EdgeData> {
  return ({ edge, source, target, route }): GraphEdgeAnchors | undefined => {
    const ports = model.getEdgePorts(edge)
    let bends = model.getEdgeBends(edge)
    const isSquare =
      model.hasRightAngles?.(edge) === true &&
      (source !== target || bends.length > 0)
    if (
      !isSquare &&
      ports.source === undefined &&
      ports.target === undefined &&
      bends.length === 0
    )
      return undefined
    const sourcePort = model.getPort(source, ports.source)
    const targetPort = model.getPort(target, ports.target)
    const start = sourcePort && portPosition(source, sourcePort, model)
    const end = targetPort && portPosition(target, targetPort, model)
    if (isSquare) {
      const from = start ?? source.position
      const to = end ?? target.position
      const found = bends.length ? undefined : route?.slice(1, -1)
      // The way of a router stays as it is.
      if (!found || !hasRightAngles([from, ...found, to]))
        bends = squareLine(from, found ?? bends, to, [
          axisOfPort(sourcePort),
          axisOfPort(targetPort)
        ]).slice(1, -1)
    }
    return {
      ...(start ? { source: start } : {}),
      ...(end ? { target: end } : {}),
      ...(bends.length ? { waypoints: bends } : {})
    }
  }
}

const axisOfPort = (port: ResolvedPort | undefined) =>
  port && (port.side === 'left' || port.side === 'right' ? 'x' : 'y')
