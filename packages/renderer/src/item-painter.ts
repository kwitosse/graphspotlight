import { warnUndrawableColor } from './color-warning.js'
import type { RenderNode, ResolvedEdgeStyle } from './contract.js'
import { strokeDashedEdge } from './dashed-path.js'
import { resolveEdgeDash, type EdgeMarkerGeometry } from './edge-decorations.js'
import { traceEdgePath, type EdgePathGeometry } from './edge-geometry.js'
import { nodeOutlineWidth, nodeZoom, traceNodeShape } from './node-shapes.js'
import type { ScreenPoint } from './viewport.js'

/** Opacity of the glow around active items, relative to the item. */
export const HALO_OPACITY = 0.24

/**
 * Paints built-in nodes and edges inside one saved Canvas state and sets only
 * the properties that change. Saving and restoring around every item costs more
 * than drawing it once a graph has thousands of them.
 */
export class CanvasItemPainter {
  private isOpen = false
  private alpha: number | undefined
  private fill: string | undefined
  private stroke: string | undefined
  private width: number | undefined
  private roundCaps = false
  private defaultFill: CanvasRenderingContext2D['fillStyle'] = ''
  private defaultStroke: CanvasRenderingContext2D['strokeStyle'] = ''
  private transform: { scale: number; x: number; y: number } | null = null
  private readonly waiting: EdgeMarkerGeometry[] = []
  private waitingScale = 1

  constructor(private readonly context: CanvasRenderingContext2D) {}

  /** Items with a drawing of their own need no saved state in between. */
  private open(): void {
    if (this.isOpen) return
    this.isOpen = true
    this.context.save()
    this.defaultFill = this.context.fillStyle
    this.defaultStroke = this.context.strokeStyle
    this.forget()
  }

  end(): void {
    if (!this.isOpen) return
    this.flushMarkers()
    this.isOpen = false
    this.transform = null
    this.context.restore()
  }

  /** Move later edges by a camera change, or stop doing so with null. */
  move(transform: { scale: number; x: number; y: number } | null): void {
    if (transform === this.transform) return
    this.flushMarkers()
    if (this.transform !== null) this.end()
    if (transform === null) return
    this.open()
    this.transform = transform
    this.context.transform(
      transform.scale,
      0,
      0,
      transform.scale,
      transform.x,
      transform.y
    )
  }

  /** Run a callback that expects the state from outside. */
  isolated(paint: (context: CanvasRenderingContext2D) => void): void {
    this.end()
    paint(this.context)
  }

  /**
   * `strokeWidth` and marker sizes are CSS pixels. Pass the scale of an active
   * `move` so they keep that size. With `groupMarkers`, markers of successive
   * edges with one color and opacity are painted after their lines. Layers of
   * one color blend the same in any order, and Canvas batches equal shapes.
   */
  edge(
    style: ResolvedEdgeStyle,
    strokeWidth: number,
    geometry: EdgePathGeometry,
    markers: readonly EdgeMarkerGeometry[],
    scale = 1,
    stroke = style.stroke,
    groupMarkers = false
  ): void {
    if (strokeWidth <= 0 && markers.length === 0) return
    this.open()
    const { context } = this
    if (
      this.waiting.length > 0 &&
      (this.stroke !== stroke || this.alpha !== Math.min(1, style.opacity))
    )
      this.flushMarkers()
    this.setAlpha(style.opacity)
    if (!this.roundCaps) {
      context.lineCap = 'round'
      this.roundCaps = true
    }
    if (strokeWidth > 0) {
      this.setStroke(stroke)
      if (style.haloWidth! > 0) {
        this.setAlpha(style.opacity * HALO_OPACITY)
        this.setWidth((strokeWidth + 2 * style.haloWidth!) / scale)
        context.beginPath()
        traceEdgePath(context, geometry)
        context.stroke()
        this.setAlpha(style.opacity)
      }
      this.setWidth(strokeWidth / scale)
      if (style.strokeDash !== undefined) {
        // The offset has no effect on the solid strokes that follow.
        const { dash, offset } = resolveEdgeDash(style)
        context.setLineDash(dash.map((length) => length / scale))
        strokeDashedEdge(context, geometry, offset / scale)
        context.setLineDash([])
      } else {
        context.beginPath()
        traceEdgePath(context, geometry)
        context.stroke()
      }
    }
    if (markers.length === 0) return
    if (groupMarkers) {
      // The next edge compares its color with this one.
      this.setStroke(stroke)
      this.waitingScale = scale
      for (const marker of markers) this.waiting.push(marker)
    } else this.paintMarkers(markers, stroke, scale)
  }

  private flushMarkers(): void {
    if (this.waiting.length === 0) return
    this.paintMarkers(this.waiting, this.stroke!, this.waitingScale)
    this.waiting.length = 0
  }

  private paintMarkers(
    markers: readonly EdgeMarkerGeometry[],
    color: string,
    scale: number
  ): void {
    this.setFill(color)
    for (const marker of markers) {
      if (marker.kind === 'segment') {
        this.setStroke(color)
        this.width = undefined
      }
      drawEdgeMarker(this.context, marker, scale)
    }
  }

  node(
    node: RenderNode,
    center: ScreenPoint,
    zoom: number,
    paint?: Readonly<{ fill?: string; stroke?: string }>
  ): void {
    this.open()
    const { context } = this
    const { style } = node
    const strokeWidth = nodeOutlineWidth(node, zoom)
    context.beginPath()
    traceNodeShape(context, node, center, nodeZoom(node, zoom))
    if (style.haloWidth! > 0) {
      this.setAlpha(style.opacity * HALO_OPACITY)
      this.setStroke(paint?.stroke ?? style.stroke)
      this.setWidth(Math.max(0, strokeWidth) + 2 * style.haloWidth!)
      // Sharp corners would send the glow far past the node.
      context.lineJoin = 'round'
      context.stroke()
      context.lineJoin = 'miter'
    }
    this.setAlpha(style.opacity)
    this.setFill(paint?.fill ?? style.fill)
    context.fill()
    if (strokeWidth > 0) {
      this.setStroke(paint?.stroke ?? style.stroke)
      this.setWidth(strokeWidth)
      context.stroke()
    }
  }

  private forget(): void {
    this.alpha = this.fill = this.stroke = this.width = undefined
    this.roundCaps = false
    this.transform = null
  }

  private setAlpha(value: number): void {
    // Canvas ignores an alpha above one and would keep the previous item's.
    const alpha = Math.min(1, value)
    if (this.alpha !== alpha) this.context.globalAlpha = this.alpha = alpha
  }

  // Canvas also ignores a color it cannot parse. Assigning the default first
  // keeps such an item from taking the color of the one before it.
  private setFill(value: string): void {
    if (this.fill === value) return
    warnUndrawableColor(value)
    this.context.fillStyle = this.defaultFill
    this.context.fillStyle = this.fill = value
  }

  private setStroke(value: string): void {
    if (this.stroke === value) return
    warnUndrawableColor(value)
    this.context.strokeStyle = this.defaultStroke
    this.context.strokeStyle = this.stroke = value
  }

  private setWidth(value: number): void {
    if (this.width !== value) this.context.lineWidth = this.width = value
  }
}

export function drawEdgeMarker(
  context: CanvasRenderingContext2D,
  marker: EdgeMarkerGeometry,
  scale = 1
): void {
  // Markers keep their CSS-pixel size, so only their tip moves with the scale.
  const { tip } = marker
  const x = (point: ScreenPoint) => tip.x + (point.x - tip.x) / scale
  const y = (point: ScreenPoint) => tip.y + (point.y - tip.y) / scale
  context.beginPath()
  if (marker.kind === 'circle')
    context.arc(
      x(marker.center),
      y(marker.center),
      marker.radius / scale,
      0,
      Math.PI * 2
    )
  else if (marker.kind === 'segment') {
    context.lineWidth = marker.strokeWidth / scale
    context.moveTo(x(marker.source), y(marker.source))
    context.lineTo(x(marker.target), y(marker.target))
    context.stroke()
    return
  } else {
    context.moveTo(x(marker.points[0]), y(marker.points[0]))
    for (let index = 1; index < marker.points.length; index++)
      context.lineTo(x(marker.points[index]), y(marker.points[index]))
    context.closePath()
  }
  context.fill()
}
