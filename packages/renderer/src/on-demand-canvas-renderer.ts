import { CanvasLabelMetricsCache } from './canvas-label-metrics.js'
import {
  createCanvas,
  releaseScratchCanvas,
  SlimCanvasGraphRenderer,
  type SlimCanvasGraphRendererOptions
} from './canvas-renderer.js'
import type {
  GraphImageExport,
  GraphImageExportOptions,
  GraphImageExportType,
  GraphRendererFrameCapability,
  GraphRenderFrame,
  RenderEdge,
  RenderSnapshot
} from './contract.js'
import type { CanvasVisualsOptions } from './custom-visuals.js'
import type {
  EdgeCrossingBridge,
  EdgeCrossingDisplay,
  EdgeCrossingOptions,
  EdgeCrossingReport
} from './edge-crossings.js'
import {
  resolveEdgeDash,
  strokedEdgeGeometry,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import type {
  EdgeFlowDot,
  EdgeFlowOptions,
  EdgeFlowReport
} from './edge-flow.js'
import { HALO_OPACITY } from './item-painter.js'
import {
  resolveEdgeGeometries,
  traceEdgePath,
  type EdgePathGeometry
} from './edge-geometry.js'
import { traceEdgeCrossingDisplay } from './edge-paths.js'
import {
  fitImageExportScale,
  planImageExport,
  resolveImageExportOptions,
  selectImageExportSnapshot
} from './image-export.js'
import { drawEdgeMarker } from './item-painter.js'
import { resolveRenderLabelLayouts } from './label-rendering.js'
import { PresentationEnvironment } from './presentation-environment.js'
import { inViewport } from './spatial-scene.js'
import type {
  StyleTransitionOptions,
  StyleTransitionReport
} from './style-transitions.js'
import {
  paintSvgSnapshot,
  RASTER_DETAILS,
  resolveSvgLimits,
  svgSnapshotAtScale,
  withFullDetail,
  type GraphSvgExport,
  type GraphSvgExportOptions
} from './svg-export.js'
import type { ScreenPoint } from './viewport.js'

// The longest step an animated visual moves in one frame.
const MAX_MOTION_STEP_MS = 100

type CanvasEffects = typeof import('./canvas-effects.js')

// Kept after loading, so that later renderers have them at once.
let loadedEffects: CanvasEffects | undefined

function reportLater(error: unknown): void {
  if (typeof globalThis.reportError === 'function')
    globalThis.reportError(error)
  else
    queueMicrotask(() => {
      throw error
    })
}

/**
 * `CanvasGraphRenderer` for a smaller first download. It draws, exports and
 * offers the same methods, but loads the code for edge flow, style transitions
 * and crossing jumps when an app first sets options for them. They appear a
 * moment later, and invalid options are reported as an uncaught error instead
 * of being thrown. `Graph` and the other framework components use it.
 */
export class OnDemandCanvasGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> extends SlimCanvasGraphRenderer<NodeData, EdgeData> {
  private effects: CanvasEffects | undefined
  /** Calls that wait for the effects, in order. */
  private waiting: ((effects: CanvasEffects) => void)[] | undefined
  private flowPaused = false
  /** Exists while there are custom visuals, because some may be animated. */
  private visualMotion: GraphRendererFrameCapability | undefined
  private visualsMove = false
  private visualTime: number | null = null

  constructor(options?: CanvasGraphRendererOptions<NodeData, EdgeData>)
  /** @internal */
  constructor(
    options?: CanvasGraphRendererOptions<NodeData, EdgeData>,
    effects?: CanvasEffects
  )
  constructor(
    options: CanvasGraphRendererOptions<NodeData, EdgeData> = {},
    effects = loadedEffects
  ) {
    super(options)
    if (effects) this.useEffects(effects)
    this.visualMotion = this.createVisualMotion()
    const { crossings, edgeFlow, styleTransitions } = options
    if (effects)
      this.crossingOptions = effects.normalizeEdgeCrossingOptions(crossings)
    else if (crossings !== undefined) this.setEdgeCrossings(crossings)
    if (edgeFlow !== undefined) this.setEdgeFlow(edgeFlow)
    if (styleTransitions !== undefined)
      this.setStyleTransitions(styleTransitions)
  }

  private useEffects(effects: CanvasEffects): void {
    this.effects = effects
    this.resolveCrossings = (snapshot, geometries, context) =>
      effects.resolveEdgeCrossings(
        snapshot,
        geometries,
        this.crossingOptions ?? undefined,
        context
      )
  }

  /** Runs at once if the effects are loaded, otherwise once they are. */
  private withEffects(run: (effects: CanvasEffects) => void): void {
    if (this.effects) return run(this.effects)
    if (this.waiting) {
      this.waiting.push(run)
      return
    }
    const waiting = (this.waiting = [run])
    void import('./canvas-effects.js').then(
      (loaded) => {
        loadedEffects = loaded
        this.useEffects(loaded)
        this.waiting = undefined
        if (this.destroyed) return
        for (const call of waiting)
          try {
            call(loaded)
          } catch (error) {
            // One invalid call must not stop the others.
            reportLater(error)
          }
      },
      (error: unknown) => {
        // The next call tries again.
        this.waiting = undefined
        reportLater(error)
      }
    )
  }

  override setVisuals(options: CanvasVisualsOptions<NodeData, EdgeData>): void {
    super.setVisuals(options)
    this.visualMotion = this.createVisualMotion()
  }

  private createVisualMotion(): GraphRendererFrameCapability | undefined {
    this.visualTime = null
    if (!this.visuals.hasResolvers()) return undefined
    let failed = false
    return Object.freeze({
      needsFrame: () => {
        const paint = this.lastNativePaint
        const moving = paint?.visuals?.moving
        if (failed || !paint || !moving?.length) return false
        if (!this.visualsMove) {
          this.visualsMove = true
          this.getPresentationEnvironment()
          this.syncPresentationEnvironment()
        }
        const { width, height } = paint.snapshot.viewport
        return (
          this.visualsMayMove() &&
          moving.some((bounds) => inViewport(bounds, width, height))
        )
      },
      onError: () => {
        failed = true
      }
    })
  }

  private visualsMayMove(): boolean {
    const environment = this.presentationEnvironment
    return !environment?.hidden && !environment?.reduced
  }

  /** @internal */
  protected override advanceVisuals(frame: GraphRenderFrame | undefined): void {
    if (!frame || !this.visualsMove) return
    // A hidden tab or a stalled page must not make the motion jump.
    if (this.visualTime !== null && this.visualsMayMove())
      this.visuals.advance(
        Math.min(
          MAX_MOTION_STEP_MS,
          Math.max(0, frame.timeMs - this.visualTime)
        )
      )
    this.visualTime = frame.timeMs
  }

  /** @internal */
  protected override crossingContains(
    crossing: EdgeCrossingDisplay,
    point: ScreenPoint,
    strokeWidth: number
  ): boolean {
    return this.effects!.edgeCrossingContains(crossing, point, strokeWidth)
  }

  override get frame(): GraphRendererFrameCapability | undefined {
    const flow = this.edgeFlow?.frame,
      styles = this.styleTransitions?.frame,
      motion = this.visualMotion
    if (!flow && !styles && !motion) return undefined
    const cached = this.presentationFrame
    if (
      cached &&
      cached.flow === flow &&
      cached.styles === styles &&
      cached.motion === motion
    )
      return cached.value
    let failed = false
    const current = () =>
      this.edgeFlow?.frame === flow &&
      this.styleTransitions?.frame === styles &&
      this.visualMotion === motion
    const value: GraphRendererFrameCapability = Object.freeze({
      needsFrame: () => {
        if (failed || !current()) return false
        const a = flow?.needsFrame() ?? false,
          b = styles?.needsFrame() ?? false,
          c = motion?.needsFrame() ?? false
        if (typeof a !== 'boolean' || typeof b !== 'boolean')
          throw new TypeError('Presentation frame demand must be boolean.')
        return a || b || c
      },
      onError: (cause: unknown) => {
        if (failed || !current()) return
        failed = true
        const errors: unknown[] = []
        for (const capability of [flow, styles, motion])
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
    this.presentationFrame = { flow, styles, motion, value }
    return value
  }

  /** Configure bounded, presentation-only crossing jumps. */
  setEdgeCrossings(options: EdgeCrossingOptions): void {
    this.assertActive()
    this.withEffects((effects) => {
      this.crossingOptions = effects.normalizeEdgeCrossingOptions(options)
      this.cachedScene = null
      this.resolvedLabels = null
      this.crossingReport = null
      this.invalidateLayers()
    })
  }

  getEdgeCrossings(): EdgeCrossingReport | null {
    return this.crossingReport
  }

  setEdgeFlow(options: EdgeFlowOptions): void {
    this.assertActive()
    this.withEffects(({ EdgeFlowRuntime }) => {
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
    })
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
    this.withEffects(({ StyleTransitionRuntime }) => {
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
    })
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
          this.styleTransitions?.isEnabled() === true ||
          this.visualsMove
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

  exportImage(options: GraphImageExportOptions = {}): GraphImageExport {
    return this.exportInDetail(options.scope, (snapshot) =>
      this.paintImage(options, snapshot)
    )
  }

  /**
   * A file of the whole graph or a selection shows every detail, also when the
   * live view leaves some out. If that is too much for the limits of the export,
   * the file shows what the live view does.
   */
  private exportInDetail<Result>(
    scope: GraphImageExportOptions['scope'],
    run: (snapshot: RenderSnapshot<NodeData, EdgeData> | null) => Result
  ): Result {
    const live = this.lastSnapshot
    const full =
      live && scope && scope !== 'viewport' ? withFullDetail(live) : live
    if (full === live) return run(live)
    try {
      return run(full)
    } catch (error) {
      if (error instanceof RangeError) return run(live)
      throw error
    }
  }

  private paintImage(
    options: GraphImageExportOptions,
    current: RenderSnapshot<NodeData, EdgeData> | null
  ): GraphImageExport {
    this.assertActive()
    const flowCapture = this.edgeFlow?.capture()

    if (this.canvas === null || this.container === null) {
      throw new Error(
        'CanvasGraphRenderer must be mounted before exporting an image.'
      )
    }

    if (this.lastSnapshot === null || current === null) {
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
    const includedIds = new Set(included)
    const omitted = info
      .filter((layer) => layer.enabled && !included.includes(layer.id))
      .map((layer) => layer.id)
    const legacy =
      !this.resizePending &&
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
      // The default limits bound a new bitmap. This one is already on screen.
      if (options.maxDimension !== undefined || options.maxPixels !== undefined)
        planImageExport(this.lastSnapshot, null, config)
      if (config.assets === 'error' && fallbacks.length)
        throw new Error(
          'Image export has unavailable managed visual assets: ' +
            fallbacks.map((item) => item.reason).join(', ')
        )
      dataUrl = encodeBitmap(this.canvas, type, quality)
    } else {
      const selected = selectImageExportSnapshot(current, config)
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
        const scale =
          config.scale === 'fit'
            ? fitImageExportScale(
                (candidate) =>
                  this.imageExportBounds(
                    svgSnapshotAtScale(selected, candidate),
                    metrics,
                    false,
                    includedIds
                  ),
                config
              )
            : config.scale
        const source =
          scale === undefined ? selected : svgSnapshotAtScale(selected, scale)
        const bounds =
          config.scope === 'viewport'
            ? null
            : this.imageExportBounds(source, metrics, false, includedIds)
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
            layerIds: includedIds,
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
          styleReport = this.effects!.scopedStyleTransitionReport(
            plan.snapshot,
            styleSample
          )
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
    const unbounded = this.layers.unboundedLayerIds(included)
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
      ...(config.scope !== 'viewport' && unbounded.length
        ? { unboundedLayerIds: unbounded }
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
    return this.exportInDetail(options.scope, (snapshot) =>
      this.paintSvg(options, snapshot)
    )
  }

  private paintSvg(
    options: GraphSvgExportOptions,
    current: RenderSnapshot<NodeData, EdgeData> | null
  ): GraphSvgExport {
    this.assertActive()
    const flowCapture = this.edgeFlow?.capture()
    if (!this.container || !this.canvas || !this.lastSnapshot || !current)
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
    if (options.scale !== undefined) {
      if (config.scope === 'viewport')
        throw new TypeError('SVG scale requires graph or selection scope.')
      if (
        options.scale !== 'fit' &&
        (!Number.isFinite(options.scale) || options.scale <= 0)
      )
        throw new RangeError("SVG scale must be 'fit' or finite and positive.")
    }
    const selected = selectImageExportSnapshot(current, config)
    if (
      selected.nodes.length + selected.edges.length + selected.labels.length >
      250000
    )
      throw new RangeError('SVG input exceeds the hard record-work limit.')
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
    let isRasterized = false
    // What the last attempt drew, up to where it failed.
    let largestPicture = 0
    let lastDensity = 0
    let failure: unknown
    try {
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
      const scale =
        options.scale === 'fit'
          ? fitImageExportScale(
              (candidate) =>
                this.imageExportBounds(
                  svgSnapshotAtScale(selected, candidate),
                  metrics,
                  false,
                  layerIds
                ),
              config
            )
          : options.scale
      const source =
        scale === undefined ? selected : svgSnapshotAtScale(selected, scale)
      const plan = planImageExport(
        source,
        config.scope === 'viewport'
          ? null
          : this.imageExportBounds(source, metrics, false, layerIds),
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
        this.crossingOptions?.enabled || flowCapture?.policy.enabled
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
      const paint = (detail: (typeof RASTER_DETAILS)[number]) =>
        paintSvgSnapshot({
          detail,
          snapshot,
          nativeNodes: native.nodes,
          edges: native.edges,
          width: plan.displayWidth,
          height: plan.displayHeight,
          offset: plan.offset,
          labels: resolved.labels,
          baselineBelow: (label, anchor) =>
            metrics.baselineBelow(label, anchor),
          labelPlacementReport: resolved.placementReport,
          geometries,
          crossingDisplays: scene?.crossingDisplays,
          edgeCrossings: scene?.crossings ?? undefined,
          edgeFlow,
          styleTransitions:
            styleSample &&
            this.effects!.scopedStyleTransitionReport(snapshot, styleSample),
          styleSample,
          visuals,
          runtime: this.visuals,
          images: this.decorations.images,
          layers: this.layers,
          layerIds,
          options: { ...options, scope: config.scope },
          rasterize: (bounds, draw, visualDensity) => {
            isRasterized = true
            const density = visualDensity ?? 1
            if (visualDensity === undefined)
              largestPicture = Math.max(
                largestPicture,
                bounds.maxX,
                bounds.maxY
              )
            else lastDensity = visualDensity
            const width = (Math.ceil(bounds.maxX - bounds.minX) + 2) * density,
              height = (Math.ceil(bounds.maxY - bounds.minY) + 2) * density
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
                density,
                0,
                0,
                density,
                (1 - bounds.minX) * density,
                (1 - bounds.minY) * density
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
      for (const detail of RASTER_DETAILS) {
        // Pictures that are small already would fail in the same place again.
        if (
          isRasterized &&
          detail.imagePixels >= largestPicture &&
          detail.density >= lastDensity
        )
          continue
        try {
          rasterPixels = largestPicture = lastDensity = 0
          return paint(detail)
        } catch (error) {
          const isLast = detail === RASTER_DETAILS.at(-1)
          if (isLast || !isRasterized || !(error instanceof RangeError))
            throw error
          failure = error
        }
      }
      throw failure
    } finally {
      metrics.clear()
      this.cachedScene = previousScene
      releaseScratchCanvas(scratch)
    }
  }

  /**
   * An edge with crossing jumps or moving dots on top of its stroke.
   *
   * @internal
   */
  protected override drawDecoratedEdge(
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
      const line = strokedEdgeGeometry(
        geometry,
        markers,
        edge.style.strokeWidth,
        1,
        edge.style.opacity
      )
      if (edge.style.haloWidth! > 0) {
        context.globalAlpha = edge.style.opacity * HALO_OPACITY
        context.lineWidth = edge.style.strokeWidth + 2 * edge.style.haloWidth!
        context.beginPath()
        traceEdgePath(context, line)
        context.stroke()
        context.globalAlpha = edge.style.opacity
      }
      context.lineWidth = edge.style.strokeWidth
      if (edge.style.strokeDash !== undefined)
        context.setLineDash([...dash.dash])
      if (edge.style.strokeDashOffset !== undefined)
        context.lineDashOffset = dash.offset
      context.beginPath()
      if (crossing !== undefined) traceEdgeCrossingDisplay(context, crossing)
      else traceEdgePath(context, line)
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
}

export interface CanvasGraphRendererOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends SlimCanvasGraphRendererOptions<NodeData, EdgeData> {
  readonly crossings?: EdgeCrossingOptions
  readonly edgeFlow?: EdgeFlowOptions
  readonly styleTransitions?: StyleTransitionOptions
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
