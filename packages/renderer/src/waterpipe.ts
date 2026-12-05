import type { RenderEdge } from './contract.js'
import {
  createCanvasEdgeStrokeVisual,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasVisualsOptions
} from './custom-visuals.js'
import {
  distanceToEdgePath,
  edgePathBounds,
  traceEdgePath,
  type EdgePathGeometry
} from './edge-geometry.js'
import { flattenEdgePath } from './edge-crossings.js'
import { samplePath } from './label-placement.js'
import { SvgPathBuilder } from './svg-export.js'
import { svgPaint } from './svg-primitives.js'

const TRACK_COLOR = '#0d2638'
const FILL_COLOR = '#22d3ee'

/** Configuration for a graph-wide Waterpipe edge visual. */
export interface WaterpipeEdgeOptions<NodeData = unknown, EdgeData = unknown> {
  /** Edge-data property or accessor returning utilization as a percentage (0–100). */
  readonly utilization:
    keyof EdgeData | ((edge: RenderEdge<EdgeData>) => number | undefined)
  /** Outer width in the specified unit. Defaults to 18. */
  readonly width?: number
  /** CSS pixels stay fixed across zoom. World widths scale with the graph. */
  readonly widthUnit?: 'css-pixel' | 'world'
  /** Supply a maximum width for an individual edge, in the same unit. */
  readonly getWidth?: (edge: RenderEdge<EdgeData>) => number | undefined
  /** Track paint or accessor receiving the clamped percentage, or null for missing data. */
  readonly trackColor?:
    | string
    | ((edge: RenderEdge<EdgeData>, utilization: number | null) => string)
  /** Fill paint or accessor receiving a positive clamped percentage. */
  readonly fillColor?:
    string | ((edge: RenderEdge<EdgeData>, utilization: number) => string)
  /** Fill across the channel from its center or along the edge from either endpoint. */
  readonly fillDirection?: 'center' | 'source-to-target' | 'target-to-source'
  /** Return undefined for Waterpipe, null for a built-in edge, or a replacement. */
  readonly override?: (
    ...args: Parameters<
      NonNullable<CanvasVisualsOptions<NodeData, EdgeData>['edge']>
    >
  ) => CanvasEdgeVisual<NodeData, EdgeData> | null | undefined
}

/** Use the returned resolver as `visuals.edge` on the Canvas renderer. */
export function createWaterpipeEdgeVisual<
  NodeData = unknown,
  EdgeData = unknown
>(
  options: WaterpipeEdgeOptions<NodeData, EdgeData>
): NonNullable<CanvasVisualsOptions<NodeData, EdgeData>['edge']> {
  const {
    utilization,
    width = 18,
    widthUnit = 'css-pixel',
    getWidth,
    override,
    trackColor = TRACK_COLOR,
    fillColor = FILL_COLOR,
    fillDirection = 'center'
  } = options
  if (
    !['center', 'source-to-target', 'target-to-source'].includes(fillDirection)
  )
    throw new TypeError('Invalid Waterpipe fill direction.')
  const world = widthUnit === 'world'
  const centered = fillDirection === 'center'
  const trackPaint =
    typeof trackColor === 'function' ? trackColor : svgPaint(trackColor)
  const fillPaint =
    typeof fillColor === 'function' ? fillColor : svgPaint(fillColor)
  function makeVisual(maxWidth: number): CanvasEdgeVisual<NodeData, EdgeData> {
    const pixels = (visual: CanvasEdgeVisualContext<NodeData, EdgeData>) => {
      const width = world ? maxWidth * visual.snapshot.viewport.zoom : maxWidth
      if (!Number.isFinite(width) || width <= 0)
        throw new RangeError(
          'Waterpipe width must resolve to a positive finite value.'
        )
      return width
    }
    const appearance = (
      visual: CanvasEdgeVisualContext<NodeData, EdgeData>
    ) => {
      const outer = pixels(visual)
      const value =
        typeof utilization === 'function'
          ? utilization(visual.edge)
          : visual.edge.data?.[utilization]
      const percent =
        typeof value === 'number' && Number.isFinite(value)
          ? Math.min(100, Math.max(0, value))
          : null
      const track = outer * 0.76
      const fraction = (percent ?? 0) / 100
      const fill = centered ? track * fraction : track
      return {
        outer,
        track,
        trackPaint:
          typeof trackPaint === 'function'
            ? svgPaint(trackPaint(visual.edge, percent))
            : trackPaint,
        fillPaint:
          percent !== null && fraction > 0 && Number.isFinite(fill) && fill > 0
            ? typeof fillPaint === 'function'
              ? svgPaint(fillPaint(visual.edge, percent))
              : fillPaint
            : undefined,
        fill,
        fraction
      }
    }
    const stroke = createCanvasEdgeStrokeVisual<NodeData, EdgeData>(
      maxWidth,
      (context, visual) => {
        const { outer, track, trackPaint, fillPaint, fill, fraction } =
          appearance(visual)
        context.lineWidth = outer
        context.lineCap = 'round'
        context.lineJoin = 'round'
        context.beginPath()
        traceEdgePath(context, visual.geometry)
        context.stroke()
        context.strokeStyle = trackPaint
        context.lineWidth = track
        context.stroke()
        if (fillPaint === undefined) return
        context.strokeStyle = fillPaint
        context.lineWidth = fill
        if (!centered && fraction < 1) {
          context.beginPath()
          tracePartialPipe(
            context,
            visual.geometry,
            fraction,
            fillDirection === 'target-to-source'
          )
        }
        context.stroke()
      }
    )
    const svg: NonNullable<CanvasEdgeVisual<NodeData, EdgeData>['svg']> = (
      visual
    ) => {
      const { outer, track, trackPaint, fillPaint, fill, fraction } =
        appearance(visual)
      const path = new SvgPathBuilder()
      traceEdgePath(path, visual.geometry)
      const primitive = {
        type: 'path',
        commands: path.commands,
        fill: 'none',
        strokeLineCap: 'round',
        strokeLineJoin: 'round'
      } as const
      const strokes = [
        { ...primitive, stroke: visual.edge.style.stroke, strokeWidth: outer },
        { ...primitive, stroke: trackPaint, strokeWidth: track }
      ]
      if (fillPaint !== undefined) {
        const filled = { ...primitive, stroke: fillPaint, strokeWidth: fill }
        if (centered || fraction === 1) strokes.push(filled)
        else {
          const partial = new SvgPathBuilder()
          tracePartialPipe(
            partial,
            visual.geometry,
            fraction,
            fillDirection === 'target-to-source'
          )
          strokes.push({ ...filled, commands: partial.commands })
        }
      }
      return strokes
    }
    const visual: CanvasEdgeVisual<NodeData, EdgeData> = world
      ? {
          draw: stroke.draw,
          svg,
          bounds: (entry) =>
            edgePathBounds(entry.geometry, pixels(entry) / 2 + 1),
          hitTest: (point, entry) =>
            distanceToEdgePath(point, entry.geometry) <= pixels(entry) / 2
        }
      : { ...stroke, svg }
    return { ...visual, simplified: visual }
  }

  const standard = makeVisual(width)
  return (edge, snapshot) => {
    const replacement = override?.(edge, snapshot)
    if (replacement !== undefined) return replacement
    const edgeWidth = getWidth?.(edge)
    return edgeWidth === undefined || edgeWidth === width
      ? standard
      : makeVisual(edgeWidth)
  }
}

function tracePartialPipe(
  path: Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo'>,
  geometry: EdgePathGeometry,
  fraction: number,
  reverse: boolean
): void {
  const forward =
    geometry.kind === 'polyline'
      ? geometry.points
      : (flattenEdgePath(geometry, 4096)?.points ?? samplePath(geometry))
  const points = reverse ? [...forward].reverse() : forward
  if (points.length < 2) return
  const lengths = points
    .slice(1)
    .map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y))
  let remaining =
    lengths.reduce((total, length) => total + length, 0) * fraction
  path.moveTo(points[0].x, points[0].y)
  for (const [i, length] of lengths.entries()) {
    if (length === 0) continue
    const start = points[i]
    const end = points[i + 1]
    if (remaining <= length) {
      const ratio = remaining / length
      path.lineTo(
        start.x + (end.x - start.x) * ratio,
        start.y + (end.y - start.y) * ratio
      )
      return
    }
    path.lineTo(end.x, end.y)
    remaining -= length
  }
}
