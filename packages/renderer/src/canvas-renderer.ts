import type { GraphRegionNode } from './region-contract.js'
import {
  CanvasLayerRuntime,
  type GraphLayer,
  type GraphLayerHandle
} from './layers.js'
import {
  CanvasVisualRuntime,
  type CanvasVisualsOptions,
  type ResolvedCanvasVisuals
} from './custom-visuals.js'
import {
  paintSvgSnapshot,
  resolveSvgLimits,
  svgSnapshotAtScale,
  type GraphSvgExport,
  type GraphSvgExportOptions
} from './svg-export.js'
import {
  defaultNodeLabelMinZoom,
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
import { pickRenderLabel } from './label-picking.js'
import { PresentationEnvironment } from './presentation-environment.js'
import { observeDevicePixelRatio } from './pixel-ratio.js'
import {
  StyleTransitionRuntime,
  scopedStyleTransitionReport,
  type StyleTransitionOptions,
  type StylePaintSample,
  type StyleTransitionReport
} from './style-transitions.js'
import {
  EdgeFlowRuntime,
  groupEdgeFlowDots,
  type EdgeFlowOptions,
  type EdgeFlowCapture,
  type EdgeFlowDot,
  type EdgeFlowReport
} from './edge-flow.js'
import type {
  GraphRenderFrame,
  GraphRendererFrameCapability
} from './contract.js'
import { CameraScene, MovedViewport, type MovedEdges } from './camera-scene.js'
import { CanvasItemPainter, drawEdgeMarker } from './item-painter.js'
import { CanvasLabelMetricsCache } from './canvas-label-metrics.js'
import {
  normalizeEdgeCrossingOptions,
  resolveEdgeCrossings,
  traceEdgeCrossingDisplay,
  edgeCrossingContains,
  isTransparentEdgePaint,
  type EdgeCrossingOptions,
  type ResolvedEdgeCrossingOptions,
  type EdgeCrossingReport,
  type EdgeCrossingDisplay,
  type EdgeCrossingBridge
} from './edge-crossings.js'
import {
  resolveEdgeDash,
  resolveEdgeMarkerGeometries,
  edgeMarkerContains,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import {
  type LabelPlacementOptions,
  type LabelPlacementReport
} from './label-placement.js'
import { isPreparedRenderSnapshot } from './immutable-snapshot.js'
import {
  CanvasViewportRaster,
  MIN_VIEWPORT_RASTER_ITEMS
} from './viewport-raster.js'
import {
  createSpatialScene,
  nodeScreenBounds,
  inViewport,
  worldEdgeBoundsZoomBreak,
  type SpatialScene
} from './spatial-scene.js'
import { visibleEdgeAnchor, visibleNodeAnchor } from './item-anchor.js'
import { nodeContains, nodeExtent } from './node-shapes.js'
import {
  resolveImageExportOptions,
  selectImageExportSnapshot,
  planImageExport
} from './image-export.js'
import type { ScreenBounds } from './spatial-scene.js'
import type {
  GraphImageExport,
  GraphImageAssetFallback,
  GraphImageExportOptions,
  GraphImageExportType,
  GraphRenderer,
  GraphItemRef,
  GraphItemAnchor,
  GraphItemAnchorResult,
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
  type FitBoundsOptions,
  type ViewportState,
  type WorldPoint,
  type WorldRectangle,
  type ScreenPoint,
  type ViewportSize
} from './viewport.js'
import {
  distanceToEdgePath,
  resolveEdgeGeometries,
  traceEdgePath,
  type EdgePathGeometry
} from './edge-geometry.js'

const NO_MARKERS: readonly EdgeMarkerGeometry[] = Object.freeze([])
const NO_GEOMETRIES: ReadonlyMap<string, EdgePathGeometry> = new Map()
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

export class CanvasGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphRenderer<NodeData, EdgeData> {
  private container: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private context: CanvasRenderingContext2D | null = null
  private labelMetrics: CanvasLabelMetricsCache | null = null
  private size: ViewportSize = DEFAULT_SIZE
  private readonly pixelRatio: (() => number) | undefined
  private canvasPixelRatio: number | null = null
  private stopObservingPixelRatio: (() => void) | null = null
  private readonly labelOptions: ResolvedAutomaticLabelOptions
  private readonly nativeEdgeStroke: ReturnType<typeof canvasWorldStroke>
  private readonly interactionNodeStroke: ReturnType<typeof canvasWorldStroke>
  private readonly nativeSnapshots = new WeakMap<
    RenderSnapshot<NodeData, EdgeData>,
    {
      visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
      snapshot: RenderSnapshot<NodeData, EdgeData>
    }
  >()
  private crossingOptions: ResolvedEdgeCrossingOptions
  private crossingReport: EdgeCrossingReport | null = null
  private edgeFlow: EdgeFlowRuntime | null = null
  private flowPaused = false
  private styleTransitions: StyleTransitionRuntime | null = null
  private presentationEnvironment: PresentationEnvironment | null = null
  private presentationFrame: {
    flow?: GraphRendererFrameCapability
    styles?: GraphRendererFrameCapability
    value: GraphRendererFrameCapability
  } | null = null
  private readonly viewportRaster = new CanvasViewportRaster()
  private readonly cameraScene = new CameraScene<NodeData, EdgeData>()
  private lastNativePaint: {
    snapshot: RenderSnapshot<NodeData, EdgeData>
    /** Resolved on demand when the frame moved the shapes of an earlier one. */
    readonly scene: SpatialScene | null
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
    labels: readonly PositionedRenderLabel[]
    styles: StylePaintSample | null
    flow: EdgeFlowReport | null
    rasterEligible: boolean
  } | null = null
  get frame(): GraphRendererFrameCapability | undefined {
    const flow = this.edgeFlow?.frame,
      styles = this.styleTransitions?.frame
    if (!flow && !styles) return undefined
    const cached = this.presentationFrame
    if (cached && cached.flow === flow && cached.styles === styles)
      return cached.value
    let failed = false
    const current = () =>
      this.edgeFlow?.frame === flow && this.styleTransitions?.frame === styles
    const value: GraphRendererFrameCapability = Object.freeze({
      needsFrame: () => {
        if (failed || !current()) return false
        const a = flow?.needsFrame() ?? false,
          b = styles?.needsFrame() ?? false
        if (typeof a !== 'boolean' || typeof b !== 'boolean')
          throw new TypeError('Presentation frame demand must be boolean.')
        return a || b
      },
      onError: (cause: unknown) => {
        if (failed || !current()) return
        failed = true
        const errors: unknown[] = []
        for (const capability of [flow, styles])
          try {
            capability?.onError(cause)
          } catch (error) {
            errors.push(error)
          }
        if (errors.length)
          throw new AggregateError(
            errors,
            'Presentation failure cleanup failed.'
          )
      }
    })
    this.presentationFrame = { flow, styles, value }
    return value
  }
  private lastSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  private cachedScene: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly scene: SpatialScene
    readonly crossingPolicy: ResolvedEdgeCrossingOptions
  } | null = null
  private labelPlacements: LabelPlacementReport | null = null
  private lastAssetFallbacks: readonly GraphImageAssetFallback[] =
    Object.freeze([])
  private resolvedLabels: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly labels: readonly PositionedRenderLabel[]
    readonly crossingPolicy: ResolvedEdgeCrossingOptions
  } | null = null
  private readonly layers = new CanvasLayerRuntime<NodeData, EdgeData>(() =>
    this.invalidateLayers()
  )
  private invalidationHandler: (() => void) | null = null
  private invalidationVersion = 0
  private invalidationPending = false
  private destroyed = false
  private readonly visuals = new CanvasVisualRuntime<NodeData, EdgeData>(() => {
    this.cachedScene = null
    this.edgeFlow?.invalidateGeometry()
    this.crossingReport = null
    this.resolvedLabels = null
    this.invalidateLayers()
  })

  constructor(options: CanvasGraphRendererOptions<NodeData, EdgeData> = {}) {
    this.pixelRatio = options.pixelRatio
    this.labelOptions = resolveLabelOptions(options.labels)
    this.nativeEdgeStroke = canvasWorldStroke(
      options.worldEdgeStroke,
      'worldEdgeStroke'
    )
    this.interactionNodeStroke = canvasWorldStroke(
      options.worldInteractionNodeStroke,
      'worldInteractionNodeStroke'
    )
    this.crossingOptions = normalizeEdgeCrossingOptions(options.crossings)
    if (options.edgeFlow !== undefined)
      this.edgeFlow = new EdgeFlowRuntime(
        options.edgeFlow,
        () => this.invalidateLayers(),
        this.getPresentationEnvironment()
      )
    if (options.styleTransitions !== undefined)
      this.styleTransitions = new StyleTransitionRuntime(
        options.styleTransitions,
        this.getPresentationEnvironment(),
        () => this.invalidateLayers()
      )
    this.syncPresentationEnvironment()
    if (options.visuals) this.visuals.configure(options.visuals)
  }

  /** Configure bounded, presentation-only crossing jumps. */
  setEdgeCrossings(options: EdgeCrossingOptions): void {
    this.assertActive()
    const normalized = normalizeEdgeCrossingOptions(options)
    this.crossingOptions = normalized
    this.cachedScene = null
    this.resolvedLabels = null
    this.crossingReport = null
    this.invalidateLayers()
  }

  getEdgeCrossings(): EdgeCrossingReport | null {
    return this.crossingReport
  }

  setEdgeFlow(options: EdgeFlowOptions): void {
    this.assertActive()
    if (this.edgeFlow) this.edgeFlow.configure(options)
    else {
      const runtime = new EdgeFlowRuntime(
        options,
        () => this.invalidateLayers(),
        this.getPresentationEnvironment()
      )
      this.edgeFlow = runtime
      runtime.pause(this.flowPaused)
      if (this.container) runtime.mount(this.container.ownerDocument)
      this.invalidateLayers()
    }
    this.syncPresentationEnvironment()
  }
  setEdgeFlowPaused(paused: boolean): void {
    this.assertActive()
    if (typeof paused !== 'boolean')
      throw new TypeError('Flow pause must be boolean.')
    this.flowPaused = paused
    this.edgeFlow?.pause(paused)
  }
  getEdgeFlowReport(): EdgeFlowReport | null {
    return this.edgeFlow?.getReport() ?? null
  }
  /** Replace the validated native color policy; default off, no source mutation. */
  setStyleTransitions(options: StyleTransitionOptions): void {
    this.assertActive()
    if (this.styleTransitions) this.styleTransitions.configure(options)
    else {
      const runtime = new StyleTransitionRuntime(
        options,
        this.getPresentationEnvironment(),
        () => this.invalidateLayers()
      )
      this.styleTransitions = runtime
      if (this.container) runtime.mount()
      const previous = this.lastNativePaint
      if (previous?.scene)
        runtime.seed(
          previous.snapshot,
          previous.scene,
          previous.visuals?.nodes,
          previous.visuals?.edges
        )
      this.invalidateLayers()
    }
    this.syncPresentationEnvironment()
  }
  /** Finish the latest canonical colors on the next successful paint. */
  finishCurrentStyleTransitions(): void {
    this.assertActive()
    this.styleTransitions?.finish()
  }
  /** Immutable sampled colors and diagnostics from the last successful paint. */
  getStyleTransitionReport(): StyleTransitionReport | null {
    return this.styleTransitions?.getReport() ?? null
  }
  private getPresentationEnvironment(): PresentationEnvironment {
    if (!this.presentationEnvironment) {
      this.presentationEnvironment = new PresentationEnvironment(() => {
        this.edgeFlow?.environmentChanged()
        this.styleTransitions?.environmentChanged()
        this.invalidateLayers()
      })
      if (this.container)
        this.presentationEnvironment.mount(this.container.ownerDocument)
    }
    return this.presentationEnvironment
  }
  private syncPresentationEnvironment(): void {
    try {
      this.presentationEnvironment?.setEnabled(
        this.edgeFlow?.isEnabled() === true ||
          this.styleTransitions?.isEnabled() === true
      )
      if (
        this.styleTransitions?.isEnabled() &&
        (this.presentationEnvironment?.hidden ||
          this.presentationEnvironment?.reduced)
      ) {
        this.styleTransitions.environmentChanged()
        this.invalidateLayers()
      }
    } catch (error) {
      try {
        this.frame?.onError(error)
      } catch {
        /* Preserve the environment setup failure. */
      }
      throw error
    }
  }

  /** Replace pure custom Canvas resolvers; omitted resolvers restore built-ins. */
  setVisuals(options: CanvasVisualsOptions<NodeData, EdgeData>): void {
    this.assertActive()
    this.visuals.configure(options)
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

  /** Remeasure labels after fonts become ready or application font changes. */
  invalidateLabels(): void {
    this.assertActive()
    this.labelMetrics?.clear()
    this.resolvedLabels = null
    this.invalidateLayers()
  }

  private invalidateLayers(): void {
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
    this.canvasPixelRatio = null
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
    if (errors.length)
      throw new AggregateError(errors, 'Renderer destruction failed.')
  }

  resize(size: ViewportSize): void {
    this.assertActive()
    validateSize(size)
    if (this.size.width !== size.width || this.size.height !== size.height)
      this.invalidateViewportRaster()

    this.labelPlacements = null
    this.size = { width: size.width, height: size.height }
    this.resolvedLabels = null
    this.applyCanvasSize()
    this.crossingReport = null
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
    if (ratio !== this.canvasPixelRatio) this.applyCanvasSize(ratio)
    const context = this.context,
      surface = this.canvas
    const rasterEligible =
      snapshot.nodes.length + snapshot.edges.length >=
        MIN_VIEWPORT_RASTER_ITEMS &&
      !capability &&
      !this.crossingOptions.enabled &&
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
    let painted: ReturnType<typeof this.paintSnapshot>
    let painting = false
    try {
      this.edgeFlow?.advance(frame)
      painting = true
      painted = this.paintSnapshot(this.context, snapshot, {
        ratio,
        includeHtml: true,
        flow: this.edgeFlow?.capture(),
        live: true,
        frame,
        metrics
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
    this.lastAssetFallbacks = painted.fallbacks
    this.resolvedLabels = {
      snapshot,
      labels: painted.labels,
      crossingPolicy: this.crossingOptions
    }
    this.crossingReport = painted.crossings
  }

  private paintSnapshot(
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

    context.save()
    try {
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
        context.fillStyle = snapshot.theme.backgroundColor
        context.fillRect(0, 0, width, height)
      }

      this.layers.drawCanvas('background', context, snapshot, options.layerIds)
      const movable = options.live === true && this.canMoveEdges(snapshot)
      const moved = movable
        ? this.cameraScene.move(snapshot, (strokeWidth) =>
            this.nativeStrokeWidth(strokeWidth, snapshot.viewport.zoom)
          )
        : null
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
      const flowDots = groupEdgeFlowDots(flow)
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
      const fallbacks = this.visuals.exportFallbacks(visuals, width, height)
      if (options.assets === 'error' && fallbacks.length)
        throw new Error(
          'Image export has unavailable managed visual assets: ' +
            fallbacks.map((item) => item.reason).join(', ')
        )
      const arrows = snapshot.displayDetail?.arrows ?? true
      const painter = new CanvasItemPainter(context)
      painter.begin()
      if (moved) this.drawMovedEdges(painter, snapshot, moved, arrows)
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
              flowDots.get(edge.key),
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
        if (
          moved &&
          !inViewport(
            nodeScreenBounds(node, center, snapshot.viewport.zoom),
            width,
            height
          )
        )
          return
        this.drawNode(
          painter,
          center,
          snapshot.viewport.zoom,
          node,
          visuals,
          styles?.nodes.get(node.key)
        )
      })
      painter.end()

      this.layers.drawCanvas('decoration', context, snapshot, options.layerIds)
      const resolved = resolveRenderLabelLayouts(
        native,
        options.metrics.createPass(),
        this.labelOptions,
        geometries,
        scene?.labelContext
      )
      report = resolved.placementReport
      paintedLabels = resolved.labels
      for (const label of resolved.labels)
        if (labelInViewport(label, width, height))
          this.drawLabel(context, label, snapshot.theme.backgroundColor)
      this.layers.drawCanvas('overlay', context, snapshot, options.layerIds)
      if (options.includeHtml) this.layers.drawHtml(snapshot)
      return {
        placements: report,
        fallbacks,
        labels: paintedLabels,
        crossings:
          scene?.crossings ??
          resolveEdgeCrossings(native, geometries, this.crossingOptions),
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

  exportImage(options: GraphImageExportOptions = {}): GraphImageExport {
    this.assertActive()
    const flowCapture = this.edgeFlow?.capture()

    if (this.canvas === null || this.container === null) {
      throw new Error(
        'CanvasGraphRenderer must be mounted before exporting an image.'
      )
    }

    if (this.lastSnapshot === null) {
      throw new Error(
        'CanvasGraphRenderer must render a snapshot before exporting an image.'
      )
    }

    const type = validateExportType(options.type ?? 'image/png')
    const styleSample =
      this.styleTransitions?.capture(this.lastSnapshot) ?? null
    let styleReport = styleSample?.report
    const quality = validateExportQuality(options.quality)
    const config = resolveImageExportOptions(
      options,
      this.effectivePixelRatio()
    )
    const info = this.layers.exportInfo()
    if (Array.isArray(config.layers))
      for (const id of config.layers) {
        if (!info.some((layer) => layer.id === id && layer.enabled))
          throw new Error('Requested export layer is unavailable: ' + id)
      }
    const included = info
      .filter(
        (layer) =>
          layer.enabled &&
          layer.mounted &&
          layer.type === 'canvas' &&
          config.layers !== 'none' &&
          (config.layers === 'all' || config.layers.includes(layer.id))
      )
      .map((layer) => layer.id)
    const omitted = info
      .filter((layer) => layer.enabled && !included.includes(layer.id))
      .map((layer) => layer.id)
    const legacy =
      config.scope === 'viewport' &&
      config.padding === 0 &&
      options.pixelRatio === undefined &&
      options.backgroundColor === undefined &&
      config.layers === 'all'
    let width = this.canvas.width,
      height = this.canvas.height,
      displayWidth = this.size.width,
      displayHeight = this.size.height,
      fallbacks = this.lastAssetFallbacks,
      edgeCrossings = this.crossingReport,
      edgeFlow = this.edgeFlow?.getReport() ?? null
    let empty =
      this.lastSnapshot.nodes.length === 0 &&
      this.lastSnapshot.edges.length === 0
    let dataUrl: string
    if (legacy) {
      planImageExport(this.lastSnapshot, null, config)
      if (config.assets === 'error' && fallbacks.length)
        throw new Error(
          'Image export has unavailable managed visual assets: ' +
            fallbacks.map((item) => item.reason).join(', ')
        )
      dataUrl = encodeBitmap(this.canvas, type, quality)
    } else {
      const selected = selectImageExportSnapshot(this.lastSnapshot, config)
      const source =
        config.scale === undefined
          ? selected
          : svgSnapshotAtScale(selected, config.scale)
      empty = selected.nodes.length === 0 && selected.edges.length === 0
      const scratch = createCanvas(this.container)
      if (scratch === this.canvas)
        throw new Error('Bitmap export requires a distinct detached Canvas.')
      scratch.width = 1
      scratch.height = 1
      const context = scratch.getContext('2d')
      if (context === null)
        throw new Error('Bitmap export requires a detached 2D canvas context.')
      const metrics = new CanvasLabelMetricsCache(context, scratch)
      const previousScene = this.cachedScene
      try {
        const bounds =
          config.scope === 'viewport'
            ? null
            : this.imageExportBounds(source, metrics)
        const plan = planImageExport(source, bounds, config)
        scratch.width = plan.width
        scratch.height = plan.height
        // Paint the entire backing store, including the final fractional CSS pixel.
        context.fillStyle = plan.snapshot.theme.backgroundColor
        context.fillRect(0, 0, plan.width, plan.height)
        context.setTransform(config.pixelRatio, 0, 0, config.pixelRatio, 0, 0)
        context.save()
        if (config.scope === 'viewport') {
          context.beginPath()
          context.rect(
            plan.offset,
            plan.offset,
            plan.snapshot.viewport.width,
            plan.snapshot.viewport.height
          )
          context.clip()
        }
        let painted: ReturnType<typeof this.paintSnapshot>
        try {
          painted = this.paintSnapshot(context, plan.snapshot, {
            ratio: config.pixelRatio,
            layerIds: new Set(included),
            offset: plan.offset,
            assets: config.assets,
            flow: flowCapture,
            styleSample,
            metrics
          })
        } finally {
          context.restore()
        }
        fallbacks = painted.fallbacks
        edgeCrossings = painted.crossings
        edgeFlow = painted.flow
        if (styleSample)
          styleReport = scopedStyleTransitionReport(plan.snapshot, styleSample)
        width = plan.width
        height = plan.height
        displayWidth = plan.displayWidth
        displayHeight = plan.displayHeight
        dataUrl = encodeBitmap(scratch, type, quality)
      } finally {
        metrics.clear()
        this.cachedScene = previousScene
        releaseScratchCanvas(scratch)
      }
    }
    if (!dataUrl.startsWith('data:image/'))
      throw new Error(
        'Canvas bitmap export failed; the browser may have rejected its dimensions.'
      )

    return {
      dataUrl,
      type: detectExportType(dataUrl, type),
      width,
      height,
      displayWidth,
      displayHeight,
      pixelRatio: config.pixelRatio,
      backgroundColor:
        options.backgroundColor ?? this.lastSnapshot.theme.backgroundColor,
      scope: config.scope,
      empty,
      ...(omitted.length ? { omittedLayerIds: Object.freeze(omitted) } : {}),
      ...(included.length ? { includedLayerIds: Object.freeze(included) } : {}),
      ...(config.scope !== 'viewport' && included.length
        ? { unboundedLayerIds: Object.freeze(included) }
        : {}),
      ...(fallbacks.length ? { assetFallbacks: fallbacks } : {}),
      ...(edgeCrossings && edgeCrossings.status !== 'disabled'
        ? { edgeCrossings }
        : {}),
      ...(edgeFlow ? { edgeFlow } : {}),
      ...(styleReport ? { styleTransitions: styleReport } : {})
    }
  }

  exportSvg(options: GraphSvgExportOptions = {}): GraphSvgExport {
    this.assertActive()
    const flowCapture = this.edgeFlow?.capture()
    if (!this.container || !this.canvas || !this.lastSnapshot)
      throw new Error(
        'SVG export requires a mounted renderer and rendered snapshot.'
      )
    const limits = resolveSvgLimits(options)
    const styleSample =
      this.styleTransitions?.capture(this.lastSnapshot) ?? null
    const config = resolveImageExportOptions(
      { ...options, scale: undefined, pixelRatio: 1 },
      1
    )
    const scale = options.scale
    if (scale !== undefined) {
      if (config.scope === 'viewport')
        throw new TypeError('SVG scale requires graph or selection scope.')
      if (!Number.isFinite(scale) || scale <= 0)
        throw new RangeError('SVG scale must be finite and positive.')
    }
    const selected = selectImageExportSnapshot(this.lastSnapshot, config)
    if (
      selected.nodes.length + selected.edges.length + selected.labels.length >
      250000
    )
      throw new RangeError('SVG input exceeds the hard record-work limit.')
    const source =
      scale === undefined ? selected : svgSnapshotAtScale(selected, scale)
    const scratch = createCanvas(this.container)
    if (scratch === this.canvas)
      throw new Error(
        'SVG export requires a distinct detached Canvas for text measurement.'
      )
    const context = scratch.getContext('2d')
    if (!context)
      throw new Error('SVG export requires Canvas text measurement support.')
    const metrics = new CanvasLabelMetricsCache(context, scratch)
    const previousScene = this.cachedScene
    let rasterPixels = 0
    try {
      const plan = planImageExport(
        source,
        config.scope === 'viewport'
          ? null
          : this.imageExportBounds(source, metrics),
        config,
        config.scope === 'viewport'
          ? 'SVG export exceeds dimension/pixel allocation limits; choose a smaller scope.'
          : 'SVG export exceeds dimension/pixel allocation limits; reduce scale or choose a smaller scope.'
      )
      const snapshot = plan.snapshot,
        geometries = resolveEdgeGeometries(snapshot),
        visuals = this.visuals.prepare(snapshot, geometries),
        native = this.nativeSnapshot(snapshot, visuals)
      const scene =
        this.crossingOptions.enabled || flowCapture?.policy.enabled
          ? this.spatialScene(snapshot)
          : null
      const edgeFlow =
        scene && this.edgeFlow && flowCapture
          ? this.edgeFlow.resolve(
              snapshot,
              scene,
              visuals?.edges,
              flowCapture,
              false
            )
          : null
      const resolved = resolveRenderLabelLayouts(
        native,
        metrics.createPass(),
        this.labelOptions,
        geometries,
        scene?.labelContext
      )
      const info = this.layers.exportInfo()
      if (Array.isArray(config.layers))
        for (const id of config.layers)
          if (!info.some((layer) => layer.id === id && layer.enabled))
            throw new Error('Requested SVG layer is unavailable: ' + id)
      const layerIds = new Set(
        info
          .filter(
            (layer) =>
              layer.enabled &&
              layer.mounted &&
              layer.type === 'canvas' &&
              config.layers !== 'none' &&
              (config.layers === 'all' || config.layers.includes(layer.id))
          )
          .map((layer) => layer.id)
      )
      return paintSvgSnapshot({
        snapshot,
        nativeNodes: native.nodes,
        edges: native.edges,
        width: plan.displayWidth,
        height: plan.displayHeight,
        offset: plan.offset,
        labels: resolved.labels,
        labelPlacementReport: resolved.placementReport,
        geometries,
        crossingDisplays: scene?.crossingDisplays,
        edgeCrossings: scene?.crossings,
        edgeFlow,
        styleSample,
        visuals,
        runtime: this.visuals,
        layers: this.layers,
        layerIds,
        options: { ...options, scope: config.scope },
        rasterize: (bounds, draw) => {
          const width = Math.ceil(bounds.maxX - bounds.minX) + 2,
            height = Math.ceil(bounds.maxY - bounds.minY) + 2
          rasterPixels += width * height
          if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1 ||
            width > config.maxDimension ||
            height > config.maxDimension ||
            rasterPixels > limits.maxRasterPixels
          )
            throw new RangeError(
              'SVG Canvas fallback exceeds raster allocation limits.'
            )
          const canvas = createCanvas(this.container!)
          if (canvas === this.canvas)
            throw new Error('SVG raster fallback requires a detached Canvas.')
          try {
            canvas.width = width
            canvas.height = height
            const rasterContext = canvas.getContext('2d')
            if (!rasterContext)
              throw new Error('SVG raster fallback requires a 2D context.')
            rasterContext.setTransform(
              1,
              0,
              0,
              1,
              1 - bounds.minX,
              1 - bounds.minY
            )
            draw(rasterContext)
            try {
              const url = canvas.toDataURL('image/png')
              if (!url.startsWith('data:image/png;base64,'))
                throw new Error('PNG encoding failed.')
              return url
            } catch (cause) {
              throw new Error(
                'SVG raster fallback requires origin-clean Canvas images and layers.',
                { cause }
              )
            }
          } finally {
            releaseScratchCanvas(canvas)
          }
        }
      })
    } finally {
      metrics.clear()
      this.cachedScene = previousScene
      releaseScratchCanvas(scratch)
    }
  }

  /** Measure uncut scene content with detached text metrics at candidate zooms. */
  getRenderedFitViewport(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    options: FitBoundsOptions = {},
    panExtent?: WorldRectangle
  ) {
    this.assertActive()
    if (!this.container || !this.canvas) return undefined
    const scratch = createCanvas(this.container)
    if (scratch === this.canvas) return undefined
    try {
      const context = scratch.getContext('2d')
      if (!context) return undefined
      const metrics = new CanvasLabelMetricsCache(context, scratch)
      const origin = snapshot.nodes[0]?.position ?? snapshot.viewport.center
      const at = (viewport: ViewportState) => ({
        ...snapshot,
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
          true
        )
      const native = this.hasAffineFitGeometry(snapshot)
      const zoomBreaks = new Set<number>()
      if (native) {
        this.addFitStrokeZoomBreaks(snapshot, zoomBreaks)
        addWorldLabelFitZoomBreaks(snapshot, this.labelOptions, zoomBreaks)
      }
      return fitMeasuredScene(
        snapshot.viewport,
        options,
        (viewport) => this.imageExportBounds(at(viewport), metrics, true),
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
      (snapshot.edges.length > 0 && this.crossingOptions.enabled) ||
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
        edge.style.shape === 'curve' ||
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

  private imageExportBounds(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    metrics: CanvasLabelMetricsCache,
    includeLabelHalo = false
  ): ScreenBounds | null {
    const boxes = this.imageExportBoxes(snapshot, metrics, includeLabelHalo)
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
    includeLabelHalo: boolean
  ): readonly ScreenBounds[] {
    const geometries = resolveEdgeGeometries(snapshot),
      visuals = this.visuals.prepare(snapshot, geometries)
    const native = this.nativeSnapshot(snapshot, visuals)
    const scene = createSpatialScene(native, {
      geometries,
      crossings: this.crossingOptions,
      ...(visuals
        ? {
            nodeBounds: new Map(
              [...visuals.nodes]
                .filter(([, entry]) => entry.replacesBody)
                .map(([key, entry]) => [key, entry.screenBounds])
            ),
            edgeBounds: new Map(
              [...visuals.edges].map(([key, entry]) => [key, entry.bounds])
            )
          }
        : {})
    })
    const boxes: ScreenBounds[] = []
    snapshot.nodes.forEach((node, index) => {
      if (node.style.visible && node.style.opacity > 0)
        boxes.push(scene.nodeBounds[index])
    })
    snapshot.edges.forEach((edge, index) => {
      if (edge.style.visible && edge.style.opacity > 0) {
        const bounds = scene.edgeBounds[index]
        const padding =
          (this.crossingOptions.enabled &&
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
    let labelEnvelope = 0
    for (const label of resolveRenderLabelLayouts(
      native,
      metrics.createPass(),
      { ...this.labelOptions, mode: 'all' },
      geometries,
      scene.labelContext
    ).labels) {
      const extent = label.screenExtent ?? label.textLayout
      const halo = includeLabelHalo ? (label.haloWidth ?? 0) / 2 : 0
      const halfWidth = extent.width / 2 + halo,
        height = extent.height + halo * 2
      boxes.push({
        minX: label.screenPoint.x - halfWidth,
        maxX: label.screenPoint.x + halfWidth,
        minY: label.screenPoint.y - height / 2,
        maxY: label.screenPoint.y + height / 2
      })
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

  /** Subclasses that override only getItemAnchor retain that geometry for consumers. */
  getItemAnchorResult(
    item: GraphItemRef,
    snapshot?: RenderSnapshot<NodeData, EdgeData>,
    viewport?: ViewportState
  ): GraphItemAnchorResult {
    // A subclass's legacy override may describe paint outside the native body.
    // Defer to it once via the shared resolver without making a visibility claim.
    if (this.getItemAnchor !== CanvasGraphRenderer.prototype.getItemAnchor)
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
      const scene = this.spatialScene(snapshot)
      const geometries = scene?.geometries ?? resolveEdgeGeometries(snapshot)
      const visuals = this.visuals.prepare(snapshot, geometries)
      const native = this.nativeSnapshot(snapshot, visuals)
      const nodeCandidates =
        scene === null
          ? snapshot.nodes
          : scene.nodes.query(point).map((index) => snapshot.nodes[index])
      const node = findPickedNode(nodeCandidates, worldPoint, (node, point) => {
        const custom = visuals?.nodes.get(node.key)
        return custom?.replacesBody
          ? this.visuals.hitNode(custom, point)
          : nodeContains(node, point)
      })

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
      const edgeCandidates =
        scene === null ? snapshot.edges.keys() : scene.edges.query(point)
      for (const index of edgeCandidates) {
        const edge = native.edges[index]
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
        const geometry = geometries.get(edge.key)
        if (geometry === undefined) continue
        const crossing = scene?.crossingDisplays.get(edge.key)
        const crossingHit =
          crossing !== undefined &&
          edgeCrossingContains(crossing, point, edge.style.strokeWidth)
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
          picked = snapshot.edges[index]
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
          metrics.createPass(),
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

  private spatialScene(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): SpatialScene | null {
    const prepared = isPreparedRenderSnapshot(snapshot)
    if (!prepared) {
      this.cachedScene = null
      if (
        !this.crossingOptions.enabled &&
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
      crossings: this.crossingOptions,
      ...(visuals
        ? {
            nodeBounds: new Map(
              [...visuals.nodes]
                .filter(([, entry]) => entry.replacesBody)
                .map(([key, entry]) => [key, entry.screenBounds])
            ),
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

  /** Native paint geometry shared by drawing, placement, picking and export. */
  private nativeSnapshot(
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
      !this.crossingOptions.enabled &&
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

  private drawMovedEdges(
    painter: CanvasItemPainter,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    moved: MovedEdges<EdgeData>,
    arrows: boolean
  ): void {
    const { width, height, zoom } = snapshot.viewport
    const { scene, scale, reshaped } = moved
    const view = new MovedViewport(moved, width, height)
    painter.move(moved)
    for (let index = 0; index < snapshot.edges.length; index++) {
      if (!view.shows(scene.edgeBounds[index])) continue
      const edge = snapshot.edges[index]
      const { style } = edge
      if (!style.visible || style.opacity <= 0) continue
      const strokeWidth =
        style.strokeWidth > 0
          ? this.nativeStrokeWidth(style.strokeWidth, zoom)
          : style.strokeWidth
      if (reshaped?.has(edge)) {
        const geometry = reshaped.get(edge)
        if (!geometry) continue
        const painted =
          strokeWidth === style.strokeWidth
            ? edge
            : { ...edge, style: { ...style, strokeWidth } }
        painter.move(null)
        painter.edge(
          style,
          strokeWidth,
          geometry,
          resolveEdgeMarkerGeometries(painted, geometry, arrows)
        )
        painter.move(moved)
      } else {
        const geometry = scene.geometries.get(edge.key)!
        if (
          geometry.kind === 'line' &&
          !view.crosses(geometry.source, geometry.target)
        )
          continue
        const markers = scene.edgeMarkers.get(edge.key) ?? NO_MARKERS
        painter.edge(
          style,
          strokeWidth,
          geometry,
          markers.some((marker) => view.contains(marker.tip))
            ? markers
            : NO_MARKERS,
          scale,
          style.stroke,
          true
        )
      }
    }
    painter.move(null)
  }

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
        geometry,
        markers,
        1,
        paintStroke
      )
      return
    }
    if (edge.style.strokeWidth <= 0 && markers.length === 0) return
    painter.isolated((context) =>
      this.drawDecoratedEdge(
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

  /** An edge with crossing jumps or moving dots on top of its stroke. */
  private drawDecoratedEdge(
    context: CanvasRenderingContext2D,
    edge: RenderEdge<EdgeData>,
    geometry: EdgePathGeometry,
    markers: readonly EdgeMarkerGeometry[],
    crossing: EdgeCrossingDisplay | undefined,
    flowDots: readonly EdgeFlowDot[] | undefined,
    stroke: string
  ): void {
    const dash = resolveEdgeDash(edge.style)
    context.save()
    context.globalAlpha = edge.style.opacity
    context.strokeStyle = stroke
    context.lineCap = 'round'
    if (edge.style.strokeWidth > 0) {
      context.lineWidth = edge.style.strokeWidth
      if (edge.style.strokeDash !== undefined)
        context.setLineDash([...dash.dash])
      if (edge.style.strokeDashOffset !== undefined)
        context.lineDashOffset = dash.offset
      context.beginPath()
      if (crossing !== undefined) traceEdgeCrossingDisplay(context, crossing)
      else traceEdgePath(context, geometry)

      context.stroke()
    }
    if (edge.style.strokeDash !== undefined) context.setLineDash([])
    if (crossing !== undefined)
      for (const bridge of crossing.bridges)
        this.drawCrossingBridge(context, edge, bridge, crossing, stroke)
    context.fillStyle = stroke
    for (const marker of markers) drawEdgeMarker(context, marker)
    for (const dot of flowDots ?? []) {
      context.globalAlpha = dot.opacity
      context.fillStyle = dot.color
      context.beginPath()
      context.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2)
      context.fill()
    }

    context.restore()
  }

  private drawNode(
    painter: CanvasItemPainter,
    center: ScreenPoint,
    zoom: number,
    node: RenderNode<NodeData>,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null,
    paint?: Readonly<{ fill?: string; stroke?: string }>
  ): void {
    if (!node.style.visible || node.style.opacity <= 0) {
      return
    }

    const custom = visuals?.nodes.get(node.key)
    if (!custom?.replacesBody) painter.node(node, center, zoom, paint)
    if (custom)
      painter.isolated((context) => this.visuals.drawNode(context, custom))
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

  private drawCrossingBridge(
    context: CanvasRenderingContext2D,
    edge: RenderEdge<EdgeData>,
    bridge: EdgeCrossingBridge,
    display: EdgeCrossingDisplay,
    stroke = edge.style.stroke
  ): void {
    context.save()
    context.beginPath()
    context.arc(
      bridge.center.x,
      bridge.center.y,
      bridge.radius,
      bridge.startAngle,
      bridge.endAngle
    )
    context.globalAlpha = 1
    context.strokeStyle = display.haloColor
    context.lineWidth = edge.style.strokeWidth + display.haloWidth * 2
    context.stroke()
    context.globalAlpha = edge.style.opacity
    context.strokeStyle = stroke
    context.lineWidth = edge.style.strokeWidth
    context.stroke()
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
      !this.lastNativePaint?.rasterEligible ||
      this.canvas.width !== width ||
      this.canvas.height !== height
    ) {
      // Reassigning an unchanged canvas dimension clears its backing store.
      this.invalidateViewportRaster()
      this.lastNativePaint = null
      this.canvas.width = width
      this.canvas.height = height
    }
    this.canvas.style.width = `${this.size.width}px`
    this.canvas.style.height = `${this.size.height}px`
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.canvasPixelRatio = ratio
  }

  private invalidateViewportRaster(): void {
    this.viewportRaster.clear()
    if (this.lastNativePaint) this.lastNativePaint.rasterEligible = false
  }

  private effectivePixelRatio(): number {
    const ratio =
      this.pixelRatio?.() ??
      this.container?.ownerDocument?.defaultView?.devicePixelRatio ??
      globalThis.devicePixelRatio ??
      1

    return Number.isFinite(ratio) && ratio > 0 ? ratio : 1
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('CanvasGraphRenderer has been destroyed.')
    }
  }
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

export interface CanvasGraphRendererOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly pixelRatio?: () => number
  readonly labels?: AutomaticLabelOptions
  /** Interpret native edge stroke widths as world units, with an optional CSS-pixel floor. */
  readonly worldEdgeStroke?: WorldStrokeOptions
  /** Interpret native outlines of selected, highlighted, hovered, focused and dragged nodes as world units. */
  readonly worldInteractionNodeStroke?: WorldStrokeOptions
  readonly visuals?: CanvasVisualsOptions<NodeData, EdgeData>
  readonly crossings?: EdgeCrossingOptions
  readonly edgeFlow?: EdgeFlowOptions
  readonly styleTransitions?: StyleTransitionOptions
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
  readonly minZoom: number
  readonly edgeMinZoom: number
  readonly collisionPadding: number
  readonly showEdgeLabels: boolean
}

const SUPPORTED_EXPORT_TYPES = new Set<GraphImageExportType>([
  'image/png',
  'image/jpeg',
  'image/webp'
])

function encodeBitmap(
  canvas: HTMLCanvasElement,
  type: GraphImageExportType,
  quality: number | undefined
): string {
  try {
    return quality === undefined
      ? canvas.toDataURL(type)
      : canvas.toDataURL(type, quality)
  } catch (cause) {
    throw new Error(
      'Bitmap export could not encode an origin-clean Canvas. Use managed CORS-approved images or remove the unsafe custom visual/layer.',
      { cause }
    )
  }
}

function releaseScratchCanvas(canvas: HTMLCanvasElement): void {
  // Drop the temporary bitmap even when a custom drawing callback retains
  // the detached context. Encoded output already owns its independent bytes.
  canvas.width = 0
  canvas.height = 0
}

function createCanvas(container: HTMLElement): HTMLCanvasElement {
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

function validateExportType(type: GraphImageExportType): GraphImageExportType {
  if (!SUPPORTED_EXPORT_TYPES.has(type)) {
    throw new Error(
      'CanvasGraphRenderer export type must be image/png, image/jpeg, or image/webp.'
    )
  }

  return type
}

function validateExportQuality(
  quality: number | undefined
): number | undefined {
  if (quality === undefined) {
    return undefined
  }

  if (
    typeof quality !== 'number' ||
    !Number.isFinite(quality) ||
    quality < 0 ||
    quality > 1
  ) {
    throw new Error(
      'CanvasGraphRenderer export quality must be a finite number from 0 to 1.'
    )
  }

  return quality
}

function detectExportType(
  dataUrl: string,
  fallback: GraphImageExportType
): GraphImageExportType {
  if (dataUrl.startsWith('data:image/png')) {
    return 'image/png'
  }

  if (dataUrl.startsWith('data:image/jpeg')) {
    return 'image/jpeg'
  }

  if (dataUrl.startsWith('data:image/webp')) {
    return 'image/webp'
  }

  return fallback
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
    minZoom: finiteNonNegative(
      options?.minZoom,
      defaultNodeLabelMinZoom(options?.mode)
    ),
    edgeMinZoom: finiteNonNegative(options?.edgeMinZoom, 1),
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

function finiteNonNegative(
  value: number | undefined,
  fallback: number
): number {
  return value === undefined || !Number.isFinite(value) || value < 0
    ? fallback
    : value
}
