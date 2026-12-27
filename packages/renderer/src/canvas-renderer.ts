import { emBoxAnchor } from './label-layout.js'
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
  addWorldLabelFitZoomBreaks,
  labelsUseEdges,
  resolveRenderLabelLayouts,
  estimateLabelTextMetrics,
  resolveLabelHaloWidth,
  resolveNodeLabelSize,
  type NodeLabelPresentationOptions,
  type PositionedRenderLabel,
  type WorldLabelSizeOptions
} from './label-rendering.js'
import {
  createWorldStrokeScaler,
  type WorldStrokeOptions
} from './world-strokes.js'
import {
  InteractionFade,
  MAX_FADE_ITEMS,
  sameFrame
} from './interaction-fade.js'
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
  GraphRenderFrame,
  GraphRendererFrameCapability
} from './contract.js'
import {
  CameraScene,
  MIN_REUSED_EDGES,
  MovedViewport,
  type MovedEdges
} from './camera-scene.js'
import { largeGraphTools } from './large-graphs.js'
import {
  createRecordFilter,
  differentEdges,
  differentPlaces,
  eachInOrder,
  recordChanges
} from './record-changes.js'
import {
  addChangedLabels,
  labelPaintBounds,
  RepaintArea
} from './repaint-area.js'
import { CanvasItemPainter } from './item-painter.js'
import { CanvasLabelMetricsCache } from './canvas-label-metrics.js'
import { isTransparentEdgePaint } from './edge-paths.js'
import type {
  ResolvedEdgeCrossingOptions,
  EdgeCrossingReport,
  EdgeCrossingDisplay
} from './edge-crossings.js'
import {
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry,
  edgeMarkerContains,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import type {
  LabelPlacementOptions,
  LabelPlacementReport
} from './label-placement.js'
import { isPreparedRenderSnapshot } from './immutable-snapshot.js'
import {
  CanvasViewportRaster,
  MIN_VIEWPORT_RASTER_ITEMS
} from './viewport-raster.js'
import {
  createSpatialScene,
  edgeScreenBounds,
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
import type { ScreenBounds } from './spatial-scene.js'
import type {
  GraphImageAssetFallback,
  GraphRenderer,
  RenderedFitOptions,
  GraphItemRef,
  GraphItemAnchor,
  GraphItemAnchorResult,
  GraphItemLabel,
  PickResult,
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
  distanceToEdgePath,
  renderNodesByKey,
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'

const NO_MARKERS: readonly EdgeMarkerGeometry[] = Object.freeze([])
const NO_GEOMETRIES: ReadonlyMap<string, EdgePathGeometry> = new Map()
// One more placement after the drawing has rested, longer than the 12 ms that a
// moving frame may spend.
const LABEL_RETRY_DELAY_MS = 100
const LABEL_RETRY_MS = 60
/** With more changed nodes and edges than this, everything is painted. */
const MAX_PARTIAL_PAINT_ITEMS = 2_000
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
  private readonly viewportRaster = new CanvasViewportRaster()
  private readonly interactionFade: InteractionFade
  /** What the canvas shows, or fades to, until the next paint or resize. */
  private shownSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  /** Something besides the snapshot changed, such as a loaded image. */
  private repaintAll = true
  private readonly cameraScene = new CameraScene<NodeData, EdgeData>()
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
      options.images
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
    this.shownSnapshot = null
    this.retryingLabels = false
    this.viewportRaster.clear()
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
    this.cameraScene.clear()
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
    this.interactionFade.capture(surface, this.shownSnapshot, snapshot)
    const shown = this.shownSnapshot
    this.shownSnapshot = null
    const rasterEligible =
      snapshot.nodes.length + snapshot.edges.length >=
        MIN_VIEWPORT_RASTER_ITEMS &&
      !capability &&
      !this.crossingOptions?.enabled &&
      this.labelOptions.worldSize === undefined &&
      this.nativeEdgeStroke === undefined &&
      this.interactionNodeStroke === undefined &&
      !this.layers.hasEnabledLayers() &&
      !this.visuals.hasResolvers() &&
      isPreparedRenderSnapshot(snapshot)
    if (
      rasterEligible &&
      this.lastNativePaint?.rasterEligible &&
      this.viewportRaster.preview(
        surface,
        context,
        this.lastNativePaint.snapshot,
        snapshot,
        () => this.invalidateLayers()
      )
    )
      return

    this.viewportRaster.clear()
    const metrics = (this.labelMetrics ??= new CanvasLabelMetricsCache(
      this.context,
      this.canvas
    ))
    const last = this.lastNativePaint
    const before =
      shown !== null && shown === last?.snapshot && !this.repaintAll
        ? last
        : null
    this.repaintAll = false
    let painted: ReturnType<typeof this.paintSnapshot>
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
        before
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
    const resolveScene = () =>
      painted.moved ? this.spatialScene(snapshot) : painted.scene
    this.lastNativePaint = {
      snapshot,
      get scene() {
        return resolveScene()
      },
      visuals: painted.visuals,
      labels: painted.labels,
      styles: painted.styles,
      flow: painted.flow,
      rasterEligible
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
      offset?: number
      assets?: 'fallback' | 'error'
      flow?: EdgeFlowCapture
      live?: boolean
      frame?: GraphRenderFrame
      styleSample?: StylePaintSample | null
      /** What the canvas shows, if all of it can stay that does not change. */
      before?: {
        readonly snapshot: RenderSnapshot<NodeData, EdgeData>
        readonly labels: readonly PositionedRenderLabel[]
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
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
  } {
    let report: LabelPlacementReport | null = null
    let paintedLabels: readonly PositionedRenderLabel[] = []
    const width = snapshot.viewport.width
    const height = snapshot.viewport.height

    const movable = options.live === true && this.canMoveEdges(snapshot)
    const moved = movable
      ? this.cameraScene.move(snapshot, (strokeWidth) =>
          this.nativeStrokeWidth(strokeWidth, snapshot.viewport.zoom)
        )
      : null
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

    context.save()
    try {
      const partial =
        moved &&
        options.before &&
        canKeepPicture(options.before.snapshot, snapshot) &&
        !this.layers.hasEnabledLayers()
          ? {
              area: new RepaintArea(width, height, options.ratio),
              labels: layoutLabels(snapshot, NO_GEOMETRIES, null)
            }
          : null
      const area =
        partial &&
        this.addChanges(partial.area, options.before!.snapshot, snapshot) &&
        addChangedLabels(
          partial.area,
          options.before!.labels,
          partial.labels.labels
        ) &&
        !partial.area.isLarge
          ? partial.area
          : null
      area?.clip(context)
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
        context.fillRect(0, 0, width, height)
      }

      this.layers.drawCanvas('background', context, snapshot, options.layerIds)
      const scene = moved ? null : this.spatialScene(snapshot)
      if (movable && scene) this.cameraScene.remember(snapshot, scene)
      const geometries = moved
        ? NO_GEOMETRIES
        : (scene?.geometries ?? resolveEdgeGeometries(snapshot))
      const visuals = moved ? null : this.visuals.prepare(snapshot, geometries)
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
      const painter = new CanvasItemPainter(context)
      painter.begin()
      if (moved) this.drawMovedEdges(painter, snapshot, moved, arrows, area)
      else
        native.edges.forEach((edge, index) => {
          if (
            scene === null ||
            inViewport(
              flow
                ? {
                    minX: scene.edgeBounds[index].minX - 6,
                    minY: scene.edgeBounds[index].minY - 6,
                    maxX: scene.edgeBounds[index].maxX + 6,
                    maxY: scene.edgeBounds[index].maxY + 6
                  }
                : scene.edgeBounds[index],
              width,
              height
            )
          ) {
            this.drawEdge(
              painter,
              edge,
              geometries.get(edge.key),
              arrows,
              visuals,
              scene
                ? (scene.edgeMarkers.get(edge.key) ?? NO_MARKERS)
                : undefined,
              scene?.crossingDisplays.get(edge.key),
              flowDots?.get(edge.key),
              styles?.edges.get(edge.key)?.stroke
            )
          }
        })
      painter.end()

      this.layers.drawCanvas('underlay', context, snapshot, options.layerIds)
      const project = createScreenProjector(snapshot.viewport)
      painter.begin()
      native.nodes.forEach((node, index) => {
        if (
          scene !== null &&
          !inViewport(scene.nodeBounds[index], width, height)
        )
          return
        const center = project(node.position)
        if (moved) {
          const bounds = nodeScreenBounds(node, center, snapshot.viewport.zoom)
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
      })
      painter.end()

      this.layers.drawCanvas('decoration', context, snapshot, options.layerIds)
      const resolved =
        partial?.labels ?? layoutLabels(native, geometries, scene)
      report = resolved.placementReport
      paintedLabels = resolved.labels
      const behind = this.layers.labelBackground(snapshot, options.layerIds)
      for (const label of resolved.labels)
        if (
          labelInViewport(label, width, height) &&
          (!area || area.touches(labelPaintBounds(label)))
        )
          this.drawLabel(context, label, behind(label))
      this.layers.drawCanvas('overlay', context, snapshot, options.layerIds)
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
        visuals
      }
    } catch (error) {
      report = null
      throw error
    } finally {
      context.restore()
    }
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
    const geometries = resolveEdgeGeometries(snapshot),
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
      boxes.push(scene.nodeBounds[index])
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
        const bounds = scene.edgeBounds[index]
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
    return paint && paint.snapshot === this.lastSnapshot
      ? itemLabels(item, paint.labels, paint.snapshot.viewport)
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
      !inViewport(scene.edgeBounds[index], view.width, view.height)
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
      .lastSnapshot ?? undefined
  ): PickResult<NodeData, EdgeData> {
    const worldPoint =
      snapshot === undefined
        ? { x: point.x, y: point.y }
        : screenToWorld(snapshot.viewport, point)

    if (snapshot !== undefined) {
      if (this.labelOptions.pickable) {
        const label = this.pickLabel(point, snapshot)
        if (label) return label
      }
      const quick = this.quickCandidates(snapshot, worldPoint)
      const scene = quick ? null : this.spatialScene(snapshot)
      const geometries = quick
        ? NO_GEOMETRIES
        : (scene?.geometries ?? resolveEdgeGeometries(snapshot))
      const visuals = this.visuals.prepare(snapshot, geometries)
      const nodeCandidates =
        quick?.nodes ??
        (scene === null
          ? snapshot.nodes
          : scene.nodes.query(point).map((index) => snapshot.nodes[index]))
      const { zoom } = snapshot.viewport
      const node =
        findPickedNode(nodeCandidates, worldPoint, (node, { x, y }) => {
          const custom = visuals?.nodes.get(node.key)
          // Built-in bodies can be drawn larger than the zoom makes them.
          const scale = zoom / nodeZoom(node, zoom)
          const point = { x: x * scale, y: y * scale }
          return (
            this.visuals.containsNode(
              custom,
              node,
              custom ? { x, y } : point
            ) ||
            (custom !== undefined &&
              !custom.replacesBody &&
              nodeContains(node, point)) ||
            (node.style.badges !== undefined &&
              showsNodeVisuals(snapshot, node.id) &&
              badgesContain(node, point))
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
      let picked: RenderEdge<EdgeData> | null = null
      let distance = Number.POSITIVE_INFINITY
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
          next <= distance &&
          (custom || next <= Math.max(6, edge.style.strokeWidth / 2))
        ) {
          picked = edges.source[index]
          distance = next
        }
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
      snapshot.nodes.length + snapshot.edges.length < MIN_REUSED_EDGES ||
      !isPreparedRenderSnapshot(snapshot) ||
      this.cachedScene?.snapshot === snapshot ||
      this.crossingOptions?.enabled ||
      this.visuals.hasResolvers()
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
      .lastSnapshot ?? undefined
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
    return pickRenderLabel(point, snapshot, labels)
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
    const geometries = resolveEdgeGeometries(snapshot)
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
      !this.visuals.hasResolvers() &&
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
   * Adds what the nodes and edges that differ cover in both snapshots. Returns
   * false if they cannot be compared.
   */
  private addChanges(
    area: RepaintArea,
    before: RenderSnapshot<NodeData, EdgeData>,
    after: RenderSnapshot<NodeData, EdgeData>
  ): boolean {
    const nodes = [
      recordChanges(before.nodes),
      recordChanges(after.nodes)
    ] as const
    const nodePlaces = differentPlaces(...nodes)
    const edgePlaces =
      nodePlaces &&
      differentEdges(
        nodes,
        [recordChanges(before.edges), recordChanges(after.edges)],
        nodePlaces
      )
    if (
      !edgePlaces ||
      nodePlaces.size + edgePlaces.size > MAX_PARTIAL_PAINT_ITEMS
    )
      return false
    const project = createScreenProjector(after.viewport)
    const { zoom } = after.viewport
    for (const { base, changed } of nodes)
      for (const place of nodePlaces) {
        const node = changed.get(place) ?? base[place]
        area.add(nodeScreenBounds(node, project(node.position), zoom))
      }
    if (edgePlaces.size > 0)
      for (const snapshot of [before, after]) {
        const { edgeAt, shapeAt } = createEdgeShaper(snapshot)
        const arrows = snapshot.displayDetail?.arrows ?? true
        for (const place of edgePlaces)
          addEdge(
            area,
            this.withNativeStroke(edgeAt(place), zoom),
            shapeAt(place),
            arrows
          )
      }
    return true
  }

  private withNativeStroke(
    edge: RenderEdge<EdgeData>,
    zoom: number
  ): RenderEdge<EdgeData> {
    const { style } = edge
    const strokeWidth =
      style.strokeWidth > 0
        ? this.nativeStrokeWidth(style.strokeWidth, zoom)
        : style.strokeWidth
    return strokeWidth === style.strokeWidth
      ? edge
      : { ...edge, style: { ...style, strokeWidth } }
  }

  private drawMovedEdges(
    painter: CanvasItemPainter,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    moved: MovedEdges,
    arrows: boolean,
    /** Only edges that can show here are drawn. */
    area: RepaintArea | null
  ): void {
    const { width, height, zoom } = snapshot.viewport
    const { scene, scale, reshaped, margin } = moved
    const view = new MovedViewport(moved, width, height)
    const toPage = (point: ScreenPoint) => ({
      x: point.x * scale + moved.x,
      y: point.y * scale + moved.y
    })
    painter.move(moved)
    eachInOrder(recordChanges(snapshot.edges), (edge, place) => {
      // Old bounds say nothing about edges that change shape with the zoom.
      const geometry = reshaped.get(place)
      if (!geometry && !view.shows(moved.bounds[place])) return
      const { style } = edge
      if (!style.visible || style.opacity <= 0) return
      if (!geometry && area && !area.isClose(movedBounds(moved, place))) return
      if (geometry) {
        const painted = this.withNativeStroke(edge, zoom)
        const { strokeWidth } = painted.style
        const markers = resolveEdgeMarkerGeometries(painted, geometry, arrows)
        if (
          area &&
          !area.touches(edgeScreenBounds(painted.style, geometry, markers))
        )
          return
        painter.move(null)
        painter.edge(
          style,
          strokeWidth,
          strokedEdgeGeometry(geometry, markers, strokeWidth, 1, style.opacity),
          markers
        )
        painter.move(moved)
      } else {
        const geometry = scene.geometries.get(edge.key)!
        if (
          geometry.kind === 'line' &&
          !view.crosses(geometry.source, geometry.target)
        )
          return
        const markers = scene.edgeMarkers.get(edge.key) ?? NO_MARKERS
        if (
          area &&
          !(geometry.kind === 'line'
            ? area.touchesLine(
                toPage(geometry.source),
                toPage(geometry.target),
                margin
              )
            : area.touches(movedBounds(moved, place)))
        )
          return
        const { strokeWidth } = this.withNativeStroke(edge, zoom).style
        painter.edge(
          style,
          strokeWidth,
          strokedEdgeGeometry(
            geometry,
            markers,
            strokeWidth,
            scale,
            style.opacity
          ),
          markers.some((marker) => view.contains(marker.tip))
            ? markers
            : NO_MARKERS,
          scale,
          style.stroke,
          true
        )
      }
    })
    painter.move(null)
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
    if (custom)
      painter.isolated((context) => this.visuals.drawNode(context, custom))
    if (hasNodeDecorations(node.style))
      painter.isolated((context) =>
        this.decorations.paint(
          context,
          snapshot,
          node,
          center,
          zoom,
          custom === undefined
        )
      )
  }

  private drawLabel(
    context: CanvasRenderingContext2D,
    label: PositionedRenderLabel,
    backgroundColor: string
  ): void {
    if (!label.style.visible || label.text.length === 0) {
      return
    }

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
    context.font = `${label.style.fontWeight} ${fontSize}px ${label.style.fontFamily}`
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
    const halo = label.haloWidth ?? resolveLabelHaloWidth(label)
    if (scale !== 1) context.scale(scale, scale)
    context.lineWidth = halo / scale
    context.lineJoin = 'round'
    // Preserve existing Canvas em-box anchors for unformatted single lines.
    const anchor = emBoxAnchor(label)
    if (anchor !== null) {
      context.textBaseline = anchor
      const y =
        label.screenPoint.y -
        (anchor === 'top' ? label.textLayout.nodeAnchorOffset : 0)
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
      return
    }
    for (const line of label.textLayout.lines) {
      const x = (label.screenPoint.x + line.x) / scale
      const y = (label.screenPoint.y + line.baseline) / scale
      if (halo > 0) context.strokeText(line.text, x, y)
      context.fillText(line.text, x, y)
    }
    context.restore()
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
    this.viewportRaster.clear()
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

/**
 * Whether two snapshots show the same page, so that only changed items need
 * paint. Smaller graphs fade between two complete pictures instead.
 */
function canKeepPicture(before: RenderSnapshot, after: RenderSnapshot) {
  const a = before.displayDetail,
    b = after.displayDetail
  return (
    after.nodes.length + after.edges.length > MAX_FADE_ITEMS &&
    sameFrame(before, after) &&
    before.theme.label.fontFamily === after.theme.label.fontFamily &&
    (a?.nodeVisuals ?? a?.nodeLabels) === (b?.nodeVisuals ?? b?.nodeLabels) &&
    // Then an unchanged node can show or hide its icon.
    (b?.nodeVisuals ?? b?.nodeLabels) !== 'important'
  )
}

function addEdge(
  area: RepaintArea,
  edge: RenderEdge,
  geometry: EdgePathGeometry,
  arrows: boolean
): void {
  const markers = resolveEdgeMarkerGeometries(edge, geometry, arrows)
  if (geometry.kind !== 'line') {
    area.add(edgeScreenBounds(edge.style, geometry, markers))
    return
  }
  // The bounds of a long diagonal line would cover most of the page.
  const { strokeWidth, haloWidth = 0 } = edge.style
  area.addLine(
    geometry.source,
    geometry.target,
    strokeWidth / 2 + haloWidth + 1
  )
  for (const { bounds } of markers)
    area.add({
      minX: bounds.minX - 1 - strokeWidth / 2,
      minY: bounds.minY - 1 - strokeWidth / 2,
      maxX: bounds.maxX + 1 + strokeWidth / 2,
      maxY: bounds.maxY + 1 + strokeWidth / 2
    })
}

function movedBounds(
  { bounds, scale, x, y, margin }: MovedEdges,
  place: number
): ScreenBounds {
  const box = bounds[place]
  return {
    minX: box.minX * scale + x - margin,
    minY: box.minY * scale + y - margin,
    maxX: box.maxX * scale + x + margin,
    maxY: box.maxY * scale + y + margin
  }
}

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

/** Nodes that stay in exact proportion to the zoom, as a fit needs them. */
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
    const { x, y } = nodeExtent(node)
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
    throw new Error(
      'CanvasGraphRenderer requires a document to create a canvas.'
    )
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

function optionalNonNegative(
  value: number | undefined,
  name: string
): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError(`${name} must be finite and nonnegative.`)
  return value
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
