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
  traceEdgePath
} from './edge-geometry.js'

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
    override
  } = options
  const world = widthUnit === 'world'
  function makeVisual(maxWidth: number): CanvasEdgeVisual<NodeData, EdgeData> {
    const pixels = (visual: CanvasEdgeVisualContext<NodeData, EdgeData>) => {
      const width = world ? maxWidth * visual.snapshot.viewport.zoom : maxWidth
      if (!Number.isFinite(width) || width <= 0)
        throw new RangeError(
          'Waterpipe width must resolve to a positive finite value.'
        )
      return width
    }
    const stroke = createCanvasEdgeStrokeVisual<NodeData, EdgeData>(
      maxWidth,
      (context, visual) => {
        const { geometry, edge } = visual
        const outer = pixels(visual)
        const value =
          typeof utilization === 'function'
            ? utilization(edge)
            : edge.data?.[utilization]
        const fraction =
          typeof value === 'number' && Number.isFinite(value)
            ? Math.min(100, Math.max(0, value)) / 100
            : 0
        const inside = outer * 0.76
        context.lineWidth = outer
        context.lineCap = 'round'
        context.lineJoin = 'round'
        context.beginPath()
        traceEdgePath(context, geometry)
        context.stroke()
        context.strokeStyle = '#0d2638'
        context.lineWidth = inside
        context.stroke()
        if (fraction === 0) return
        context.strokeStyle = '#22d3ee'
        context.lineWidth = inside * fraction
        context.stroke()
      }
    )
    const visual: CanvasEdgeVisual<NodeData, EdgeData> = world
      ? {
          draw: stroke.draw,
          bounds: (entry) =>
            edgePathBounds(entry.geometry, pixels(entry) / 2 + 1),
          hitTest: (point, entry) =>
            distanceToEdgePath(point, entry.geometry) <= pixels(entry) / 2
        }
      : stroke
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
