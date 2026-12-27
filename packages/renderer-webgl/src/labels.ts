import {
  resolveRenderLabelLayouts,
  type EdgePathGeometry,
  type LabelTextLayout,
  type LabelTextMetrics,
  type PositionedRenderLabel,
  type RenderLabel,
  type RenderLabelLayoutOptions,
  type RenderLabelLayouts,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { drawLabels, textDirection } from '@graphspotlight/renderer/internal'

// Enough for every label of a 10,000-node graph, see CanvasLabelMetricsCache.
const MAX_METRIC_ENTRIES = 16384

/**
 * Canvas 2D text pass for the WebGL backend. Layout and collision policy come
 * from the shared renderer pipeline; only glyph painting lives here. Many labels
 * at once are painted by LabelSprites instead.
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

  /** The labels that show anything in a view of this size. */
  visible(
    labels: readonly PositionedRenderLabel[],
    width: number,
    height: number
  ): PositionedRenderLabel[] {
    return labels.filter((label) => {
      const { width: labelWidth, height: labelHeight } =
        label.screenExtent ?? label.textLayout
      const { x, y } = label.screenPoint
      return (
        x + labelWidth / 2 >= 0 &&
        x - labelWidth / 2 <= width &&
        y + labelHeight / 2 >= 0 &&
        y - labelHeight / 2 <= height &&
        label.style.visible &&
        label.text.length > 0
      )
    })
  }

  paint(
    labels: readonly PositionedRenderLabel[],
    backgroundColor: string
  ): void {
    drawLabels(this.context, labels, () => backgroundColor)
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
}

function fontOf(label: RenderLabel): string {
  return `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
}
