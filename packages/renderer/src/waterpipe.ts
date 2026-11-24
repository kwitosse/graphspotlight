import type { RenderEdge } from './contract.js'
import {
  createCanvasEdgeStrokeVisual,
  type CanvasEdgeVisual,
  type CanvasVisualsOptions
} from './custom-visuals.js'
import { traceEdgePath } from './edge-geometry.js'

/** Configuration for a graph-wide Waterpipe edge visual. */
export interface WaterpipeEdgeOptions<NodeData = unknown, EdgeData = unknown> {
  /** Edge-data property or accessor returning utilization as a percentage (0–100). */
  readonly utilization:
    keyof EdgeData | ((edge: RenderEdge<EdgeData>) => number | undefined)
  /** Outer width in CSS pixels, independent of zoom. Defaults to 18. */
  readonly width?: number
  /** Supply a maximum width for an individual edge. */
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
  const { utilization, width = 18, getWidth, override } = options
  function makeVisual(maxWidth: number): CanvasEdgeVisual<NodeData, EdgeData> {
    const visual = createCanvasEdgeStrokeVisual<NodeData, EdgeData>(
      maxWidth,
      (context, { geometry, edge }) => {
        const value =
          typeof utilization === 'function'
            ? utilization(edge)
            : edge.data?.[utilization]
        const fraction =
          typeof value === 'number' && Number.isFinite(value)
            ? Math.min(100, Math.max(0, value)) / 100
            : 0
        const inside = maxWidth * 0.76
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
        context.strokeStyle = '#a5f3fc'
        context.lineWidth = inside * fraction * 0.45
        context.stroke()
      }
    )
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
