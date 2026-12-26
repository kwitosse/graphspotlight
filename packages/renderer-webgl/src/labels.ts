import {
  resolveRenderLabelLayouts,
  warnUndrawableColor,
  type EdgePathGeometry,
  type LabelTextLayout,
  type LabelTextMetrics,
  type PositionedRenderLabel,
  type RenderLabel,
  type RenderLabelLayoutOptions,
  type RenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { textDirection } from '@graphspotlight/renderer/internal'

// Enough for every label of a 10,000-node graph, see CanvasLabelMetricsCache.
const MAX_METRIC_ENTRIES = 16384

/**
 * Canvas 2D text pass for the WebGL backend. Layout and collision policy come
 * from the shared renderer pipeline; only glyph painting lives here.
 */
export class CanvasLabelPainter {
  private readonly metrics = new Map<string, LabelTextMetrics>()
  private readonly edgeLabels = new WeakMap<object, boolean>()
  private layouts = new WeakMap<RenderLabel, LabelTextLayout>()

  constructor(private readonly context: CanvasRenderingContext2D) {}

  /** Whether the layout reads edge shapes, which are costly on large graphs. */
  usesEdges(
    labels: readonly RenderLabel[],
    { mode }: RenderLabelLayoutOptions
  ): boolean {
    if (mode === 'placement') return true
    let present = this.edgeLabels.get(labels)
    if (present === undefined) {
      present = labels.some((label) => label.ownerType === 'edge')
      if (Object.isFrozen(labels)) this.edgeLabels.set(labels, present)
    }
    return present
  }

  layout<NodeData, EdgeData>(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    options: RenderLabelLayoutOptions,
    geometries: ReadonlyMap<string, EdgePathGeometry>
  ): RenderLabelLayouts {
    let state: string | null = null
    return resolveRenderLabelLayouts(
      snapshot,
      Object.assign(
        (text: string, label: RenderLabel) => {
          const font = fontOf(label)
          const direction = textDirection(label.text, label.style.direction)
          const prefix = `${font}\u0000${direction}\u0000`
          const cached = this.metrics.get(prefix + text)
          if (cached) return cached
          // Setting the font is slow, and most labels share one.
          if (prefix !== state) {
            state = prefix
            this.context.font = font
            this.context.textAlign = 'center'
            this.context.textBaseline = 'alphabetic'
            this.context.direction = direction
          }
          return this.measure(prefix + text, text)
        },
        { layouts: this.layouts, visibleOnly: true }
      ),
      options,
      geometries
    )
  }

  paint(
    labels: readonly PositionedRenderLabel[],
    backgroundColor: string,
    width: number,
    height: number
  ): number {
    let painted = 0
    for (const label of labels) {
      const extent = label.screenExtent ?? label.textLayout
      const halfWidth = extent.width / 2
      const halfHeight = extent.height / 2
      if (
        label.screenPoint.x + halfWidth < 0 ||
        label.screenPoint.x - halfWidth > width ||
        label.screenPoint.y + halfHeight < 0 ||
        label.screenPoint.y - halfHeight > height
      )
        continue
      if (this.drawLabel(label, backgroundColor)) painted++
    }
    return painted
  }

  clear(): void {
    this.metrics.clear()
    this.layouts = new WeakMap()
  }

  private measure(key: string, text: string): LabelTextMetrics {
    const measured = this.context.measureText(text)
    const result: LabelTextMetrics = {
      width: measured.width,
      actualBoundingBoxAscent: measured.actualBoundingBoxAscent,
      actualBoundingBoxDescent: measured.actualBoundingBoxDescent,
      actualBoundingBoxLeft: measured.actualBoundingBoxLeft,
      actualBoundingBoxRight: measured.actualBoundingBoxRight,
      fontBoundingBoxAscent: measured.fontBoundingBoxAscent,
      fontBoundingBoxDescent: measured.fontBoundingBoxDescent
    }
    if (this.metrics.size >= MAX_METRIC_ENTRIES)
      this.metrics.delete(this.metrics.keys().next().value!)
    this.metrics.set(key, result)
    return result
  }

  /** Mirrors CanvasGraphRenderer label painting (halo, backing, em-box anchors). */
  private drawLabel(
    label: PositionedRenderLabel,
    backgroundColor: string
  ): boolean {
    if (!label.style.visible || label.text.length === 0) return false
    const context = this.context
    context.save()
    if (label.rotation) {
      context.translate(label.screenPoint.x, label.screenPoint.y)
      context.rotate(label.rotation)
      context.translate(-label.screenPoint.x, -label.screenPoint.y)
    }
    warnUndrawableColor(label.style.fill)
    context.fillStyle = label.style.fill
    const fontSize = label.authoredFontSize ?? label.style.fontSize
    const scale = label.style.fontSize / fontSize
    context.font = fontOf(label, fontSize)
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.direction = label.textLayout.direction
    if (label.style.backgroundFill !== undefined) {
      context.fillStyle = label.style.backgroundFill
      context.fillRect(
        label.screenPoint.x - label.textLayout.width / 2,
        label.screenPoint.y - label.textLayout.height / 2,
        label.textLayout.width,
        label.textLayout.height
      )
      context.fillStyle = label.style.fill
    }
    const borderWidth =
      label.backgroundBorderWidth ?? label.backgroundStrokeWidth ?? 0
    const inset =
      label.backgroundBorderWidth === undefined ? borderWidth / 2 : 0
    if (borderWidth > 0 && label.style.backgroundStroke) {
      context.strokeStyle = label.style.backgroundStroke
      context.lineWidth = borderWidth
      context.strokeRect(
        label.screenPoint.x - label.textLayout.width / 2 + inset,
        label.screenPoint.y - label.textLayout.height / 2 + inset,
        label.textLayout.width - 2 * inset,
        label.textLayout.height - 2 * inset
      )
    }
    context.strokeStyle = label.style.backgroundFill ?? backgroundColor
    const halo = label.haloWidth ?? 3
    if (scale !== 1) context.scale(scale, scale)
    context.lineWidth = halo / scale
    context.lineJoin = 'round'
    if (
      !label.textLayout.truncated &&
      label.textLayout.lines.length === 1 &&
      label.style.maxWidth === undefined &&
      label.style.maxLines === undefined &&
      label.style.lineHeight === undefined &&
      label.style.backgroundFill === undefined &&
      label.style.backgroundPadding === undefined &&
      label.style.backgroundInsets === undefined
    ) {
      const belowNode =
        label.ownerType === 'node' && label.layoutCenter === undefined
      context.textBaseline = belowNode ? 'top' : 'middle'
      const y =
        label.screenPoint.y -
        (belowNode ? label.textLayout.nodeAnchorOffset : 0)
      if (halo > 0)
        context.strokeText(
          label.textLayout.lines[0].text,
          label.screenPoint.x / scale,
          y / scale
        )
      context.fillText(
        label.textLayout.lines[0].text,
        label.screenPoint.x / scale,
        y / scale
      )
      context.restore()
      return true
    }
    for (const line of label.textLayout.lines) {
      const x = (label.screenPoint.x + line.x) / scale
      const y = (label.screenPoint.y + line.baseline) / scale
      if (halo > 0) context.strokeText(line.text, x, y)
      context.fillText(line.text, x, y)
    }
    context.restore()
    return true
  }
}

function fontOf(label: RenderLabel, size = label.style.fontSize): string {
  return `${label.style.fontWeight} ${size}px ${label.style.fontFamily}`
}
