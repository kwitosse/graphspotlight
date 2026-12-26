import type {
  GraphItemAnchor,
  GraphItemRef,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import { flattenEdgePath, isTransparentEdgePaint } from './edge-crossings.js'
import { createEdgeShaper, type EdgePathGeometry } from './edge-geometry.js'
import {
  NODE_SHAPE_OUTLINES,
  nodeExtent,
  nodeOutlineWidth,
  nodeZoom,
  paintedNodeShape
} from './node-shapes.js'
import {
  worldToScreen,
  type ScreenPoint,
  type ViewportSize,
  type ViewportState
} from './viewport.js'

// Correct roundoff only after geometric clipping has found a visible span.
function clippedPoint(
  point: ScreenPoint,
  viewport: ViewportSize
): ScreenPoint | undefined {
  const tolerance = 1e-9
  if (!(
    point.x >= -tolerance &&
    point.x <= viewport.width + tolerance &&
    point.y >= -tolerance &&
    point.y <= viewport.height + tolerance
  ))
    return undefined
  return {
    x: Math.min(viewport.width, Math.max(0, point.x)),
    y: Math.min(viewport.height, Math.max(0, point.y))
  }
}

function halfSpan(
  along: number,
  across: number,
  corner: number,
  diamond: boolean,
  offset: number
): number {
  if (offset >= across) return 0
  if (diamond) return along * (1 - offset / across)
  if (corner === 0 || offset <= across - corner) return along
  const ratio = (offset - (across - corner)) / corner
  return along - corner + corner * Math.sqrt(Math.max(0, 1 - ratio * ratio))
}

/** Clockwise corners around the center, or undefined for the other shapes. */
function convexOutline(
  shape: ReturnType<typeof paintedNodeShape>,
  width: number,
  height: number
): readonly ScreenPoint[] | undefined {
  if (shape === 'ellipse') {
    // Tangents enclose the curve, so nothing visible is missed.
    const sides = 32
    const scale = 1 / Math.cos(Math.PI / sides)
    return Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2
      return {
        x: Math.cos(angle) * width * scale,
        y: Math.sin(angle) * height * scale
      }
    })
  }
  return NODE_SHAPE_OUTLINES[shape as keyof typeof NODE_SHAPE_OUTLINES]?.map(
    ({ x, y }) => ({ x: x * width, y: y * height })
  )
}

interface Side {
  /** Unit normal pointing outward, and the distance from the center. */
  readonly x: number
  readonly y: number
  readonly distance: number
}

function visibleOutlineAnchor(
  outline: readonly ScreenPoint[],
  center: ScreenPoint,
  stroke: number,
  hasFill: boolean,
  view: ViewportState
): GraphItemAnchor | null | undefined {
  const sides = outline.map((from, i): Side => {
    const to = outline[(i + 1) % outline.length]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const x = (to.y - from.y) / length
    const y = (from.x - to.x) / length
    return { x, y, distance: from.x * x + from.y * y }
  })
  const left = -center.x,
    top = -center.y
  let visible: ScreenPoint[] = [
    { x: left, y: top },
    { x: left + view.width, y: top },
    { x: left + view.width, y: top + view.height },
    { x: left, y: top + view.height }
  ]
  const past = (side: Side, point: ScreenPoint, reach: number) =>
    point.x * side.x + point.y * side.y - side.distance - reach
  if (
    !hasFill &&
    visible.every((corner) =>
      sides.every((side) => past(side, corner, -stroke) < 0)
    )
  )
    return null
  for (const side of sides) {
    const rest: ScreenPoint[] = []
    visible.forEach((from, i) => {
      const to = visible[(i + 1) % visible.length]
      const a = past(side, from, stroke),
        b = past(side, to, stroke)
      if (a <= 0) rest.push(from)
      if (a < 0 !== b < 0 && a !== b) {
        const t = a / (a - b)
        rest.push({
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t
        })
      }
    })
    visible = rest
    if (visible.length === 0) return null
  }
  const x = visible.map((point) => point.x)
  const y = visible.map((point) => point.y)
  const topLeft = clippedPoint(
    { x: center.x + Math.min(...x), y: center.y + Math.min(...y) },
    view
  )
  const bottomRight = clippedPoint(
    { x: center.x + Math.max(...x), y: center.y + Math.max(...y) },
    view
  )
  if (
    !topLeft ||
    !bottomRight ||
    topLeft.x >= bottomRight.x ||
    topLeft.y >= bottomRight.y
  )
    return undefined
  return {
    type: 'node',
    bounds: {
      left: topLeft.x,
      top: topLeft.y,
      right: bottomRight.x,
      bottom: bottomRight.y
    }
  }
}

/** A null result certifies that the native body and stroke miss the viewport. */
export function visibleNodeAnchor(
  node: RenderNode,
  view: ViewportState,
  paint?: Readonly<{ fill?: string; stroke?: string }>
): GraphItemAnchor | null | undefined {
  const center = worldToScreen(view, node.position)
  const extent = nodeExtent(node)
  const scale = nodeZoom(node, view.zoom)
  const width = extent.x * scale
  const height = extent.y * scale
  const stroke = isTransparentEdgePaint(paint?.stroke ?? node.style.stroke)
    ? 0
    : Math.max(0, nodeOutlineWidth(node, view.zoom) / 2)
  const hasFill = !isTransparentEdgePaint(paint?.fill ?? node.style.fill)
  if (
    width <= 0 ||
    height <= 0 ||
    view.width <= 0 ||
    view.height <= 0 ||
    ![center.x, center.y, width, height, stroke].every(Number.isFinite)
  )
    return undefined
  if (!hasFill && stroke === 0) return null

  const shape = paintedNodeShape(node)
  const outline = convexOutline(shape, width, height)
  if (outline)
    return visibleOutlineAnchor(outline, center, stroke, hasFill, view)
  const diamond = shape === 'diamond'
  const padding = diamond ? stroke * Math.SQRT2 : stroke
  const corner =
    shape === 'circle'
      ? width
      : shape === 'pill'
        ? Math.min(width, height)
        : shape === 'rounded-rect'
          ? Math.min(width, height) / 4
          : 0
  const x = [-center.x, view.width - center.x] as const
  const y = [-center.y, view.height - center.y] as const
  const clipAxis = (
    along: number,
    across: number,
    axis: typeof x,
    cross: typeof y
  ) => {
    // The widest slice of the outer contour is the one nearest its center.
    const nearest = Math.max(0, cross[0], -cross[1])
    const outer = halfSpan(
      along + padding,
      across + padding,
      corner > 0 ? corner + stroke : 0,
      diamond,
      nearest
    )
    let min = Math.max(axis[0], -outer)
    let max = Math.min(axis[1], outer)
    if (!hasFill && along > padding && across > padding) {
      // A slice wholly inside the transparent interior cannot contribute to
      // the anchor. The farthest cross coordinate is the last to leave it.
      const farthest = Math.max(-cross[0], cross[1])
      const inner = halfSpan(
        along - padding,
        across - padding,
        Math.max(0, corner - stroke),
        diamond,
        farthest
      )
      const beforeInterior = min < -inner
      const afterInterior = max > inner
      if (!beforeInterior && !afterInterior) return null
      if (!beforeInterior) min = Math.max(min, inner)
      if (!afterInterior) max = Math.min(max, -inner)
    }
    return min < max ? ([min, max] as const) : null
  }
  const horizontal = clipAxis(width, height, x, y)
  const vertical = clipAxis(height, width, y, x)
  if (!horizontal || !vertical) return null
  const topLeft = clippedPoint(
    { x: center.x + horizontal[0], y: center.y + vertical[0] },
    view
  )
  const bottomRight = clippedPoint(
    { x: center.x + horizontal[1], y: center.y + vertical[1] },
    view
  )
  if (
    !topLeft ||
    !bottomRight ||
    topLeft.x >= bottomRight.x ||
    topLeft.y >= bottomRight.y
  )
    return undefined
  return {
    type: 'node',
    bounds: {
      left: topLeft.x,
      top: topLeft.y,
      right: bottomRight.x,
      bottom: bottomRight.y
    }
  }
}

function visibleSegment(
  start: ScreenPoint,
  end: ScreenPoint,
  viewport: ViewportSize
) {
  if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) return null
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (![dx, dy].every(Number.isFinite)) return null
  let from = 0
  let to = 1
  for (const [position, step, limit] of [
    [start.x, dx, viewport.width],
    [start.y, dy, viewport.height]
  ]) {
    if (step === 0) {
      if (position < 0 || position > limit) return null
      continue
    }
    const low = -position / step
    const high = (limit - position) / step
    from = Math.max(from, Math.min(low, high))
    to = Math.min(to, Math.max(low, high))
    if (from >= to) return null
  }
  const length = Math.hypot(dx, dy) * (to - from)
  if (!Number.isFinite(length) || length <= 0) return null
  const source = clippedPoint(
    { x: start.x + dx * from, y: start.y + dy * from },
    viewport
  )
  const target = clippedPoint(
    { x: start.x + dx * to, y: start.y + dy * to },
    viewport
  )
  return source && target ? { source, target, length } : null
}

// Split the actual Canvas arc at its intersections with the viewport.
// The remaining intervals have constant radius, so their angle lengths
// give the exact half-distance without interpolating across a chord.
function visibleLoopAnchor(
  loop: Extract<EdgePathGeometry, { kind: 'loop' }>,
  view: ViewportSize
): GraphItemAnchor | undefined {
  const { center, radius, startAngle, endAngle, counterclockwise } = loop
  const rawSweep = endAngle - startAngle
  if (!Number.isFinite(rawSweep) || !Number.isFinite(radius) || radius <= 0)
    return undefined
  const turn = Math.PI * 2
  const direction = counterclockwise ? -1 : 1
  const modulo = (angle: number) => ((angle % turn) + turn) % turn
  const sweep = Math.abs(rawSweep) >= turn ? turn : modulo(direction * rawSweep)
  if (sweep === 0) return undefined
  const cuts = [0, sweep]
  const addCut = (angle: number) => {
    const offset = modulo(direction * (angle - startAngle))
    if (offset > 0 && offset < sweep) cuts.push(offset)
  }
  for (const x of [0, view.width]) {
    const relative = (x - center.x) / radius
    if (Math.abs(relative) > 1) continue
    const angle = Math.acos(relative)
    addCut(angle)
    addCut(-angle)
  }
  for (const y of [0, view.height]) {
    const relative = (y - center.y) / radius
    if (Math.abs(relative) > 1) continue
    const angle = Math.asin(relative)
    addCut(angle)
    addCut(Math.PI - angle)
  }
  cuts.sort((a, b) => a - b)
  const at = (offset: number) => {
    const angle = startAngle + direction * offset
    return {
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle)
    }
  }
  const visible: { from: number; to: number }[] = []
  let total = 0
  for (let index = 1; index < cuts.length; index++) {
    const from = cuts[index - 1],
      to = cuts[index]
    if (to <= from) continue
    const middle = at((from + to) / 2)
    if (
      middle.x >= 0 &&
      middle.x <= view.width &&
      middle.y >= 0 &&
      middle.y <= view.height
    ) {
      visible.push({ from, to })
      total += to - from
    }
  }
  let remaining = total / 2
  for (const { from, to } of visible) {
    if (remaining <= to - from) {
      const source = clippedPoint(at(visible[0].from), view)
      const target = clippedPoint(at(visible[visible.length - 1].to), view)
      const midpoint = clippedPoint(at(from + remaining), view)
      return source && target && midpoint
        ? { type: 'edge', source, target, midpoint }
        : undefined
    }
    remaining -= to - from
  }
  return undefined
}

/** Walk the viewport-clipped centerline in source-to-target order. */
export function visibleEdgeAnchor(
  geometry: EdgePathGeometry,
  viewport: ViewportSize
): GraphItemAnchor | undefined {
  if (geometry.kind === 'loop') return visibleLoopAnchor(geometry, viewport)
  const path = flattenEdgePath(geometry, 512)
  if (!path) return undefined
  const segments = []
  let total = 0
  for (let index = 1; index < path.points.length; index++) {
    const segment = visibleSegment(
      path.points[index - 1],
      path.points[index],
      viewport
    )
    if (!segment) continue
    segments.push(segment)
    total += segment.length
  }
  if (!segments.length || !Number.isFinite(total)) return undefined
  let remaining = total / 2
  for (const { source, target, length } of segments) {
    if (remaining <= length) {
      const fraction = remaining / length
      return {
        type: 'edge',
        source: segments[0].source,
        target: segments[segments.length - 1].target,
        midpoint: {
          x: source.x + (target.x - source.x) * fraction,
          y: source.y + (target.y - source.y) * fraction
        }
      }
    }
    remaining -= length
  }
  return undefined
}

/**
 * Where an edge is on screen, for renderers and edge styles that do not report
 * what they painted. Undefined when no part of it is in view.
 *
 * @hidden
 */
export function edgeAnchorInView(
  snapshot: RenderSnapshot,
  id: GraphItemRef['id']
): GraphItemAnchor | undefined {
  const { edgeAt, shapeAt } = createEdgeShaper(snapshot)
  const key = String(id)
  for (let place = 0; place < snapshot.edges.length; place++)
    if (edgeAt(place).key === key)
      return visibleEdgeAnchor(shapeAt(place), snapshot.viewport)
  return undefined
}
