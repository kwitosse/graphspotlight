import { nodeBoundary, nodeContains, nodeExtent } from './node-shapes.js'
import type { RenderEdge, RenderNode, RenderSnapshot } from './contract.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import {
  createScreenProjector,
  worldToScreen,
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

/** An edge's place among all edges between the same two nodes. */
interface EdgeSlot<EdgeData> {
  readonly edge: RenderEdge<EdgeData>
  readonly index: number
  readonly count: number
  /** Every edge of an odd group is unrouted, so its middle one may be straight. */
  readonly centerable: boolean
}

// The camera changes on every frame of a pan or zoom, but frozen records do not.
const nodeMaps = new WeakMap<object, ReadonlyMap<string, RenderNode>>()
const edgeSlots = new WeakMap<object, readonly EdgeSlot<unknown>[]>()

/** Nodes by key, shared between frames that use the same frozen records. */
export function renderNodesByKey<NodeData>(
  nodes: readonly RenderNode<NodeData>[]
): ReadonlyMap<string, RenderNode<NodeData>> {
  const cached = nodeMaps.get(nodes)
  if (cached) return cached as ReadonlyMap<string, RenderNode<NodeData>>
  const result = new Map<string, RenderNode<NodeData>>()
  for (const node of nodes) result.set(node.key, node)
  if (arePreparedRecords(nodes)) nodeMaps.set(nodes, result)
  return result
}

function resolveEdgeSlots<EdgeData>(
  edges: readonly RenderEdge<EdgeData>[]
): readonly EdgeSlot<EdgeData>[] {
  const cached = edgeSlots.get(edges)
  if (cached) return cached as readonly EdgeSlot<EdgeData>[]
  const groups = new Map<string, RenderEdge<EdgeData>[]>()
  for (const edge of edges) {
    const forward = edge.sourceKey <= edge.targetKey
    const first = forward ? edge.sourceKey : edge.targetKey
    const second = forward ? edge.targetKey : edge.sourceKey
    // Length-prefix the first endpoint so arbitrary IDs cannot alias a pair.
    const key = `${first.length}:${first}${second}`
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [edge])
    else group.push(edge)
  }
  const result: EdgeSlot<EdgeData>[] = []
  for (const group of groups.values()) {
    const count = group.length
    if (count > 1) group.sort((a, b) => compareKeys(a.key, b.key))
    const centerable =
      count > 1 &&
      count % 2 === 1 &&
      group.every(
        (edge) =>
          edge.route === undefined &&
          edge.sourceAnchor === undefined &&
          edge.targetAnchor === undefined
      )
    for (let index = 0; index < count; index += 1)
      result.push({ edge: group[index], index, count, centerable })
  }
  if (arePreparedRecords(edges)) edgeSlots.set(edges, result)
  return result
}

export function resolveEdgeGeometries<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): ReadonlyMap<string, EdgePathGeometry> {
  const result = new Map<string, EdgePathGeometry>()
  if (snapshot.edges.length === 0) return result
  const nodes = renderNodesByKey(snapshot.nodes)
  const project = createScreenProjector(snapshot.viewport)
  const symmetric = snapshot.theme.parallelEdges === 'symmetric'
  for (const { edge, index, count, centerable } of resolveEdgeSlots(
    snapshot.edges
  ))
    result.set(
      edge.key,
      edgePath(
        snapshot,
        project,
        edge,
        nodes,
        index,
        count,
        symmetric && centerable
      )
    )
  return result
}

/**
 * Edges whose shape changes with the zoom level. Straight lines and routes keep
 * theirs, because node bodies scale too. Curves, loops, anchor stubs and bar
 * markers have sizes in CSS pixels. Edges between the same nodes share one fan,
 * so they stay together.
 *
 * @internal
 */
export function zoomDependentEdges<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  geometries: ReadonlyMap<string, EdgePathGeometry>
): ReadonlySet<RenderEdge<EdgeData>> {
  const result = new Set<RenderEdge<EdgeData>>()
  for (const edge of snapshot.edges) {
    const kind = geometries.get(edge.key)?.kind
    if (
      kind === 'quadratic' ||
      kind === 'loop' ||
      edge.sourceAnchor !== undefined ||
      edge.targetAnchor !== undefined ||
      edge.style.startMarker?.shape === 'bar' ||
      edge.style.endMarker?.shape === 'bar'
    )
      result.add(edge)
  }
  if (result.size === 0 || result.size === snapshot.edges.length) return result
  const partners = new Map<string, Set<string>>()
  const connect = (from: string, to: string) => {
    const known = partners.get(from)
    if (known) known.add(to)
    else partners.set(from, new Set([to]))
  }
  for (const { sourceKey, targetKey } of result) {
    connect(sourceKey, targetKey)
    connect(targetKey, sourceKey)
  }
  for (const edge of snapshot.edges)
    if (partners.get(edge.sourceKey)?.has(edge.targetKey)) result.add(edge)
  return result
}

function edgePath<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  project: (point: WorldPoint) => ScreenPoint,
  edge: RenderEdge<EdgeData>,
  nodes: ReadonlyMap<string, RenderNode<NodeData>>,
  index: number,
  count: number,
  symmetric: boolean
): EdgePathGeometry {
  const source = project(edge.sourcePoint)
  const rawTarget = project(edge.targetPoint)
  const targetNode = nodes.get(edge.targetKey)
  const sourceNode = nodes.get(edge.sourceKey)
  const zoom = snapshot.viewport.zoom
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
      zoom
    )
    if (routed !== null) return routed
  }

  if (edge.sourceKey === edge.targetKey) {
    const node = nodes.get(edge.sourceKey)
    const extent = node === undefined ? { x: 12, y: 12 } : nodeExtent(node)
    const nodeRadius = extent.y * zoom
    const radius =
      Math.max(18, Math.max(extent.x, extent.y) * zoom * 1.15) + index * 10
    const center = { x: source.x, y: source.y - radius - nodeRadius * 0.55 }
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
    return {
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
  }

  const slot = count === 1 ? 1 : index - (count - 1) / 2
  const centerline = slot === 0 && symmetric
  const shouldCurve =
    !centerline &&
    (edge.style.shape === 'curve' || edge.style.curved || count > 1)
  if (!shouldCurve) {
    const target = nodeBoundary(targetNode, rawTarget, source, zoom)
    const start = nodeBoundary(sourceNode, source, rawTarget, zoom)
    return {
      kind: 'line',
      source: start,
      target,
      arrowFrom: source,
      label: midpoint(start, target)
    }
  }

  const canonicalForward =
    count === 1 || compareKeys(edge.sourceKey, edge.targetKey) <= 0
  const signedSlot = slot === 0 ? 0.65 : slot
  const canonicalSource = canonicalForward ? source : rawTarget
  const canonicalTarget = canonicalForward ? rawTarget : source
  const control = curveControlPoint(
    canonicalSource,
    canonicalTarget,
    signedSlot
  )
  const target = nodeBoundary(targetNode, rawTarget, control, zoom)
  const start = nodeBoundary(sourceNode, source, control, zoom)
  return {
    kind: 'quadratic',
    source: start,
    control,
    target,
    arrowFrom: control,
    label: quadraticPoint(start, control, target, 0.5)
  }
}

function curveControlPoint(
  source: ScreenPoint,
  target: ScreenPoint,
  slot: number
): ScreenPoint {
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy)
  const middle = midpoint(source, target)
  if (length === 0) return middle
  const offset = Math.min(44, length / 4) * slot
  return {
    x: middle.x - (dy / length) * offset,
    y: middle.y + (dx / length) * offset
  }
}

function midpoint(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function quadraticPoint(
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
  zoom: number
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
    if (node.boundary === 'rectangle' || node.style.shape === 'square') {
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
  return polylineGeometry(clipped)
}

/** Screen-space length of the perpendicular stub leaving an explicit anchor. */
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
  const interior = (edge.route ?? [])
    .slice(1, -1)
    .map((point) => worldToScreen(snapshot.viewport, point))
  const sourceAnchor =
    edge.sourceAnchor === undefined
      ? undefined
      : worldToScreen(snapshot.viewport, edge.sourceAnchor)
  const targetAnchor =
    edge.targetAnchor === undefined
      ? undefined
      : worldToScreen(snapshot.viewport, edge.targetAnchor)
  const sourceStub =
    sourceAnchor && anchorStub(sourceNode, sourceCenter, sourceAnchor, zoom)
  const targetStub =
    targetAnchor && anchorStub(targetNode, targetCenter, targetAnchor, zoom)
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
  return polylineGeometry(points)
}

function anchorStub<NodeData>(
  node: RenderNode<NodeData> | undefined,
  center: ScreenPoint,
  anchor: ScreenPoint,
  zoom: number
): ScreenPoint {
  const dx = anchor.x - center.x,
    dy = anchor.y - center.y
  let nx = dx,
    ny = dy
  if (node !== undefined) {
    const extent = nodeExtent(node)
    const rectangular =
      node.boundary === 'rectangle' ||
      node.style.shape === 'square' ||
      node.style.shape === 'rounded-rect'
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
  return {
    x: anchor.x + (nx / length) * EDGE_ANCHOR_STUB,
    y: anchor.y + (ny / length) * EDGE_ANCHOR_STUB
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
