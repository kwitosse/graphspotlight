import { demoPaint } from '../../../shared/demo-shell.js'
import {
  createCanvasEdgeStrokeVisual,
  resolveEdgeMarkerGeometries,
  traceEdgePath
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

const pipeWidth = 14
const channelWidth = 10
const selectedWidth = pipeWidth + 5

export const waterpipe = createCanvasEdgeStrokeVisual<unknown, LinkData>(
  selectedWidth,
  (context, { edge, geometry, snapshot }) => {
    const { light, dark } = pipePalette
    context.lineJoin = 'round'
    context.lineCap = 'round'
    context.beginPath()
    traceEdgePath(context, geometry)

    if (snapshot.interaction.selectedEdgeIds.includes(edge.id)) {
      // A broken outer contour distinguishes selection even in monochrome.
      context.lineWidth = selectedWidth
      context.lineCap = 'butt'
      context.setLineDash([4, 5])
      context.stroke()
      context.setLineDash([])
      context.lineCap = 'round'
    }
    context.lineWidth = pipeWidth
    context.stroke()
    context.strokeStyle = demoPaint(light.available, dark.available)
    context.lineWidth = channelWidth
    context.stroke()

    const fraction = utilizationFraction(edge.data)
    if (fraction > 0) {
      context.strokeStyle = demoPaint(light.used, dark.used)
      context.lineWidth = channelWidth * fraction
      context.stroke()
    }

    // Direction uses the clipped path tangent, independent of utilization.
    for (const marker of resolveEdgeMarkerGeometries(edge, geometry)) {
      if (marker.kind !== 'polygon') continue
      const [tip, left, right] = marker.points
      context.beginPath()
      context.moveTo(tip.x, tip.y)
      context.lineTo(left.x, left.y)
      context.lineTo(right.x, right.y)
      context.closePath()
      context.fillStyle = demoPaint('#142c38', '#e2f4fa')
      context.strokeStyle = demoPaint('#f8fafc', '#111b28')
      context.lineWidth = 1.5
      context.stroke()
      context.fill()
    }
  }
)
