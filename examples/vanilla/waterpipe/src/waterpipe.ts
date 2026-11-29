import { demoPaint } from '../../../shared/demo-shell.js'
import {
  createCanvasEdgeStrokeVisual,
  traceEdgePath,
  type EdgePathGeometry,
  type ScreenPoint
} from '@graphspotlight/renderer'

export interface LinkData {
  readonly utilization: number
}

export function utilizationFraction(data?: LinkData): number {
  const percent = data?.utilization ?? 0
  return Number.isFinite(percent)
    ? Math.max(0, Math.min(100, percent)) / 100
    : 0
}

export const pipePalette = {
  light: {
    background: '#f8fafc',
    device: '#0f4661',
    deviceOutline: '#0b3046',
    text: '#0f172a',
    pipe: '#475569',
    hover: '#0e7490',
    selected: '#0b2942',
    available: '#e2e8f0',
    used: '#087592'
  },
  dark: {
    background: '#111b28',
    device: '#174c64',
    deviceOutline: '#8cbece',
    text: '#e8f3fa',
    pipe: '#8599ac',
    hover: '#77d9e8',
    selected: '#d4f5fa',
    available: '#283d52',
    used: '#5ad5eb'
  }
} as const

export const waterpipe = createCanvasEdgeStrokeVisual<unknown, LinkData>(
  16,
  (context, { edge, geometry }) => {
    context.lineJoin = 'round'
    context.lineCap = 'round'
    context.beginPath()
    traceEdgePath(context, geometry)
    context.stroke()
    context.strokeStyle = demoPaint(
      pipePalette.light.available,
      pipePalette.dark.available
    )
    context.lineWidth = 12
    context.stroke()

    const fraction = utilizationFraction(edge.data)
    if (fraction === 0) return
    context.beginPath()
    traceFilledPath(context, geometry, fraction)
    context.strokeStyle = demoPaint(
      pipePalette.light.used,
      pipePalette.dark.used
    )
    context.lineWidth = 12
    // A flat cap puts the liquid boundary at the measured distance.
    context.lineCap = fraction === 1 ? 'round' : 'butt'
    context.stroke()
  }
)

export function traceFilledPath(
  context: Pick<
    CanvasRenderingContext2D,
    'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'arc'
  >,
  geometry: EdgePathGeometry,
  fraction: number
): void {
  if (fraction <= 0) return
  if (fraction >= 1) {
    traceEdgePath(context, geometry)
    return
  }
  if (geometry.kind === 'loop') {
    const turn = Math.PI * 2
    const sweep = geometry.counterclockwise
      ? -((geometry.startAngle - geometry.endAngle + turn) % turn || turn)
      : (geometry.endAngle - geometry.startAngle + turn) % turn || turn
    context.arc(
      geometry.center.x,
      geometry.center.y,
      geometry.radius,
      geometry.startAngle,
      geometry.startAngle + sweep * fraction,
      geometry.counterclockwise
    )
    return
  }

  const { source, target } = geometry
  context.moveTo(source.x, source.y)
  if (geometry.kind === 'line') {
    const end = interpolate(source, target, fraction)
    context.lineTo(end.x, end.y)
  } else if (geometry.kind === 'polyline') {
    const lengths = distances(geometry.points)
    const { index, ratio } = locateDistance(lengths, fraction)
    for (const point of geometry.points.slice(1, index)) {
      context.lineTo(point.x, point.y)
    }
    const end = interpolate(
      geometry.points[index - 1],
      geometry.points[index],
      ratio
    )
    context.lineTo(end.x, end.y)
  } else {
    // Sample the cumulative length to invert distance to a Bézier parameter.
    // Draw the resulting subcurve with the original Canvas primitive.
    const steps = 256
    const points = Array.from({ length: steps + 1 }, (_, step) => {
      const t = step / steps
      return interpolate(
        interpolate(source, geometry.control, t),
        interpolate(geometry.control, target, t),
        t
      )
    })
    const { index, ratio } = locateDistance(distances(points), fraction)
    const t = (index - 1 + ratio) / steps
    const control = interpolate(source, geometry.control, t)
    const end = interpolate(
      control,
      interpolate(geometry.control, target, t),
      t
    )
    context.quadraticCurveTo(control.x, control.y, end.x, end.y)
  }
}

function interpolate(a: ScreenPoint, b: ScreenPoint, t: number): ScreenPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

function distances(points: readonly ScreenPoint[]): number[] {
  return points
    .slice(1)
    .map((point, index) =>
      Math.hypot(point.x - points[index].x, point.y - points[index].y)
    )
}

function locateDistance(lengths: readonly number[], fraction: number) {
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * fraction
  for (const [index, length] of lengths.entries()) {
    if (length > 0 && remaining <= length) {
      return { index: index + 1, ratio: remaining / length }
    }
    remaining -= length
  }
  return { index: lengths.length, ratio: 1 }
}
