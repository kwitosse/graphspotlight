import {
  resolveEdgeGroups,
  type GraphBounds,
  type GraphId,
  type InternalGraphId,
  type Point
} from '@graphspotlight/core'
import {
  createLayoutAbortError,
  freezeLayoutGeometrySnapshot,
  type GraphLayout,
  type LayoutEdgeRoute,
  type LayoutGeometrySnapshot,
  type LayoutGroup,
  type LayoutInput,
  type LayoutNodeGeometry,
  type LayoutNodePosition,
  type LayoutResult,
  type LayoutRunContext,
  type ObstaclePortSide
} from '@graphspotlight/layouts'

import { readElkGroups } from './groups.js'
import {
  elkPort,
  readElkOptions,
  type ElkLayoutOptionValues,
  type ElkPortResolver,
  type ElkRequestPort
} from './options.js'
import {
  ElkLayoutUnsupportedError,
  preflightElkLayout,
  type ElkLayoutRequirements
} from './support.js'

export const DEFAULT_ELK_LAYOUT_DIRECTION = 'TB'
export const DEFAULT_ELK_LAYOUT_RANK_SPACING = 80
export const DEFAULT_ELK_LAYOUT_NODE_SPACING = 50
export const DEFAULT_ELK_LAYOUT_EDGE_SPACING = 20
export const DEFAULT_ELK_LAYOUT_EDGE_ROUTING = 'orthogonal'
export const DEFAULT_ELK_LAYOUT_MODEL_ORDER = 'none'

export type ElkLayoutDirection = 'TB' | 'BT' | 'LR' | 'RL'
export type ElkLayoutEdgeRouting = 'orthogonal' | 'polyline'
/**
 * `nodes-and-edges` asks ELK Layered to prefer the snapshot order inside each
 * layer. It reduces reordering after inserts; it is not an XY pin guarantee.
 */
export type ElkLayoutModelOrder = 'none' | 'nodes-and-edges'

/** Minimal structural view of an elkjs JSON graph element. */
export interface ElkJsonPoint {
  readonly x: number
  readonly y: number
}

export interface ElkJsonEdgeSection {
  readonly id?: string
  readonly startPoint: ElkJsonPoint
  readonly endPoint: ElkJsonPoint
  readonly bendPoints?: readonly ElkJsonPoint[]
}

export interface ElkJsonEdge {
  readonly id: string
  readonly sources: readonly string[]
  readonly targets: readonly string[]
  readonly sections?: readonly ElkJsonEdgeSection[]
  readonly layoutOptions?: Readonly<Record<string, string>>
}

export interface ElkJsonNode {
  readonly id: string
  readonly x?: number
  readonly y?: number
  readonly width?: number
  readonly height?: number
  readonly layoutOptions?: Readonly<Record<string, string>>
  readonly children?: readonly ElkJsonNode[]
  readonly edges?: readonly ElkJsonEdge[]
}

/**
 * The application-owned ELK instance. Both `new ELK()` from
 * `elkjs/lib/elk.bundled.js` and a Worker-backed `new ELK({ workerUrl })` from
 * `elkjs/lib/elk-api.js` satisfy this contract. The SDK adapter accepts an engine supplied by the caller.
 */
export interface ElkLayoutEngine {
  layout(graph: ElkJsonNode): Promise<ElkJsonNode>
}

export interface ElkLayoutOptions extends Omit<ElkLayoutRequirements, 'ports'> {
  readonly elk: ElkLayoutEngine
  readonly direction?: ElkLayoutDirection
  readonly rankSpacing?: number
  readonly nodeSpacing?: number
  readonly edgeSpacing?: number
  readonly edgeRouting?: ElkLayoutEdgeRouting
  readonly modelOrder?: ElkLayoutModelOrder
  readonly center?: Point
  /**
   * More options of ELK Layered by their id, for example
   * `{ 'elk.layered.wrapping.strategy': 'MULTI_EDGE' }`. They win over the
   * options above. A spacing given here does not grow with node padding.
   */
  readonly layoutOptions?: ElkLayoutOptionValues
  /** ELK options of one node, for example its rank. */
  readonly nodeLayoutOptions?: (
    nodeId: GraphId
  ) => ElkLayoutOptionValues | undefined
  /** ELK options of one edge, for example its priority. */
  readonly edgeLayoutOptions?: (
    edgeId: GraphId
  ) => ElkLayoutOptionValues | undefined
  /**
   * Fixes the ends of edges to a side of their node, and to a place on it. ELK
   * takes these places into account for the order and the routes. Other ends on
   * the same node use the middle of the side where the flow enters or leaves.
   * `true` only asks for ports without giving them, so the run is refused.
   */
  readonly ports?: ElkPortResolver | boolean
}

export interface ResolvedElkLayoutOptions {
  readonly direction: ElkLayoutDirection
  readonly rankSpacing: number
  readonly nodeSpacing: number
  readonly edgeSpacing: number
  readonly edgeRouting: ElkLayoutEdgeRouting
  readonly modelOrder: ElkLayoutModelOrder
  readonly center: Point
}

const ELK_DIRECTIONS: Record<ElkLayoutDirection, string> = {
  TB: 'DOWN',
  BT: 'UP',
  LR: 'RIGHT',
  RL: 'LEFT'
}

/** A node body, and the room to keep free around it. */
export interface ElkNodeBox {
  readonly width: number
  readonly height: number
  readonly padding?: LayoutNodeGeometry['padding']
}

const NO_PADDING = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 })

/** The body of a node with the default style. */
const UNMEASURED_NODE_SIZE = Object.freeze({ width: 32, height: 32 })

// The defaults of ELK Layered, to which the padding is added.
const ELK_EDGE_NODE_BETWEEN_LAYERS = 10
const ELK_SELF_LOOP_SPACING = 10
const ELK_COMPONENT_SPACING = 20

/** ELK has one distance for all nodes, so the largest padding counts. */
function largestPadding(
  boxes: readonly ElkNodeBox[]
): LayoutNodeGeometry['padding'] {
  const room = { top: 0, right: 0, bottom: 0, left: 0 }
  for (const { padding } of boxes)
    if (padding)
      for (const side of ['top', 'right', 'bottom', 'left'] as const)
        room[side] = Math.max(room[side], padding[side])
  return room
}

/** What goes to ELK. Its answer is read as plain nodes. */
interface ElkRequestNode extends ElkJsonNode {
  readonly ports?: readonly ElkRequestPort[]
}

/** The sides on which edges enter and leave a node. */
const FLOW_SIDES = {
  TB: ['top', 'bottom'],
  BT: ['bottom', 'top'],
  LR: ['left', 'right'],
  RL: ['right', 'left']
} as const

/**
 * Optional ELK Layered adapter for measured directed graphs. It maps Graphora
 * center coordinates and measured boxes to ELK top-left boxes and back, and can
 * return ELK edge sections as center-anchored Graphora polyline routes.
 */
export class ElkLayout<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphLayout<NodeData, EdgeData> {
  readonly name = 'elk-layered'
  readonly capabilities = Object.freeze({
    abortSignal: true,
    nodeGeometry: 'optional' as const,
    edgeRoutes: true,
    edgeRoutesByDefault: true,
    groups: true,
    labelPlacements: false
  })

  readonly options: ResolvedElkLayoutOptions
  readonly #elk: ElkLayoutEngine
  readonly #requirements: ElkLayoutRequirements
  readonly #layoutOptions: Readonly<Record<string, string>>
  readonly #nodeOptions: ElkLayoutOptions['nodeLayoutOptions']
  readonly #edgeOptions: ElkLayoutOptions['edgeLayoutOptions']
  readonly #ports: ElkPortResolver | undefined

  constructor(options: ElkLayoutOptions) {
    if (
      options === null ||
      typeof options !== 'object' ||
      options.elk === null ||
      typeof options.elk !== 'object' ||
      typeof options.elk.layout !== 'function'
    ) {
      throw new TypeError(
        'ELK layout requires an application-owned elkjs instance with layout(graph).'
      )
    }
    this.#elk = options.elk
    this.#requirements = Object.freeze({
      ...(options.fixedNodeKeys === undefined
        ? {}
        : { fixedNodeKeys: Object.freeze([...options.fixedNodeKeys]) }),
      ...(typeof options.ports === 'boolean' ? { ports: options.ports } : {}),
      ...(options.compound === undefined ? {} : { compound: options.compound })
    })
    this.#layoutOptions = readElkOptions(options.layoutOptions)
    this.#nodeOptions = options.nodeLayoutOptions
    this.#edgeOptions = options.edgeLayoutOptions
    this.#ports =
      typeof options.ports === 'function' ? options.ports : undefined
    this.options = normalizeElkLayoutOptions(options)
  }

  async run(
    snapshot: LayoutInput<NodeData, EdgeData>,
    context?: LayoutRunContext
  ): Promise<LayoutResult> {
    const signal = context?.signal
    throwIfAborted(signal)
    const preflight = preflightElkLayout(snapshot, this.#requirements)
    if (preflight.status === 'unsupported') {
      throw new ElkLayoutUnsupportedError(preflight.issues)
    }
    const geometrySnapshot =
      context?.geometry === undefined
        ? undefined
        : freezeLayoutGeometrySnapshot(context.geometry)
    const geometry = resolveNodeGeometry(snapshot, geometrySnapshot)
    const wantsRoutes =
      context?.output?.edgeRoutes !== undefined &&
      context.output.edgeRoutes !== 'ignore'
    if (context?.output?.labelPlacements === 'required') {
      throw new Error('ELK layout does not support required label placements.')
    }

    if (snapshot.nodes.length === 0) {
      return freezeResult([], null, geometrySnapshot, wantsRoutes ? [] : null)
    }

    const boxes = snapshot.nodes.map((node): ElkNodeBox => {
      const measured = geometry.get(node.key)
      return {
        ...(geometrySnapshot === undefined
          ? UNMEASURED_NODE_SIZE
          : (measured?.size ?? { width: 0, height: 0 })),
        padding: measured?.padding ?? NO_PADDING
      }
    })
    const request = this.createElkGraph(snapshot, boxes, context?.groups)
    const response = await raceAbort(this.#elk.layout(request), signal)
    throwIfAborted(signal)

    const laidOut = readElkNodes(response, snapshot.nodes.length)
    const rawCenters = laidOut.map((node, index): Point => {
      const { width, height } = boxes[index]
      return { x: node.x + width / 2, y: node.y + height / 2 }
    })
    const rawBounds =
      geometrySnapshot === undefined
        ? pointBounds(rawCenters)
        : boxBounds(rawCenters, boxes)
    if (rawBounds === null)
      return freezeResult([], null, geometrySnapshot, null)
    const offset = {
      x: this.options.center.x - (rawBounds.minX + rawBounds.maxX) / 2,
      y: this.options.center.y - (rawBounds.minY + rawBounds.maxY) / 2
    }
    const centers = rawCenters.map((point) => ({
      x: point.x + offset.x,
      y: point.y + offset.y
    }))
    const positions = snapshot.nodes.map((node, index): LayoutNodePosition => ({
      id: node.id,
      key: node.key,
      position: centers[index]
    }))
    const bounds =
      geometrySnapshot === undefined
        ? pointBounds(centers)
        : boxBounds(centers, boxes)

    let routes: LayoutEdgeRoute[] | null = null
    if (wantsRoutes) {
      const centerByKey = new Map<InternalGraphId, Point>(
        snapshot.nodes.map((node, index) => [node.key, centers[index]])
      )
      const sections = readElkEdgeSections(response, snapshot.edges.length)
      routes = snapshot.edges.map((edge, index): LayoutEdgeRoute => {
        const source = centerByKey.get(edge.sourceKey)
        const target = centerByKey.get(edge.targetKey)
        if (source === undefined || target === undefined) {
          throw new Error(
            `ELK layout edge ${JSON.stringify(edge.id)} references an inactive node.`
          )
        }
        const section = sections[index]
        const inner = [
          section.startPoint,
          ...(section.bendPoints ?? []),
          section.endPoint
        ].map((point) => ({ x: point.x + offset.x, y: point.y + offset.y }))
        return {
          id: edge.id,
          key: edge.key,
          kind: 'polyline',
          points: centerAnchoredRoute(
            source,
            inner,
            target,
            edge.sourceKey === edge.targetKey,
            this.options.edgeRouting === 'orthogonal'
          )
        }
      })
    }
    return freezeResult(positions, bounds, geometrySnapshot, routes)
  }

  /**
   * The exact ELK JSON request for a snapshot; useful for evidence and tests.
   * Padding goes into the spacing, so that edges end at the box itself.
   */
  createElkGraph(
    snapshot: LayoutInput<NodeData, EdgeData>,
    boxes: readonly ElkNodeBox[],
    openGroups: readonly LayoutGroup[] = []
  ): ElkJsonNode {
    const room = largestPadding(boxes)
    const horizontal =
      this.options.direction === 'LR' || this.options.direction === 'RL'
    const width = room.left + room.right
    const height = room.top + room.bottom
    const along = horizontal
      ? Math.max(room.left, room.right)
      : Math.max(room.top, room.bottom)
    const across = horizontal
      ? Math.max(room.top, room.bottom)
      : Math.max(room.left, room.right)
    const nodeIds = new Map<InternalGraphId, string>(
      snapshot.nodes.map((node, index) => [node.key, `n${String(index)}`])
    )
    const layoutOptions: Record<string, string> = {
      'elk.algorithm': 'layered',
      'elk.direction': ELK_DIRECTIONS[this.options.direction],
      'elk.randomSeed': '1',
      'elk.spacing.nodeNode': String(
        this.options.nodeSpacing + (horizontal ? height : width)
      ),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(
        this.options.rankSpacing + (horizontal ? width : height)
      ),
      'elk.spacing.edgeEdge': String(this.options.edgeSpacing),
      'elk.spacing.edgeNode': String(this.options.edgeSpacing + across),
      'elk.edgeRouting':
        this.options.edgeRouting === 'orthogonal' ? 'ORTHOGONAL' : 'POLYLINE',
      ...(width + height > 0 && {
        'elk.layered.spacing.edgeNodeBetweenLayers': String(
          ELK_EDGE_NODE_BETWEEN_LAYERS + along
        ),
        'elk.spacing.nodeSelfLoop': String(
          ELK_SELF_LOOP_SPACING + Math.max(along, across)
        ),
        'elk.spacing.componentComponent': String(
          ELK_COMPONENT_SPACING + Math.max(width, height)
        )
      }),
      'elk.padding': '[top=0,left=0,bottom=0,right=0]'
    }
    if (this.options.modelOrder === 'nodes-and-edges') {
      layoutOptions['elk.layered.considerModelOrder.strategy'] =
        'NODES_AND_EDGES'
    }
    Object.assign(layoutOptions, this.#layoutOptions)

    const groups =
      openGroups.length === 0 ? undefined : readElkGroups(openGroups)
    const groupIds = new Map(
      groups?.ordered.map(({ id }, index) => [id, `g${String(index)}`])
    )
    const memberKeys = new Map(
      openGroups.map(({ id, nodeKeys }) => [id, new Set<string>(nodeKeys)])
    )
    const ends = snapshot.edges.map((edge) => {
      const source = nodeIds.get(edge.sourceKey)
      const target = nodeIds.get(edge.targetKey)
      if (source === undefined || target === undefined) {
        throw new Error(
          `ELK layout edge ${JSON.stringify(edge.id)} references an inactive node.`
        )
      }
      const places = this.#ports?.(edge.id)
      const named = resolveEdgeGroups(edge, (id) => memberKeys.get(id))
      const box = (end: 'source' | 'target') => {
        const id = places?.[end] ? undefined : named?.[end]
        return id === undefined ? undefined : groupIds.get(id)
      }
      return {
        edge,
        source,
        target,
        places,
        // ELK can end an edge at the box of a group.
        boxes: { source: box('source'), target: box('target') }
      }
    })
    const ported = new Set(
      ends.flatMap(({ source, target, places }) => [
        ...(places?.source ? [source] : []),
        ...(places?.target ? [target] : [])
      ])
    )
    const ports = new Map<string, Map<string, ElkRequestPort>>()
    const [entry, exit] = FLOW_SIDES[this.options.direction]
    const attach = (
      nodeId: string,
      place: NonNullable<ReturnType<ElkPortResolver>>['source'],
      free: ObstaclePortSide
    ): string => {
      // ELK has no place for a free end on a node with fixed ports.
      if (!ported.has(nodeId)) return nodeId
      const port = elkPort(
        nodeId,
        place ?? free,
        boxes[Number(nodeId.slice(1))]
      )
      const known = ports.get(nodeId)
      if (known) known.set(port.id, port)
      else ports.set(nodeId, new Map([[port.id, port]]))
      return port.id
    }
    const edges = ends.map((end, index) => {
      const { edge, source, target, places } = end
      const own = readElkOptions(this.#edgeOptions?.(edge.id))
      return {
        id: `e${String(index)}`,
        sources: [end.boxes.source ?? attach(source, places?.source, exit)],
        targets: [end.boxes.target ?? attach(target, places?.target, entry)],
        ...(Object.keys(own).length > 0 && { layoutOptions: own })
      }
    })
    const nodes = snapshot.nodes.map((node, index): ElkRequestNode => {
      const id = nodeIds.get(node.key)!
      const own = readElkOptions(this.#nodeOptions?.(node.id))
      const fixed = ports.get(id)
      if (fixed) own['elk.portConstraints'] = 'FIXED_POS'
      return {
        id,
        width: boxes[index].width,
        height: boxes[index].height,
        ...(Object.keys(own).length > 0 && { layoutOptions: own }),
        ...(fixed && { ports: [...fixed.values()] })
      }
    })
    if (groups === undefined)
      return { id: 'graphora-root', layoutOptions, children: nodes, edges }

    const root: ElkJsonNode[] = []
    const members = new Map<LayoutGroup, ElkJsonNode[]>()
    groups.ordered.forEach((group, index) => {
      const children: ElkJsonNode[] = []
      members.set(group, children)
      const outer = groups.parentOf(group)
      const { top, right, bottom, left } = group.padding
      ;(outer ? members.get(outer)! : root).push({
        id: `g${String(index)}`,
        layoutOptions: {
          ...layoutOptions,
          'elk.padding': `[top=${top},left=${left},bottom=${bottom},right=${right}]`
        },
        children
      })
    })
    snapshot.nodes.forEach((node, index) => {
      const group = groups.groupOf(node.key)
      ;(group ? members.get(group)! : root).push(nodes[index])
    })
    return {
      id: 'graphora-root',
      layoutOptions: {
        ...layoutOptions,
        'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
        'elk.json.edgeCoords': 'ROOT',
        'elk.json.shapeCoords': 'ROOT'
      },
      children: root,
      edges
    }
  }
}

export function createElkLayout<NodeData = unknown, EdgeData = unknown>(
  options: ElkLayoutOptions
): ElkLayout<NodeData, EdgeData> {
  return new ElkLayout<NodeData, EdgeData>(options)
}

function normalizeElkLayoutOptions(
  options: ElkLayoutOptions
): ResolvedElkLayoutOptions {
  const direction = options.direction ?? DEFAULT_ELK_LAYOUT_DIRECTION
  const rankSpacing = options.rankSpacing ?? DEFAULT_ELK_LAYOUT_RANK_SPACING
  const nodeSpacing = options.nodeSpacing ?? DEFAULT_ELK_LAYOUT_NODE_SPACING
  const edgeSpacing = options.edgeSpacing ?? DEFAULT_ELK_LAYOUT_EDGE_SPACING
  const edgeRouting = options.edgeRouting ?? DEFAULT_ELK_LAYOUT_EDGE_ROUTING
  const modelOrder = options.modelOrder ?? DEFAULT_ELK_LAYOUT_MODEL_ORDER
  const center = options.center ?? { x: 0, y: 0 }
  if (!Object.hasOwn(ELK_DIRECTIONS, direction)) {
    throw new TypeError(
      'ELK layout direction must be one of TB, BT, LR, or RL.'
    )
  }
  if (edgeRouting !== 'orthogonal' && edgeRouting !== 'polyline') {
    throw new TypeError(
      'ELK layout edge routing must be "orthogonal" or "polyline"; splines are not a Graphora polyline route.'
    )
  }
  if (modelOrder !== 'none' && modelOrder !== 'nodes-and-edges') {
    throw new TypeError(
      'ELK layout model order must be "none" or "nodes-and-edges".'
    )
  }
  for (const [label, value] of [
    ['rank spacing', rankSpacing],
    ['node spacing', nodeSpacing],
    ['edge spacing', edgeSpacing]
  ] as const) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new RangeError(`ELK layout ${label} must be a finite number > 0.`)
    }
  }
  if (
    center === null ||
    typeof center !== 'object' ||
    !Number.isFinite(center.x) ||
    !Number.isFinite(center.y)
  ) {
    throw new TypeError('ELK layout center must be a finite point.')
  }
  return Object.freeze({
    direction,
    rankSpacing,
    nodeSpacing,
    edgeSpacing,
    edgeRouting,
    modelOrder,
    center: Object.freeze({ x: center.x, y: center.y })
  })
}

function resolveNodeGeometry<NodeData, EdgeData>(
  snapshot: LayoutInput<NodeData, EdgeData>,
  geometry: LayoutGeometrySnapshot | undefined
): Map<InternalGraphId, LayoutNodeGeometry> {
  if (geometry === undefined) return new Map()
  if (geometry.provenance.graphVersion !== snapshot.version) {
    throw new Error(
      'ELK layout geometry graph version does not match the layout input.'
    )
  }
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const resolved = new Map<InternalGraphId, LayoutNodeGeometry>()
  for (const node of geometry.nodes) {
    const source = nodes.get(node.key)
    if (source === undefined || source.id !== node.id) {
      throw new Error(
        `ELK layout geometry references unknown node ${JSON.stringify(node.id)}.`
      )
    }
    resolved.set(node.key, node)
  }
  return resolved
}

interface ElkBox {
  readonly x: number
  readonly y: number
}

function readElkNodes(response: ElkJsonNode, count: number): ElkBox[] {
  const byId = new Map<string, ElkJsonNode>()
  const collect = (children: readonly ElkJsonNode[] | undefined): void => {
    if (!Array.isArray(children)) return
    for (const child of children as readonly ElkJsonNode[]) {
      byId.set(child.id, child)
      collect(child.children)
    }
  }
  collect(response?.children)
  for (let index = 0; index < count; index += 1)
    if (!byId.has(`n${String(index)}`))
      throw new Error('ELK layout response does not contain every node.')
  return Array.from({ length: count }, (_, index) => {
    const node = byId.get(`n${String(index)}`)
    if (
      node === undefined ||
      typeof node.x !== 'number' ||
      typeof node.y !== 'number' ||
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y)
    ) {
      throw new Error(
        `ELK layout did not position node index ${String(index)}.`
      )
    }
    return { x: node.x, y: node.y }
  })
}

function readElkEdgeSections(
  response: ElkJsonNode,
  count: number
): ElkJsonEdgeSection[] {
  const edges = response?.edges
  if (!Array.isArray(edges) || edges.length !== count) {
    throw new Error('ELK layout response does not contain every edge.')
  }
  const byId = new Map<string, ElkJsonEdge>()
  for (const edge of edges as readonly ElkJsonEdge[]) byId.set(edge.id, edge)
  return Array.from({ length: count }, (_, index) => {
    const edge = byId.get(`e${String(index)}`)
    const sections = edge?.sections
    if (!Array.isArray(sections) || sections.length !== 1) {
      throw new Error(
        `ELK layout returned no single section for edge index ${String(index)}.`
      )
    }
    const section = sections[0] as ElkJsonEdgeSection
    for (const point of [
      section.startPoint,
      ...(section.bendPoints ?? []),
      section.endPoint
    ]) {
      if (
        point === undefined ||
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y)
      ) {
        throw new Error(
          `ELK layout returned a non-finite route for edge index ${String(index)}.`
        )
      }
    }
    return section
  })
}

/**
 * Graphora routes start and end at node centers (layout geometry contract);
 * ELK sections start and end on node borders. The renderer clips the first and
 * last legs to the visible shape, so prepend/append the exact centers.
 */
function centerAnchoredRoute(
  source: Point,
  inner: readonly Point[],
  target: Point,
  loop: boolean,
  orthogonal: boolean
): Point[] {
  const points: Point[] = [{ x: source.x, y: source.y }]
  // ELK ends an edge anywhere on a side. Continue its first and last segment
  // on the same axis inside the node before connecting to the center.
  const section = inner.filter(
    (p, i) => i === 0 || p.x !== inner[i - 1].x || p.y !== inner[i - 1].y
  )
  const lastIndex = section.length - 1
  const elbow = (center: Point, border: Point, neighbor: Point | undefined) =>
    neighbor?.y === border.y
      ? { x: center.x, y: border.y }
      : { x: border.x, y: center.y }
  const append = (point: Point) => {
    const last = points[points.length - 1]
    if (last.x !== point.x || last.y !== point.y) points.push(point)
  }
  if (orthogonal) append(elbow(source, section[0], section[1]))
  for (const point of section) append(point)
  if (orthogonal)
    append(elbow(target, section[lastIndex], section[lastIndex - 1]))
  const last = points[points.length - 1]
  if (last.x !== target.x || last.y !== target.y || points.length === 1) {
    points.push({ x: target.x, y: target.y })
  }
  if (loop && points.every((p) => p.x === source.x && p.y === source.y)) {
    throw new Error('ELK layout returned a zero-length self-loop route.')
  }
  return points
}

function pointBounds(points: readonly Point[]): GraphBounds | null {
  if (points.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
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

function boxBounds(
  centers: readonly Point[],
  boxes: readonly ElkNodeBox[]
): GraphBounds | null {
  if (centers.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  centers.forEach((center, index) => {
    const { width, height, padding = NO_PADDING } = boxes[index]
    minX = Math.min(minX, center.x - width / 2 - padding.left)
    minY = Math.min(minY, center.y - height / 2 - padding.top)
    maxX = Math.max(maxX, center.x + width / 2 + padding.right)
    maxY = Math.max(maxY, center.y + height / 2 + padding.bottom)
  })
  return Object.freeze({
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY
  })
}

function freezeResult(
  positions: readonly LayoutNodePosition[],
  bounds: GraphBounds | null,
  geometry: LayoutGeometrySnapshot | undefined,
  routes: readonly LayoutEdgeRoute[] | null
): LayoutResult {
  return Object.freeze({
    positions: Object.freeze(
      positions.map((item) =>
        Object.freeze({
          id: item.id,
          key: item.key,
          position: Object.freeze({ x: item.position.x, y: item.position.y })
        })
      )
    ),
    bounds,
    ...(geometry === undefined ? {} : { provenance: geometry.provenance }),
    ...(routes === null
      ? {}
      : {
          edgeRoutes: Object.freeze({
            mode: 'replace' as const,
            items: Object.freeze(
              routes.map((route) =>
                Object.freeze({
                  id: route.id,
                  key: route.key,
                  kind: 'polyline' as const,
                  points: Object.freeze(
                    route.points.map((point) => Object.freeze({ ...point }))
                  )
                })
              )
            )
          })
        })
  })
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted)
    throw createLayoutAbortError('ELK layout was cancelled.', 'cancelled')
}

function raceAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined
): Promise<T> {
  if (signal === undefined) return promise
  return new Promise<T>((resolve, reject) => {
    const onAbort = () =>
      reject(createLayoutAbortError('ELK layout was cancelled.', 'cancelled'))
    if (signal.aborted) return onAbort()
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      }
    )
  })
}
