import { warnUndrawableColor } from './color-warning.js'
import type { RenderNode, ResolvedEdgeStyle } from './contract.js'
import { strokeDashedEdge } from './dashed-path.js'
import { resolveEdgeDash, type EdgeMarkerGeometry } from './edge-decorations.js'
import { traceEdgePath, type EdgePathGeometry } from './edge-geometry.js'
import { nodeOutlineWidth, nodeZoom, traceNodeShape } from './node-shapes.js'
import { parseOpaqueColor } from './opaque-color.js'
import type { RepaintArea } from './repaint-area.js'
import type { ScreenPoint } from './viewport.js'

/** Longer paths gain nothing more, and are hard work for some graphics cards. */
const MAX_LINES = 100

const UNMOVED = { scale: 1, x: 0, y: 0 }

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
  /** Six numbers for each arrowhead that waits. */
  private readonly heads: number[] = []
  /** Lines in the path that is not stroked yet. */
  private lines = 0
  /** The last color whose opacity was looked up. */
  private checked = ''
  private checkedIsOpaque = false

  constructor(
    private readonly context: CanvasRenderingContext2D,
    /** Of lines, only the parts that show here are painted. */
    private readonly area: RepaintArea | null = null
  ) {}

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
    this.flush()
    this.isOpen = false
    this.transform = null
    this.context.restore()
  }

  /** Move later edges by a camera change, or stop doing so with null. */
  move(transform: { scale: number; x: number; y: number } | null): void {
    if (transform === this.transform) return
    this.flush()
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
    if (
      geometry.kind === 'line' &&
      this.line(
        style,
        strokeWidth,
        geometry.source.x,
        geometry.source.y,
        geometry.target.x,
        geometry.target.y,
        scale,
        stroke
      )
    ) {
      this.waitingScale = scale
      for (const marker of markers) this.waiting.push(marker)
      return
    }
    this.flushLines()
    this.open()
    const { context } = this
    if (
      (this.waiting.length > 0 || this.heads.length > 0) &&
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
        if (geometry.kind !== 'line') {
          traceEdgePath(context, geometry)
          context.stroke()
        } else if (
          this.traceLine(
            geometry.source.x,
            geometry.source.y,
            geometry.target.x,
            geometry.target.y,
            strokeWidth
          )
        )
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

  /**
   * Adds a straight edge to the path of the ones before and returns true. One
   * path for many lines takes much less work than one each. Only solid lines in
   * one opaque color look the same either way.
   */
  line(
    style: ResolvedEdgeStyle,
    strokeWidth: number,
    x: number,
    y: number,
    toX: number,
    toY: number,
    scale = 1,
    stroke = style.stroke
  ): boolean {
    if (
      !(strokeWidth > 0) ||
      style.opacity < 1 ||
      style.strokeDash !== undefined ||
      style.haloWidth! > 0 ||
      !this.isOpaque(stroke)
    )
      return false
    const { context } = this
    const width = strokeWidth / scale
    if (this.stroke !== stroke || this.alpha !== 1) this.flush()
    else if (this.width !== width || this.lines === MAX_LINES) this.flushLines()
    if (this.lines === 0) {
      this.open()
      this.setAlpha(1)
      if (!this.roundCaps) {
        context.lineCap = 'round'
        this.roundCaps = true
      }
      this.setStroke(stroke)
      this.setWidth(width)
      context.beginPath()
    }
    this.traceLine(x, y, toX, toY, strokeWidth)
    this.lines++
    return true
  }

  /** Adds the parts of a line that show to the path, or returns false. */
  private traceLine(
    x: number,
    y: number,
    toX: number,
    toY: number,
    strokeWidth: number
  ): boolean {
    const { area, context } = this
    if (!area) {
      context.moveTo(x, y)
      context.lineTo(toX, toY)
      return true
    }
    const { scale: zoom, x: left, y: top } = this.transform ?? UNMOVED
    const parts = area.partsOf(
      x * zoom + left,
      y * zoom + top,
      toX * zoom + left,
      toY * zoom + top,
      // Round ends of a part reach past it.
      strokeWidth + 2
    )
    for (let i = 0; i < parts.length; i += 2) {
      const from = parts[i],
        to = parts[i + 1]
      context.moveTo(x + (toX - x) * from, y + (toY - y) * from)
      if (to === 1) context.lineTo(toX, toY)
      else context.lineTo(x + (toX - x) * to, y + (toY - y) * to)
    }
    return parts.length > 0
  }

  /** An arrowhead of the line that was added last, in the same color. */
  head(corners: Float64Array, at: number): void {
    for (let index = at; index < at + 6; index++)
      this.heads.push(corners[index])
  }

  private isOpaque(color: string): boolean {
    if (color !== this.checked) {
      this.checked = color
      this.checkedIsOpaque = parseOpaqueColor(color) !== null
    }
    return this.checkedIsOpaque
  }

  private flushLines(): void {
    if (this.lines === 0) return
    this.lines = 0
    this.context.stroke()
  }

  private flush(): void {
    this.flushLines()
    this.flushMarkers()
  }

  private flushMarkers(): void {
    this.flushLines()
    const { context, heads } = this
    if (heads.length > 0) {
      this.setFill(this.stroke!)
      for (let at = 0; at < heads.length; at += 6) {
        context.beginPath()
        context.moveTo(heads[at], heads[at + 1])
        context.lineTo(heads[at + 2], heads[at + 3])
        context.lineTo(heads[at + 4], heads[at + 5])
        context.closePath()
        context.fill()
      }
      heads.length = 0
    }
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
      if ('strokeWidth' in marker) {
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
    this.flush()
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
  if (marker.kind === 'path') {
    for (const { points, closed } of marker.lines) {
      points.forEach((point, index) =>
        index === 0
          ? context.moveTo(x(point), y(point))
          : context.lineTo(x(point), y(point))
      )
      if (closed) context.closePath()
    }
    if (marker.filled) {
      context.fill()
      return
    }
    const { lineCap } = context
    context.lineCap = 'butt'
    context.lineWidth = marker.strokeWidth / scale
    context.stroke()
    context.lineCap = lineCap
    return
  }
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
