import { drawLabels } from './label-painter.js'
import type { GraphRegionNode } from './region-contract.js'
import {
  CanvasLayerRuntime,
  type GraphLayer,
  type GraphLayerBounds,
  type GraphLayerHandle
} from './layers.js'
import {
  CanvasVisualRuntime,
  type CanvasVisualsOptions,
  type ResolvedCanvasVisuals
} from './custom-visuals.js'
import {
  optionalNonNegative,
  addWorldLabelFitZoomBreaks,
  labelsUseEdges,
  resolveRenderLabelLayouts,
  estimateLabelTextMetrics,
  resolveNodeLabelSize,
  type NodeLabelPresentationOptions,
  type PositionedRenderLabel,
  type WorldLabelSizeOptions
} from './label-rendering.js'
import {
  createWorldStrokeScaler,
  type WorldStrokeOptions
} from './world-strokes.js'
import { InteractionFade } from './interaction-fade.js'
import { itemLabels, pickRenderLabel } from './label-picking.js'
import type { PresentationEnvironment } from './presentation-environment.js'
import { observeFontLoads, raiseFontVersion, usesFont } from './font-loads.js'
import { fitCanvasPixelRatio, observeDevicePixelRatio } from './pixel-ratio.js'
import type {
  StylePaintSample,
  StyleTransitionRuntime
} from './style-transitions.js'
import type {
  EdgeFlowCapture,
  EdgeFlowDot,
  EdgeFlowReport,
  EdgeFlowRuntime
} from './edge-flow.js'
import type {
  GraphBackdrop,
  GraphRenderFrame,
  GraphRendererFrameCapability
} from './contract.js'
import type { CameraScene } from './camera-scene.js'
import {
  CARD_LAYER,
  largeGraphTools,
  MAX_VECTOR_EDGES,
  MIN_CARD_ITEMS,
  MIN_PICTURE_ITEMS,
  MIN_PICTURE_LABELS,
  MIN_REUSED_ITEMS,
  MIN_VIEWPORT_RASTER_DRAWINGS,
  MIN_VIEWPORT_RASTER_ITEMS
} from './large-graphs.js'
import { createRecordFilter, recordChanges } from './record-changes.js'
import type { RepaintArea } from './repaint-area.js'
import { CanvasItemPainter } from './item-painter.js'
import { CanvasLabelMetricsCache } from './canvas-label-metrics.js'
import { isTransparentEdgePaint } from './edge-paths.js'
import type {
  ResolvedEdgeCrossingOptions,
  EdgeCrossingReport,
  EdgeCrossingDisplay
} from './edge-crossings.js'
import {
  MAX_UNTRIMMED_STROKE,
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry,
  edgeMarkerContains,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import type {
  LabelPlacementOptions,
  LabelPlacementReport
} from './label-placement.js'
import {
  freezeRenderSnapshot,
  isPreparedRenderSnapshot
} from './immutable-snapshot.js'
import type {
  CanvasViewportRaster,
  PaintPicture,
  PicturePart
} from './viewport-raster.js'
import {
  createSpatialScene,
  MIN_NODE_HIT_SIZE,
  nodeScreenBounds,
  inViewport,
  worldEdgeBoundsZoomBreak,
  type SceneCrossingResolver,
  type SpatialScene
} from './spatial-scene.js'
import { visibleEdgeAnchor, visibleNodeAnchor } from './item-anchor.js'
import {
  NodeDecorations,
  badgesContain,
  hasNodeDecorations,
  nodeImageUrl,
  reachBelow
} from './node-decorations.js'
import { outsideLabelFrame } from './outside-labels.js'
import { showsNodeVisuals } from './display-detail.js'
import type { CanvasImageCache } from './image-assets.js'
import { nodeContains, nodeExtent, nodeZoom } from './node-shapes.js'
import { EdgeShapes, type ScreenBounds } from './packed-edges.js'
import type {
  GraphImageAssetFallback,
  GraphRenderer,
  RenderedFitOptions,
  GraphItemRef,
  GraphItemAnchor,
  GraphItemAnchorResult,
  GraphItemLabel,
  PickResult,
  GraphPickFilter,
  LabelPickResult,
  RenderEdge,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import {
  createScreenProjector,
  fitMeasuredScene,
  screenToWorld,
  worldToScreen,
  type ViewportState,
  type WorldPoint,
  type WorldRectangle,
  type ScreenPoint,
  type ViewportSize
} from './viewport.js'
import { warnUndrawableColor } from './color-warning.js'
import {
  createEdgeShaper,
  largestSizeZoom,
  distanceToEdgePath,
  renderNodesByKey,
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'

/** A screen shows at least 60 frames per second, so this one missed its turn. */
const SLOW_FRAME_MS = 22
/** One slow frame has many reasons. */
const SLOW_FRAMES = 4
/** A name takes about as long to draw as this many nodes or edges. */
const LABEL_WORK = 2
type LabelLayouts = ReturnType<typeof resolveRenderLabelLayouts>
const NO_LABELS: LabelLayouts = { labels: [], placementReport: null }

const NO_MARKERS: readonly EdgeMarkerGeometry[] = Object.freeze([])
const NO_GEOMETRIES: ReadonlyMap<string, EdgePathGeometry> = new Map()

/** An edge near a point, and how near in CSS pixels. */
interface EdgeHit<EdgeData> {
  readonly edge: RenderEdge<EdgeData>
  readonly distance: number
}

// One more placement after the drawing has rested, longer than the 12 ms that a
// moving frame may spend.
const LABEL_RETRY_DELAY_MS = 100
const LABEL_RETRY_MS = 60
const DEFAULT_INTERACTION_FADE_MS = 140
const DEFAULT_SIZE: ViewportSize = Object.freeze({ width: 1, height: 1 })
const UNKNOWN_ANCHOR = Object.freeze({ status: 'unknown' } as const)
const HIDDEN_ANCHOR = Object.freeze({ status: 'hidden' } as const)

function labelInViewport(
  label: PositionedRenderLabel,
  width: number,
  height: number
) {
  const extent = label.screenExtent ?? label.textLayout
  return inViewport(
    {
      minX: label.screenPoint.x - extent.width / 2,
      maxX: label.screenPoint.x + extent.width / 2,
      minY: label.screenPoint.y - extent.height / 2,
      maxY: label.screenPoint.y + extent.height / 2
    },
    width,
    height
  )
}

/**
 * Draws, picks and labels graphs on Canvas without image or SVG export, edge
 * flow, style transitions and edge crossing jumps. `CanvasGraphRenderer` adds
 * those. An app that imports only this class does not ship their code.
 */
export class SlimCanvasGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphRenderer<NodeData, EdgeData> {
  /** @internal */
  protected container: HTMLElement | null = null
  /** @internal */
  protected canvas: HTMLCanvasElement | null = null
  private context: CanvasRenderingContext2D | null = null
  private labelMetrics: CanvasLabelMetricsCache | null = null
  /** Kept only while one caller looks beneath the found items. */
  private edgesAtPoint: {
    readonly snapshot: object
    readonly point: ScreenPoint
    readonly hits: readonly EdgeHit<EdgeData>[]
  } | null = null
  /** @internal */
  protected size: ViewportSize = DEFAULT_SIZE
  private readonly pixelRatio: (() => number) | undefined
  private canvasPixelRatio: number | null = null
  /**
   * The next frame resizes the bitmap. Doing it earlier would blank it.
   *
   * @internal
   */
  protected resizePending = false
  private stopObservingPixelRatio: (() => void) | null = null
  private stopObservingFonts: (() => void) | null = null
  /** @internal */
  protected labelOptions: ResolvedAutomaticLabelOptions
  private labelRetry: ReturnType<typeof setTimeout> | null = null
  private retryingLabels = false
  private readonly nativeEdgeStroke: ReturnType<typeof canvasWorldStroke>
  private readonly interactionNodeStroke: ReturnType<typeof canvasWorldStroke>
  private readonly nativeSnapshots = new WeakMap<
    RenderSnapshot<NodeData, EdgeData>,
    {
      visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
      snapshot: RenderSnapshot<NodeData, EdgeData>
    }
  >()
  /**
   * Null while crossing jumps are off or not part of this renderer.
   *
   * @internal
   */
  protected crossingOptions: ResolvedEdgeCrossingOptions | null = null
  /** @internal */
  protected crossingReport: EdgeCrossingReport | null = null
  /** @internal */
  protected edgeFlow: EdgeFlowRuntime | null = null
  /** @internal */
  protected styleTransitions: StyleTransitionRuntime | null = null
  /** @internal */
  protected presentationEnvironment: PresentationEnvironment | null = null
  /** @internal */
  protected presentationFrame: {
    flow?: GraphRendererFrameCapability
    motion?: GraphRendererFrameCapability
    styles?: GraphRendererFrameCapability
    value: GraphRendererFrameCapability
  } | null = null
  /** Drawings of the app in the last frame. */
  private drawings = 0
  private viewportRaster: CanvasViewportRaster | undefined
  /** Painting the whole page in each frame of a move takes too long here. */
  private isSlow = false
  private slowFrames = 0
  private lastMove = -Infinity
  private readonly interactionFade: InteractionFade
  /** The last one with nothing under the pointer. */
  private calmSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  /** What the canvas shows, or fades to, until the next paint or resize. */
  private shownSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  /** Something besides the snapshot changed, such as a loaded image. */
  private repaintAll = true
  private cameraScene: CameraScene<NodeData, EdgeData> | null = null
  /** @internal */
  protected lastNativePaint: {
    snapshot: RenderSnapshot<NodeData, EdgeData>
    /** Resolved on demand when the frame moved the shapes of an earlier one. */
    readonly scene: SpatialScene | null
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
    labels: readonly PositionedRenderLabel[]
    styles: StylePaintSample | null
    flow: EdgeFlowReport | null
    rasterEligible: boolean
    /** The moving picture reaches beyond the page. */
    wantsMargin: boolean
  } | null = null
  /**
   * Moves the clock of animated visuals. Absent without animation.
   *
   * @internal
   */
  protected advanceVisuals?(frame: GraphRenderFrame | undefined): void
  /** Animation demand. Only the full renderer animates. */
  get frame(): GraphRendererFrameCapability | undefined {
    return undefined
  }
  /** @internal */
  protected lastSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  /** @internal */
  protected cachedScene: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly scene: SpatialScene
    readonly crossingPolicy: ResolvedEdgeCrossingOptions | null
  } | null = null
  private labelPlacements: LabelPlacementReport | null = null
  /** @internal */
  protected lastAssetFallbacks: readonly GraphImageAssetFallback[] =
    Object.freeze([])
  /** @internal */
  protected resolvedLabels: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly labels: readonly PositionedRenderLabel[]
    readonly crossingPolicy: ResolvedEdgeCrossingOptions | null
  } | null = null
  /** @internal */
  protected backdrop: GraphBackdrop | null = null
  /** @internal */
  protected readonly layers = new CanvasLayerRuntime<NodeData, EdgeData>(() =>
    this.invalidateLayers()
  )
  private invalidationHandler: (() => void) | null = null
  private invalidationVersion = 0
  private invalidationPending = false
  /** @internal */
  protected destroyed = false
  /** @internal */
  protected readonly visuals = new CanvasVisualRuntime<NodeData, EdgeData>(
    () => {
      this.cachedScene = null
      this.edgeFlow?.invalidateGeometry()
      this.crossingReport = null
      this.resolvedLabels = null
      this.invalidateViewportRaster()
      this.invalidateLayers()
    }
  )

  /** @internal */
  protected readonly decorations: NodeDecorations
  private imageNodesOf = createImageNodeFilter<NodeData>()

  constructor(
    options: SlimCanvasGraphRendererOptions<NodeData, EdgeData> = {}
  ) {
    this.decorations = new NodeDecorations(
      () => this.invalidateLayers(),
      options.images,
      options.imagesWithoutCors
    )
    this.pixelRatio = options.pixelRatio
    this.labelOptions = resolveLabelOptions(options.labels)
    const fadeMs = options.interactionFadeMs ?? DEFAULT_INTERACTION_FADE_MS
    if (!Number.isFinite(fadeMs) || fadeMs < 0)
      throw new RangeError('interactionFadeMs must be finite and nonnegative.')
    this.interactionFade = new InteractionFade(fadeMs)
    this.nativeEdgeStroke = canvasWorldStroke(
      options.worldEdgeStroke,
      'worldEdgeStroke'
    )
    this.interactionNodeStroke = canvasWorldStroke(
      options.worldInteractionNodeStroke,
      'worldInteractionNodeStroke'
    )
    if (options.visuals) this.visuals.configure(options.visuals)
  }

  /** Replace pure custom Canvas resolvers; omitted resolvers restore built-ins. */
  setVisuals(options: CanvasVisualsOptions<NodeData, EdgeData>): void {
    this.assertActive()
    this.visuals.configure(options)
  }

  /**
   * Replaces the `labels` options of the constructor and draws again. Omitted
   * options return to their defaults.
   */
  setLabels(options: AutomaticLabelOptions = {}): void {
    this.assertActive()
    this.labelOptions = resolveLabelOptions(options)
    this.cancelLabelRetry()
    this.resolvedLabels = null
    this.invalidateViewportRaster()
    this.invalidateLayers()
  }

  /** Rebuild visual geometry and picking after captured state or assets change. */
  invalidateVisuals(): void {
    this.assertActive()
    this.visuals.invalidate()
  }

  addLayer(
    layer: GraphLayer<NodeData, EdgeData>,
    options: { readonly enabled?: boolean } = {}
  ): GraphLayerHandle {
    this.assertActive()
    return this.layers.add(layer, options)
  }

  setBackdrop(backdrop: GraphBackdrop | null): void {
    this.backdrop = backdrop
    this.invalidateLayers()
  }

  setInvalidationHandler(handler: (() => void) | null): void {
    if (handler !== null) this.assertActive()
    this.invalidationHandler = handler
  }

  /**
   * Measures labels again and draws. A mounted renderer does this by itself when
   * a web font that it uses has loaded. Call it after other font changes.
   */
  invalidateLabels(): void {
    this.assertActive()
    raiseFontVersion()
    this.labelMetrics?.clear()
    this.resolvedLabels = null
    this.invalidateViewportRaster()
    this.invalidateLayers()
  }

  private updateFonts(names: (fontFamily: string) => boolean): void {
    if (!this.lastSnapshot) return
    const drawsOwnText = this.visuals.hasResolvers()
    // Custom visuals and layers can use any font.
    if (
      !drawsOwnText &&
      !this.layers.hasEnabledLayers() &&
      !usesFont(this.lastSnapshot, names)
    )
      return
    if (!drawsOwnText) {
      this.invalidateLabels()
      return
    }
    raiseFontVersion()
    this.labelMetrics?.clear()
    this.invalidateViewportRaster()
    // Drops the resolved labels too, and asks for a single frame.
    this.visuals.invalidate()
  }

  /** @internal */
  protected invalidateLayers(): void {
    this.repaintAll = true
    if (this.destroyed || !this.container || !this.lastSnapshot) return
    if (this.invalidationHandler) {
      this.invalidationHandler()
      return
    }
    if (this.invalidationPending) return
    this.invalidationPending = true
    const version = this.invalidationVersion
    queueMicrotask(() => {
      if (version !== this.invalidationVersion) return
      this.invalidationPending = false
      if (!this.destroyed && this.container && this.lastSnapshot)
        this.render(this.lastSnapshot)
    })
  }

  mount(container: HTMLElement): void {
    this.assertActive()

    if (this.container === container && this.canvas !== null) {
      return
    }

    this.unmount()

    const canvas = createCanvas(container)
    const context = canvas.getContext('2d')

    if (context === null) {
      throw new Error('CanvasGraphRenderer requires a 2D canvas context.')
    }

    canvas.style.display = 'block'
    // With a percentage, the canvas claims no width in a grid or flex layout.
    // Otherwise the graph could grow with the window, but never shrink again.
    canvas.style.maxWidth = 'calc(100% + 1px)'
    canvas.style.width = `${this.size.width}px`
    canvas.style.height = `${this.size.height}px`
    canvas.setAttribute('data-graphora-renderer', 'canvas-2d')
    // A lost bitmap comes back empty, so nothing of it can be kept.
    canvas.addEventListener?.('contextrestored', () => this.invalidateLayers())
    container.appendChild(canvas)

    this.container = container
    this.layers.mount(container)
    this.canvas = canvas
    this.context = context
    this.labelMetrics = new CanvasLabelMetricsCache(context, canvas)
    this.applyCanvasSize()
    this.edgeFlow?.mount(container.ownerDocument)
    this.styleTransitions?.mount()
    try {
      this.presentationEnvironment?.mount(container.ownerDocument)
    } catch (error) {
      try {
        this.frame?.onError(error)
      } catch {
        /* Preserve setup failure. */
      }
      throw error
    }
    this.stopObservingFonts = observeFontLoads(
      container.ownerDocument,
      (names) => this.updateFonts(names)
    )
    this.stopObservingPixelRatio = observeDevicePixelRatio(
      container.ownerDocument?.defaultView,
      () => {
        if (this.canvasPixelRatio === this.effectivePixelRatio()) return
        if (this.invalidationHandler) this.invalidationHandler()
        else this.invalidateLayers()
      }
    )
  }

  unmount(): void {
    this.cancelLabelRetry()
    this.interactionFade.clear()
    this.shownSnapshot = this.calmSnapshot = null
    this.retryingLabels = false
    this.viewportRaster?.clear()
    this.invalidationVersion++
    this.invalidationPending = false
    const errors: unknown[] = []
    try {
      this.stopObservingPixelRatio?.()
    } catch (error) {
      errors.push(error)
    }
    this.stopObservingPixelRatio = null
    this.stopObservingFonts?.()
    this.stopObservingFonts = null
    this.canvasPixelRatio = null
    this.resizePending = false
    try {
      this.styleTransitions?.unmount()
    } catch (error) {
      errors.push(error)
    }
    try {
      this.edgeFlow?.unmount()
    } catch (error) {
      errors.push(error)
    }
    try {
      this.presentationEnvironment?.unmount()
    } catch (error) {
      errors.push(error)
    }
    try {
      this.layers.unmount()
    } catch (error) {
      errors.push(error)
    }
    try {
      if (this.canvas?.parentNode != null)
        this.canvas.parentNode.removeChild(this.canvas)
    } catch (error) {
      errors.push(error)
    }
    this.container = null
    this.canvas = null
    this.context = null
    this.labelMetrics?.clear()
    this.labelMetrics = null
    this.lastSnapshot = null
    this.lastNativePaint = null
    this.presentationFrame = null
    this.crossingReport = null
    this.resolvedLabels = null
    this.cachedScene = null
    this.cameraScene = null
    this.visuals.clearCache()
    this.decorations.images.release()
    this.imageNodesOf = createImageNodeFilter()
    this.labelPlacements = null
    this.lastAssetFallbacks = Object.freeze([])
    if (errors.length)
      throw new AggregateError(errors, 'Renderer unmount failed.')
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.invalidationHandler = null
    const errors: unknown[] = []
    try {
      this.unmount()
    } catch (error) {
      errors.push(error)
    }
    try {
      this.layers.destroy()
    } catch (error) {
      errors.push(error)
    }
    this.decorations.images.destroy()
    if (errors.length)
      throw new AggregateError(errors, 'Renderer destruction failed.')
  }

  resize(size: ViewportSize): void {
    this.assertActive()
    validateSize(size)
    if (this.size.width !== size.width || this.size.height !== size.height) {
      this.interactionFade.cancel()
      this.invalidateViewportRaster()
    }

    this.labelPlacements = null
    this.size = { width: size.width, height: size.height }
    this.resolvedLabels = null
    this.crossingReport = null
    if (this.canvas !== null && this.lastNativePaint !== null) {
      this.resizePending = true
      this.canvas.style.width = `${size.width}px`
      this.canvas.style.height = `${size.height}px`
    } else this.applyCanvasSize()
  }

  render(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    frame?: GraphRenderFrame
  ): void {
    this.assertActive()
    const capability = this.frame
    this.lastSnapshot = snapshot
    const { hoveredNodeId, hoveredEdgeId } = snapshot.interaction
    if (hoveredNodeId === null && hoveredEdgeId === null)
      this.calmSnapshot = snapshot
    const kept = this.lastNativePaint
    if (
      kept?.visuals &&
      this.layers.isEnabled(CARD_LAYER) &&
      kept.snapshot === this.shownSnapshot &&
      !this.repaintAll &&
      !this.resizePending &&
      this.canvasPixelRatio === this.effectivePixelRatio() &&
      !this.edgeFlow &&
      !this.styleTransitions &&
      !kept.visuals.moving.length &&
      this.interactionNodeStroke === undefined &&
      !this.visuals.drawsEdges() &&
      !this.layers.hasEnabledLayers('canvas') &&
      largeGraphTools()?.onlyCardContentsChanged(
        kept.snapshot,
        snapshot,
        kept.visuals
      )
    ) {
      this.shownSnapshot = kept.snapshot = snapshot
      this.layers.drawHtml(snapshot)
      return
    }
    this.crossingReport = null
    this.labelPlacements = null
    this.resolvedLabels = null
    this.lastAssetFallbacks = Object.freeze([])
    if (this.context === null || this.canvas === null) return
    const ratio = this.effectivePixelRatio()
    if (ratio !== this.canvasPixelRatio || this.resizePending)
      this.applyCanvasSize(ratio)
    const context = this.context,
      surface = this.canvas
    this.interactionFade.prepare(surface, this.shownSnapshot, snapshot)
    const shown = this.shownSnapshot
    this.shownSnapshot = null
    // Own drawings always offer a clock. Whether one moves shows after painting.
    const canMovePicture =
      !(capability && (this.edgeFlow || this.styleTransitions)) &&
      !this.crossingOptions?.enabled &&
      this.labelOptions.worldSize === undefined &&
      this.nativeEdgeStroke === undefined &&
      this.interactionNodeStroke === undefined &&
      !this.layers.hasEnabledLayers('canvas') &&
      isPreparedRenderSnapshot(snapshot)
    const metrics = (this.labelMetrics ??= new CanvasLabelMetricsCache(
      this.context,
      this.canvas
    ))
    const paintPicture: PaintPicture = (
      target,
      viewport,
      pixels,
      shown = snapshot,
      part
    ) => {
      const wide = (part?.snapshot ??
        freezeRenderSnapshot({
          ...(shown as typeof snapshot),
          viewport
        })) as typeof snapshot
      if (part) part.snapshot = wide
      return this.paintSnapshot(target, wide, {
        ratio: pixels,
        metrics,
        moveEdges: true,
        part
      }).labels
    }
    /** Whether a picture of one snapshot can show another with any camera. */
    const samePicture =
      (
        visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null,
        hasCards = false
      ) =>
      (before: RenderSnapshot, after: RenderSnapshot) => {
        const tools = largeGraphTools()!
        return (
          (!hasCards && tools.sameContent(before, after)) ||
          tools.drawsTheSame(
            before as typeof snapshot,
            after as typeof snapshot,
            visuals,
            true
          )
        )
      }
    const drawn = this.lastNativePaint
    if (canMovePicture && drawn?.rasterEligible) {
      const raster = (this.viewportRaster ??=
        largeGraphTools()?.createViewportRaster())
      if (raster) raster.backdrop = this.backdrop
      const hasCards = this.layers.isEnabled(CARD_LAYER)
      const repaint = () => {
        const { repaintAll } = this
        this.invalidateLayers()
        // Nothing changed, so the picture can wait for the next move.
        this.repaintAll = repaintAll
      }
      const isSame = samePicture(drawn.visuals, hasCards)
      const vectors = () =>
        hasCards &&
        !this.backdrop &&
        snapshot.edges.length <= MAX_VECTOR_EDGES &&
        !this.visuals.drawsEdges() &&
        onlyCards(drawn.visuals)
      // The canvas chooses the names for the page alone.
      if (raster)
        raster.top = {
          calm: this.calmSnapshot,
          paint: (target, before, viewport) =>
            this.paintCoveringEdges(
              target,
              before as typeof snapshot,
              freezeRenderSnapshot({ ...snapshot, viewport }),
              drawn.visuals
            )
        }
      const canHold = () => !largeGraphTools()!.hasNames(snapshot.labels)
      const held = this.repaintAll ? null : (raster?.shown ?? null)
      if (
        held &&
        vectors() &&
        canHold() &&
        raster!.hold(
          snapshot,
          paintPicture,
          isSame,
          this.interactionFade.fades(surface, held, snapshot)
            ? this.interactionFade.durationMs
            : 0
        )
      ) {
        this.layers.drawHtml(snapshot)
        return
      }
      if (
        hasCards || drawn.wantsMargin
          ? raster?.move(
              surface,
              raster.shown ?? drawn.snapshot,
              snapshot,
              ratio,
              paintPicture,
              repaint,
              {
                optional: drawn.wantsMargin,
                isSame,
                vectors,
                canHold
              }
            )
          : raster?.preview(
              surface,
              context,
              drawn.snapshot,
              snapshot,
              repaint,
              true
            )
      ) {
        this.layers.drawHtml(snapshot)
        return
      }
    }

    if (!this.isSlow)
      this.watchSpeed(drawn?.snapshot.viewport, snapshot.viewport)
    if (this.repaintAll) this.viewportRaster?.clear()
    else this.viewportRaster?.rest()
    const last = this.lastNativePaint
    const before =
      shown !== null && shown === last?.snapshot && !this.repaintAll
        ? last
        : null
    this.repaintAll = false
    const drawingsBefore = this.drawings
    this.drawings = 0
    let painted: ReturnType<
      SlimCanvasGraphRenderer<NodeData, EdgeData>['paintSnapshot']
    >
    let painting = false
    try {
      this.edgeFlow?.advance(frame)
      this.advanceVisuals?.(frame)
      painting = true
      painted = this.paintSnapshot(this.context, snapshot, {
        ratio,
        includeHtml: true,
        flow: this.edgeFlow?.capture(),
        live: true,
        frame,
        metrics,
        before,
        beforePaint: (area) =>
          this.interactionFade.keep(surface, context, area?.region ?? null)
      })
    } catch (error) {
      if (painting) {
        this.styleTransitions?.invalidatePublishedPaint()
        this.lastNativePaint = null
      }
      try {
        capability?.onError(error)
      } catch {
        /* Preserve the original paint failure. */
      }
      throw error
    }
    if (
      this.canvas !== surface ||
      this.context !== context ||
      this.lastSnapshot !== snapshot
    )
      return
    if (painted.partial) this.drawings = drawingsBefore
    const resolveScene = () =>
      painted.moved ? this.spatialScene(snapshot) : painted.scene
    const items = snapshot.nodes.length + snapshot.edges.length
    const wantsMargin =
      items < MIN_VIEWPORT_RASTER_ITEMS &&
      this.drawings < MIN_VIEWPORT_RASTER_DRAWINGS &&
      (items >= (this.isSlow ? MIN_REUSED_ITEMS : MIN_PICTURE_ITEMS) ||
        painted.labels.length >= MIN_PICTURE_LABELS)
    this.lastNativePaint = {
      snapshot,
      get scene() {
        return resolveScene()
      },
      visuals: painted.visuals,
      labels: painted.labels,
      styles: painted.styles,
      flow: painted.flow,
      rasterEligible:
        canMovePicture &&
        !painted.visuals?.moving.length &&
        (wantsMargin ||
          items >=
            (this.layers.isEnabled(CARD_LAYER)
              ? MIN_CARD_ITEMS
              : MIN_VIEWPORT_RASTER_ITEMS) ||
          this.drawings >= MIN_VIEWPORT_RASTER_DRAWINGS),
      wantsMargin
    }
    let styleSample = painted.styles
    if (!styleSample && this.styleTransitions && painted.scene)
      styleSample = this.styleTransitions.prepare(
        snapshot,
        painted.scene,
        painted.visuals?.nodes,
        painted.visuals?.edges,
        undefined
      )
    if (styleSample) this.styleTransitions?.publish(styleSample)
    this.labelPlacements = painted.placements
    this.retryLabelsWhenIdle(painted.placements)
    this.lastAssetFallbacks = painted.fallbacks
    this.resolvedLabels = {
      snapshot,
      labels: painted.labels,
      crossingPolicy: this.crossingOptions
    }
    this.crossingReport = painted.crossings
    this.shownSnapshot = snapshot
    this.interactionFade.start(surface, context)
    if (
      this.lastNativePaint.rasterEligible &&
      wantsMargin &&
      !this.layers.isEnabled(CARD_LAYER)
    ) {
      const raster = (this.viewportRaster ??=
        largeGraphTools()?.createViewportRaster())
      if (raster) raster.backdrop = this.backdrop
      raster?.prepare(
        surface,
        snapshot,
        ratio,
        paintPicture,
        samePicture(painted.visuals)
      )
    }
  }

  /**
   * A slow first frame can leave labels out because placement ran out of time.
   * Without another frame they would stay missing, so place them once more
   * after the last such frame, with more time.
   */
  private retryLabelsWhenIdle(report: LabelPlacementReport | null): void {
    this.cancelLabelRetry()
    const retried = this.retryingLabels
    this.retryingLabels = false
    if (
      retried ||
      report?.exhausted !== 'time' ||
      this.labelOptions.maxPlacementMs !== undefined
    )
      return
    this.labelRetry = setTimeout(() => {
      this.labelRetry = null
      this.retryingLabels = true
      this.invalidateLayers()
    }, LABEL_RETRY_DELAY_MS)
  }

  private cancelLabelRetry(): void {
    if (this.labelRetry !== null) clearTimeout(this.labelRetry)
    this.labelRetry = null
  }

  /** @internal */
  protected paintSnapshot(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    options: {
      ratio: number
      metrics: CanvasLabelMetricsCache
      includeHtml?: boolean
      layerIds?: ReadonlySet<string>
      backdrop?: GraphBackdrop | null
      offset?: number
      assets?: 'fallback' | 'error'
      flow?: EdgeFlowCapture
      live?: boolean
      /** Whether the edges of an earlier camera are good enough. */
      moveEdges?: boolean
      /** Paints only this part, on top of the parts before. */
      part?: PicturePart
      /** Called while the page still shows its last paint. */
      beforePaint?: (area: RepaintArea | null) => void
      frame?: GraphRenderFrame
      styleSample?: StylePaintSample | null
      /** What the canvas shows, if all of it can stay that does not change. */
      before?: {
        readonly snapshot: RenderSnapshot<NodeData, EdgeData>
        readonly labels: readonly PositionedRenderLabel[]
        readonly visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
      } | null
    }
  ): {
    placements: LabelPlacementReport | null
    fallbacks: readonly GraphImageAssetFallback[]
    labels: readonly PositionedRenderLabel[]
    crossings: EdgeCrossingReport | null
    flow: EdgeFlowReport | null
    styles: StylePaintSample | null
    scene: SpatialScene | null
    /** The edges came from an earlier camera, so `scene` is null. */
    moved: boolean
    /** The rest of the page stayed as it was. */
    partial: boolean
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
  } {
    let report: LabelPlacementReport | null = null
    let paintedLabels: readonly PositionedRenderLabel[] = []
    const width = snapshot.viewport.width
    const height = snapshot.viewport.height

    const tools =
      (options.live === true || options.moveEdges === true) &&
      snapshot.nodes.length + snapshot.edges.length >= MIN_REUSED_ITEMS &&
      this.canMoveEdges(snapshot)
        ? largeGraphTools()
        : undefined
    const strokeWidthOf = (width: number) =>
      this.nativeStrokeWidth(width, snapshot.viewport.zoom)
    if (tools) this.cameraScene ??= tools.createCameraScene()
    const moved =
      (tools &&
        this.cameraScene?.move(
          snapshot,
          strokeWidthOf,
          options.before?.snapshot,
          () => this.spatialScene(snapshot)
        )) ??
      null
    const layoutLabels = (
      native: RenderSnapshot<NodeData, EdgeData>,
      geometries: ReadonlyMap<string, EdgePathGeometry>,
      scene: SpatialScene | null
    ) =>
      resolveRenderLabelLayouts(
        native,
        options.metrics.createPass(true),
        options.live && this.retryingLabels
          ? { ...this.labelOptions, maxPlacementMs: LABEL_RETRY_MS }
          : this.labelOptions,
        geometries,
        scene?.labelContext
      )

    const { part } = options
    const edgeCount = snapshot.edges.length
    const itemCount = edgeCount + snapshot.nodes.length
    const work = itemCount + LABEL_WORK * snapshot.labels.length
    /** Whether something with so much work below it belongs to this part. */
    const isDue = (before: number) =>
      !part ||
      ((part.from === 0 || before >= part.from * work) &&
        (part.to === 1 || before < part.to * work))

    const earlyVisuals = moved && this.visuals.prepare(snapshot, NO_GEOMETRIES)
    const page = context
    page.save()
    try {
      let area: RepaintArea | null =
        moved &&
        options.before &&
        !this.layers.hasEnabledLayers('canvas') &&
        (!earlyVisuals ||
          (this.visuals.independent &&
            earlyVisuals.moving.length === 0 &&
            options.before.visuals?.moving.length === 0))
          ? tools!.changedArea(
              options.before.snapshot,
              snapshot,
              options.ratio,
              strokeWidthOf
            )
          : null
      if (area && earlyVisuals)
        for (const bounds of tools!.changedDrawings(
          options.before!.visuals!,
          earlyVisuals,
          (entry) => this.visuals.paintBounds(entry)
        ))
          area.add(bounds)
      const earlyLabels = area && layoutLabels(snapshot, NO_GEOMETRIES, null)
      if (
        earlyLabels &&
        !area?.addLabels(options.before!.labels, earlyLabels.labels)
      )
        area = null
      options.beforePaint?.(area)
      if (area) context = area.open(page)
      context.setTransform(
        options.ratio,
        0,
        0,
        options.ratio,
        (options.offset ?? 0) * options.ratio,
        (options.offset ?? 0) * options.ratio
      )
      context.globalAlpha = 1
      if (options.live) {
        context.clearRect(0, 0, width, height)
        warnUndrawableColor(snapshot.theme.backgroundColor)
        context.fillStyle = snapshot.theme.backgroundColor
        if (!this.backdrop) context.fillRect(0, 0, width, height)
      }
      options.backdrop?.draw(context, snapshot)

      this.layers.drawCanvas('background', context, snapshot, options.layerIds)
      const scene = moved ? null : this.spatialScene(snapshot)
      if (tools && scene) this.cameraScene?.remember(snapshot, scene)
      const geometries = moved
        ? NO_GEOMETRIES
        : (scene?.geometries ?? resolveEdgeGeometries(snapshot))
      const visuals = moved
        ? earlyVisuals
        : this.visuals.prepare(snapshot, geometries)
      const native = moved ? snapshot : this.nativeSnapshot(snapshot, visuals)
      const flow =
        scene && this.edgeFlow && options.flow
          ? this.edgeFlow.resolve(
              snapshot,
              scene,
              visuals?.edges,
              options.flow,
              options.live === true
            )
          : null
      const flowDots = flow && this.edgeFlow?.dotsByEdge(flow)
      const styles =
        options.live && this.styleTransitions && scene
          ? this.styleTransitions.prepare(
              snapshot,
              scene,
              visuals?.nodes,
              visuals?.edges,
              options.frame
            )
          : (options.styleSample ?? null)
      const customFallbacks = this.visuals.exportFallbacks(
        visuals,
        width,
        height
      )
      const imageNodes = this.imageNodesOf(snapshot.nodes)
      // A partial paint keeps the images that the rest of the page shows.
      if (!area) this.decorations.images.beginFrame()
      for (const { style } of imageNodes) {
        // Loads images outside the view too, so that an export has them.
        const url = nodeImageUrl(style)
        if (url !== null) this.decorations.images.request(url)
      }
      const fallbacks =
        imageNodes.length === 0
          ? customFallbacks
          : Object.freeze([
              ...customFallbacks,
              ...this.decorations.missingImages(
                scene
                  ? imageNodes.filter((node) =>
                      inViewport(
                        nodeScreenBounds(
                          node,
                          worldToScreen(snapshot.viewport, node.position),
                          snapshot.viewport.zoom
                        ),
                        width,
                        height
                      )
                    )
                  : imageNodes
              )
            ])
      if (options.assets === 'error' && fallbacks.length)
        throw new Error(
          'Image export has unavailable managed visual assets: ' +
            fallbacks.map((item) => item.reason).join(', ')
        )
      const arrows = snapshot.displayDetail?.arrows ?? true
      const painter = new CanvasItemPainter(context, area)
      /** Nothing changes how a single edge is painted. */
      const isPlain =
        scene !== null &&
        scene.crossingDisplays.size === 0 &&
        !flowDots?.size &&
        !styles &&
        !visuals?.edges.size
      if (moved)
        tools!.drawMovedEdges(
          painter,
          snapshot,
          moved,
          arrows,
          strokeWidthOf,
          area,
          undefined,
          part && isDue
        )
      else
        native.edges.forEach((edge, index) => {
          if (!isDue(index)) return
          if (
            scene === null ||
            scene.edgeBounds.shows(index, width, height, flow ? 6 : 0)
          ) {
            const place = scene?.geometries.placeOf(edge.key)
            if (isPlain && scene!.geometries.isLine(place!)) {
              const { style } = edge
              if (!style.visible || style.opacity <= 0) return
              const { lines } = scene!.geometries
              const at = place! * 4
              const heads = scene!.edgeMarkers.headsWith(place!)
              if (
                (heads
                  ? style.strokeWidth <= MAX_UNTRIMMED_STROKE
                  : !scene!.edgeMarkers.hasAt(place!)) &&
                painter.line(
                  style,
                  style.strokeWidth,
                  lines[at],
                  lines[at + 1],
                  lines[at + 2],
                  lines[at + 3]
                )
              ) {
                if (heads) painter.head(heads, place! * 6)
                return
              }
            }
            this.drawEdge(
              painter,
              edge,
              place === undefined
                ? geometries.get(edge.key)
                : scene!.geometries.at(place),
              arrows,
              visuals,
              place === undefined
                ? undefined
                : (scene!.edgeMarkers.at(place) ?? NO_MARKERS),
              scene?.crossingDisplays.get(edge.key),
              flowDots?.get(edge.key),
              styles?.edges.get(edge.key)?.stroke
            )
          }
        })
      painter.end()

      this.layers.drawCanvas('underlay', context, snapshot, options.layerIds)
      const project = createScreenProjector(snapshot.viewport)
      const nodesNear = area && !visuals ? area.nodesNear(snapshot) : null
      const drawNode = (node: RenderNode<NodeData>, index: number) => {
        if (!isDue(edgeCount + index)) return
        if (
          (scene !== null && !scene.nodeBounds.shows(index, width, height)) ||
          (isCardNode(visuals, node.key) && !hasNodeDecorations(node.style))
        )
          return
        const center = project(node.position)
        if (moved && !nodesNear) {
          const bounds =
            this.visuals.paintBoundsOf(visuals, node.key) ??
            nodeScreenBounds(node, center, snapshot.viewport.zoom)
          if (area ? !area.touches(bounds) : !inViewport(bounds, width, height))
            return
        }
        this.drawNode(
          painter,
          center,
          snapshot.viewport.zoom,
          node,
          visuals,
          styles?.nodes.get(node.key),
          snapshot
        )
      }
      if (nodesNear)
        for (const place of nodesNear) drawNode(native.nodes[place], place)
      else native.nodes.forEach(drawNode)
      painter.end()

      this.layers.drawCanvas('decoration', context, snapshot, options.layerIds)
      const resolved =
        earlyLabels ??
        part?.labels ??
        (part && part.to * work <= itemCount
          ? NO_LABELS
          : layoutLabels(native, geometries, scene))
      if (part && resolved !== NO_LABELS) part.labels = resolved
      report = resolved.placementReport
      paintedLabels = resolved.labels
      const behind = this.layers.labelBackground(snapshot, options.layerIds)
      drawLabels(
        context,
        resolved.labels.filter(
          (label, index) =>
            isDue(itemCount + LABEL_WORK * index) &&
            labelInViewport(label, width, height) &&
            (!area || area.touchesLabel(label))
        ),
        behind
      )
      this.layers.drawCanvas('overlay', context, snapshot, options.layerIds)
      area?.close(page)
      if (options.includeHtml) this.layers.drawHtml(snapshot)
      return {
        placements: report,
        fallbacks,
        labels: paintedLabels,
        crossings:
          scene?.crossings ??
          this.resolveCrossings?.(native, geometries) ??
          null,
        flow,
        styles,
        scene,
        moved: moved !== null,
        partial: area !== null,
        visuals
      }
    } catch (error) {
      report = null
      throw error
    } finally {
      page.restore()
    }
  }

  private paintCoveringEdges(
    context: CanvasRenderingContext2D,
    before: RenderSnapshot<NodeData, EdgeData>,
    after: RenderSnapshot<NodeData, EdgeData>,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
  ): void {
    const tools = largeGraphTools()!
    const strokeWidthOf = (width: number) =>
      this.nativeStrokeWidth(width, after.viewport.zoom)
    const places = tools.coveringEdges(before, after, visuals)
    const moved = places && this.cameraScene?.move(after, strokeWidthOf)
    if (!moved) throw new Error('This change needs a new picture.')
    const painter = new CanvasItemPainter(context)
    tools.drawMovedEdges(
      painter,
      after,
      moved,
      after.displayDetail?.arrows ?? true,
      strokeWidthOf,
      null,
      places
    )
    painter.end()
  }

  /** Without a graphics card, even a few thousand items can be slow to paint. */
  private watchSpeed(
    last: ViewportState | undefined,
    next: ViewportState
  ): void {
    if (
      !last ||
      (last.zoom === next.zoom &&
        last.center.x === next.center.x &&
        last.center.y === next.center.y)
    )
      return
    const now = performance.now()
    const pause = now - this.lastMove
    this.lastMove = now
    // A longer pause belongs to the person or the application.
    if (pause > 250) this.slowFrames = 0
    else if (pause > SLOW_FRAME_MS) this.slowFrames++
    this.isSlow = this.slowFrames >= SLOW_FRAMES
  }

  getLabelPlacements(): LabelPlacementReport | null {
    return this.labelPlacements
  }

  /** Measure uncut scene content with detached text metrics at candidate zooms. */
  getRenderedFitViewport(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    options: RenderedFitOptions = {},
    panExtent?: WorldRectangle
  ) {
    const layerIds = options.layers === 'none' ? new Set<string>() : undefined
    this.assertActive()
    if (!this.container || !this.canvas) return undefined
    const scratch = createCanvas(this.container)
    if (scratch === this.canvas) return undefined
    try {
      const context = scratch.getContext('2d')
      if (!context) return undefined
      const metrics = new CanvasLabelMetricsCache(context, scratch)
      const origin = snapshot.nodes[0]?.position ?? snapshot.viewport.center
      const native = this.hasAffineFitGeometry(snapshot)
      const smallNodes = native ? snapshot.nodes : undefined
      const scene = native ? withExactSize(snapshot) : snapshot
      const at = (viewport: ViewportState) => ({
        ...scene,
        viewport,
        displayDetail: undefined
      })
      const boxesAt = (zoom: number) =>
        this.imageExportBoxes(
          at({
            ...snapshot.viewport,
            center: origin,
            zoom,
            minZoom: Math.min(snapshot.viewport.minZoom, zoom),
            maxZoom: Math.max(snapshot.viewport.maxZoom, zoom)
          }),
          metrics,
          true,
          layerIds,
          smallNodes
        )
      const zoomBreaks = new Set<number>()
      if (native) {
        for (const zoom of largestSizeZooms(snapshot)) zoomBreaks.add(zoom)
        this.addFitStrokeZoomBreaks(snapshot, zoomBreaks)
        addWorldLabelFitZoomBreaks(snapshot, this.labelOptions, zoomBreaks)
      }
      return fitMeasuredScene(
        snapshot.viewport,
        options,
        (viewport) =>
          this.imageExportBounds(
            at(viewport),
            metrics,
            true,
            layerIds,
            smallNodes
          ),
        origin,
        panExtent,
        native
          ? {
              boxesAt,
              zoomBreaks,
              ...(zoomBreaks.size
                ? { nodeBodySpan: fitNodeBodySpan(snapshot, origin) }
                : {})
            }
          : undefined
      )
    } finally {
      releaseScratchCanvas(scratch)
    }
  }

  getLayerBounds(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): readonly GraphLayerBounds[] {
    return this.layers.bounds(snapshot)
  }

  private addFitStrokeZoomBreaks(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    breaks: Set<number>
  ): void {
    if (this.nativeEdgeStroke) {
      const { minimum } = this.nativeEdgeStroke
      for (const { style } of snapshot.edges)
        if (style.visible && style.opacity > 0 && style.strokeWidth > 0)
          breaks.add(worldEdgeBoundsZoomBreak(style.strokeWidth, minimum))
    }
    if (this.interactionNodeStroke?.minimum) {
      const { minimum } = this.interactionNodeStroke
      const active = interactionStrokeNodeIds(snapshot.interaction)
      for (const { id, style } of snapshot.nodes)
        if (
          active.has(id) &&
          style.visible &&
          style.opacity > 0 &&
          style.strokeWidth > 0
        )
          breaks.add(minimum / style.strokeWidth)
    }
  }

  private hasAffineFitGeometry(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): boolean {
    // These native bodies, labels and straight paths have affine CSS-pixel sides.
    // Custom marks and zoom-dependent path, crossing and label effects use the
    // bounded measured search instead.
    if (
      this.visuals.hasResolvers() ||
      this.labelOptions.sizeToNode ||
      this.labelOptions.edgeLabelGap !== undefined ||
      snapshot.nodes.some((node) => node.style.badges?.length) ||
      (snapshot.edges.length > 0 && this.crossingOptions?.enabled) ||
      snapshot.labels.some(
        (label) => label.ownerType === 'edge' && label.pathAnchor
      )
    )
      return false
    // Each of these sizes splits the search, which measures the scene again.
    if (largestSizeZooms(snapshot).size > MAX_FIT_SIZES) return false
    const pairs = new Set<string>()
    for (const edge of snapshot.edges) {
      if (
        edge.sourceKey === edge.targetKey ||
        edge.route ||
        edge.sourceAnchor ||
        edge.targetAnchor ||
        edge.style.curved ||
        (edge.style.shape ?? 'line') !== 'line' ||
        edge.style.startMarker ||
        edge.style.endMarker ||
        (edge.directed && edge.style.arrow.end)
      )
        return false
      const key = JSON.stringify([edge.sourceKey, edge.targetKey].sort())
      if (pairs.has(key)) return false
      pairs.add(key)
    }
    return true
  }

  /** @internal */
  protected imageExportBounds(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    metrics: CanvasLabelMetricsCache,
    includeLabelHalo = false,
    layerIds?: ReadonlySet<string>,
    smallNodes?: readonly RenderNode[]
  ): ScreenBounds | null {
    const boxes = this.imageExportBoxes(
      snapshot,
      metrics,
      includeLabelHalo,
      layerIds,
      smallNodes
    )
    if (boxes.length === 0) return null
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    for (const box of boxes) {
      minX = Math.min(minX, box.minX)
      minY = Math.min(minY, box.minY)
      maxX = Math.max(maxX, box.maxX)
      maxY = Math.max(maxY, box.maxY)
    }
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) {
      throw new Error('Bitmap export geometry has non-finite bounds.')
    }
    return { minX, minY, maxX, maxY }
  }

  private imageExportBoxes(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    metrics: CanvasLabelMetricsCache,
    includeLabelHalo: boolean,
    layerIds?: ReadonlySet<string>,
    /**
     * The nodes before `withExactSize`. They add boxes for their smallest size,
     * so that the sides of all boxes are linear in the zoom.
     */
    smallNodes?: readonly RenderNode[]
  ): readonly ScreenBounds[] {
    const geometries = new EdgeShapes(snapshot),
      visuals = this.visuals.prepare(snapshot, geometries)
    const native = this.nativeSnapshot(snapshot, visuals)
    const scene = createSpatialScene(native, {
      geometries,
      resolveCrossings: this.resolveCrossings,
      ...(visuals
        ? {
            nodeBounds: this.visuals.nodeBounds(visuals),
            edgeBounds: new Map(
              [...visuals.edges].map(([key, entry]) => [key, entry.bounds])
            )
          }
        : {})
    })
    const boxes: ScreenBounds[] = []
    snapshot.nodes.forEach((node, index) => {
      if (!node.style.visible || node.style.opacity <= 0) return
      boxes.push(scene.nodeBounds.at(index))
      const small = smallNodes?.[index]
      if (small && nodeZoom(small, 0) > 0)
        boxes.push(
          nodeScreenBounds(
            small,
            worldToScreen(snapshot.viewport, node.position),
            0
          )
        )
    })
    snapshot.edges.forEach((edge, index) => {
      if (edge.style.visible && edge.style.opacity > 0) {
        const bounds = scene.edgeBounds.at(index)
        const padding =
          (this.crossingOptions?.enabled &&
          snapshot.viewport.zoom >= this.crossingOptions.minZoom
            ? this.crossingOptions.radius + this.crossingOptions.haloWidth + 1
            : 0) + (this.edgeFlow?.isEnabled() ? 6 : 0)
        boxes.push(
          padding === 0
            ? bounds
            : {
                minX: bounds.minX - padding,
                minY: bounds.minY - padding,
                maxX: bounds.maxX + padding,
                maxY: bounds.maxY + padding
              }
        )
      }
    })
    for (const layer of this.layers.bounds(snapshot, layerIds)) {
      const start = worldToScreen(snapshot.viewport, layer)
      const { zoom } = snapshot.viewport
      const { top = 0, right = 0, bottom = 0, left = 0 } = layer.margin ?? {}
      boxes.push({
        minX: start.x - left,
        minY: start.y - top,
        maxX: start.x + layer.width * zoom + right,
        maxY: start.y + layer.height * zoom + bottom
      })
    }
    const smallByKey = smallNodes && renderNodesByKey(smallNodes)
    let labelEnvelope = 0
    for (const label of resolveRenderLabelLayouts(
      native,
      metrics.createPass(),
      { ...this.labelOptions, mode: 'all' },
      geometries,
      scene.labelContext
    ).labels) {
      // The body that it is in has the same scale and is larger.
      if (label.scalesWithZoom) continue
      const extent = label.screenExtent ?? label.textLayout
      const halo = includeLabelHalo ? (label.haloWidth ?? 0) / 2 : 0
      const halfWidth = extent.width / 2 + halo,
        height = extent.height + halo * 2
      const box = {
        minX: label.screenPoint.x - halfWidth,
        maxX: label.screenPoint.x + halfWidth,
        minY: label.screenPoint.y - height / 2,
        maxY: label.screenPoint.y + height / 2
      }
      boxes.push(box)
      const small =
        label.ownerType === 'node' && label.layoutCenter === undefined
          ? smallByKey?.get(label.ownerKey)
          : undefined
      if (small && nodeZoom(small, 0) > 0) {
        const reach =
          label.rotation === undefined
            ? { x: 0, y: reachBelow(small) }
            : outsideLabelFrame(label.outward!, small, extent, 0, 0).border
        const scale = nodeZoom(small, 0) - snapshot.viewport.zoom
        boxes.push({
          minX: box.minX + reach.x * scale,
          maxX: box.maxX + reach.x * scale,
          minY: box.minY + reach.y * scale,
          maxY: box.maxY + reach.y * scale
        })
      }
      labelEnvelope = Math.max(labelEnvelope, halfWidth * 2, height)
    }
    if (this.labelOptions.mode !== 'placement') return boxes
    const extra =
      labelEnvelope * 1.5 +
      (this.labelOptions.placementGap ?? 4) +
      this.labelOptions.collisionPadding * 2
    return boxes.map((box) => ({
      minX: box.minX - extra,
      minY: box.minY - extra,
      maxX: box.maxX + extra,
      maxY: box.maxY + extra
    }))
  }

  getItemAnchor(
    item: GraphItemRef,
    viewport?: ViewportState
  ): GraphItemAnchor | undefined {
    const result = this.resolvePaintedItemAnchor(item, viewport)
    return result.status === 'visible' ? result.anchor : undefined
  }

  getItemLabels(item: GraphItemRef): readonly GraphItemLabel[] {
    const paint = this.lastNativePaint
    const { lastSnapshot } = this
    if (!paint || !lastSnapshot) return []
    if (paint.snapshot === lastSnapshot)
      return itemLabels(item, paint.labels, lastSnapshot.viewport)
    const moved = this.viewportRaster?.labelsOf(lastSnapshot)
    return moved
      ? itemLabels(item, moved.labels, lastSnapshot.viewport, moved)
      : []
  }

  /** Subclasses that override only getItemAnchor retain that geometry for consumers. */
  getItemAnchorResult(
    item: GraphItemRef,
    snapshot?: RenderSnapshot<NodeData, EdgeData>,
    viewport?: ViewportState
  ): GraphItemAnchorResult {
    // A subclass's legacy override may describe paint outside the native body.
    // Defer to it once via the shared resolver without making a visibility claim.
    if (this.getItemAnchor !== SlimCanvasGraphRenderer.prototype.getItemAnchor)
      return UNKNOWN_ANCHOR
    return this.resolvePaintedItemAnchor(
      item,
      snapshot?.viewport ?? viewport,
      snapshot
    )
  }

  private resolvePaintedItemAnchor(
    item: GraphItemRef,
    viewport?: ViewportState,
    expectedSnapshot?: RenderSnapshot<NodeData, EdgeData>
  ): GraphItemAnchorResult {
    const paint = this.lastNativePaint
    if (
      !paint ||
      paint.snapshot !== this.lastSnapshot ||
      this.resizePending ||
      !this.canvas ||
      (expectedSnapshot && expectedSnapshot !== paint.snapshot)
    )
      return UNKNOWN_ANCHOR
    const { snapshot, scene, visuals } = paint
    const view = snapshot.viewport
    if (
      view.width !== this.size.width ||
      view.height !== this.size.height ||
      (viewport &&
        (viewport.width !== view.width ||
          viewport.height !== view.height ||
          viewport.zoom !== view.zoom ||
          viewport.center.x !== view.center.x ||
          viewport.center.y !== view.center.y))
    )
      return UNKNOWN_ANCHOR

    const key = String(item.id)
    const hiddenBody = () =>
      paint.labels.some(
        (label) =>
          label.ownerType === item.type &&
          label.ownerKey === key &&
          label.style.visible &&
          label.text.length > 0 &&
          labelInViewport(label, view.width, view.height)
      )
        ? UNKNOWN_ANCHOR
        : HIDDEN_ANCHOR

    if (item.type === 'node') {
      const node = snapshot.nodes.find((candidate) => candidate.key === key)
      if (!node?.style.visible || node.style.opacity <= 0) return hiddenBody()
      if (visuals?.nodes.has(key)) return UNKNOWN_ANCHOR
      const anchor = visibleNodeAnchor(node, view, paint.styles?.nodes.get(key))
      return anchor
        ? { status: 'visible', anchor }
        : anchor === null
          ? hiddenBody()
          : UNKNOWN_ANCHOR
    }

    const index = snapshot.edges.findIndex((candidate) => candidate.key === key)
    const edge = snapshot.edges[index]
    if (!edge?.style.visible || edge.style.opacity <= 0) return hiddenBody()
    if (visuals?.edges.has(key) || scene?.crossingDisplays.has(key))
      return UNKNOWN_ANCHOR
    if (
      scene &&
      !paint.flow &&
      !scene.edgeBounds.shows(index, view.width, view.height)
    )
      return hiddenBody()

    const stroke = paint.styles?.edges.get(key)?.stroke ?? edge.style.stroke
    if (isTransparentEdgePaint(stroke)) {
      return paint.flow?.dots.some((dot) => dot.edgeKey === key)
        ? UNKNOWN_ANCHOR
        : hiddenBody()
    }
    const geometry = (scene?.geometries ?? resolveEdgeGeometries(snapshot)).get(
      key
    )
    if (!geometry) return UNKNOWN_ANCHOR
    if (edge.style.strokeWidth <= 0) {
      const markers =
        scene?.edgeMarkers.get(key) ??
        resolveEdgeMarkerGeometries(
          edge,
          geometry,
          snapshot.displayDetail?.arrows ?? true
        )
      return markers.length ? UNKNOWN_ANCHOR : hiddenBody()
    }
    if (edge.style.strokeDash?.length) return UNKNOWN_ANCHOR
    // A clipped centerline can miss while its stroke or an endpoint marker
    // still paints the viewport. An absent centerline is not absence of paint.
    const anchor = visibleEdgeAnchor(geometry, view)
    return anchor ? { status: 'visible', anchor } : UNKNOWN_ANCHOR
  }

  getCustomNodeBounds(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): ReadonlyMap<string, NonNullable<GraphRegionNode['bounds']>> {
    const visuals = this.visuals.prepare(
      snapshot,
      this.spatialScene(snapshot)?.geometries ?? resolveEdgeGeometries(snapshot)
    )
    return new Map(
      [...(visuals?.nodes ?? [])]
        .filter(([, entry]) => entry.replacesBody)
        .map(([key, entry]) => [key, entry.screenBounds])
    )
  }

  getCustomNodeSelectionBounds(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): ReadonlyMap<string, NonNullable<GraphRegionNode['bounds']>> {
    const visuals = this.visuals.prepare(
      snapshot,
      this.spatialScene(snapshot)?.geometries ?? resolveEdgeGeometries(snapshot)
    )
    return new Map(
      [...(visuals?.nodes ?? [])]
        .filter(
          ([, entry]) =>
            entry.replacesBody && entry.definition.selectionBounds !== undefined
        )
        .map(([key, entry]) => [key, this.visuals.selectionScreenBounds(entry)])
    )
  }

  pick(
    point: ScreenPoint,
    snapshot: RenderSnapshot<NodeData, EdgeData> | undefined = this
      .lastSnapshot ?? undefined,
    skip?: GraphPickFilter
  ): PickResult<NodeData, EdgeData> {
    const worldPoint =
      snapshot === undefined
        ? { x: point.x, y: point.y }
        : screenToWorld(snapshot.viewport, point)

    if (snapshot !== undefined) {
      if (this.labelOptions.pickable) {
        const label = this.pickLabel(point, snapshot, skip)
        if (label) return label
      }
      const quick = this.quickCandidates(snapshot, worldPoint)
      const scene = quick ? null : this.spatialScene(snapshot)
      const geometries = quick
        ? NO_GEOMETRIES
        : (scene?.geometries ?? resolveEdgeGeometries(snapshot))
      const visuals = this.visuals.prepare(snapshot, geometries)
      let nodeCandidates =
        quick?.nodes ??
        (scene === null
          ? snapshot.nodes
          : scene.nodes.query(point).map((index) => snapshot.nodes[index]))
      if (skip)
        nodeCandidates = nodeCandidates.filter(({ key }) => !skip('node', key))
      const { zoom } = snapshot.viewport
      const node =
        findPickedNode(nodeCandidates, worldPoint, (node, { x, y }) => {
          const custom = visuals?.nodes.get(node.key)
          // Bodies can be drawn smaller or larger than the zoom makes them. The
          // drawing of an app has no smallest size.
          const drawn = nodeZoom(node, zoom)
          const scale = zoom / drawn
          const point =
            custom && drawn > zoom ? { x, y } : { x: x * scale, y: y * scale }
          const bodyPoint = { x: x * scale, y: y * scale }
          return (
            this.visuals.containsNode(custom, node, point) ||
            (custom !== undefined &&
              !custom.replacesBody &&
              nodeContains(node, bodyPoint)) ||
            (node.style.badges !== undefined &&
              showsNodeVisuals(snapshot, node.id) &&
              badgesContain(node, bodyPoint))
          )
        }) ?? findNearestNode(nodeCandidates, worldPoint, zoom)

      if (node !== null) {
        return {
          type: 'node',
          screenPoint: point,
          worldPoint,
          distance: node.distance,
          nodeId: node.node.id,
          node: node.node
        }
      }
      const findEdges = (): readonly EdgeHit<EdgeData>[] => {
        const hits: EdgeHit<EdgeData>[] = []
        const edges = quick?.edges() ?? {
          source: snapshot.edges,
          native: this.nativeSnapshot(snapshot, visuals).edges,
          shape: (index: number) => geometries.get(snapshot.edges[index].key)
        }
        const edgeCandidates =
          scene === null ? edges.source.keys() : scene.edges.query(point)
        for (const index of edgeCandidates) {
          const edge = edges.native[index]
          const custom = visuals?.edges.get(edge.key)
          if (
            !edge.style.visible ||
            edge.style.opacity <= 0 ||
            (edge.style.strokeWidth <= 0 &&
              !custom &&
              edge.style.startMarker === undefined &&
              edge.style.endMarker === undefined)
          )
            continue
          const geometry = edges.shape(index)
          if (geometry === undefined) continue
          const crossing = scene?.crossingDisplays.get(edge.key)
          const crossingHit =
            crossing !== undefined &&
            this.crossingContains?.(crossing, point, edge.style.strokeWidth)
          const markerHit =
            !custom &&
            (
              scene?.edgeMarkers.get(edge.key) ??
              resolveEdgeMarkerGeometries(
                edge,
                geometry,
                snapshot.displayDetail?.arrows ?? true
              )
            ).some((marker) => edgeMarkerContains(marker, point))
          const next = custom
            ? this.visuals.hitEdge(custom, point)
            : markerHit || crossingHit
              ? 0
              : edge.style.strokeWidth > 0
                ? distanceToEdgePath(point, geometry)
                : Infinity
          if (
            next !== null &&
            (custom || next <= Math.max(6, edge.style.strokeWidth / 2))
          )
            hits.push({ edge: edges.source[index], distance: next })
        }
        return hits
      }
      let picked: RenderEdge<EdgeData> | null = null
      let distance = Number.POSITIVE_INFINITY
      const known = this.edgesAtPoint
      const hits =
        skip &&
        known?.snapshot === snapshot &&
        known.point.x === point.x &&
        known.point.y === point.y
          ? known.hits
          : findEdges()
      if (skip && known?.hits !== hits) {
        this.edgesAtPoint = { snapshot, point: { ...point }, hits }
        queueMicrotask(() => (this.edgesAtPoint = null))
      }
      for (const hit of hits)
        if (hit.distance <= distance && !skip?.('edge', hit.edge.key)) {
          picked = hit.edge
          distance = hit.distance
        }
      if (picked !== null) {
        return {
          type: 'edge',
          edgeId: picked.id,
          edge: picked,
          screenPoint: point,
          worldPoint,
          distance: distance / snapshot.viewport.zoom
        }
      }
    }

    return {
      type: 'canvas',
      screenPoint: point,
      worldPoint
    }
  }

  /**
   * The few items near a point, without a scene for this camera. Null if that
   * scene exists already, or if anything but the built-in shapes can be hit.
   */
  private quickCandidates(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    worldPoint: WorldPoint
  ) {
    if (
      snapshot.nodes.length + snapshot.edges.length < MIN_REUSED_ITEMS ||
      !isPreparedRenderSnapshot(snapshot) ||
      this.cachedScene?.snapshot === snapshot ||
      this.crossingOptions?.enabled ||
      this.visuals.drawsEdges() ||
      // The pointer hits exactly the box of a measured card.
      (this.visuals.hasResolvers() &&
        !snapshot.nodes.every(
          ofBuiltInBox(this.visuals.prepare(snapshot, NO_GEOMETRIES))
        ))
    )
      return null
    const found = largeGraphTools()?.pickCandidates(
      snapshot,
      worldPoint,
      this.nativeEdgeStroke?.minimum ?? 0
    )
    if (!found) return null
    const nodes = recordChanges(snapshot.nodes)
    return {
      nodes: found.nodes.map(
        (place) => nodes.changed.get(place) ?? nodes.base[place]
      ),
      edges: () => {
        const { edgeAt, shapeAt } = createEdgeShaper(snapshot)
        const source = found.edges.map(edgeAt)
        return {
          source,
          native:
            this.nativeEdgeStroke?.scale(source, snapshot.viewport.zoom) ??
            source,
          shape: (index: number) => shapeAt(found.edges[index])
        }
      }
    }
  }

  /** Explicit label inspection; ordinary pick remains opt-in via labels.pickable. */
  pickLabel(
    point: ScreenPoint,
    snapshot: RenderSnapshot<NodeData, EdgeData> | undefined = this
      .lastSnapshot ?? undefined,
    skip?: GraphPickFilter
  ): LabelPickResult<NodeData, EdgeData> | null {
    this.assertActive()
    if (!snapshot || !this.context || !this.canvas) return null
    if (
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      point.x < 0 ||
      point.y < 0 ||
      point.x > snapshot.viewport.width ||
      point.y > snapshot.viewport.height
    )
      return null
    let labels =
      this.resolvedLabels?.snapshot === snapshot &&
      this.resolvedLabels.crossingPolicy === this.crossingOptions
        ? this.resolvedLabels.labels
        : undefined
    if (!labels) {
      const context = this.context
      const scene = this.spatialScene(snapshot)
      const geometries = scene?.geometries ?? resolveEdgeGeometries(snapshot)
      const native = this.nativeSnapshot(
        snapshot,
        this.visuals.prepare(snapshot, geometries)
      )
      const metrics = (this.labelMetrics ??= new CanvasLabelMetricsCache(
        context,
        this.canvas
      ))
      context.save()
      try {
        labels = resolveRenderLabelLayouts(
          native,
          metrics.createPass(true),
          this.labelOptions,
          geometries,
          scene?.labelContext
        ).labels
      } finally {
        context.restore()
      }
    }
    return pickRenderLabel(
      point,
      snapshot,
      skip
        ? labels.filter(({ ownerType, ownerKey }) => !skip(ownerType, ownerKey))
        : labels
    )
  }

  /**
   * Computes the shapes of a picture that is about to be drawn.
   *
   * @internal
   */
  prepare(snapshot: RenderSnapshot<NodeData, EdgeData>): void {
    this.spatialScene(snapshot)
  }

  /** @internal */
  protected spatialScene(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): SpatialScene | null {
    const prepared = isPreparedRenderSnapshot(snapshot)
    if (!prepared) {
      this.cachedScene = null
      if (
        !this.crossingOptions?.enabled &&
        !this.edgeFlow?.isEnabled() &&
        !this.styleTransitions
      )
        return null
    }
    if (
      this.cachedScene?.snapshot === snapshot &&
      this.cachedScene.crossingPolicy === this.crossingOptions
    )
      return this.cachedScene.scene
    const geometries = new EdgeShapes(snapshot)
    const visuals = this.visuals.prepare(snapshot, geometries)
    const scene = createSpatialScene(this.nativeSnapshot(snapshot, visuals), {
      geometries,
      resolveCrossings: this.resolveCrossings,
      ...(visuals
        ? {
            nodeBounds: this.visuals.nodeBounds(visuals),
            edgeBounds: new Map(
              [...visuals.edges].map(([key, entry]) => [key, entry.bounds])
            )
          }
        : {})
    })
    if (prepared)
      this.cachedScene = {
        snapshot,
        scene,
        crossingPolicy: this.crossingOptions
      }
    return scene
  }

  /**
   * Native paint geometry shared by drawing, placement, picking and export.
   *
   * @internal
   */
  protected nativeSnapshot(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
  ): RenderSnapshot<NodeData, EdgeData> {
    if (!this.nativeEdgeStroke && !this.interactionNodeStroke) return snapshot
    const cached = this.nativeSnapshots.get(snapshot)
    if (cached?.visuals === visuals) return cached.snapshot
    const zoom = snapshot.viewport.zoom
    const edges =
      this.nativeEdgeStroke?.scale(
        snapshot.edges,
        zoom,
        (edge) => visuals?.edges.has(edge.key) ?? false
      ) ?? snapshot.edges
    let nodes = snapshot.nodes
    if (this.interactionNodeStroke) {
      const active = interactionStrokeNodeIds(snapshot.interaction)
      nodes = this.interactionNodeStroke.scale(
        nodes,
        zoom,
        (node) =>
          !active.has(node.id) ||
          (visuals?.nodes.get(node.key)?.replacesBody ?? false)
      )
    }
    const native =
      edges === snapshot.edges && nodes === snapshot.nodes
        ? snapshot
        : { ...snapshot, edges, nodes }
    if (isPreparedRenderSnapshot(snapshot))
      this.nativeSnapshots.set(snapshot, { visuals, snapshot: native })
    return native
  }

  /**
   * Whether edge shapes of an earlier camera may be moved instead of resolved.
   * Anything that reads screen-space edges in this frame needs the full scene.
   */
  private canMoveEdges(snapshot: RenderSnapshot<NodeData, EdgeData>): boolean {
    return (
      isPreparedRenderSnapshot(snapshot) &&
      !this.edgeFlow &&
      !this.styleTransitions &&
      !this.crossingOptions?.enabled &&
      !this.visuals.drawsEdges() &&
      this.interactionNodeStroke === undefined &&
      !labelsUseEdges(snapshot.labels, this.labelOptions)
    )
  }

  private nativeStrokeWidth(width: number, zoom: number): number {
    return this.nativeEdgeStroke
      ? Math.max(this.nativeEdgeStroke.minimum, width * zoom)
      : width
  }

  /**
   * Resolves crossing jumps for a scene. Absent without crossing support.
   *
   * @internal
   */
  protected resolveCrossings: SceneCrossingResolver | undefined

  /** @internal */
  protected crossingContains?(
    crossing: EdgeCrossingDisplay,
    point: ScreenPoint,
    strokeWidth: number
  ): boolean

  /**
   * Draws an edge with crossing jumps or moving dots on top of its stroke.
   *
   * @internal
   */
  protected drawDecoratedEdge?(
    context: CanvasRenderingContext2D,
    edge: RenderEdge<EdgeData>,
    geometry: EdgePathGeometry,
    markers: readonly EdgeMarkerGeometry[],
    crossing: EdgeCrossingDisplay | undefined,
    flowDots: readonly EdgeFlowDot[] | undefined,
    stroke: string
  ): void

  private drawEdge(
    painter: CanvasItemPainter,
    edge: RenderEdge<EdgeData>,
    geometry: EdgePathGeometry | undefined,
    arrows: boolean,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null,
    resolvedMarkers?: readonly EdgeMarkerGeometry[],
    crossing?: EdgeCrossingDisplay,
    flowDots?: readonly EdgeFlowDot[],
    paintStroke?: string
  ): void {
    if (
      !edge.style.visible ||
      edge.style.opacity <= 0 ||
      geometry === undefined
    ) {
      return
    }

    const custom = visuals?.edges.get(edge.key)
    if (custom) {
      this.drawings++
      painter.isolated((context) => this.visuals.drawEdge(context, custom))
      return
    }

    const markers =
      resolvedMarkers ?? resolveEdgeMarkerGeometries(edge, geometry, arrows)
    if (crossing === undefined && !flowDots?.length) {
      painter.edge(
        edge.style,
        edge.style.strokeWidth,
        strokedEdgeGeometry(
          geometry,
          markers,
          edge.style.strokeWidth,
          1,
          edge.style.opacity
        ),
        markers,
        1,
        paintStroke
      )
      return
    }
    if (edge.style.strokeWidth <= 0 && markers.length === 0) return
    painter.isolated((context) =>
      this.drawDecoratedEdge?.(
        context,
        edge,
        geometry,
        markers,
        crossing,
        flowDots,
        paintStroke ?? edge.style.stroke
      )
    )
  }

  private drawNode(
    painter: CanvasItemPainter,
    center: ScreenPoint,
    zoom: number,
    node: RenderNode<NodeData>,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null,
    paint: Readonly<{ fill?: string; stroke?: string }> | undefined,
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): void {
    if (!node.style.visible || node.style.opacity <= 0) {
      return
    }

    const custom = visuals?.nodes.get(node.key)
    if (!custom?.replacesBody)
      painter.node(node, center, zoom, custom?.bodyPaint ?? paint)
    if (custom) {
      this.drawings++
      painter.isolated((context) => this.visuals.drawNode(context, custom))
    }
    if (hasNodeDecorations(node.style))
      painter.isolated((context) =>
        this.decorations.paint(
          context,
          snapshot,
          node,
          center,
          custom?.replacesBody
            ? custom.context.snapshot.viewport.zoom
            : nodeZoom(node, zoom),
          custom === undefined
        )
      )
  }

  private applyCanvasSize(ratio = this.effectivePixelRatio()): void {
    if (this.canvas === null || this.context === null) {
      return
    }

    const width = Math.max(1, Math.round(this.size.width * ratio))
    const height = Math.max(1, Math.round(this.size.height * ratio))

    if (
      this.canvasPixelRatio !== ratio ||
      this.canvas.width !== width ||
      this.canvas.height !== height
    ) {
      // Reassigning an unchanged canvas dimension would clear its backing store,
      // which holds the picture that the next interaction change fades from.
      this.invalidateViewportRaster()
      this.shownSnapshot = null
      this.lastNativePaint = null
      this.canvas.width = width
      this.canvas.height = height
    } else if (!this.lastNativePaint?.rasterEligible)
      this.lastNativePaint = null
    this.canvas.style.width = `${this.size.width}px`
    this.canvas.style.height = `${this.size.height}px`
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.canvasPixelRatio = ratio
    this.resizePending = false
  }

  private invalidateViewportRaster(): void {
    this.viewportRaster?.clear()
    if (this.lastNativePaint) this.lastNativePaint.rasterEligible = false
  }

  /** @internal */
  protected effectivePixelRatio(): number {
    const ratio =
      this.pixelRatio?.() ??
      this.container?.ownerDocument?.defaultView?.devicePixelRatio ??
      globalThis.devicePixelRatio ??
      1

    return fitCanvasPixelRatio(
      Number.isFinite(ratio) && ratio > 0 ? ratio : 1,
      this.size
    )
  }

  /** @internal */
  protected assertActive(): void {
    if (this.destroyed) {
      throw new Error('CanvasGraphRenderer has been destroyed.')
    }
  }
}

const isCardNode = <N, E>(
  visuals: ResolvedCanvasVisuals<N, E> | null,
  key: string
) => largeGraphTools()?.isCard(visuals, key) === true

const ofBuiltInBox =
  <N, E>(visuals: ResolvedCanvasVisuals<N, E> | null) =>
  ({ key, boundary }: RenderNode<N>) =>
    !visuals?.nodes.has(key) ||
    (boundary === 'rectangle' && isCardNode(visuals, key))

const onlyCards = <N, E>(visuals: ResolvedCanvasVisuals<N, E> | null) =>
  visuals !== null &&
  [...visuals.nodes.keys()].every((key) => isCardNode(visuals, key))

function createImageNodeFilter<NodeData>() {
  return createRecordFilter<RenderNode<NodeData>>(
    ({ style }) => style.image !== undefined
  )
}

function canvasWorldStroke(
  options: WorldStrokeOptions | undefined,
  name: string
) {
  if (options === undefined) return undefined
  const suppliedMinimum = options.minPixels
  const minimum = suppliedMinimum === undefined ? 0 : suppliedMinimum
  return {
    minimum,
    scale: createWorldStrokeScaler({ minPixels: minimum }, name)!
  }
}

function interactionStrokeNodeIds(interaction: RenderSnapshot['interaction']) {
  return new Set([
    ...interaction.selectedNodeIds,
    ...interaction.highlightedNodeIds,
    interaction.hoveredNodeId,
    interaction.focusedNodeId,
    interaction.draggingNodeId
  ])
}

const MAX_FIT_SIZES = 8

/** Where nodes stop to grow, so that their sides bend there. */
function largestSizeZooms({ nodes }: RenderSnapshot): Set<number> {
  const zooms = new Set(nodes.map(largestSizeZoom))
  zooms.delete(Infinity)
  return zooms
}

/** Nodes that no smallest size enlarges, as a fit needs them. */
function withExactSize<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): RenderSnapshot<NodeData, EdgeData> {
  return {
    ...snapshot,
    nodes: snapshot.nodes.map((node) => ({
      ...node,
      style: { ...node.style, minSize: 0 }
    }))
  }
}

function fitNodeBodySpan(
  snapshot: RenderSnapshot,
  origin: WorldPoint
): ViewportSize {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const node of snapshot.nodes) {
    if (!(node.style.visible && node.style.opacity > 0)) continue
    // Without a proportion to the zoom, only the center is sure to be there.
    const { x, y } =
      largestSizeZoom(node) < Infinity ? { x: 0, y: 0 } : nodeExtent(node)
    const dx = node.position.x - origin.x
    const dy = node.position.y - origin.y
    minX = Math.min(minX, dx - x)
    minY = Math.min(minY, dy - y)
    maxX = Math.max(maxX, dx + x)
    maxY = Math.max(maxY, dy + y)
  }
  const lowerSpan = (min: number, max: number) => {
    const span = max - min
    if (!Number.isFinite(span)) return 0
    // Round the necessary span down, allowing for the floating-point
    // operations in the world-to-screen bounds measured later.
    return Math.max(
      0,
      span - 16 * Number.EPSILON * Math.max(Math.abs(min), Math.abs(max))
    )
  }
  return { width: lowerSpan(minX, maxX), height: lowerSpan(minY, maxY) }
}

/** Options shared by both Canvas renderers. */
export interface SlimCanvasGraphRendererOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly pixelRatio?: () => number
  readonly labels?: AutomaticLabelOptions
  /**
   * Milliseconds in which hover, focus, selection and highlight changes fade
   * in. Default 140, `0` turns it off. Graphs with more than 2,000 nodes and
   * edges change at once, and so does every graph for people who prefer
   * reduced motion.
   */
  readonly interactionFadeMs?: number
  /** Interpret native edge stroke widths as world units, with an optional CSS-pixel floor. */
  readonly worldEdgeStroke?: WorldStrokeOptions
  /** Interpret native outlines of selected, highlighted, hovered, focused and dragged nodes as world units. */
  readonly worldInteractionNodeStroke?: WorldStrokeOptions
  readonly visuals?: CanvasVisualsOptions<NodeData, EdgeData>
  /**
   * Loads the images that node styles name with `image`. Pass your own cache
   * to share it, to change its limits or to load images in your own way. You
   * dispose of it. Omitted: the renderer keeps up to 1,000 images.
   */
  readonly images?: CanvasImageCache
  /**
   * Also show node images from servers that do not let other websites read them
   * (CORS), such as an internal server with photos. A PNG, SVG or PDF leaves
   * these images out and lists them in `assetFallbacks`. A video cannot be
   * recorded with them. Default false. With your own `images`, set
   * `withoutCors` there instead.
   */
  readonly imagesWithoutCors?: boolean
}

export interface AutomaticLabelOptions
  extends LabelPlacementOptions, NodeLabelPresentationOptions {
  readonly pickable?: boolean
  readonly mode?: 'all' | 'automatic' | 'placement'
  /** Scale native node and edge labels with zoom. Takes precedence over sizeToNode. */
  readonly worldSize?: WorldLabelSizeOptions
  readonly collisionPadding?: number
  readonly showEdgeLabels?: boolean
}

interface ResolvedAutomaticLabelOptions extends AutomaticLabelOptions {
  readonly minZoom: number | undefined
  readonly collisionPadding: number
  readonly showEdgeLabels: boolean
}

export function releaseScratchCanvas(canvas: HTMLCanvasElement): void {
  // Drop the temporary bitmap even when a custom drawing callback retains
  // the detached context. Encoded output already owns its independent bytes.
  canvas.width = 0
  canvas.height = 0
}

export function createCanvas(container: HTMLElement): HTMLCanvasElement {
  const document = container.ownerDocument ?? globalThis.document

  if (document === undefined) {
    throw new Error('CanvasGraphRenderer requires a document.')
  }

  return document.createElement('canvas')
}

function validateSize(size: ViewportSize): void {
  if (
    typeof size.width !== 'number' ||
    typeof size.height !== 'number' ||
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width <= 0 ||
    size.height <= 0
  ) {
    throw new Error(
      'CanvasGraphRenderer size must have positive finite width and height.'
    )
  }
}

function findPickedNode<NodeData>(
  nodes: readonly RenderNode<NodeData>[],
  worldPoint: ScreenPoint,
  contains: (node: RenderNode<NodeData>, point: ScreenPoint) => boolean
): { readonly node: RenderNode<NodeData>; readonly distance: number } | null {
  // The scene index preserves snapshot order, which is also the paint order.
  for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index]
    if (!node.style.visible || node.style.opacity <= 0) {
      continue
    }

    const x = worldPoint.x - node.position.x
    const y = worldPoint.y - node.position.y
    if (contains(node, { x, y })) return { node, distance: Math.hypot(x, y) }
  }
  return null
}

/**
 * The closest of the small nodes near a point. Without this, a node that is
 * drawn with a few pixels could hardly be hit, because its edges are closer.
 */
function findNearestNode<NodeData>(
  nodes: readonly RenderNode<NodeData>[],
  worldPoint: ScreenPoint,
  zoom: number
): { readonly node: RenderNode<NodeData>; readonly distance: number } | null {
  let nearest: { node: RenderNode<NodeData>; distance: number } | null = null
  for (const node of nodes) {
    if (!node.style.visible || node.style.opacity <= 0) continue
    const x = worldPoint.x - node.position.x
    const y = worldPoint.y - node.position.y
    const extent = nodeExtent(node)
    const scale = nodeZoom(node, zoom)
    const margin = MIN_NODE_HIT_SIZE / 2 - Math.min(extent.x, extent.y) * scale
    if (!(margin > 0) || !(extent.x > 0 && extent.y > 0)) continue
    const outside = Math.hypot(
      Math.max(0, Math.abs(x) * zoom - extent.x * scale),
      Math.max(0, Math.abs(y) * zoom - extent.y * scale)
    )
    const distance = Math.hypot(x, y)
    // Of two equally close nodes, the later one is on top.
    if (outside <= margin && distance <= (nearest?.distance ?? Infinity))
      nearest = { node, distance }
  }
  return nearest
}

/**
 * The ids of the labels that automatic placement shows for this snapshot. Text
 * widths are estimated, so the result can differ from a drawn Canvas.
 */
export function resolveVisibleLabelIds<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  options: AutomaticLabelOptions = {}
): readonly (string | number)[] {
  return resolveRenderLabelLayouts(
    snapshot,
    estimateLabelTextMetrics,
    options
  ).labels.map((label) => label.id)
}

function resolveLabelOptions(
  options: AutomaticLabelOptions | undefined
): ResolvedAutomaticLabelOptions {
  return {
    ...options,
    // Omitted, the label layout picks both. It also looks at the size of the
    // nodes, and tells merged edges from ordinary ones.
    minZoom: isFiniteNonNegative(options?.minZoom)
      ? options.minZoom
      : undefined,
    edgeMinZoom:
      options?.edgeMinZoom === undefined
        ? undefined
        : finiteNonNegative(options.edgeMinZoom, 1),
    collisionPadding: finiteNonNegative(options?.collisionPadding, 3),
    showEdgeLabels: options?.showEdgeLabels ?? true,
    haloWidth: optionalNonNegative(options?.haloWidth, 'labels.haloWidth'),
    nodeGap: optionalNonNegative(options?.nodeGap, 'labels.nodeGap'),
    edgeLabelGap: optionalNonNegative(
      options?.edgeLabelGap,
      'labels.edgeLabelGap'
    ),
    sizeToNode: resolveNodeLabelSize(options?.sizeToNode) ?? undefined
  }
}

function isFiniteNonNegative(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0
}

function finiteNonNegative(
  value: number | undefined,
  fallback: number
): number {
  return isFiniteNonNegative(value) ? value : fallback
}
