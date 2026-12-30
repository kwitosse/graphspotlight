import type {
  BuiltInNodeShape,
  BuiltInEdgeShape,
  RenderNode
} from './contract.js'
import type { ScreenPoint } from './viewport.js'

/** The names of all built-in node shapes. */
export const BUILT_IN_NODE_SHAPES: readonly BuiltInNodeShape[] = Object.freeze([
  'circle',
  'square',
  'diamond',
  'rounded-rect',
  'ellipse',
  'pill',
  'triangle',
  'pentagon',
  'hexagon',
  'octagon'
])
export const BUILT_IN_EDGE_SHAPES: readonly BuiltInEdgeShape[] = Object.freeze([
  'line',
  'curve',
  'curve-horizontal',
  'curve-vertical'
])

/** Validate untyped input before applying it; unknown node shapes resolve to circle. */
export function isBuiltInNodeShape(value: unknown): value is BuiltInNodeShape {
  return BUILT_IN_NODE_SHAPES.includes(value as BuiltInNodeShape)
}
/** Validate untyped input before applying it; unknown edge shapes resolve to line. */
export function isBuiltInEdgeShape(value: unknown): value is BuiltInEdgeShape {
  return BUILT_IN_EDGE_SHAPES.includes(value as BuiltInEdgeShape)
}

type PolygonShape = 'triangle' | 'pentagon' | 'hexagon' | 'octagon'

const polygon = (
  points: readonly (readonly [number, number])[]
): readonly ScreenPoint[] =>
  Object.freeze(points.map(([x, y]) => Object.freeze({ x, y })))

/**
 * Convex outlines, clockwise from the top. They fill the box from -1 to 1, so
 * multiply them by the half width and half height of a node body.
 */
export const NODE_SHAPE_OUTLINES: Readonly<
  Record<PolygonShape, readonly ScreenPoint[]>
> = Object.freeze({
  triangle: polygon([
    [0, -1],
    [1, 1],
    [-1, 1]
  ]),
  pentagon: polygon([
    [0, -1],
    [1, -0.236],
    [0.618, 1],
    [-0.618, 1],
    [-1, -0.236]
  ]),
  hexagon: polygon([
    [0.5, -1],
    [1, 0],
    [0.5, 1],
    [-0.5, 1],
    [-1, 0],
    [-0.5, -1]
  ]),
  octagon: polygon([
    [0.4142, -1],
    [1, -0.4142],
    [1, 0.4142],
    [0.4142, 1],
    [-0.4142, 1],
    [-1, 0.4142],
    [-1, -0.4142],
    [-0.4142, -1]
  ])
})

// Height in proportion to the width that gives regular polygons equal sides.
const REGULAR_HEIGHT: Partial<Record<BuiltInNodeShape, number>> = {
  triangle: Math.sqrt(3) / 2,
  pentagon: 0.951,
  hexagon: Math.sqrt(3) / 2
}

function outlineOf(
  shape: BuiltInNodeShape | undefined
): readonly ScreenPoint[] | undefined {
  return NODE_SHAPE_OUTLINES[shape as PolygonShape]
}

/**
 * The shape that is drawn. A node with its own size is a rectangle, unless its
 * style asks for a shape that stretches.
 */
export function paintedNodeShape(
  node: Pick<RenderNode, 'boundary' | 'style'>
): BuiltInNodeShape | undefined {
  const { shape } = node.style
  return node.boundary === 'rectangle' &&
    (shape === undefined || shape === 'circle' || shape === 'diamond')
    ? 'square'
    : shape
}

/** Half the width and height of the body in graph units. */
export function nodeExtent(
  node: Pick<RenderNode, 'boundary' | 'style' | 'radius' | 'size'>
): { x: number; y: number } {
  const { shape } = node.style
  if (
    node.boundary === 'rectangle' ||
    shape === 'rounded-rect' ||
    shape === 'ellipse' ||
    shape === 'pill'
  )
    return {
      x: Math.max(0, node.size.width / 2),
      y: Math.max(0, node.size.height / 2)
    }
  const radius = Math.max(0, node.radius)
  return { x: radius, y: radius * (REGULAR_HEIGHT[shape ?? 'circle'] ?? 1) }
}

/** Smallest width of a node on screen in CSS pixels, unless its style says so. */
export const DEFAULT_MIN_NODE_SIZE = 4
/** Plain nodes grow up to this zoom, unless their style says so. */
const DEFAULT_LARGEST_ZOOM = 2
/** Smaller nodes are not meant in pixels, so their zoom says nothing. */
const SMALLEST_PIXEL_SIZE = 2
/** From this many CSS pixels on, a node has its complete outline. */
export const FULL_OUTLINE_SIZE = 6

/**
 * The scale from graph units to CSS pixels at which a node is drawn. It is the
 * zoom, unless the node would be smaller than its smallest or larger than its
 * largest size.
 */
export function nodeZoom(
  node: Pick<RenderNode, 'boundary' | 'style' | 'radius' | 'size'>,
  zoom: number
): number {
  const size = bodySize(node)
  if (!(size > 0)) return zoom
  const smallest = node.style.minSize ?? DEFAULT_MIN_NODE_SIZE
  if (size * zoom < smallest) return smallest / size
  const largest = largestNodeSize(node, size)
  return size * zoom > largest ? Math.max(largest, smallest) / size : zoom
}

/**
 * Largest width of a node on screen in CSS pixels, or endless. A node with a
 * size of its own or a picture has content that people zoom in to see.
 */
export function largestNodeSize(
  node: Pick<RenderNode, 'boundary' | 'style' | 'radius' | 'size'>,
  size = bodySize(node)
): number {
  const { maxSize, image = 'none' } = node.style
  if (node.boundary === 'rectangle') return Infinity
  if (maxSize !== undefined) return maxSize || Infinity
  return image === 'none' && size >= SMALLEST_PIXEL_SIZE
    ? size * DEFAULT_LARGEST_ZOOM
    : Infinity
}

function bodySize(
  node: Pick<RenderNode, 'boundary' | 'style' | 'radius' | 'size'>
): number {
  const { x, y } = nodeExtent(node)
  return 2 * Math.max(x, y)
}

/**
 * The node with the size that it is drawn with while its largest size holds it
 * back, in graph units of this zoom. Otherwise the node itself.
 */
export function drawnNode<Node extends RenderNode>(
  node: Node,
  zoom: number
): Node {
  const share = nodeZoom(node, zoom) / zoom
  return share < 1
    ? {
        ...node,
        radius: node.radius * share,
        size: {
          width: node.size.width * share,
          height: node.size.height * share
        }
      }
    : node
}

/**
 * Width of the drawn outline in CSS pixels. It shrinks with a small body, so
 * that the fill stays visible. Active nodes have a glow and keep theirs, because
 * it shows their state.
 */
export function nodeOutlineWidth(
  node: Pick<RenderNode, 'boundary' | 'style' | 'radius' | 'size'>,
  zoom: number
): number {
  const { strokeWidth, haloWidth = 0, minSize } = node.style
  if (haloWidth > 0 || strokeWidth <= 0 || minSize === 0) return strokeWidth
  const { x, y } = nodeExtent(node)
  const size = 2 * Math.min(x, y)
  return size > 0
    ? strokeWidth *
        Math.min(1, (size * nodeZoom(node, zoom)) / FULL_OUTLINE_SIZE)
    : strokeWidth
}

/** How far a drawn node with its outline reaches from its center, in CSS pixels. */
export function nodeScreenReach(node: RenderNode, zoom: number): ScreenPoint {
  const { x, y } = nodeExtent(node)
  const scale = nodeZoom(node, zoom)
  const stroke = (nodeOutlineWidth(node, zoom) * nodeStrokeReach(node)) / 2
  return { x: x * scale + stroke, y: y * scale + stroke }
}

/**
 * Whether both bodies clip an edge at the same points.
 *
 * @hidden
 */
export function sameNodeBody(a: RenderNode, b: RenderNode): boolean {
  if (
    paintedNodeShape(a) !== paintedNodeShape(b) ||
    largestNodeSize(a) !== largestNodeSize(b)
  )
    return false
  const before = nodeExtent(a),
    after = nodeExtent(b)
  return before.x === after.x && before.y === after.y
}

// Canvas cuts off sharper corners, see CanvasRenderingContext2D.miterLimit.
const MITER_LIMIT = 10

/** How far the stroke reaches past the body, as a multiple of half its width. */
export function nodeStrokeReach(node: RenderNode): number {
  if (node.style.shape === 'diamond') return Math.SQRT2
  const outline = outlineOf(paintedNodeShape(node))
  if (!outline) return 1
  const { x: w, y: h } = nodeExtent(node)
  if (w <= 0 || h <= 0) return 1
  let reach = 1
  for (let i = 0; i < outline.length; i += 1) {
    const before = outline[(i || outline.length) - 1]
    const corner = outline[i]
    const after = outline[(i + 1) % outline.length]
    const ax = (before.x - corner.x) * w,
      ay = (before.y - corner.y) * h
    const bx = (after.x - corner.x) * w,
      by = (after.y - corner.y) * h
    const cosine =
      (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))
    const miter = Math.SQRT2 / Math.sqrt(Math.max(1e-9, 1 - cosine))
    if (miter <= MITER_LIMIT) reach = Math.max(reach, miter)
  }
  return reach
}

function cornerRadius(shape: BuiltInNodeShape, w: number, h: number): number {
  return Math.min(w, h) / (shape === 'pill' ? 1 : 4)
}

/** Exact fill containment in coordinates relative to the node center. */
export function nodeContains(node: RenderNode, point: ScreenPoint): boolean {
  const { x: w, y: h } = nodeExtent(node)
  if (w <= 0 || h <= 0) return false
  const shape = paintedNodeShape(node)
  const outline = outlineOf(shape)
  if (outline)
    return outline.every((from, i) => {
      const to = outline[(i + 1) % outline.length]
      return (
        (to.x - from.x) * (point.y / h - from.y) -
          (to.y - from.y) * (point.x / w - from.x) >=
        0
      )
    })
  const x = Math.abs(point.x),
    y = Math.abs(point.y)
  switch (shape) {
    case 'square':
      return x <= w && y <= h
    case 'diamond':
      return x / w + y / h <= 1
    case 'ellipse':
      return Math.hypot(x / w, y / h) <= 1
    case 'pill':
    case 'rounded-rect': {
      const corner = cornerRadius(shape, w, h)
      return (
        x <= w &&
        y <= h &&
        Math.hypot(Math.max(0, x - w + corner), Math.max(0, y - h + corner)) <=
          corner
      )
    }
    default:
      return Math.hypot(x, y) <= w
  }
}

/** Intersect a center ray with the same convex fill geometry used for picking. */
export function nodeBoundary(
  node: RenderNode | undefined,
  center: ScreenPoint,
  toward: ScreenPoint,
  zoom: number
): ScreenPoint {
  if (node === undefined) return center
  const dx = toward.x - center.x,
    dy = toward.y - center.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return center
  const ux = dx / length,
    uy = dy / length
  const distance = boundaryDistance(node, ux, uy)
  return {
    x: center.x + ux * distance * zoom,
    y: center.y + uy * distance * zoom
  }
}

/** From the center to the outline along a unit vector, in graph units. */
export function boundaryDistance(
  node: RenderNode,
  ux: number,
  uy: number
): number {
  const shape = paintedNodeShape(node)
  // By far the most nodes.
  if (
    node.boundary !== 'rectangle' &&
    (shape === undefined || shape === 'circle')
  )
    return Math.max(0, node.radius)
  const extent = nodeExtent(node)
  if (shape === 'square')
    return Math.min(
      ux === 0 ? Infinity : extent.x / Math.abs(ux),
      uy === 0 ? Infinity : extent.y / Math.abs(uy)
    )
  if (shape === 'diamond')
    return extent.x > 0 && extent.y > 0
      ? 1 / (Math.abs(ux) / extent.x + Math.abs(uy) / extent.y)
      : 0
  if (shape === 'ellipse')
    return extent.x > 0 && extent.y > 0
      ? 1 / Math.hypot(ux / extent.x, uy / extent.y)
      : 0
  let low = 0,
    high = Math.hypot(extent.x, extent.y)
  for (let i = 0; i < 40; i += 1) {
    const distance = (low + high) / 2
    if (nodeContains(node, { x: ux * distance, y: uy * distance }))
      low = distance
    else high = distance
  }
  return low
}

export function traceNodeShape(
  context: CanvasRenderingContext2D,
  node: RenderNode,
  center: ScreenPoint,
  zoom: number
): void {
  const extent = nodeExtent(node)
  const w = extent.x * zoom,
    h = extent.y * zoom
  const x = center.x,
    y = center.y
  const shape = paintedNodeShape(node)
  const outline = outlineOf(shape)
  if (outline) {
    outline.forEach((point, i) => {
      if (i === 0) context.moveTo(x + point.x * w, y + point.y * h)
      else context.lineTo(x + point.x * w, y + point.y * h)
    })
    context.closePath()
    return
  }
  switch (shape) {
    case 'square':
      context.moveTo(x - w, y - h)
      context.lineTo(x + w, y - h)
      context.lineTo(x + w, y + h)
      context.lineTo(x - w, y + h)
      context.closePath()
      break
    case 'diamond':
      context.moveTo(x, y - h)
      context.lineTo(x + w, y)
      context.lineTo(x, y + h)
      context.lineTo(x - w, y)
      context.closePath()
      break
    case 'ellipse': {
      // Quadratic pieces stay within 0.02 % of the curve and need no
      // `ellipse`, which the SVG path writer does not have.
      const pieces = 16
      const step = (Math.PI * 2) / pieces
      const bulge = 1 / Math.cos(step / 2)
      context.moveTo(x + w, y)
      for (let i = 1; i <= pieces; i += 1) {
        const middle = (i - 0.5) * step
        context.quadraticCurveTo(
          x + Math.cos(middle) * w * bulge,
          y + Math.sin(middle) * h * bulge,
          x + Math.cos(i * step) * w,
          y + Math.sin(i * step) * h
        )
      }
      context.closePath()
      break
    }
    case 'pill':
    case 'rounded-rect': {
      const corner = cornerRadius(shape, w, h)
      context.moveTo(x - w + corner, y - h)
      context.lineTo(x + w - corner, y - h)
      context.arc(x + w - corner, y - h + corner, corner, -Math.PI / 2, 0)
      context.lineTo(x + w, y + h - corner)
      context.arc(x + w - corner, y + h - corner, corner, 0, Math.PI / 2)
      context.lineTo(x - w + corner, y + h)
      context.arc(x - w + corner, y + h - corner, corner, Math.PI / 2, Math.PI)
      context.lineTo(x - w, y - h + corner)
      context.arc(
        x - w + corner,
        y - h + corner,
        corner,
        Math.PI,
        Math.PI * 1.5
      )
      context.closePath()
      break
    }
    default:
      context.arc(x, y, w, 0, Math.PI * 2)
  }
}
