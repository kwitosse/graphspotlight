import {
  boundaryDistance,
  drawnNode,
  largestNodeSize,
  nodeBoundary,
  nodeContains,
  nodeExtent,
  nodeZoom,
  paintedNodeShape
} from './node-shapes.js'
import type { RenderEdge, RenderNode, RenderSnapshot } from './contract.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import {
  edgeEndPlaces,
  recordChanges,
  recordPlaces,
  type RecordChanges
} from './record-changes.js'
import {
  createScreenProjector,
  worldToScreen,
  type SceneExtentItem,
  type ScreenPoint,
  type WorldPoint
} from './viewport.js'

export type EdgePathGeometry =
  | {
      readonly kind: 'polyline'
      readonly points: readonly ScreenPoint[]
      readonly source: ScreenPoint
      readonly target: ScreenPoint
      readonly arrowFrom: ScreenPoint
      readonly label: ScreenPoint
    }
  | {
      readonly kind: 'line'
      readonly source: ScreenPoint
      readonly target: ScreenPoint
      readonly arrowFrom: ScreenPoint
      readonly label: ScreenPoint
    }
  | {
      readonly kind: 'quadratic'
      readonly source: ScreenPoint
      readonly control: ScreenPoint
      readonly target: ScreenPoint
      readonly arrowFrom: ScreenPoint
      readonly label: ScreenPoint
    }
  | {
      readonly kind: 'loop'
      readonly center: ScreenPoint
      readonly radius: number
      readonly startAngle: number
      readonly endAngle: number
      readonly counterclockwise: boolean
      readonly arrowFrom: ScreenPoint
      readonly target: ScreenPoint
      readonly label: ScreenPoint
    }

/** Where an edge runs among the edges between the same two nodes. */
export interface EdgeLane {
  /** Place in the fan, counted from its center line. Loops count from inside. */
  readonly slot: number
  /** The outermost slot. */
  readonly last: number
  /** CSS pixels between neighboring edges at their middle. */
  readonly gap: number
  /** Distance of slot 0 from the center line, in gaps. */
  readonly middle: number
  /** Unit direction of the fan. Slots grow toward (-dy, dx). */
  readonly dx: number
  readonly dy: number
}

const LANE = Symbol('edge lane')

function withLane(
  geometry: EdgePathGeometry,
  lane: EdgeLane | undefined
): EdgePathGeometry {
  return lane ? Object.assign(geometry, { [LANE]: lane }) : geometry
}

/** The lane of a parallel edge or a further loop. */
export function edgeLane(geometry: EdgePathGeometry): EdgeLane | undefined {
  return (geometry as { readonly [LANE]?: EdgeLane })[LANE]
}

const LOOP_SIDE = Symbol('loop side')

function withLoopSide(
  geometry: EdgePathGeometry,
  center: ScreenPoint
): EdgePathGeometry {
  const x = geometry.label.x - center.x,
    y = geometry.label.y - center.y
  const side: ScreenPoint =
    Math.abs(x) > Math.abs(y)
      ? { x: Math.sign(x), y: 0 }
      : { x: 0, y: Math.sign(y) }
  return Object.assign(geometry, { [LOOP_SIDE]: side })
}

/** The side of the node, as a unit vector, on which a routed loop turns. */
export function loopSide(geometry: EdgePathGeometry): ScreenPoint | undefined {
  return (geometry as { readonly [LOOP_SIDE]?: ScreenPoint })[LOOP_SIDE]
}

/** One of several edges between the same two nodes. */
interface FanPlace {
  readonly index: number
  readonly count: number
  /** Every edge of an odd fan is unrouted, so its middle one may be straight. */
  readonly centerable: boolean
}

const ALONE: FanPlace = Object.freeze({ index: 0, count: 1, centerable: false })

/**
 * The place of each edge among all edges between the same two nodes. Most
 * graphs have few such edges, so only those take up memory.
 */
class EdgeFans {
  private readonly indexes: Uint32Array
  private readonly counts: Uint32Array
  private readonly centerable: Uint8Array

  /** All these edges, fan by fan. The fan of the first edge comes first. */
  readonly order: Uint32Array
  /** The same edges in their rising order. */
  private readonly places: Uint32Array
  /** Where the last search ended. */
  private near = 0

  /** Takes the places of all fans by their first edge. */
  constructor(
    edges: readonly RenderEdge[],
    fans: ReadonlyMap<number, number[]>
  ) {
    const sorted = [...fans].sort(([a], [b]) => a - b).map(([, fan]) => fan)
    const places = (this.places = Uint32Array.from(sorted.flat()).sort())
    this.indexes = new Uint32Array(places.length)
    this.counts = new Uint32Array(places.length)
    this.centerable = new Uint8Array(places.length)
    for (const fan of sorted) {
      fan.sort((a, b) => compareKeys(edges[a].key, edges[b].key))
      const unrouted =
        fan.length % 2 === 1 &&
        fan.every(
          (place) =>
            edges[place].route === undefined &&
            edges[place].sourceAnchor === undefined &&
            edges[place].targetAnchor === undefined
        )
      fan.forEach((place, index) => {
        const at = this.find(place)
        this.indexes[at] = index
        this.counts[at] = fan.length
        this.centerable[at] = Number(unrouted)
      })
    }
    this.order = Uint32Array.from(sorted.flat())
  }

  has(place: number): boolean {
    return this.find(place) >= 0
  }

  at(place: number): FanPlace {
    const at = this.find(place)
    return at < 0
      ? ALONE
      : {
          index: this.indexes[at],
          count: this.counts[at],
          centerable: this.centerable[at] === 1
        }
  }

  private find(place: number): number {
    const { places } = this
    let low = this.near
    // Most callers go through the edges in order.
    if (places[low] < place) low++
    let high = places.length
    if (places[low - 1] >= place) low = 0
    else if (!(places[low] < place)) high = low
    while (low < high) {
      const middle = (low + high) >>> 1
      if (places[middle] < place) low = middle + 1
      else high = middle
    }
    this.near = low
    return places[low] === place ? low : -1
  }
}

// The camera changes on every frame of a pan or zoom, but frozen records do not.
const edgeFans = new WeakMap<object, EdgeFans | null>()

/** Finds nodes by key, with an index shared by frames of the same graph. */
export function renderNodesByKey<NodeData>(
  nodes: readonly RenderNode<NodeData>[]
): { get(key: string): RenderNode<NodeData> | undefined } {
  const changes = recordChanges(nodes)
  const places = recordPlaces(changes)
  const { base, changed } = changes
  return {
    get(key) {
      const place = places.get(key)
      return place === undefined
        ? undefined
        : (changed.get(place) ?? base[place])
    }
  }
}

function resolveEdgeFans(
  { base }: RecordChanges<RenderEdge>,
  ends: Int32Array
): EdgeFans | null {
  const cached = edgeFans.get(base)
  if (cached !== undefined) return cached
  const count = base.length
  let nodeCount = 0
  // Going through them with `of` makes an object for each number.
  for (let i = 0; i < ends.length; i++)
    if (ends[i] >= nodeCount) nodeCount = ends[i] + 1
  // Sort by the lower end. Edges with the same higher end in one run then share
  // both nodes.
  const starts = new Uint32Array(nodeCount + 1)
  for (let i = 0; i < count; i++)
    starts[Math.min(ends[i * 2], ends[i * 2 + 1])]++
  let sum = 0
  for (let node = 0; node <= nodeCount; node++)
    starts[node] = sum += starts[node]
  const sorted = new Uint32Array(count)
  for (let i = count - 1; i >= 0; i--)
    sorted[--starts[Math.min(ends[i * 2], ends[i * 2 + 1])]] = i
  const seenBy = new Int32Array(nodeCount).fill(-1)
  const seenFirst = new Uint32Array(nodeCount)
  let fans: Map<number, number[]> | undefined
  for (let node = 0; node < nodeCount; node++)
    for (let at = starts[node]; at < starts[node + 1]; at++) {
      const place = sorted[at]
      const other = Math.max(ends[place * 2], ends[place * 2 + 1])
      if (seenBy[other] !== node) {
        seenBy[other] = node
        seenFirst[other] = place
        continue
      }
      fans ??= new Map()
      const fan = fans.get(seenFirst[other])
      if (fan) fan.push(place)
      else fans.set(seenFirst[other], [seenFirst[other], place])
    }
  const result = fans ? new EdgeFans(base, fans) : null
  if (arePreparedRecords(base)) edgeFans.set(base, result)
  return result
}

/** The edges that share both nodes with another one, or null without any. */
export function edgeFansOf({
  nodes,
  edges
}: Pick<RenderSnapshot, 'nodes' | 'edges'>): EdgeFans | null {
  const changes = recordChanges(edges)
  return resolveEdgeFans(changes, edgeEndPlaces(changes, recordChanges(nodes)))
}

/**
 * Takes over what is known about parallel edges to a frozen array with other
 * edges appended, unless one of those is parallel to any edge. `ends` are those
 * of the new array.
 */
export function growEdgeFans(
  before: readonly RenderEdge[],
  after: readonly RenderEdge[],
  ends: Int32Array,
  nodeCount: number
): void {
  const { base, changed } = recordChanges(before)
  const fans = edgeFans.get(base)
  // A changed edge can have a route now, which moves the others of its fan.
  if (
    fans === undefined ||
    (fans && [...changed.keys()].some((place) => fans.at(place).count > 1))
  )
    return
  const isNew = new Uint8Array(nodeCount)
  const pairs = new Set<number>()
  for (let place = base.length; place < after.length; place++) {
    const source = ends[place * 2],
      target = ends[place * 2 + 1]
    isNew[source] = isNew[target] = 1
    const pair = Math.min(source, target) * nodeCount + Math.max(source, target)
    if (pairs.has(pair)) return
    pairs.add(pair)
  }
  for (let at = 0; at < base.length * 2; at += 2) {
    const source = ends[at],
      target = ends[at + 1]
    if (
      isNew[source] &&
      isNew[target] &&
      pairs.has(Math.min(source, target) * nodeCount + Math.max(source, target))
    )
      return
  }
  edgeFans.set(after, fans)
}

/**
 * Resolves edge shapes one by one, by place in the base of the edge array.
 *
 * @hidden
 */
export function createEdgeShaper<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): {
  readonly fans: EdgeFans | null
  edgeAt(place: number): RenderEdge<EdgeData>
  endsAt(place: number): readonly (RenderNode<NodeData> | undefined)[]
  shapeAt(place: number): EdgePathGeometry
  /**
   * Writes the ends of a plain straight edge at `place * 4` and returns true.
   * The numbers are those of `shapeAt`, without its objects.
   */
  writeLine(place: number, lines: Float64Array): boolean
} {
  const edges = recordChanges(snapshot.edges)
  const nodes = recordChanges(snapshot.nodes)
  const ends = edgeEndPlaces(edges, nodes)
  const fans = resolveEdgeFans(edges, ends)
  const project = createScreenProjector(snapshot.viewport)
  const symmetric = snapshot.theme.parallelEdges === 'symmetric'
  const edgeAt = (place: number) =>
    edges.changed.get(place) ?? edges.base[place]
  const nodeAt = (place: number): RenderNode<NodeData> | undefined =>
    nodes.changed.get(place) ?? nodes.base[place]
  const { zoom, center, width, height } = snapshot.viewport
  const drawnAt = (place: number) => {
    const node = nodeAt(place)
    return node && drawnNode(node, zoom)
  }
  const middleX = width / 2,
    middleY = height / 2
  return {
    fans,
    edgeAt,
    writeLine: (place, lines) => {
      const edge = edgeAt(place)
      const { shape, curved } = edge.style
      if (
        curved ||
        (shape !== undefined && shape !== 'line') ||
        edge.route !== undefined ||
        edge.sourceAnchor !== undefined ||
        edge.targetAnchor !== undefined ||
        edge.sourceKey === edge.targetKey ||
        (fans?.has(place) ?? false)
      )
        return false
      // As `project` does, but for thousands of edges without an object for each.
      const { sourcePoint, targetPoint } = edge
      const x = (sourcePoint.x - center.x) * zoom + middleX,
        y = (sourcePoint.y - center.y) * zoom + middleY,
        toX = (targetPoint.x - center.x) * zoom + middleX,
        toY = (targetPoint.y - center.y) * zoom + middleY
      const dx = toX - x,
        dy = toY - y
      const length = Math.hypot(dx, dy)
      // `shapeAt` reports points that are no numbers.
      if (!Number.isFinite(length)) return false
      const from = drawnAt(ends[place * 2]),
        to = drawnAt(ends[place * 2 + 1])
      const at = place * 4
      if (length > 0) {
        const ux = dx / length,
          uy = dy / length
        const start = from ? boundaryDistance(from, ux, uy) : 0
        const end = to ? boundaryDistance(to, -ux, -uy) : 0
        lines[at] = x + ux * start * zoom
        lines[at + 1] = y + uy * start * zoom
        lines[at + 2] = toX - ux * end * zoom
        lines[at + 3] = toY - uy * end * zoom
      } else {
        lines[at] = x
        lines[at + 1] = y
        lines[at + 2] = toX
        lines[at + 3] = toY
      }
      return !Number.isNaN(lines[at])
    },
    endsAt: (place) => [nodeAt(ends[place * 2]), nodeAt(ends[place * 2 + 1])],
    shapeAt: (place) => {
      const { index, count, centerable } = fans?.at(place) ?? ALONE
      const source = nodeAt(ends[place * 2]),
        target = nodeAt(ends[place * 2 + 1])
      const from = source && drawnNode(source, zoom),
        to = target && drawnNode(target, zoom)
      const edge = edgeAt(place)
      return edgePath(
        snapshot,
        project,
        from === source && to === target
          ? edge
          : followBodies(edge, [source, from], [target, to]),
        from,
        to,
        index,
        count,
        symmetric && centerable
      )
    }
  }
}

/**
 * Computes the path of every edge in screen coordinates, by edge key. Parallel
 * edges and loops are spread apart.
 */
export function resolveEdgeGeometries<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): ReadonlyMap<string, EdgePathGeometry> {
  const result = new Map<string, EdgePathGeometry>()
  if (snapshot.edges.length === 0) return result
  const { fans, edgeAt, shapeAt } = createEdgeShaper(snapshot)
  const add = (place: number) => result.set(edgeAt(place).key, shapeAt(place))
  let next = 0
  for (let place = 0; place < snapshot.edges.length; place++) {
    const count = fans?.at(place).count ?? 1
    if (count === 1) add(place)
    else if (!result.has(edgeAt(place).key))
      for (const end = next + count; next < end; next++) add(fans!.order[next])
  }
  return result
}

/** A node, and how it is drawn. */
type DrawnEnd = readonly [RenderNode | undefined, RenderNode | undefined]

/**
 * Moves the places where an edge leaves its nodes along with bodies that are
 * drawn smaller. Otherwise it would start beside them.
 */
function followBodies<EdgeData>(
  edge: RenderEdge<EdgeData>,
  source: DrawnEnd,
  target: DrawnEnd
): RenderEdge<EdgeData> {
  const follow = (point: WorldPoint, [node, drawn]: DrawnEnd): WorldPoint => {
    if (!node || !drawn || node === drawn) return point
    const x = point.x - node.position.x,
      y = point.y - node.position.y
    // Rounding must not leave out a point on the border.
    if (!nodeContains(node, { x: x * 0.999, y: y * 0.999 })) return point
    const share = nodeExtent(drawn).x / nodeExtent(node).x
    return { x: node.position.x + x * share, y: node.position.y + y * share }
  }
  const { sourceAnchor, targetAnchor, route } = edge
  return {
    ...edge,
    ...(sourceAnchor && { sourceAnchor: follow(sourceAnchor, source) }),
    ...(targetAnchor && { targetAnchor: follow(targetAnchor, target) }),
    ...(route && {
      route: route.map((point) => {
        const moved = follow(point, source)
        return moved === point ? follow(point, target) : moved
      })
    })
  }
}

/** The lowest zoom at which the largest size holds back a node, or endless. */
export function largestSizeZoom(node: RenderNode | undefined): number {
  return node && largestNodeSize(node) < Infinity
    ? nodeZoom(node, Infinity)
    : Infinity
}

/**
 * Whether zooming changes the shape itself. Straight lines and routes keep
 * theirs, because node bodies scale too. Curves, loops and anchor stubs have
 * sizes in CSS pixels. For nodes with a largest size, see `largestSizeZoom`.
 *
 * @hidden
 */
export function isZoomDependentEdge(
  edge: RenderEdge,
  kind: EdgePathGeometry['kind'] | undefined
): boolean {
  return (
    kind === 'quadratic' ||
    kind === 'loop' ||
    edge.sourceAnchor !== undefined ||
    edge.targetAnchor !== undefined
  )
}

function edgePath<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  project: (point: WorldPoint) => ScreenPoint,
  edge: RenderEdge<EdgeData>,
  sourceNode: RenderNode<NodeData> | undefined,
  targetNode: RenderNode<NodeData> | undefined,
  index: number,
  count: number,
  symmetric: boolean
): EdgePathGeometry {
  const source = project(edge.sourcePoint)
  const rawTarget = project(edge.targetPoint)
  const zoom = snapshot.viewport.zoom
  const sideCurve =
    edge.style.shape === 'curve-horizontal' ||
    edge.style.shape === 'curve-vertical'
  if (
    sideCurve &&
    edge.sourceKey !== edge.targetKey &&
    (edge.route === undefined || edge.route.length <= 2)
  ) {
    const curved = sideCurvePath(
      sourceNode,
      targetNode,
      source,
      rawTarget,
      edge.sourceAnchor && worldToScreen(snapshot.viewport, edge.sourceAnchor),
      edge.targetAnchor && worldToScreen(snapshot.viewport, edge.targetAnchor),
      edge.style.shape === 'curve-vertical' ? 'y' : 'x',
      index - (count - 1) / 2,
      (count - 1) / 2,
      zoom
    )
    if (curved !== null) return curved
  }
  if (edge.sourceAnchor !== undefined || edge.targetAnchor !== undefined) {
    const anchored = anchoredPath(
      snapshot,
      edge,
      sourceNode,
      targetNode,
      source,
      rawTarget
    )
    if (anchored !== null) return anchored
  }
  if (edge.route !== undefined) {
    const routed = polylinePath(
      edge.route.map(project),
      sourceNode,
      targetNode,
      source,
      rawTarget,
      zoom,
      edge.style.cornerRadius
    )
    if (routed !== null)
      return edge.sourceKey === edge.targetKey
        ? withLoopSide(routed, source)
        : routed
  }

  if (edge.sourceKey === edge.targetKey) {
    const node = sourceNode
    const extent = node === undefined ? { x: 12, y: 12 } : nodeExtent(node)
    const nodeRadius = extent.y * zoom
    const radius =
      Math.max(LOOP_RADIUS, Math.min(extent.x, extent.y) * zoom * LOOP_SCALE) +
      index * LOOP_SPACING
    const center = {
      x: source.x,
      y: source.y - radius - nodeRadius * LOOP_LIFT
    }
    let low = 0,
      high = Math.PI / 2
    for (let i = 0; i < 40; i += 1) {
      const angle = (low + high) / 2
      const point = circlePoint(center, radius, angle)
      const inside =
        node !== undefined &&
        nodeContains(node, {
          x: (point.x - source.x) / zoom,
          y: (point.y - source.y) / zoom
        })
      if (inside) high = angle
      else low = angle
    }
    const startAngle = (low + high) / 2
    const endAngle = Math.PI - startAngle
    const target = circlePoint(center, radius, endAngle)
    const arrowFrom = circlePoint(center, radius, endAngle + 0.12)
    const loop: EdgePathGeometry = {
      kind: 'loop',
      center,
      radius,
      startAngle,
      endAngle,
      counterclockwise: true,
      arrowFrom,
      target,
      label: { x: center.x, y: center.y - radius - 6 }
    }
    // The next loop is higher by its larger diameter.
    return index === 0
      ? loop
      : withLane(loop, {
          slot: index,
          last: count - 1,
          gap: 2 * LOOP_SPACING,
          middle: 0,
          dx: 1,
          dy: 0
        })
  }

  const slot = count === 1 ? 1 : index - (count - 1) / 2
  const centerline = slot === 0 && symmetric
  const shouldCurve =
    !centerline &&
    (edge.style.shape === 'curve' || edge.style.curved || count > 1)
  const canonicalForward =
    count === 1 || compareKeys(edge.sourceKey, edge.targetKey) <= 0
  const canonicalSource = canonicalForward ? source : rawTarget
  const canonicalTarget = canonicalForward ? rawTarget : source
  const lane =
    count === 1
      ? undefined
      : fanLane(
          canonicalSource,
          canonicalTarget,
          slot,
          count,
          count % 2 === 0 || symmetric ? 0 : MIDDLE_SLOT
        )
  if (!shouldCurve) {
    const target = nodeBoundary(targetNode, rawTarget, source, zoom)
    const start = nodeBoundary(sourceNode, source, rawTarget, zoom)
    return withLane(
      {
        kind: 'line',
        source: start,
        target,
        arrowFrom: source,
        label: midpoint(start, target)
      },
      lane
    )
  }

  const signedSlot = slot === 0 ? MIDDLE_SLOT : slot
  const control = curveControlPoint(
    canonicalSource,
    canonicalTarget,
    signedSlot,
    count
  )
  const target = nodeBoundary(targetNode, rawTarget, control, zoom)
  const start = nodeBoundary(sourceNode, source, control, zoom)
  return withLane(
    {
      kind: 'quadratic',
      source: start,
      control,
      target,
      arrowFrom: control,
      label: quadraticPoint(start, control, target, 0.5)
    },
    lane
  )
}

const LOOP_SPACING = 10
/** Smallest loop radius in CSS pixels. */
const LOOP_RADIUS = 18
/** Loop radius of a larger node, as a share of its smaller half size. */
const LOOP_SCALE = 1.15
/** Where a loop starts above the node center, as a share of its half height. */
const LOOP_LIFT = 0.55

/**
 * The room that `count` loops take above their node, for
 * {@link fitSceneExtents}. The first item is the loop that grows with zoom, the
 * second one is the smallest loop, which keeps its size.
 *
 * @hidden
 */
export function selfLoopExtents(
  node: RenderNode,
  position: WorldPoint,
  count: number
): SceneExtentItem[] {
  const extent = nodeExtent(node)
  const radius = Math.min(extent.x, extent.y) * LOOP_SCALE
  const spread = (count - 1) * LOOP_SPACING + 1
  const above = (radius: number, pixels: number): SceneExtentItem => {
    const height = extent.y * LOOP_LIFT + 2 * radius
    return {
      center: { x: position.x, y: position.y - height / 2 },
      halfWidth: radius,
      halfHeight: height / 2,
      margin: { top: 2 * pixels, right: pixels, left: pixels }
    }
  }
  return [above(radius, spread), above(0, LOOP_RADIUS + spread)]
}
/** Slot of the middle edge in an odd fan, unless it is drawn straight. */
const MIDDLE_SLOT = 0.65

/**
 * CSS pixels from one control point of a fan to the next. Up to five edges get
 * their full room. With more, the fan gets no wider than half its length, so that
 * many edges between two nodes do not cover the rest of the graph.
 */
function curveOffset(length: number, count: number): number {
  return Math.min(44, length / Math.max(4, count - 1))
}

function fanLane(
  source: ScreenPoint,
  target: ScreenPoint,
  slot: number,
  count: number,
  middle: number
): EdgeLane | undefined {
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return undefined
  return {
    slot,
    last: (count - 1) / 2,
    // The middle of a quadratic is halfway to its control point.
    gap: curveOffset(length, count) / 2,
    middle,
    dx: dx / length,
    dy: dy / length
  }
}

function curveControlPoint(
  source: ScreenPoint,
  target: ScreenPoint,
  slot: number,
  count: number
): ScreenPoint {
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy)
  const middle = midpoint(source, target)
  if (length === 0) return middle
  const offset = curveOffset(length, count) * slot
  return {
    x: middle.x - (dy / length) * offset,
    y: middle.y + (dx / length) * offset
  }
}

function midpoint(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function quadraticPoint(
  a: ScreenPoint,
  control: ScreenPoint,
  b: ScreenPoint,
  t: number
): ScreenPoint {
  const inverse = 1 - t
  return {
    x: inverse * inverse * a.x + 2 * inverse * t * control.x + t * t * b.x,
    y: inverse * inverse * a.y + 2 * inverse * t * control.y + t * t * b.y
  }
}

function circlePoint(
  center: ScreenPoint,
  radius: number,
  angle: number
): ScreenPoint {
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius
  }
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function polylinePath<NodeData>(
  raw: readonly ScreenPoint[],
  sourceNode: RenderNode<NodeData> | undefined,
  targetNode: RenderNode<NodeData> | undefined,
  sourceCenter: ScreenPoint,
  targetCenter: ScreenPoint,
  zoom: number,
  cornerRadius: number | undefined
): EdgePathGeometry | null {
  const points = raw.filter(
    (point, index) =>
      index === 0 ||
      point.x !== raw[index - 1].x ||
      point.y !== raw[index - 1].y
  )
  if (points.length < 2) return null
  const inside = (
    node: RenderNode<NodeData> | undefined,
    center: ScreenPoint,
    point: ScreenPoint
  ) =>
    node !== undefined &&
    nodeContains(node, {
      x: (point.x - center.x) / zoom,
      y: (point.y - center.y) / zoom
    })
  let first = 1
  let last = points.length - 2
  while (
    first < points.length - 1 &&
    inside(sourceNode, sourceCenter, points[first])
  )
    first += 1
  while (last > 0 && inside(targetNode, targetCenter, points[last])) last -= 1
  if (first > last + 1) return null
  // A route can bend inside a body before it exits at an off-center point.
  // Clip on the crossing segment so its screen-space direction is preserved.
  const crossing = (
    node: RenderNode<NodeData> | undefined,
    center: ScreenPoint,
    interior: ScreenPoint,
    exterior: ScreenPoint
  ) => {
    const dx = exterior.x - interior.x,
      dy = exterior.y - interior.y
    if (!node || (interior.x - center.x) * dy === (interior.y - center.y) * dx)
      return nodeBoundary(node, center, exterior, zoom)
    if (paintedNodeShape(node) === 'square') {
      const extent = nodeExtent(node)
      if (dy === 0)
        return { x: center.x + Math.sign(dx) * extent.x * zoom, y: interior.y }
      if (dx === 0)
        return { x: interior.x, y: center.y + Math.sign(dy) * extent.y * zoom }
    }
    let low = 0,
      high = 1
    const pointAt = (t: number) => ({
      x: interior.x + t * (exterior.x - interior.x),
      y: interior.y + t * (exterior.y - interior.y)
    })
    for (let i = 0; i < 40; i++) {
      const t = (low + high) / 2
      if (inside(node, center, pointAt(t))) low = t
      else high = t
    }
    return pointAt(low)
  }
  const source = crossing(
    sourceNode,
    sourceCenter,
    points[first - 1],
    points[first]
  )
  const target = crossing(
    targetNode,
    targetCenter,
    points[last + 1],
    points[last]
  )
  const clipped = [source, ...points.slice(first, last + 1), target]
  return polylineGeometry(roundCorners(clipped, cornerRadius, zoom))
}

// World units, so that zooming only scales the finished path.
const SIDE_CURVE_SPACING = 10
const CURVE_TOLERANCE = 0.1

/** Turns smaller than this, in radians, look straight already. */
const SMALLEST_TURN = 0.05

/**
 * Replaces each bend with an arc of short lines, so that everything that reads
 * a polyline follows it: picking, labels, markers, exports and WebGL. The radius
 * is in world units, so that zooming only scales the finished path. Two bends
 * share the line between them, and an end keeps half of its line straight.
 */
function roundCorners(
  points: readonly ScreenPoint[],
  cornerRadius: number | undefined,
  zoom: number
): readonly ScreenPoint[] {
  if (points.length < 3 || !(cornerRadius! > 0)) return points
  const radius = cornerRadius! * zoom
  const step =
    2 * Math.acos(Math.max(0, 1 - CURVE_TOLERANCE / cornerRadius!)) + 1e-9
  const rounded: ScreenPoint[] = [points[0]]
  for (let at = 1; at < points.length - 1; at += 1) {
    const corner = points[at]
    const inX = corner.x - points[at - 1].x,
      inY = corner.y - points[at - 1].y
    const outX = points[at + 1].x - corner.x,
      outY = points[at + 1].y - corner.y
    const inLength = Math.hypot(inX, inY),
      outLength = Math.hypot(outX, outY)
    const turn = Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY)
    // The distance from the corner to both ends of the arc.
    const reach = Math.min(
      radius * Math.tan(Math.abs(turn) / 2),
      inLength / 2,
      outLength / 2
    )
    if (!(Math.abs(turn) > SMALLEST_TURN) || !(reach > 0)) {
      rounded.push(corner)
      continue
    }
    const fitted = reach / Math.tan(turn / 2)
    const startX = corner.x - (inX / inLength) * reach,
      startY = corner.y - (inY / inLength) * reach
    const centerX = startX - (inY / inLength) * fitted,
      centerY = startY + (inX / inLength) * fitted
    const steps = Math.ceil(Math.abs(turn) / step)
    const cos = Math.cos(turn / steps),
      sin = Math.sin(turn / steps)
    let x = startX - centerX,
      y = startY - centerY
    rounded.push({ x: startX, y: startY })
    for (let index = 1; index < steps; index += 1) {
      const next = x * cos - y * sin
      y = x * sin + y * cos
      x = next
      rounded.push({ x: centerX + x, y: centerY + y })
    }
    rounded.push({
      x: corner.x + (outX / outLength) * reach,
      y: corner.y + (outY / outLength) * reach
    })
  }
  rounded.push(points[points.length - 1])
  return rounded
}

/**
 * An S-curve between the facing sides of two nodes, flattened to a polyline.
 * Returns null when the nodes leave no gap along the axis.
 */
function sideCurvePath<NodeData>(
  sourceNode: RenderNode<NodeData> | undefined,
  targetNode: RenderNode<NodeData> | undefined,
  sourceCenter: ScreenPoint,
  targetCenter: ScreenPoint,
  sourceAnchor: ScreenPoint | undefined,
  targetAnchor: ScreenPoint | undefined,
  main: 'x' | 'y',
  slot: number,
  lastSlot: number,
  zoom: number
): EdgePathGeometry | null {
  const cross = main === 'x' ? 'y' : 'x'
  const direction = Math.sign(targetCenter[main] - sourceCenter[main])
  if (direction === 0) return null
  // An anchor on another side needs the perpendicular stub of anchoredPath.
  const facing = (
    node: RenderNode<NodeData> | undefined,
    center: ScreenPoint,
    anchor: ScreenPoint | undefined,
    side: number
  ) => {
    if (anchor === undefined || node === undefined) return true
    const extent = nodeExtent(node)
    const along = (anchor[main] - center[main]) * side
    return (
      along > 0 &&
      along * extent[cross] >=
        Math.abs(anchor[cross] - center[cross]) * extent[main]
    )
  }
  if (
    !facing(sourceNode, sourceCenter, sourceAnchor, direction) ||
    !facing(targetNode, targetCenter, targetAnchor, -direction)
  )
    return null
  // Parallel edges keep the same spacing at both ends.
  const limit = Math.min(
    ...[sourceNode, targetNode].map((node) =>
      node === undefined ? Infinity : nodeExtent(node)[cross] * 0.6
    )
  )
  const offset = Math.max(-limit, Math.min(limit, slot * SIDE_CURVE_SPACING))
  const start =
    sourceAnchor ??
    nodeSide(sourceNode, sourceCenter, main, direction, offset, zoom)
  const end =
    targetAnchor ??
    nodeSide(targetNode, targetCenter, main, -direction, offset, zoom)
  const gap = (end[main] - start[main]) * direction
  if (!(gap > 0)) return null
  const rise = end[cross] - start[cross]
  const steps =
    rise === 0
      ? 1
      : Math.min(
          48,
          Math.max(
            8,
            Math.ceil(
              Math.sqrt(
                (0.75 * Math.hypot(gap / 2, rise)) / zoom / CURVE_TOLERANCE
              )
            )
          )
        )
  const points: ScreenPoint[] = [start]
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps
    const inverse = 1 - t
    // Both control points sit halfway across the gap.
    const across =
      1.5 * inverse * inverse * t + 1.5 * inverse * t * t + t * t * t
    const alongMain = start[main] + direction * gap * across
    const alongCross = start[cross] + rise * (3 * inverse * t * t + t * t * t)
    points.push(
      main === 'x'
        ? { x: alongMain, y: alongCross }
        : { x: alongCross, y: alongMain }
    )
  }
  points.push(end)
  const curve = polylineGeometry(points)
  if (curve === null || lastSlot === 0) return curve
  // Anchored ends stay where they are, so only the free ones spread.
  const free = (Number(!sourceAnchor) + Number(!targetAnchor)) / 2
  return withLane(curve, {
    slot,
    last: lastSlot,
    gap: free * zoom * (slot === 0 ? SIDE_CURVE_SPACING : offset / slot),
    middle: 0,
    dx: main === 'x' ? 1 : 0,
    dy: main === 'x' ? 0 : -1
  })
}

/** The outline point on one side of a node, `offset` world units off center. */
function nodeSide<NodeData>(
  node: RenderNode<NodeData> | undefined,
  center: ScreenPoint,
  main: 'x' | 'y',
  side: number,
  offset: number,
  zoom: number
): ScreenPoint {
  let distance = 0
  if (node !== undefined) {
    const extent = nodeExtent(node)[main]
    const contains = (along: number) =>
      nodeContains(
        node,
        main === 'x'
          ? { x: side * along, y: offset }
          : { x: offset, y: side * along }
      )
    distance = extent
    if (!contains(extent)) {
      let low = 0,
        high = extent
      for (let i = 0; i < 40; i += 1) {
        const middle = (low + high) / 2
        if (contains(middle)) low = middle
        else high = middle
      }
      distance = low
    }
  }
  const along = center[main] + side * distance * zoom
  return main === 'x'
    ? { x: along, y: center.y + offset * zoom }
    : { x: center.x + offset * zoom, y: along }
}

/**
 * Screen-space length of the perpendicular stub leaving an explicit anchor.
 * Shorter when the next point is closer than this.
 */
export const EDGE_ANCHOR_STUB = 14

/**
 * Explicit anchors (semantic ports) attach exactly at their point and leave
 * the node along the outward side normal, so self-loops and sibling ports stay
 * distinguishable. Interior layout route points are retained.
 */
function anchoredPath<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  edge: RenderEdge<EdgeData>,
  sourceNode: RenderNode<NodeData> | undefined,
  targetNode: RenderNode<NodeData> | undefined,
  sourceCenter: ScreenPoint,
  targetCenter: ScreenPoint
): EdgePathGeometry | null {
  const zoom = snapshot.viewport.zoom
  const sourceAnchor =
    edge.sourceAnchor === undefined
      ? undefined
      : worldToScreen(snapshot.viewport, edge.sourceAnchor)
  const targetAnchor =
    edge.targetAnchor === undefined
      ? undefined
      : worldToScreen(snapshot.viewport, edge.targetAnchor)
  // An edge that ends at its anchor has no node there, as at the box of a group.
  if (sourceAnchor && isSamePoint(edge.sourceAnchor, edge.sourcePoint)) {
    sourceNode = undefined
    sourceCenter = sourceAnchor
  }
  if (targetAnchor && isSamePoint(edge.targetAnchor, edge.targetPoint)) {
    targetNode = undefined
    targetCenter = targetAnchor
  }
  const interior = anchoredBends(
    (edge.route ?? [])
      .slice(1, -1)
      .map((point) => worldToScreen(snapshot.viewport, point)),
    sourceAnchor && { node: sourceNode, center: sourceCenter },
    targetAnchor && { node: targetNode, center: targetCenter },
    zoom
  )
  const sourceStub =
    sourceAnchor &&
    anchorStub(
      sourceNode,
      sourceCenter,
      sourceAnchor,
      zoom,
      interior[0],
      targetAnchor
    )
  const targetStub =
    targetAnchor &&
    anchorStub(
      targetNode,
      targetCenter,
      targetAnchor,
      zoom,
      interior[interior.length - 1],
      sourceAnchor
    )
  const towardSource = interior[0] ?? targetStub ?? targetCenter
  const towardTarget =
    interior[interior.length - 1] ?? sourceStub ?? sourceCenter
  const start =
    sourceAnchor ?? nodeBoundary(sourceNode, sourceCenter, towardSource, zoom)
  const end =
    targetAnchor ?? nodeBoundary(targetNode, targetCenter, towardTarget, zoom)
  const points = [
    start,
    ...(sourceStub ? [sourceStub] : []),
    ...interior,
    ...(targetStub ? [targetStub] : []),
    end
  ].filter(
    (point, index, all) =>
      index === 0 ||
      point.x !== all[index - 1].x ||
      point.y !== all[index - 1].y
  )
  if (points.length < 2) return null
  return polylineGeometry(
    interior.length === 0
      ? points
      : roundCorners(points, edge.style.cornerRadius, zoom)
  )
}

const isSamePoint = (a: WorldPoint | undefined, b: WorldPoint): boolean =>
  a?.x === b.x && a?.y === b.y

interface AnchoredBody<NodeData> {
  readonly node: RenderNode<NodeData> | undefined
  readonly center: ScreenPoint
}

/**
 * Leaves out the bends on or behind the node of an anchor. A route leads from
 * the node center to the border, but its anchored end starts at the border.
 */
function anchoredBends<NodeData>(
  bends: readonly ScreenPoint[],
  source: AnchoredBody<NodeData> | undefined,
  target: AnchoredBody<NodeData> | undefined,
  zoom: number
): readonly ScreenPoint[] {
  const covered = (
    body: AnchoredBody<NodeData> | undefined,
    point: ScreenPoint
  ) =>
    body?.node !== undefined &&
    // Slightly smaller, because a bend on the border can miss it by rounding.
    nodeContains(body.node, {
      x: ((point.x - body.center.x) / zoom) * BORDER_ROUNDING,
      y: ((point.y - body.center.y) / zoom) * BORDER_ROUNDING
    })
  let first = 0,
    last = bends.length
  while (first < last && covered(source, bends[first])) first += 1
  while (last > first && covered(target, bends[last - 1])) last -= 1
  return bends.slice(first, last)
}
const BORDER_ROUNDING = 1 - 1e-6

function anchorStub<NodeData>(
  node: RenderNode<NodeData> | undefined,
  center: ScreenPoint,
  anchor: ScreenPoint,
  zoom: number,
  bend: ScreenPoint | undefined,
  opposite: ScreenPoint | undefined
): ScreenPoint {
  const dx = anchor.x - center.x,
    dy = anchor.y - center.y
  let nx = dx,
    ny = dy
  if (node !== undefined) {
    const extent = nodeExtent(node)
    const shape = paintedNodeShape(node)
    const rectangular = shape === 'square' || shape === 'rounded-rect'
    if (rectangular && extent.x > 0 && extent.y > 0) {
      // Leave along the normal of the side the anchor sits on.
      const rx = Math.abs(dx) / (extent.x * zoom),
        ry = Math.abs(dy) / (extent.y * zoom)
      nx = rx >= ry ? Math.sign(dx) : 0
      ny = rx >= ry ? 0 : Math.sign(dy)
    }
  }
  const length = Math.hypot(nx, ny)
  if (length === 0) return anchor
  // Zoomed out, a full stub would overshoot the next bend and double back.
  const next = bend ?? opposite
  const ahead =
    next === undefined
      ? 0
      : ((next.x - anchor.x) * nx + (next.y - anchor.y) * ny) / length
  const room = bend === undefined ? ahead / 2 : ahead
  const stub = room > 0 ? Math.min(EDGE_ANCHOR_STUB, room) : EDGE_ANCHOR_STUB
  return {
    x: anchor.x + (nx / length) * stub,
    y: anchor.y + (ny / length) * stub
  }
}

function polylineGeometry(
  clipped: readonly ScreenPoint[]
): EdgePathGeometry | null {
  const source = clipped[0]
  const target = clipped[clipped.length - 1]
  let length = 0
  const lengths: number[] = []
  for (let i = 1; i < clipped.length; i += 1) {
    const segment = Math.hypot(
      clipped[i].x - clipped[i - 1].x,
      clipped[i].y - clipped[i - 1].y
    )
    lengths.push(segment)
    length += segment
  }
  if (!Number.isFinite(length) || length === 0) return null
  let remaining = length / 2
  let label = source
  for (let i = 0; i < lengths.length; i += 1) {
    if (remaining <= lengths[i] && lengths[i] > 0) {
      const ratio = remaining / lengths[i]
      label = {
        x: clipped[i].x + (clipped[i + 1].x - clipped[i].x) * ratio,
        y: clipped[i].y + (clipped[i + 1].y - clipped[i].y) * ratio
      }
      break
    }
    remaining -= lengths[i]
  }
  let arrowIndex = clipped.length - 2
  while (
    arrowIndex > 0 &&
    clipped[arrowIndex].x === target.x &&
    clipped[arrowIndex].y === target.y
  )
    arrowIndex -= 1
  return {
    kind: 'polyline',
    source,
    target,
    points: clipped,
    arrowFrom: clipped[arrowIndex],
    label
  }
}

/** Append the resolved centerline. Begin a new Canvas path before calling. */
export function traceEdgePath(
  context: Pick<
    CanvasRenderingContext2D,
    'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'arc'
  >,
  geometry: EdgePathGeometry
): void {
  if (geometry.kind === 'loop') {
    context.arc(
      geometry.center.x,
      geometry.center.y,
      geometry.radius,
      geometry.startAngle,
      geometry.endAngle,
      geometry.counterclockwise
    )
    return
  }
  context.moveTo(geometry.source.x, geometry.source.y)
  if (geometry.kind === 'polyline') {
    for (const point of geometry.points.slice(1))
      context.lineTo(point.x, point.y)
  } else if (geometry.kind === 'quadratic') {
    context.quadraticCurveTo(
      geometry.control.x,
      geometry.control.y,
      geometry.target.x,
      geometry.target.y
    )
  } else {
    context.lineTo(geometry.target.x, geometry.target.y)
  }
}

export function edgePathBounds(geometry: EdgePathGeometry, padding: number) {
  if (geometry.kind === 'loop') {
    const radius = geometry.radius + padding
    return {
      minX: geometry.center.x - radius,
      maxX: geometry.center.x + radius,
      minY: geometry.center.y - radius,
      maxY: geometry.center.y + radius
    }
  }
  const points =
    geometry.kind === 'polyline'
      ? geometry.points
      : geometry.kind === 'quadratic'
        ? [geometry.source, geometry.control, geometry.target]
        : [geometry.source, geometry.target]
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding
  }
}

/** CSS-pixel distance to the resolved path used by built-in and custom picking. */
export function distanceToEdgePath(
  point: ScreenPoint,
  geometry: EdgePathGeometry
): number {
  if (geometry.kind === 'polyline') {
    let distance = Number.POSITIVE_INFINITY
    for (let i = 1; i < geometry.points.length; i += 1) {
      distance = Math.min(
        distance,
        segmentDistance(point, geometry.points[i - 1], geometry.points[i])
      )
    }
    return distance
  }
  if (geometry.kind === 'line')
    return segmentDistance(point, geometry.source, geometry.target)
  if (geometry.kind === 'quadratic')
    return curveDistance(
      point,
      geometry.source,
      geometry.control,
      geometry.target
    )
  const { center, radius, startAngle, endAngle, counterclockwise } = geometry
  const x = point.x - center.x
  const y = point.y - center.y
  const angle = Math.atan2(y, x)
  const direction = counterclockwise ? -1 : 1
  const turn = Math.PI * 2
  const offset = (value: number) => ((value % turn) + turn) % turn
  const sweep = direction * (endAngle - startAngle)
  if (
    sweep >= turn ||
    offset(direction * (angle - startAngle)) <= offset(sweep)
  )
    return Math.abs(Math.hypot(x, y) - radius)
  return Math.min(
    Math.hypot(
      x - Math.cos(startAngle) * radius,
      y - Math.sin(startAngle) * radius
    ),
    Math.hypot(x - Math.cos(endAngle) * radius, y - Math.sin(endAngle) * radius)
  )
}

function segmentDistance(
  point: ScreenPoint,
  start: ScreenPoint,
  end: ScreenPoint
): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point.x - start.x) * dx + (point.y - start.y) * dy) /
              lengthSquared
          )
        )
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy)
}

function curveDistance(
  point: ScreenPoint,
  start: ScreenPoint,
  control: ScreenPoint,
  end: ScreenPoint,
  depth = 0
): number {
  if (depth >= 12 || segmentDistance(control, start, end) <= 0.5) {
    return segmentDistance(point, start, end)
  }
  const left = { x: (start.x + control.x) / 2, y: (start.y + control.y) / 2 }
  const right = { x: (control.x + end.x) / 2, y: (control.y + end.y) / 2 }
  const middle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
  return Math.min(
    curveDistance(point, start, left, middle, depth + 1),
    curveDistance(point, middle, right, end, depth + 1)
  )
}
