import type {
  EdgeCrossingDisplay,
  EdgeCrossingPathSink
} from './edge-crossings.js'
import type { EdgeFlowDot, EdgeFlowReport } from './edge-flow.js'
import type { EdgePathGeometry } from './edge-geometry.js'
import type { ScreenPoint } from './viewport.js'

/** Largest distance in pixels between a curve and its straight pieces. */
export const FLATTEN_ERROR = 0.5

export function flattenEdgePath(
  geometry: EdgePathGeometry,
  maximum: number
): { points: ScreenPoint[]; parameters: number[] } | null {
  if (geometry.kind === 'line')
    return { points: [geometry.source, geometry.target], parameters: [0, 1] }
  if (geometry.kind === 'polyline')
    return geometry.points.length - 1 > maximum
      ? null
      : {
          points: [...geometry.points],
          parameters: geometry.points.map(
            (_, index) => index / Math.max(1, geometry.points.length - 1)
          )
        }
  if (geometry.kind === 'quadratic') {
    const stack = [
        {
          a: geometry.source,
          c: geometry.control,
          b: geometry.target,
          ta: 0,
          tb: 1
        }
      ],
      points = [geometry.source],
      parameters = [0]
    while (stack.length) {
      const { a, c, b, ta, tb } = stack.pop()!
      if (![a, c, b].every(finitePoint)) return null
      if (distanceToSegment(c, a, b) <= FLATTEN_ERROR) {
        points.push(b)
        parameters.push(tb)
      } else {
        const ac = middle(a, c),
          cb = middle(c, b),
          center = middle(ac, cb)
        const tm = (ta + tb) / 2
        stack.push(
          { a: center, c: cb, b, ta: tm, tb },
          { a, c: ac, b: center, ta, tb: tm }
        )
      }
      if (points.length + stack.length > maximum + 1) return null
    }
    return { points, parameters }
  }
  if (
    ![geometry.radius, geometry.startAngle, geometry.endAngle].every(
      Number.isFinite
    ) ||
    geometry.radius <= 0 ||
    !finitePoint(geometry.center)
  )
    return null
  const raw = geometry.endAngle - geometry.startAngle
  if (!Number.isFinite(raw)) return null
  let sweep = geometry.counterclockwise
    ? -(((-raw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI))
    : ((raw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  if (Math.abs(raw) >= Math.PI * 2)
    sweep = (geometry.counterclockwise ? -1 : 1) * Math.PI * 2
  const step =
    2 *
    Math.acos(Math.max(-1, Math.min(1, 1 - FLATTEN_ERROR / geometry.radius)))
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / step))
  if (!Number.isFinite(count) || count > maximum) return null
  return {
    parameters: Array.from({ length: count + 1 }, (_, index) => index / count),
    points: Array.from({ length: count + 1 }, (_, index) => ({
      x:
        geometry.center.x +
        Math.cos(geometry.startAngle + (sweep * index) / count) *
          geometry.radius,
      y:
        geometry.center.y +
        Math.sin(geometry.startAngle + (sweep * index) / count) *
          geometry.radius
    }))
  }
}

export function traceEdgeCrossingDisplay(
  sink: EdgeCrossingPathSink,
  display: EdgeCrossingDisplay
): void {
  let started = false
  for (const part of display.parts) {
    if (part.kind === 'bridge') {
      const arc = part.bridge
      sink.arc(
        arc.center.x,
        arc.center.y,
        arc.radius,
        arc.startAngle,
        arc.endAngle
      )
      continue
    }
    for (const point of part.points) {
      if (!started) {
        sink.moveTo(point.x, point.y)
        started = true
      } else sink.lineTo(point.x, point.y)
    }
  }
}

export function isTransparentEdgePaint(value: string): boolean {
  if (value.length > 256) return false
  const paint = value.trim()
  if (
    /^transparent$/i.test(paint) ||
    /^#(?:[\da-f]{3}0|[\da-f]{6}00)$/i.test(paint)
  )
    return true
  const match = /^(?:rgb|rgba|hsl|hsla)\(([^()]*)\)$/i.exec(paint)
  if (!match) return false
  const parts = match[1].includes('/')
    ? match[1].split('/')
    : match[1].split(',')
  if (match[1].includes('/') ? parts.length !== 2 : parts.length !== 4)
    return false
  const alpha = parts[parts.length - 1].trim()
  return /^[+-]?(?:0+(?:\.0*)?|\.0+)%?$/.test(alpha)
}

export function finitePoint(point: ScreenPoint): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) <= 1e9 &&
    Math.abs(point.y) <= 1e9
  )
}

export function middle(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function distanceToSegment(
  point: ScreenPoint,
  a: ScreenPoint,
  b: ScreenPoint
): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    denominator = dx * dx + dy * dy,
    t =
      denominator === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - a.x) * dx + (point.y - a.y) * dy) / denominator
            )
          )
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
}

export function groupEdgeFlowDots(
  report: EdgeFlowReport | null | undefined
): ReadonlyMap<string, readonly EdgeFlowDot[]> {
  const result = new Map<string, EdgeFlowDot[]>()
  for (const dot of report?.dots ?? []) {
    const values = result.get(dot.edgeKey) ?? []
    values.push(dot)
    result.set(dot.edgeKey, values)
  }
  return result
}
