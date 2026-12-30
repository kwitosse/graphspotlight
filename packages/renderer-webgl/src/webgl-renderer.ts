import {
  createCanvasImageCache,
  CanvasGraphRenderer,
  fitCanvasPixelRatio,
  resolveEdgeGeometries,
  type AutomaticLabelOptions,
  type CanvasImageCache,
  type CanvasVisualsOptions,
  type GraphBackdrop,
  type GraphImageExport,
  type GraphImageExportOptions,
  type GraphItemLabel,
  type GraphItemRef,
  type GraphRenderer,
  type GraphRendererFrameCapability,
  type GraphRenderFrame,
  type GraphSvgExport,
  type GraphSvgExportOptions,
  type LabelPickResult,
  type LabelPlacementReport,
  type PickResult,
  type PositionedRenderLabel,
  type RenderLabelLayoutOptions,
  type RenderNode,
  type RenderSnapshot,
  type ScreenPoint,
  type ViewportSize,
  type WorldStrokeOptions
} from '@graphspotlight/renderer'
import {
  NodeDecorations,
  NODE_IMAGE_LIMITS,
  createRecordFilter,
  createWorldStrokeScaler,
  hasNodeDecorations,
  itemLabels,
  observeFontLoads,
  PresentationEnvironment,
  recordChanges,
  usesFont,
  type GraphPickFilter
} from '@graphspotlight/renderer/internal'

import { createColorResolver, type ColorResolver } from './color.js'
import { WebGLSceneProgram, type DrawOptions } from './gl.js'
import { LabelSprites, MIN_SPRITES } from './label-sprites.js'
import { CanvasLabelPainter } from './labels.js'
import {
  detectUnsupportedFeatures,
  type WebGLUnsupportedFeature
} from './scene.js'
import {
  CameraFrames,
  PART_WORK,
  type CameraPlacement,
  type PaintPart
} from './camera-frames.js'
import { SceneSample, type EdgeLengths } from './scene-sample.js'
import { ActiveItems } from './active-items.js'
import type { NodePictures } from './node-pictures.js'
import { WorldScene, type SceneChanges } from './world-scene.js'

/** Lets the page behind the graph show through. */
const CLEAR = [0, 0, 0, 0] as const

/**
 * Which backend painted the latest frame.
 *
 * @experimental
 */
export type GraphRendererBackend = 'webgl' | 'canvas'

/**
 * Why a frame was painted by the Canvas 2D fallback instead of WebGL.
 *
 * @experimental
 */
export type WebGLFallbackReason =
  | 'webgl-unavailable'
  | 'initialization-failed'
  | 'context-lost'
  | WebGLUnsupportedFeature

/** @experimental */
export interface WebGLFrameReport {
  readonly backend: GraphRendererBackend
  readonly fallbackReason?: WebGLFallbackReason
  /** Node instances and edge triangle vertices drawn in this frame. */
  readonly nodeInstances: number
  readonly edgeVertices: number
  readonly labels: number
  /** True when a pan or zoom reused the previous GPU buffers with a new camera. */
  readonly reusedBuffers: boolean
}

/** @experimental */
export interface WebGLGraphRendererOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly pixelRatio?: () => number
  /** Same label policy as CanvasGraphRenderer, so both backends place identical labels. */
  readonly labels?: AutomaticLabelOptions
  /** Interpret native edge stroke widths as world units on both backends. */
  readonly worldEdgeStroke?: WorldStrokeOptions
  /** Loads the images of node styles, as in CanvasGraphRenderer. */
  readonly images?: CanvasImageCache
  /**
   * As in CanvasGraphRenderer. Browsers keep such images from the GPU, so once
   * one shows, Canvas draws all images, icons and badges of nodes.
   */
  readonly imagesWithoutCors?: boolean
  /**
   * Own drawings of nodes and edges, as in CanvasGraphRenderer. WebGL paints
   * the drawing of a node once and then moves it, see `pictureKey`. Of edges it
   * draws the ready-made styles, such as `createFlowEdgeVisual`, and those of
   * `createCanvasEdgePatternVisual`. Canvas paints the whole frame if there are
   * others, or if the drawing of a node moves.
   */
  readonly visuals?: CanvasVisualsOptions<NodeData, EdgeData>
  /** Called when the painting backend changes (for example after context loss). */
  readonly onBackendChange?: (report: WebGLFrameReport) => void
  /** Test and diagnostics hook: treat WebGL as unavailable. */
  readonly disableWebGL?: boolean
}

// As in CanvasGraphRenderer: one more placement with more time once it rests.
const LABEL_RETRY_DELAY_MS = 100
const LABEL_RETRY_MS = 60
const NO_GEOMETRIES: ReturnType<typeof resolveEdgeGeometries> = new Map()

/**
 * In scenes with more instances than this, some long lines are left out while
 * the camera moves. Smaller ones always show everything.
 */
const LARGE_SCENE = 100_000
/** With more work than this many parts, a moving scene is painted in parts. */
const BUSY_PARTS = 2
/** Most graphs have no icons, so their code loads with the first one. */
let picturesModule: typeof import('./node-pictures.js') | undefined
/** How long the zoom rests before pictures get their best size. */
const PICTURE_REST_MS = 120

/** With more active items than this, a new image is painted while resting. */
const MAX_ACTIVE = 500
/** How long everything rests before a large scene is painted completely. */
const REST_MS = 120
/** Work of one node or line besides its length, see `ImagePlan`. */
const INSTANCE_WORK = 3
/** A large scene with less work than this many parts is painted in one go. */
const WHOLE_IMAGE_PARTS = 6
/** Work of an image that has to be there at once, and of one while moving. */
const FAST_IMAGE_PARTS = 4
const MOVING_IMAGE_PARTS = 12
/** Shapes that depend on the zoom wait for its end, up to this difference. */
const MAX_ZOOM_DRIFT = 2
/** With more edge styles than this, they stretch until the zoom ends. */
const MANY_DRAWN_EDGES = 300
/** The longest step a moving drawing makes in one frame. */
const MAX_MOTION_STEP_MS = 100
/** Edge styles with more parts than this are painted by Canvas. */
const MAX_DRAWN_PARTS = 1_000_000

const NO_CHANGES: SceneChanges = {
  complete: true,
  nodes: new Map(),
  edges: new Map()
}

const createDecoratedNodeFilter = () =>
  createRecordFilter<RenderNode>(({ style }) => hasNodeDecorations(style))

const DEFAULT_SIZE: ViewportSize = Object.freeze({ width: 1, height: 1 })

/**
 * Optional WebGL2 renderer for the existing GraphRenderer contract. Nodes,
 * edges and markers are drawn on the GPU; labels use a Canvas 2D text pass;
 * picking and image/SVG export delegate to an internal CanvasGraphRenderer so
 * results stay identical to the default backend. Any frame the GPU slice
 * cannot draw (no WebGL2, context loss, dashed edges) is painted by Canvas.
 *
 * @experimental
 */
export class WebGLGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphRenderer<NodeData, EdgeData> {
  private readonly canvasRenderer: CanvasGraphRenderer<NodeData, EdgeData>
  private readonly labelOptions: RenderLabelLayoutOptions
  private readonly scaleNativeEdges: ReturnType<typeof createWorldStrokeScaler>
  private readonly options: WebGLGraphRendererOptions<NodeData, EdgeData>
  private visuals: CanvasVisualsOptions<NodeData, EdgeData>
  /** What Canvas has to paint, down to this zoom. */
  private canvasOnly:
    { snapshot: RenderSnapshot<NodeData, EdgeData>; zoom: number } | undefined
  /** Edges whose styles have too many parts, from this zoom on. */
  private tooManyParts: { edges: readonly unknown[]; zoom: number } | undefined
  private readonly colors: ColorResolver
  private container: HTMLElement | null = null
  private root: HTMLDivElement | null = null
  private glCanvas: HTMLCanvasElement | null = null
  private labelCanvas: HTMLCanvasElement | null = null
  private fallbackHost: HTMLDivElement | null = null
  private gl: WebGL2RenderingContext | null = null
  private program: WebGLSceneProgram | null = null
  private labelPainter: CanvasLabelPainter | null = null
  /** Paints many labels at once. Null if this GPU cannot do it. */
  private labelSprites: LabelSprites | null | undefined
  private labelsCleared = false
  private labelPlacements: LabelPlacementReport | null = null
  private drawnLabels: readonly PositionedRenderLabel[] = []
  private labelRetry: ReturnType<typeof setTimeout> | null = null
  private retryingLabels = false
  private stopObservingFonts: (() => void) | null = null
  private invalidatingLabels = false
  private labelRedrawPending = false
  private contextLost = false
  private unavailable: WebGLFallbackReason | null = null
  private size: ViewportSize = DEFAULT_SIZE
  private canvasPixelRatio: number | null = null
  /** The next frame resizes the bitmaps. Doing it earlier would blank them. */
  private resizePending = false
  private lastSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  private scene: WorldScene | null = null
  private cameraFrames: CameraFrames | null = null
  /** Camera and look of the last painted frame of a large scene. */
  private lastView: string | null = null
  /** Whether the last frame took too long to paint for a moving camera. */
  private busy = false
  /** What the image in `cameraFrames` does not show yet. */
  private readonly active = new ActiveItems()
  /** The camera and the active items rest, so the exact image is due. */
  private resting = false
  private restTimer: ReturnType<typeof setTimeout> | undefined
  /** Frame that paints the next part of the image with all lines. */
  private refining: number | undefined
  private sceneSample: {
    readonly scene: WorldScene
    readonly sample: SceneSample
  } | null = null
  private report: WebGLFrameReport | null = null
  /** The same on the GPU. Null if this GPU cannot do it. */
  private pictures: NodePictures | null | undefined
  private loadingPictures = false
  private picturesRest = false
  /** Exists while there are own drawings, because some may move. */
  private motion: GraphRendererFrameCapability | undefined
  private motionTime = 0
  /** The clock of the last frame. Null before motion starts. */
  private lastFrameTime: number | null = null
  private environment: PresentationEnvironment | null = null
  /** Placed labels of the last frame, while only drawings move. */
  private labelLayout: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly layout: ReturnType<CanvasLabelPainter['layout']>
  } | null = null
  private pictureTimer: ReturnType<typeof setTimeout> | undefined
  /** Paints images, icons and badges on the canvas under the labels. */
  private readonly decorations: NodeDecorations
  private readonly ownImages: CanvasImageCache | null
  private decoratedNodes = createDecoratedNodeFilter()
  private invalidationHandler: (() => void) | null = null
  private backdrop: GraphBackdrop | null = null
  private destroyed = false
  private readonly onContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    this.program = null
    this.labelSprites?.clear()
    this.labelSprites = undefined
    this.pictures = undefined
    this.cameraFrames = null
    this.clearCameraFrames()
    this.scene = null
    this.invalidate()
  }
  private readonly onContextRestored = () => {
    this.contextLost = false
    this.initializeProgram()
    this.invalidate()
  }

  constructor(options: WebGLGraphRendererOptions<NodeData, EdgeData> = {}) {
    this.options = options
    this.labelOptions = resolveLabelOptions(options.labels)
    this.scaleNativeEdges = createWorldStrokeScaler(
      options.worldEdgeStroke,
      'worldEdgeStroke'
    )
    this.colors = createColorResolver()
    this.visuals = options.visuals ?? {}
    this.motion = this.createMotion()
    // Shared with the Canvas renderer, so that an export has the same images.
    this.ownImages = options.images
      ? null
      : createCanvasImageCache({
          ...NODE_IMAGE_LIMITS,
          withoutCors: options.imagesWithoutCors
        })
    const images = options.images ?? this.ownImages!
    this.decorations = new NodeDecorations(() => {
      this.pictures?.refresh()
      this.invalidate()
    }, images)
    this.canvasRenderer = new CanvasGraphRenderer<NodeData, EdgeData>({
      pixelRatio: () => this.ratio(),
      images,
      worldEdgeStroke: options.worldEdgeStroke,
      ...(options.labels ? { labels: options.labels } : {}),
      ...(options.visuals ? { visuals: options.visuals } : {})
    })
    this.canvasRenderer.setInvalidationHandler(() => {
      if (!this.invalidatingLabels) this.invalidate()
    })
  }

  /** Asks for frames while a drawing in view moves. */
  get frame(): GraphRendererFrameCapability | undefined {
    return this.motion
  }

  private createMotion(): GraphRendererFrameCapability | undefined {
    this.lastFrameTime = null
    if (!this.visuals.node && !this.visuals.edge) return undefined
    let failed = false
    return Object.freeze({
      needsFrame: () => {
        if (failed || !this.report) return false
        if (this.report.backend === 'canvas')
          return this.canvasRenderer.frame?.needsFrame() ?? false
        if (!this.lastSnapshot || !this.scene?.isMoving(this.lastSnapshot))
          return false
        if (!this.environment) {
          this.environment = new PresentationEnvironment(() =>
            this.invalidate()
          )
          this.environment.setEnabled(true)
          this.environment.mount(this.root!.ownerDocument)
        }
        return this.mayMove()
      },
      onError: (cause: unknown) => {
        failed = true
        this.canvasRenderer.frame?.onError(cause)
      }
    })
  }

  private mayMove(): boolean {
    return !this.environment?.hidden && !this.environment?.reduced
  }

  /** A hidden tab or a stalled page must not make the motion jump. */
  private advance(frame: GraphRenderFrame | undefined): void {
    if (!frame) return
    if (this.lastFrameTime !== null && this.environment && this.mayMove())
      this.motionTime += Math.min(
        MAX_MOTION_STEP_MS,
        Math.max(0, frame.timeMs - this.lastFrameTime)
      )
    this.lastFrameTime = frame.timeMs
  }

  private invalidate(): void {
    if (this.invalidationHandler) this.invalidationHandler()
    else if (this.lastSnapshot) this.render(this.lastSnapshot)
  }

  /** Backend of the latest frame, or the one the next frame will use. */
  get backend(): GraphRendererBackend {
    return this.report?.backend ?? (this.webglReady() ? 'webgl' : 'canvas')
  }

  getFrameReport(): WebGLFrameReport | null {
    return this.report
  }

  setInvalidationHandler(handler: (() => void) | null): void {
    this.invalidationHandler = handler
  }

  /** Replaces the own drawings of nodes and edges. */
  setVisuals(visuals: CanvasVisualsOptions<NodeData, EdgeData>): void {
    this.assertActive()
    this.canvasRenderer.setVisuals(visuals)
    this.visuals = visuals
    this.motion = this.createMotion()
    this.dropPictures()
    this.invalidate()
  }

  /** Draws again after something changed that own drawings use. */
  invalidateVisuals(): void {
    this.canvasRenderer.invalidateVisuals()
    this.dropPictures()
    this.invalidate()
  }

  private dropPictures(): void {
    this.canvasOnly = this.tooManyParts = undefined
    if (!this.pictures) return
    this.pictures = undefined
    this.scene = null
  }

  setBackdrop(backdrop: GraphBackdrop | null): void {
    this.backdrop = backdrop
    // It paints the fallback and the exports, and asks for a new frame.
    this.canvasRenderer.setBackdrop(backdrop)
    this.invalidate()
  }

  private updateFonts(names: (fontFamily: string) => boolean): void {
    if (!this.lastSnapshot || !usesFont(this.lastSnapshot, names)) return
    // A frame of the Canvas fallback comes from the renderer that drew it.
    if (this.report?.backend === 'canvas') this.labelPainter?.clear()
    else this.invalidateLabels()
  }

  /**
   * Measures labels again and draws. A mounted renderer does this by itself when
   * a web font that it uses has loaded. Call it after other font changes.
   */
  invalidateLabels(): void {
    this.assertActive()
    this.labelPainter?.clear()
    this.labelSprites?.clear()
    this.labelLayout = null
    this.pictures?.repaint()
    // Its own request for a frame would only repeat the one below.
    this.invalidatingLabels = true
    try {
      this.canvasRenderer.invalidateLabels()
    } finally {
      this.invalidatingLabels = false
    }
    if (this.lastSnapshot === null) return
    if (this.invalidationHandler) {
      this.invalidationHandler()
      return
    }
    if (this.labelRedrawPending) return
    this.labelRedrawPending = true
    queueMicrotask(() => {
      this.labelRedrawPending = false
      if (this.lastSnapshot) this.render(this.lastSnapshot)
    })
  }

  mount(container: HTMLElement): void {
    this.assertActive()
    if (this.container === container && this.root !== null) return
    this.unmount()
    const document = container.ownerDocument ?? globalThis.document
    const root = document.createElement('div')
    root.setAttribute('data-graphora-renderer', 'webgl')
    root.style.position = 'relative'
    root.style.display = 'block'
    const glCanvas = document.createElement('canvas')
    glCanvas.setAttribute('data-graphora-renderer-layer', 'webgl')
    glCanvas.style.display = 'block'
    // With a percentage, it claims no width in a grid or flex layout. Otherwise
    // the graph could grow with the window, but never shrink again.
    glCanvas.style.maxWidth = 'calc(100% + 1px)'
    const labelCanvas = document.createElement('canvas')
    labelCanvas.setAttribute('data-graphora-renderer-layer', 'labels')
    Object.assign(labelCanvas.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      pointerEvents: 'none'
    })
    const fallbackHost = document.createElement('div')
    fallbackHost.setAttribute('data-graphora-renderer-layer', 'canvas-fallback')
    fallbackHost.style.display = 'none'
    root.append(glCanvas, labelCanvas, fallbackHost)
    container.appendChild(root)
    this.container = container
    this.root = root
    this.glCanvas = glCanvas
    this.labelCanvas = labelCanvas
    this.fallbackHost = fallbackHost
    const labelContext = labelCanvas.getContext('2d')
    if (labelContext === null)
      throw new Error('WebGLGraphRenderer requires a 2D canvas for labels.')
    this.labelPainter = new CanvasLabelPainter(labelContext)
    this.canvasRenderer.mount(fallbackHost)
    this.stopObservingFonts = observeFontLoads(document, (names) =>
      this.updateFonts(names)
    )
    this.unavailable = null
    if (this.options.disableWebGL) this.unavailable = 'webgl-unavailable'
    else {
      const gl = glCanvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false
      })
      if (gl === null) this.unavailable = 'webgl-unavailable'
      else {
        this.gl = gl
        glCanvas.addEventListener('webglcontextlost', this.onContextLost)
        glCanvas.addEventListener(
          'webglcontextrestored',
          this.onContextRestored
        )
        this.initializeProgram()
      }
    }
    this.applySize()
  }

  unmount(): void {
    this.environment?.unmount()
    this.environment = null
    this.labelLayout = null
    this.cancelLabelRetry()
    this.stopObservingFonts?.()
    this.stopObservingFonts = null
    this.retryingLabels = false
    if (this.glCanvas) {
      this.glCanvas.removeEventListener('webglcontextlost', this.onContextLost)
      this.glCanvas.removeEventListener(
        'webglcontextrestored',
        this.onContextRestored
      )
    }
    this.clearCameraFrames()
    try {
      this.program?.dispose()
      if (this.gl && !this.gl.isContextLost()) {
        this.cameraFrames?.dispose()
        this.labelSprites?.dispose()
      }
    } finally {
      clearTimeout(this.pictureTimer)
      this.labelSprites = undefined
      this.pictures = undefined
      this.cameraFrames = null
      this.program = null
      if (this.gl && !this.gl.isContextLost())
        this.gl.getExtension('WEBGL_lose_context')?.loseContext()
      this.gl = null
      this.scene = null
      this.contextLost = false
      this.decorations.images.release()
      this.decoratedNodes = createDecoratedNodeFilter()
      this.canvasRenderer.unmount()
      this.labelPainter?.clear()
      this.labelPainter = null
      this.root?.remove()
      this.root = null
      this.glCanvas = null
      this.labelCanvas = null
      this.canvasPixelRatio = null
      this.resizePending = false
      this.fallbackHost = null
      this.container = null
      this.lastSnapshot = null
      this.report = null
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.invalidationHandler = null
    try {
      this.unmount()
    } finally {
      this.destroyed = true
      this.canvasRenderer.destroy()
      this.ownImages?.dispose()
    }
  }

  resize(size: ViewportSize): void {
    this.assertActive()
    if (
      !Number.isFinite(size.width) ||
      !Number.isFinite(size.height) ||
      size.width <= 0 ||
      size.height <= 0
    )
      throw new RangeError('Renderer size must be finite and positive.')
    this.size = { width: size.width, height: size.height }
    this.canvasRenderer.resize(this.size)
    if (this.report === null) this.applySize()
    else {
      this.resizePending = true
      this.applyDisplaySize()
    }
  }

  render(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    frame?: GraphRenderFrame
  ): void {
    this.assertActive()
    this.advance(frame)
    this.lastSnapshot = snapshot
    this.labelPlacements = null
    this.drawnLabels = []
    if (this.root === null) return
    const ratio = this.ratio()
    if (this.canvasPixelRatio !== ratio) this.canvasRenderer.resize(this.size)
    if (this.canvasPixelRatio !== ratio || this.resizePending)
      this.applySize(ratio)
    const previous = this.report?.backend
    const reason = this.fallbackReason()
    let report: WebGLFrameReport
    if (reason === null) {
      const painted = this.paintWebGL(snapshot, ratio)
      report =
        typeof painted === 'string'
          ? this.paintCanvas(snapshot, painted, frame)
          : painted
    } else report = this.paintCanvas(snapshot, reason, frame)
    this.report = Object.freeze(report)
    this.retryLabelsWhenIdle()
    if (previous !== report.backend) this.options.onBackendChange?.(this.report)
  }

  pick(
    point: ScreenPoint,
    snapshot: RenderSnapshot<NodeData, EdgeData> | undefined = this
      .lastSnapshot ?? undefined,
    skip?: GraphPickFilter
  ): PickResult<NodeData, EdgeData> | null {
    this.assertActive()
    return this.canvasRenderer.pick(point, snapshot, skip)
  }

  pickLabel(
    point: ScreenPoint,
    snapshot: RenderSnapshot<NodeData, EdgeData> | undefined = this
      .lastSnapshot ?? undefined
  ): LabelPickResult<NodeData, EdgeData> | null {
    this.assertActive()
    return this.canvasRenderer.pickLabel(point, snapshot)
  }

  getItemLabels(item: GraphItemRef): readonly GraphItemLabel[] {
    return this.report?.backend === 'webgl'
      ? itemLabels(item, this.drawnLabels, this.size)
      : this.canvasRenderer.getItemLabels(item)
  }

  /** Exports through the Canvas backend, so bitmaps match the default renderer. */
  exportImage(options?: GraphImageExportOptions): GraphImageExport {
    this.prepareCanvasExport()
    return this.canvasRenderer.exportImage(options)
  }

  /** Exports through the Canvas backend's SVG writer. */
  exportSvg(options?: GraphSvgExportOptions): GraphSvgExport {
    this.prepareCanvasExport()
    return this.canvasRenderer.exportSvg(options)
  }

  getLabelPlacements() {
    return this.report?.backend === 'webgl'
      ? this.labelPlacements
      : this.canvasRenderer.getLabelPlacements()
  }

  /** A slow first frame can leave labels out, so place them once more. */
  private retryLabelsWhenIdle(): void {
    this.cancelLabelRetry()
    const retried = this.retryingLabels
    this.retryingLabels = false
    if (
      retried ||
      this.labelPlacements?.exhausted !== 'time' ||
      this.labelOptions.maxPlacementMs !== undefined
    )
      return
    this.labelRetry = setTimeout(() => {
      this.labelRetry = null
      this.retryingLabels = true
      // An engine would first prepare the whole unchanged graph again.
      if (this.lastSnapshot && (this.program?.instances ?? 0) > LARGE_SCENE)
        this.render(this.lastSnapshot)
      else this.invalidate()
    }, LABEL_RETRY_DELAY_MS)
  }

  private cancelLabelRetry(): void {
    if (this.labelRetry !== null) clearTimeout(this.labelRetry)
    this.labelRetry = null
  }

  private prepareCanvasExport(): void {
    this.assertActive()
    if (this.root === null || this.lastSnapshot === null)
      throw new Error(
        'WebGLGraphRenderer must be mounted and render a snapshot before exporting.'
      )
    if (this.report?.backend !== 'canvas')
      this.canvasRenderer.render(this.lastSnapshot)
  }

  private paintWebGL(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    ratio: number
  ): WebGLFrameReport | WebGLUnsupportedFeature {
    const program = this.program!
    const { viewport } = snapshot
    const { worldEdgeStroke } = this.options
    const minWorldStroke = worldEdgeStroke
      ? (worldEdgeStroke.minPixels ?? 0)
      : null
    const records = snapshot as RenderSnapshot
    const decorated = this.decoratedNodes(records.nodes)
    const ownDrawings = !!(this.visuals.node || this.visuals.edge)
    if (decorated.length > 0 || ownDrawings) this.startPictures(program)
    if (ownDrawings && !this.drawsVisuals(snapshot)) return 'custom-visual'
    if (this.pictures) this.pictures.time = this.motionTime
    let scene = this.scene?.accepts(records) ? this.scene : null
    // Small scenes are painted completely anyway.
    const large = this.busy || program.instances > LARGE_SCENE
    const update = scene?.update(
      records,
      large,
      (!large && scene.drawnEdges <= MANY_DRAWN_EDGES) ||
        this.resting ||
        scene.zoomDrift(viewport) > MAX_ZOOM_DRIFT
    )
    let reusedBuffers = true
    if (!scene || !update) {
      if (
        detectUnsupportedFeatures(records).length > 0 &&
        (worldEdgeStroke || !this.startPictures(program))
      )
        return 'edge-dash'
      scene = this.scene = new WorldScene(
        records,
        this.colors,
        minWorldStroke,
        this.pictures?.begin(records)
      )
      // Puts raised items on top.
      scene.update(records)
      program.setScene(scene)
      reusedBuffers = false
    } else if (update.nodes.length > 0 || update.edges.length > 0) {
      program.setScene(scene, update)
      reusedBuffers = false
    }
    if (this.visuals.edge && scene.edgeCount > MAX_DRAWN_PARTS) {
      this.tooManyParts = {
        edges: recordChanges(records.edges).base,
        zoom: viewport.zoom
      }
      return 'custom-visual'
    }
    const { pictures } = this
    const hasPatterns = pictures?.hasPatterns === true
    const { displayDetail } = snapshot
    // With less detail, Canvas paints those of a few active nodes.
    const allDetail =
      (displayDetail?.nodeVisuals ?? displayDetail?.nodeLabels ?? 'all') ===
      'all'
    let prepared = false
    if (ownDrawings || hasPatterns || (decorated.length > 0 && allDetail)) {
      prepared =
        !pictures?.needsCanvas &&
        this.preparePictures(records, ratio) &&
        (!hasPatterns || this.drawPatterns(program))
      // Only what belongs to the style of a node has a place on the canvas above.
      if (!prepared && (ownDrawings || hasPatterns)) {
        this.canvasOnly = {
          snapshot,
          zoom: pictures?.needsCanvas ? 0 : viewport.zoom
        }
        // A new scene finds out whether it still does.
        if (pictures?.needsCanvas) this.scene = null
        return ownDrawings ? 'custom-visual' : 'edge-dash'
      }
    }
    const picturesOnGpu = prepared && allDetail
    this.showBackend('webgl')
    this.paintScene(
      program,
      {
        scale: viewport.zoom,
        offsetX:
          (scene.origin.x - viewport.center.x) * viewport.zoom +
          viewport.width / 2,
        offsetY:
          (scene.origin.y - viewport.center.y) * viewport.zoom +
          viewport.height / 2
      },
      {
        ...this.size,
        ratio,
        minWorldStroke,
        nodePictures: picturesOnGpu,
        pictureVersion: prepared ? pictures!.version : 0,
        background: this.backdrop
          ? CLEAR
          : this.colors(snapshot.theme.backgroundColor)
      },
      reusedBuffers,
      scene,
      reusedBuffers ? NO_CHANGES : update?.changes
    )
    const labels = this.paintLabels(
      snapshot,
      ratio,
      picturesOnGpu ? [] : decorated
    )
    return {
      backend: 'webgl',
      nodeInstances: scene.nodeCount,
      edgeVertices: scene.edgeCount * 6,
      labels,
      reusedBuffers
    }
  }

  /** Whether WebGL can draw what an app draws itself in this frame. */
  private drawsVisuals({
    nodes,
    edges,
    viewport,
    displayDetail: detail
  }: RenderSnapshot<NodeData, EdgeData>): boolean {
    const { canvasOnly, tooManyParts } = this
    return (
      !!this.pictures &&
      !(
        tooManyParts?.edges === recordChanges(edges).base &&
        viewport.zoom >= tooManyParts.zoom
      ) &&
      !(
        canvasOnly?.snapshot.nodes === nodes &&
        canvasOnly.snapshot.edges === edges &&
        viewport.zoom >= canvasOnly.zoom
      ) &&
      // The simplified drawings of reduced detail are not worth pictures.
      [
        detail?.nodeVisuals ?? detail?.nodeLabels,
        detail?.edgeVisuals ?? detail?.edgeLabels
      ].every((level) => (level ?? 'all') === 'all')
    )
  }

  private drawPatterns(program: WebGLSceneProgram): boolean {
    try {
      program.drawPatterns()
      return true
    } catch {
      return false
    }
  }

  /** Returns whether they are there now. */
  private startPictures(program: WebGLSceneProgram): boolean {
    if (this.pictures !== undefined || this.loadingPictures)
      return !!this.pictures
    if (!picturesModule) {
      // Canvas paints them until then.
      this.loadingPictures = true
      import('./node-pictures.js').then(
        (loaded) => {
          picturesModule = loaded
          this.loadingPictures = false
          if (!this.destroyed) this.invalidate()
        },
        () => {
          this.pictures = null
          this.loadingPictures = false
        }
      )
      return false
    }
    try {
      const pictures = new picturesModule.NodePictures(
        this.gl!,
        this.glCanvas!.ownerDocument,
        this.decorations.images,
        this.colors,
        !this.options.worldEdgeStroke,
        this.visuals as CanvasVisualsOptions,
        () => this.invalidateVisuals()
      )
      program.setPictures(pictures)
      this.pictures = pictures
      // Its nodes know nothing about pictures.
      this.scene = null
    } catch {
      this.pictures = null
    }
    return !!this.pictures
  }

  /** Returns false if Canvas has to paint them. */
  private preparePictures(snapshot: RenderSnapshot, ratio: number): boolean {
    clearTimeout(this.pictureTimer)
    if (!this.pictures?.prepare(snapshot, ratio, this.picturesRest))
      return false
    if (!this.pictures.exact)
      this.pictureTimer = setTimeout(() => {
        if (!this.lastSnapshot) return
        this.picturesRest = true
        try {
          this.render(this.lastSnapshot)
        } finally {
          this.picturesRest = false
        }
      }, PICTURE_REST_MS)
    return true
  }

  private paintScene(
    program: WebGLSceneProgram,
    camera: CameraPlacement,
    look: Omit<DrawOptions, keyof CameraPlacement>,
    reusedBuffers: boolean,
    scene: WorldScene,
    changes: SceneChanges | undefined
  ): void {
    const large = program.instances > LARGE_SCENE
    const density = look.ratio / 2
    const workOf = (length: number) =>
      length * density + program.instances * INSTANCE_WORK
    const busyWork = BUSY_PARTS * (this.cameraFrames?.partWork ?? PART_WORK)
    let lines: EdgeLengths | undefined
    // No line can be longer in view than from corner to corner.
    const longestLine = Math.hypot(look.width, look.height)
    if (large || workOf(scene.edgeCount * longestLine) > busyWork) {
      if (this.sceneSample?.scene !== scene || !(reusedBuffers || changes))
        this.sceneSample = { scene, sample: new SceneSample(scene) }
      lines = this.sceneSample.sample.measure(camera, look)
    }
    const work = workOf(lines?.total ?? 0)
    this.busy = large || work > busyWork
    if (!lines || !this.busy) {
      this.clearCameraFrames()
      program.draw({ ...camera, ...look })
      if (scene.zoomDrift(this.lastSnapshot!.viewport) !== 1)
        this.paintWhenResting()
      return
    }
    // The last image is of use only if nothing but the camera changed.
    const lookKey = JSON.stringify(look)
    const view = lookKey + JSON.stringify(camera)
    const unmoved = this.lastView === view
    const followed = this.lastView?.startsWith(lookKey) === true
    this.lastView = view
    this.stopRefining()
    const gl = this.gl!
    const frames = (this.cameraFrames ??= new CameraFrames(gl))
    const { sample } = this.sceneSample!
    const optionsFor = (at: CameraPlacement) => ({
      ...at,
      ...look,
      crowd: large ? sample.crowd(at.scale, look.ratio) : 1
    })
    const options = optionsFor(camera)
    const { partWork } = frames
    const longest = (parts: number) =>
      large ? lines.longest((parts * partWork) / density) : 0
    const inOneFrame = !large || work <= WHOLE_IMAGE_PARTS * partWork
    /** Paints all at once, without most long lines if they take too long. */
    const paintNow = (runs?: ReturnType<ActiveItems['leaveOut']>) => {
      const detail = inOneFrame ? 0 : longest(FAST_IMAGE_PARTS)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      program.draw({ ...options, longest: detail }, undefined, runs)
      frames.capture(camera, detail === 0)
      // Without an image to improve, this one has to be the final one.
      if (detail > 0 && !frames.shows(camera))
        program.draw(options, undefined, runs)
    }
    const isFinal = () =>
      frames.isComplete(camera) &&
      scene.zoomDrift(this.lastSnapshot!.viewport) === 1
    const paintPart: PaintPart = (at, part, longest, size) =>
      program.draw({ ...optionsFor(at), ...size, longest }, part)

    if (changes) this.active.add(changes)
    if (
      unmoved &&
      changes &&
      frames.covers(camera, look) &&
      !(this.resting && inOneFrame && !frames.shows(camera)) &&
      !(this.resting && inOneFrame && this.active.count > MAX_ACTIVE)
    ) {
      if (this.resting && inOneFrame && this.active.count > 0) {
        // The image stays, because it can show the next active items sooner.
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        program.draw(options)
        return
      }
      if (changes.nodes.size + changes.edges.size > 0) frames.restart()
      if (this.resting && !frames.shows(camera))
        paintNow(this.active.leaveOut(scene))
      let over = this.active.instances(scene)
      let isShown = false
      if (over?.uncovered && !large && frames.isComplete(camera)) {
        const areas = this.active.areas(scene, options)
        if (areas) {
          frames.show(camera, look, look.background)
          const runs = this.active.repair(scene)
          for (const area of areas) {
            const pixels = program.drawArea(options, runs, area)
            if (pixels) frames.patch(pixels)
          }
          isShown = true
          over = this.active.instances(scene)
        }
      }
      if (over) {
        if (over.uncovered) paintNow(this.active.leaveOut(scene))
        else if (!isShown) frames.show(camera, look, look.background)
        const { nodes, edges } = over.uncovered
          ? this.active.instances(scene)!
          : over
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        program.drawOver(options, nodes, edges)
        if (this.resting && !inOneFrame && !frames.isComplete(camera)) {
          const { active } = this
          const runs =
            active.count > 0
              ? {
                  nodes: scene.runsWithout('nodes', active.nodePlaces()),
                  edges: scene.runsWithout('edges', active.edgePlaces())
                }
              : undefined
          this.refine(() => {
            const done = frames.refine(
              camera,
              look,
              performance.now(),
              work,
              (at, part, _, size) =>
                program.draw({ ...optionsFor(at), ...size }, part, runs)
            )
            // The new image shows none of them.
            if (done) active.leaveOut(scene)
            return done
          })
        } else if (
          !isFinal() ||
          (inOneFrame && nodes.length + edges.length > 0)
        )
          this.paintWhenResting()
        return
      }
    } else if (
      reusedBuffers &&
      !unmoved &&
      followed &&
      this.active.count === 0 &&
      frames.paint(
        camera,
        look,
        look.background,
        performance.now(),
        { work, longest: longest(MOVING_IMAGE_PARTS), whole: inOneFrame },
        paintPart
      )
    ) {
      this.paintWhenResting()
      return
    }
    this.active.clear()
    paintNow()
    if (frames.shows(camera) && !isFinal()) this.paintWhenResting()
  }

  private paintWhenResting(): void {
    // On a slow computer, the next frame of a movement can take that long.
    const delay = Math.max(REST_MS, 2 * (this.cameraFrames?.frameTime ?? 0))
    this.restTimer = setTimeout(() => {
      this.restTimer = undefined
      if (!this.lastSnapshot) return
      this.resting = true
      try {
        // The graph is unchanged, so the engine has nothing to prepare again.
        this.render(this.lastSnapshot)
      } finally {
        this.resting = false
      }
    }, delay)
  }

  /** Paints a part of an image in each frame, and shows the image at the end. */
  private refine(paintPart: () => boolean): void {
    const window = this.container?.ownerDocument.defaultView
    if (!window) return
    const next = () => {
      this.refining = undefined
      if (!this.lastSnapshot || !this.program) return
      if (paintPart()) this.render(this.lastSnapshot)
      else this.refining = window.requestAnimationFrame(next)
    }
    this.refining = window.requestAnimationFrame(next)
  }

  private stopRefining(): void {
    clearTimeout(this.restTimer)
    this.restTimer = undefined
    if (this.refining !== undefined)
      this.container?.ownerDocument.defaultView?.cancelAnimationFrame(
        this.refining
      )
    this.refining = undefined
  }

  private clearCameraFrames(): void {
    this.stopRefining()
    this.sceneSample = null
    this.lastView = null
    this.active.clear()
    this.cameraFrames?.reset()
  }

  private paintLabels(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    ratio: number,
    /** Nodes whose icons, images and badges the GPU did not paint. */
    decorated: readonly RenderNode[]
  ): number {
    const painter = this.labelPainter!
    const context = this.labelCanvas!.getContext('2d')!
    const noLabels =
      snapshot.labels.length === 0 && this.labelOptions.mode !== 'placement'
    if (decorated.length > 0) {
      this.clearLabelCanvas(false)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      this.decorations.paintAll(context, snapshot as RenderSnapshot, decorated)
    }
    if (noLabels) {
      if (decorated.length === 0) this.clearLabelCanvas(true)
      return 0
    }
    const { viewport } = snapshot
    const usesEdges = painter.usesEdges(snapshot.labels, this.labelOptions)
    const edges = usesEdges
      ? (this.scaleNativeEdges?.(snapshot.edges, viewport.zoom) ??
        snapshot.edges)
      : snapshot.edges
    const known = this.labelLayout
    const layouts =
      known?.snapshot === snapshot && !this.retryingLabels
        ? known.layout
        : painter.layout(
            edges === snapshot.edges ? snapshot : { ...snapshot, edges },
            this.retryingLabels
              ? { ...this.labelOptions, maxPlacementMs: LABEL_RETRY_MS }
              : this.labelOptions,
            usesEdges ? resolveEdgeGeometries(snapshot) : NO_GEOMETRIES
          )
    this.labelLayout = { snapshot, layout: layouts }
    this.labelPlacements = layouts.placementReport
    this.drawnLabels = layouts.labels
    const visible = painter.visible(
      layouts.labels,
      viewport.width,
      viewport.height
    )
    const { backgroundColor } = snapshot.theme
    let texts = visible
    // Images and icons are on the canvas above, and belong under the labels.
    if (decorated.length === 0) {
      texts = this.paintSprites(visible, ratio, backgroundColor) ?? visible
      this.clearLabelCanvas(texts.length === 0)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    painter.paint(texts, backgroundColor)
    return visible.length
  }

  private paintSprites(
    labels: readonly PositionedRenderLabel[],
    ratio: number,
    backgroundColor: string
  ): PositionedRenderLabel[] | null {
    if (labels.length < MIN_SPRITES || this.labelSprites === null) return null
    try {
      this.labelSprites ??= new LabelSprites(
        this.gl!,
        this.labelCanvas!.ownerDocument
      )
    } catch {
      this.labelSprites = null
      return null
    }
    return this.labelSprites.paint(labels, ratio, backgroundColor)
  }

  /** Clears it, unless it is empty since the last frame. */
  private clearLabelCanvas(staysEmpty: boolean): void {
    if (!staysEmpty || !this.labelsCleared) {
      const canvas = this.labelCanvas!
      const context = canvas.getContext('2d')!
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
    }
    this.labelsCleared = staysEmpty
  }

  private paintCanvas(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    reason: WebGLFallbackReason,
    frame?: GraphRenderFrame
  ): WebGLFrameReport {
    this.showBackend('canvas')
    this.clearCameraFrames()
    this.scene = null
    this.canvasRenderer.render(snapshot, frame)
    return {
      backend: 'canvas',
      fallbackReason: reason,
      nodeInstances: 0,
      edgeVertices: 0,
      labels: 0,
      reusedBuffers: false
    }
  }

  private showBackend(backend: GraphRendererBackend): void {
    const webgl = backend === 'webgl'
    this.glCanvas!.style.display = webgl ? 'block' : 'none'
    this.labelCanvas!.style.display = webgl ? 'block' : 'none'
    this.fallbackHost!.style.display = webgl ? 'none' : 'block'
  }

  private fallbackReason(): WebGLFallbackReason | null {
    if (this.unavailable !== null) return this.unavailable
    if (this.contextLost || this.gl?.isContextLost()) return 'context-lost'
    if (this.program === null) return 'initialization-failed'
    return null
  }

  private webglReady(): boolean {
    return this.root !== null && this.fallbackReason() === null
  }

  private initializeProgram(): void {
    if (this.gl === null) return
    try {
      this.program = new WebGLSceneProgram(this.gl)
      this.scene = null
    } catch {
      this.program = null
      if (!this.gl.isContextLost()) this.unavailable = 'initialization-failed'
    }
  }

  private applySize(ratio = this.ratio()): void {
    const width = Math.max(1, Math.round(this.size.width * ratio))
    const height = Math.max(1, Math.round(this.size.height * ratio))
    for (const canvas of [this.glCanvas, this.labelCanvas]) {
      if (canvas === null) continue
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
    }
    this.applyDisplaySize()
    this.canvasPixelRatio = ratio
    this.resizePending = false
  }

  private applyDisplaySize(): void {
    for (const element of [this.glCanvas, this.labelCanvas, this.root]) {
      if (element === null) continue
      if (element !== this.root) element.style.width = `${this.size.width}px`
      element.style.height = `${this.size.height}px`
    }
  }

  private ratio(): number {
    const ratio =
      this.options.pixelRatio?.() ??
      this.container?.ownerDocument?.defaultView?.devicePixelRatio ??
      globalThis.devicePixelRatio ??
      1
    return fitCanvasPixelRatio(
      Number.isFinite(ratio) && ratio > 0 ? ratio : 1,
      this.size
    )
  }

  private assertActive(): void {
    if (this.destroyed)
      throw new Error('WebGLGraphRenderer has been destroyed.')
  }
}

/** Mirrors CanvasGraphRenderer's automatic-label defaults. */
export function resolveLabelOptions(
  options: AutomaticLabelOptions | undefined
): RenderLabelLayoutOptions {
  const finite = (value: number | undefined, fallback: number) =>
    value === undefined || !Number.isFinite(value) || value < 0
      ? fallback
      : value
  const { minZoom, edgeMinZoom, ...rest } = options ?? {}
  return {
    ...rest,
    // Omitted, the shared label layout picks the default for the mode.
    ...(finite(minZoom, -1) < 0 ? {} : { minZoom }),
    ...(edgeMinZoom === undefined
      ? {}
      : { edgeMinZoom: finite(edgeMinZoom, 1) }),
    collisionPadding: finite(options?.collisionPadding, 3),
    showEdgeLabels: options?.showEdgeLabels ?? true
  } as RenderLabelLayoutOptions
}

/**
 * Whether this document can create a WebGL2 context.
 *
 * @experimental
 */
export function isWebGL2Available(
  document: Document | undefined = globalThis.document
): boolean {
  if (document === undefined) return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (gl === null) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/** @experimental */
export type GraphRendererPreference = 'canvas' | 'webgl' | 'auto'

/** @experimental */
export interface CreateGraphRendererOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends WebGLGraphRendererOptions<NodeData, EdgeData> {
  /** `canvas` (default) keeps CanvasGraphRenderer; `webgl` opts in; `auto` uses WebGL2 when available. */
  readonly renderer?: GraphRendererPreference
}

/**
 * Choose a renderer by explicit preference. Canvas stays the default; WebGL is
 * opt-in and still falls back to Canvas per frame when it cannot paint.
 *
 * @experimental
 */
export function createGraphRenderer<NodeData = unknown, EdgeData = unknown>(
  options: CreateGraphRendererOptions<NodeData, EdgeData> = {}
): GraphRenderer<NodeData, EdgeData> {
  const preference = options.renderer ?? 'canvas'
  const useWebGL =
    preference === 'webgl' || (preference === 'auto' && isWebGL2Available())
  if (!useWebGL)
    return new CanvasGraphRenderer<NodeData, EdgeData>({
      worldEdgeStroke: options.worldEdgeStroke,
      ...(options.visuals ? { visuals: options.visuals } : {}),
      ...(options.images ? { images: options.images } : {}),
      ...(options.pixelRatio ? { pixelRatio: options.pixelRatio } : {}),
      ...(options.labels ? { labels: options.labels } : {})
    })
  return new WebGLGraphRenderer<NodeData, EdgeData>(options)
}
