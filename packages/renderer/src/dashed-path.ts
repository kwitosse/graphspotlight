import { traceEdgePath, type EdgePathGeometry } from './edge-geometry.js'
import type { ScreenPoint } from './viewport.js'

/** Shorter lines have few dashes, so the browser can draw all of them. */
const LONG = 2000

interface VisiblePart {
  readonly points: ScreenPoint[]
  /** Length of the line before this part. */
  readonly start: number
}

/**
 * Strokes an edge with the dashes that `setLineDash` has set. A browser makes
 * every dash of a line, also those far outside the canvas. Of a long line, this
 * draws only what is in view, with each dash where it would be anyway.
 */
export function strokeDashedEdge(
  context: CanvasRenderingContext2D,
  geometry: EdgePathGeometry,
  offset: number
): void {
  const parts = visibleParts(context, geometry)
  if (parts === null) {
    context.lineDashOffset = offset
    context.beginPath()
    traceEdgePath(context, geometry)
    context.stroke()
    return
  }
  for (const { points, start } of parts) {
    context.lineDashOffset = offset + start
    context.beginPath()
    for (const [index, { x, y }] of points.entries())
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    context.stroke()
  }
}

/** Null when the whole line should be drawn. */
function visibleParts(
  context: CanvasRenderingContext2D,
  geometry: EdgePathGeometry
): readonly VisiblePart[] | null {
  if (geometry.kind !== 'line' && geometry.kind !== 'polyline') return null
  const points =
    geometry.kind === 'line'
      ? [geometry.source, geometry.target]
      : geometry.points
  let length = 0
  for (let at = 1; at < points.length; at++)
    length += distance(points[at - 1]!, points[at]!)
  // The writer for moving pictures has no canvas, and shows more than the page.
  if (!(length > LONG) || !context.canvas || !context.getTransform) return null
  const { a, b, c, d, e, f } = context.getTransform()
  if (b !== 0 || c !== 0 || !(a > 0) || !(d > 0)) return null
  const room = 2 * context.lineWidth + 1,
    left = -e / a - room,
    top = -f / d - room,
    right = (context.canvas.width - e) / a + room,
    bottom = (context.canvas.height - f) / d + room
  const parts: VisiblePart[] = []
  let current: VisiblePart | null = null,
    before = 0
  for (let at = 1; at < points.length; at++) {
    const from = points[at - 1]!,
      to = points[at]!,
      size = distance(from, to)
    let first = 0,
      last = 1
    for (const [place, step, low, high] of [
      [from.x, to.x - from.x, left, right],
      [from.y, to.y - from.y, top, bottom]
    ] as const)
      if (step === 0) {
        if (place < low || place > high) last = -1
      } else {
        const one = (low - place) / step,
          other = (high - place) / step
        first = Math.max(first, Math.min(one, other))
        last = Math.min(last, Math.max(one, other))
      }
    if (first < last) {
      const point = (share: number) =>
        share === 0
          ? from
          : share === 1
            ? to
            : {
                x: from.x + (to.x - from.x) * share,
                y: from.y + (to.y - from.y) * share
              }
      if (!current || first > 0)
        parts.push(
          (current = { points: [point(first)], start: before + first * size })
        )
      current.points.push(point(last))
      if (last < 1) current = null
    } else current = null
    before += size
  }
  return parts
}

const distance = (from: ScreenPoint, to: ScreenPoint) =>
  Math.hypot(to.x - from.x, to.y - from.y)
