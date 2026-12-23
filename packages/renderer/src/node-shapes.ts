import type {
  BuiltInNodeShape,
  BuiltInEdgeShape,
  RenderNode
} from './contract.js'
import type { ScreenPoint } from './viewport.js'

export const BUILT_IN_NODE_SHAPES: readonly BuiltInNodeShape[] = Object.freeze([
  'circle',
  'square',
  'diamond',
  'rounded-rect'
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

export function nodeExtent(node: RenderNode): { x: number; y: number } {
  const radius = Math.max(0, node.radius)
  return node.boundary === 'rectangle' || node.style.shape === 'rounded-rect'
    ? {
        x: Math.max(0, node.size.width / 2),
        y: Math.max(0, node.size.height / 2)
      }
    : { x: radius, y: radius }
}

/** Exact fill containment in coordinates relative to the node center. */
export function nodeContains(node: RenderNode, point: ScreenPoint): boolean {
  const { x: w, y: h } = nodeExtent(node)
  if (w <= 0 || h <= 0) return false
  const x = Math.abs(point.x),
    y = Math.abs(point.y)
  if (node.boundary === 'rectangle') return x <= w && y <= h
  switch (node.style.shape) {
    case 'square':
      return x <= w && y <= h
    case 'diamond':
      return x / w + y / h <= 1
    case 'rounded-rect': {
      const corner = Math.min(w, h) / 4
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
  const extent = nodeExtent(node)
  let distance: number
  const ux = dx / length,
    uy = dy / length
  if (node.boundary === 'rectangle' || node.style.shape === 'square')
    distance = Math.min(
      ux === 0 ? Infinity : extent.x / Math.abs(ux),
      uy === 0 ? Infinity : extent.y / Math.abs(uy)
    )
  else if (node.style.shape === 'diamond')
    distance =
      extent.x > 0 && extent.y > 0
        ? 1 / (Math.abs(ux) / extent.x + Math.abs(uy) / extent.y)
        : 0
  else if (node.style.shape !== 'rounded-rect') distance = extent.x
  else {
    let low = 0,
      high = Math.hypot(extent.x, extent.y)
    for (let i = 0; i < 40; i += 1) {
      const distance = (low + high) / 2
      if (
        nodeContains(node, {
          x: (dx / length) * distance,
          y: (dy / length) * distance
        })
      )
        low = distance
      else high = distance
    }
    distance = low
  }
  return {
    x: center.x + ux * distance * zoom,
    y: center.y + uy * distance * zoom
  }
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
  if (node.boundary === 'rectangle') {
    context.moveTo(x - w, y - h)
    context.lineTo(x + w, y - h)
    context.lineTo(x + w, y + h)
    context.lineTo(x - w, y + h)
    context.closePath()
    return
  }
  switch (node.style.shape) {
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
    case 'rounded-rect': {
      const corner = Math.min(w, h) / 4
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
