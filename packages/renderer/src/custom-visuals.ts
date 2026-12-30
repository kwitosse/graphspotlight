import type { GraphId } from '@graphspotlight/core'
import {
  svgNumber,
  type GraphSvgPrimitive,
  type SvgWriter
} from './svg-primitives.js'
import type {
  RenderEdge,
  RenderNode,
  RenderSnapshot,
  GraphImageAssetFallback
} from './contract.js'
import {
  distanceToEdgePath,
  edgePathBounds,
  type EdgePathGeometry
} from './edge-geometry.js'
import type { SharedSnapshot } from './kept-drawings.js'
import { largeGraphTools, MIN_REUSED_ITEMS } from './large-graphs.js'
import { isPreparedRenderSnapshot } from './immutable-snapshot.js'
import { nodeContains, nodeExtent, nodeZoom } from './node-shapes.js'
import { worldToScreen, type ScreenPoint, type WorldPoint } from './viewport.js'
import {
  inViewport,
  nodeScreenBounds,
  unionBounds,
  withBadgeBounds,
  type ScreenBounds
} from './spatial-scene.js'

/** Finite positive-area rectangle. Nodes use local world units; edges CSS pixels. */
export interface CanvasVisualBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

export interface CanvasNodeVisualContext<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly node: RenderNode<NodeData>
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
  /** Declared drawing bounds. They may reach past the node body. */
  readonly bounds: CanvasVisualBounds
  /** Call after captured application state/assets change, outside callbacks. */
  invalidate(): void
}

export interface CanvasEdgeVisualContext<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly edge: RenderEdge<EdgeData>
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
  readonly geometry: EdgePathGeometry
  invalidate(): void
}

/** The clock of moving visuals. It stands still while nothing may move. */
export interface CanvasVisualFrame {
  /** Milliseconds of motion so far. 0 before motion starts and when it is off. */
  readonly timeMs: number
}

/** Colors for the built-in body below a drawing. Omitted: the node's style. */
export interface CanvasNodeBodyPaint {
  readonly fill?: string
  readonly stroke?: string
}

export const imageVisualSvgLayers = Symbol('image visual SVG layers')
export type ImageVisualSvgLayers = readonly [
  background: GraphSvgPrimitive,
  artwork: readonly GraphSvgPrimitive[],
  outline?: GraphSvgPrimitive
]

function imageVisualLayersFor<N, E>(definition?: CanvasNodeVisual<N, E>) {
  type ImageSvgHook = NonNullable<CanvasNodeVisual<N, E>['svg']> & {
    [imageVisualSvgLayers]?(
      context: CanvasNodeVisualContext<N, E>
    ): ImageVisualSvgLayers
  }
  return (definition?.svg as ImageSvgHook | undefined)?.[imageVisualSvgLayers]
}

export interface CanvasNodeVisual<NodeData = unknown, EdgeData = unknown> {
  /** Replace a measured node's body painting and point picking, keeping its geometry. */
  readonly measuredBody?: 'replace'
  /**
   * Paint the built-in body below this drawing: its shape, outline and glow, in
   * these colors. The body then also defines picking, as on measured nodes.
   */
  body?(
    visual: Pick<
      CanvasNodeVisualContext<NodeData, EdgeData>,
      'node' | 'snapshot'
    >
  ): CanvasNodeBodyPaint
  /**
   * Nodes with the same text look the same, apart from their style and bounds.
   * `WebGLGraphRenderer` then draws them once for all. Without it, every node
   * has a drawing of its own there. `CanvasGraphRenderer` ignores it.
   */
  pictureKey?(node: RenderNode<NodeData>): string
  /** Repaint continuously while a node with this visual is in view. */
  readonly animated?: boolean
  /** Pure safe primitives in the same local coordinates as draw. */
  svg?(
    visual: CanvasNodeVisualContext<NodeData, EdgeData>,
    frame?: CanvasVisualFrame
  ): readonly GraphSvgPrimitive[]
  /** Pure status for resources actually used by this visual's draw fallback. */
  exportStatus?(): CanvasVisualExportStatus
  bounds(node: RenderNode<NodeData>): CanvasVisualBounds
  /** Optional node-local world bounds for rectangle/lasso selection only. */
  selectionBounds?(node: RenderNode<NodeData>): CanvasVisualBounds
  /** Context origin is the node center; coordinates and bounds are world units. */
  draw(
    context: CanvasRenderingContext2D,
    visual: CanvasNodeVisualContext<NodeData, EdgeData>,
    frame?: CanvasVisualFrame
  ): void
  hitTest(
    point: WorldPoint,
    visual: CanvasNodeVisualContext<NodeData, EdgeData>
  ): boolean
  /** Reduced LOD fallback; omitted means use built-in drawing and picking. */
  readonly simplified?: Omit<CanvasNodeVisual<NodeData, EdgeData>, 'simplified'>
}

export interface CanvasEdgeVisual<NodeData = unknown, EdgeData = unknown> {
  /** Repaint continuously while an edge with this visual is in view. */
  readonly animated?: boolean
  svg?(
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>,
    frame?: CanvasVisualFrame
  ): readonly GraphSvgPrimitive[]
  exportStatus?(): CanvasVisualExportStatus
  bounds(
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>
  ): CanvasVisualBounds
  /** Drawing replaces the complete edge (including any direction markers). */
  draw(
    context: CanvasRenderingContext2D,
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>,
    frame?: CanvasVisualFrame
  ): void
  /**
   * Return false for a miss or a finite, non-negative distance in CSS pixels
   * for a ranked hit. Legacy true hits have distance zero. The nearest edge
   * wins; the last painted edge wins ties.
   */
  hitTest(
    point: ScreenPoint,
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>
  ): boolean | number
  readonly simplified?: Omit<CanvasEdgeVisual<NodeData, EdgeData>, 'simplified'>
}

/**
 * Create a path-bound replacement with a fixed CSS-pixel stroke envelope.
 * Keep paint within half the declared width of the resolved centerline,
 * including caps and joins. Use CanvasEdgeVisual directly for off-path marks.
 */
export function createCanvasEdgeStrokeVisual<
  NodeData = unknown,
  EdgeData = unknown
>(
  strokeWidth: number,
  draw: CanvasEdgeVisual<NodeData, EdgeData>['draw']
): CanvasEdgeVisual<NodeData, EdgeData> {
  if (!Number.isFinite(strokeWidth) || strokeWidth <= 0)
    throw new RangeError(
      'Custom edge stroke width must be finite and positive.'
    )
  const hitRadius = Math.max(6, strokeWidth / 2)
  return {
    bounds: ({ geometry }) => edgePathBounds(geometry, hitRadius + 1),
    draw(context, visual, frame) {
      context.lineWidth = strokeWidth
      return draw(context, visual, frame)
    },
    hitTest: (point, { geometry }) =>
      distanceToEdgePath(point, geometry) <= hitRadius
  }
}

export interface CanvasVisualsOptions<NodeData = unknown, EdgeData = unknown> {
  readonly node?: (
    node: RenderNode<NodeData>,
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ) => CanvasNodeVisual<NodeData, EdgeData> | null
  readonly edge?: (
    edge: RenderEdge<EdgeData>,
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ) => CanvasEdgeVisual<NodeData, EdgeData> | null
}
export interface CanvasVisualExportStatus {
  readonly status: 'ready' | 'fallback'
  readonly reason?: string
  readonly assetUrl?: string
}

export interface NodeEntry<N, E> {
  readonly definition: CanvasNodeVisual<N, E>
  readonly imageSvgLayers?: (
    context: CanvasNodeVisualContext<N, E>
  ) => ImageVisualSvgLayers
  readonly context: CanvasNodeVisualContext<N, E>
  readonly screenBounds: ScreenBounds
  readonly replacesBody: boolean
  /** Decorates a measured body and reaches past it, for example with a badge. */
  readonly exceedsBody: boolean
  readonly bodyPaint?: CanvasNodeBodyPaint
  /** What the drawing covers on screen, if that is more than the body. */
  paintBounds?: ScreenBounds | null
}
interface EdgeEntry<N, E> {
  readonly definition: CanvasEdgeVisual<N, E>
  readonly context: CanvasEdgeVisualContext<N, E>
  readonly bounds: CanvasVisualBounds
}
export interface ResolvedCanvasVisuals<N, E> {
  readonly nodes: ReadonlyMap<string, NodeEntry<N, E>>
  readonly edges: ReadonlyMap<string, EdgeEntry<N, E>>
  /** Screen bounds of everything that moves. */
  readonly moving: readonly ScreenBounds[]
}

/**
 * The view for the drawing of an app. A node that its largest size holds back
 * is drawn as if people had zoomed in less, so that lines keep their width.
 */
export function drawingView<N, E>(
  snapshot: RenderSnapshot<N, E>,
  node: RenderNode<N>,
  viewport = snapshot.viewport
): RenderSnapshot<N, E> {
  const zoom = nodeZoom(node, viewport.zoom)
  if (node.style.maxSize === undefined || zoom >= viewport.zoom) return snapshot
  const { x, y } = worldToScreen(viewport, node.position)
  // Not a copy, because reading an entry of a shared snapshot has an effect.
  return Object.create(snapshot, {
    viewport: {
      enumerable: true,
      value: Object.freeze({
        ...viewport,
        zoom,
        center: {
          x: node.position.x - (x - viewport.width / 2) / zoom,
          y: node.position.y - (y - viewport.height / 2) / zoom
        }
      })
    }
  }) as RenderSnapshot<N, E>
}

/** The clock before motion starts. */
export const STILL: CanvasVisualFrame = Object.freeze({ timeMs: 0 })

/** Internal per-renderer registry/cache. No listeners, resources or global state. */
export class CanvasVisualRuntime<N, E> {
  private options: CanvasVisualsOptions<N, E> = Object.freeze({})
  /** Nodes that stand for a card in a file, drawn like any other node. */
  readonly cardPictures = new WeakSet<object>()
  private callbackActive = false
  private frame: CanvasVisualFrame = STILL
  private cached: {
    readonly snapshot: RenderSnapshot<N, E>
    readonly visuals: ResolvedCanvasVisuals<N, E>
  } | null = null
  /** The snapshot that callbacks see, as long as they read no other items. */
  private shared: SharedSnapshot<N, E> | null = null
  private readonly onInvalidate = () => this.invalidate()

  constructor(private readonly invalidateRenderer: () => void) {}

  configure(options: CanvasVisualsOptions<N, E>): void {
    this.assertMutable()
    for (const resolver of [options.node, options.edge])
      if (resolver !== undefined && typeof resolver !== 'function')
        throw new TypeError('Visual resolvers must be functions.')
    this.options = Object.freeze({ node: options.node, edge: options.edge })
    this.shared = null
    this.invalidate()
  }

  /**
   * Whether every drawing so far used only its own node. Then the page can keep
   * the drawings of all nodes that did not change.
   */
  get independent(): boolean {
    return this.shared?.independent === true && !this.options.edge
  }

  invalidate(): void {
    this.assertMutable()
    this.cached = null
    this.invalidateRenderer()
  }

  hasResolvers(): boolean {
    return this.options.node !== undefined || this.options.edge !== undefined
  }

  /** Whether edges can have a drawing of their own, which needs their shapes. */
  drawsEdges(): boolean {
    return this.options.edge !== undefined
  }

  /** Continue the motion by some time. */
  advance(elapsedMs: number): void {
    this.frame = { timeMs: this.frame.timeMs + elapsedMs }
  }

  clearCache(): void {
    this.cached = null
  }

  svgNode(entry: NodeEntry<N, E>, writer: SvgWriter): boolean {
    if (!entry.definition.svg) return false
    this.call(() => {
      const svgLayers = entry.imageSvgLayers
      if (!svgLayers) {
        writer.primitives(entry.definition.svg!(entry.context, this.frame))
        return
      }
      const opacity = entry.context.node.style.opacity
      const [background, artwork, outline] = svgLayers(entry.context)
      writer.primitives([{ ...background, opacity }])
      // Canvas composites the image once, separately from the background and outline.
      writer.append(`<g opacity="${svgNumber(opacity)}">`)
      writer.primitives(artwork)
      writer.append('</g>', 0)
      if (outline) writer.primitives([{ ...outline, opacity }])
    })
    return true
  }
  svgEdge(entry: EdgeEntry<N, E>, writer: SvgWriter): boolean {
    if (!entry.definition.svg) return false
    this.call(() =>
      writer.primitives(entry.definition.svg!(entry.context, this.frame))
    )
    return true
  }

  exportFallbacks(
    visuals: ResolvedCanvasVisuals<N, E> | null,
    width: number,
    height: number
  ): readonly GraphImageAssetFallback[] {
    const results: GraphImageAssetFallback[] = []
    if (visuals === null) return Object.freeze(results)
    for (const [ownerType, entries] of [
      ['node', visuals.nodes],
      ['edge', visuals.edges]
    ] as const) {
      for (const entry of entries.values()) {
        if (
          !entry.definition.exportStatus ||
          !inViewport(
            'screenBounds' in entry ? entry.screenBounds : entry.bounds,
            width,
            height
          )
        )
          continue
        const status = this.call(() => entry.definition.exportStatus?.())
        if (status === undefined) continue
        if (status.status !== 'ready' && status.status !== 'fallback')
          throw new TypeError(
            'Custom visual exportStatus must report ready or fallback.'
          )
        if (status.status === 'fallback')
          results.push(
            Object.freeze({
              ownerType,
              ownerId:
                'node' in entry.context
                  ? entry.context.node.id
                  : entry.context.edge.id,
              reason: status.reason ?? 'visual-resource-unavailable',
              ...(status.assetUrl === undefined
                ? {}
                : { assetUrl: status.assetUrl })
            })
          )
      }
    }
    return Object.freeze(results)
  }

  prepare(
    snapshot: RenderSnapshot<N, E>,
    geometries: ReadonlyMap<string, EdgePathGeometry>
  ): ResolvedCanvasVisuals<N, E> | null {
    if (!this.options.node && !this.options.edge) return null
    const tools =
      snapshot.nodes.length + snapshot.edges.length >= MIN_REUSED_ITEMS
        ? largeGraphTools()
        : undefined
    if (tools && !this.shared) {
      this.shared = tools.createSharedSnapshot<N, E>()
      // Nobody noticed what the drawings so far used.
      this.cached = null
    }
    const seen = this.shared?.independent
      ? this.shared.show(snapshot)
      : snapshot
    if (this.cached?.snapshot === snapshot) return this.cached.visuals
    const nodes = new Map<string, NodeEntry<N, E>>()
    const edges = new Map<string, EdgeEntry<N, E>>()
    const moving: ScreenBounds[] = []
    const invalidate = this.onInvalidate
    const kept =
      seen !== snapshot && this.cached && isPreparedRenderSnapshot(snapshot)
        ? tools?.keptDrawings(this.cached, snapshot)
        : undefined
    if (
      kept &&
      !this.options.edge &&
      this.cached!.snapshot.nodes === snapshot.nodes
    ) {
      this.cached = { snapshot, visuals: this.cached!.visuals }
      return this.cached.visuals
    }
    for (const node of this.options.node ? snapshot.nodes : []) {
      const known = kept?.get(node.key)
      if (known?.context.node === node) {
        nodes.set(node.key, known)
        continue
      }
      if (
        !node.style.visible ||
        node.style.opacity <= 0 ||
        this.cardPictures.has(node)
      )
        continue
      const resolved = this.call(() => this.options.node!(node, seen))
      const chosen = reduced(snapshot, 'node', node.id)
        ? resolved?.simplified
        : resolved
      if (!chosen) continue
      const definition = captureDefinition(chosen)
      const bounds = checkedBounds(this.call(() => definition.bounds(node)))
      const center = worldToScreen(snapshot.viewport, node.position)
      const view = drawingView(seen, node, snapshot.viewport)
      const { zoom } = view.viewport
      const screenBounds = Object.freeze({
        minX: center.x + bounds.minX * zoom,
        minY: center.y + bounds.minY * zoom,
        maxX: center.x + bounds.maxX * zoom,
        maxY: center.y + bounds.maxY * zoom
      })
      if (chosen.animated) moving.push(screenBounds)
      const bodyPaint = this.call(() => chosen.body?.({ node, snapshot: view }))
      const replacesBody =
        !bodyPaint &&
        (node.boundary !== 'rectangle' || chosen.measuredBody === 'replace')
      nodes.set(node.key, {
        definition,
        imageSvgLayers: imageVisualLayersFor(chosen),
        context: Object.freeze({ node, snapshot: view, bounds, invalidate }),
        replacesBody,
        exceedsBody: !replacesBody && exceedsBody(node, bounds),
        ...(bodyPaint && { bodyPaint }),
        screenBounds
      })
    }
    for (const edge of this.options.edge ? snapshot.edges : []) {
      if (!edge.style.visible || edge.style.opacity <= 0) continue
      const resolved = this.call(() => this.options.edge!(edge, snapshot))
      const chosen = reduced(snapshot, 'edge', edge.id)
        ? resolved?.simplified
        : resolved
      if (!chosen) continue
      const definition = captureDefinition(chosen)
      const geometry = geometries.get(edge.key)
      if (!geometry) continue
      const context = Object.freeze({ edge, snapshot, geometry, invalidate })
      const bounds = checkedBounds(this.call(() => definition.bounds(context)))
      if (chosen.animated) moving.push(bounds)
      edges.set(edge.key, { definition, context, bounds })
    }
    const visuals = { nodes, edges, moving }
    if (isPreparedRenderSnapshot(snapshot)) this.cached = { snapshot, visuals }
    return visuals
  }

  drawNode(context: CanvasRenderingContext2D, entry: NodeEntry<N, E>): void {
    const { node, snapshot, bounds } = entry.context
    const center = worldToScreen(snapshot.viewport, node.position)
    context.save()
    try {
      context.transform(
        snapshot.viewport.zoom,
        0,
        0,
        snapshot.viewport.zoom,
        center.x,
        center.y
      )
      clipBounds(context, bounds)
      context.globalAlpha = node.style.opacity
      context.fillStyle = node.style.fill
      context.strokeStyle = node.style.stroke
      context.lineWidth = node.style.strokeWidth / snapshot.viewport.zoom
      checkedDraw(
        this.call(() =>
          entry.definition.draw(context, entry.context, this.frame)
        )
      )
    } finally {
      context.restore()
    }
  }

  drawEdge(context: CanvasRenderingContext2D, entry: EdgeEntry<N, E>): void {
    context.save()
    try {
      clipBounds(context, entry.bounds)
      context.globalAlpha = entry.context.edge.style.opacity
      context.strokeStyle = entry.context.edge.style.stroke
      context.fillStyle = entry.context.edge.style.stroke
      context.lineWidth = entry.context.edge.style.strokeWidth
      checkedDraw(
        this.call(() =>
          entry.definition.draw(context, entry.context, this.frame)
        )
      )
    } finally {
      context.restore()
      context.beginPath()
    }
  }

  selectionScreenBounds(entry: NodeEntry<N, E>): ScreenBounds {
    const { definition, context, screenBounds } = entry
    const { node, snapshot } = context
    if (definition.selectionBounds === undefined) return screenBounds
    if (typeof definition.selectionBounds !== 'function')
      throw new TypeError('Custom node selectionBounds must be a function.')
    const bounds = checkedBounds(
      this.call(() => definition.selectionBounds!(node))
    )
    const { zoom } = snapshot.viewport
    const center = worldToScreen(snapshot.viewport, node.position)
    return Object.freeze({
      minX: center.x + bounds.minX * zoom,
      minY: center.y + bounds.minY * zoom,
      maxX: center.x + bounds.maxX * zoom,
      maxY: center.y + bounds.maxY * zoom
    })
  }

  /** Whether a point near a node hits its body or its custom visual. */
  containsNode(
    entry: NodeEntry<N, E> | undefined,
    node: RenderNode<N>,
    localPoint: WorldPoint
  ): boolean {
    if (!entry) return nodeContains(node, localPoint)
    if (entry.replacesBody) return this.hitNode(entry, localPoint)
    return (
      nodeContains(node, localPoint) ||
      (entry.exceedsBody && this.hitNode(entry, localPoint))
    )
  }

  /** Screen bounds of nodes whose visual replaces or reaches past the body. */
  nodeBounds(
    visuals: ResolvedCanvasVisuals<N, E>
  ): ReadonlyMap<string, ScreenBounds> {
    const result = new Map<string, ScreenBounds>()
    for (const [key, entry] of visuals.nodes) {
      const bounds = this.paintBounds(entry)
      if (bounds) result.set(key, bounds)
    }
    return result
  }

  paintBoundsOf(
    visuals: ResolvedCanvasVisuals<N, E> | null,
    key: string
  ): ScreenBounds | null {
    const entry = visuals?.nodes.get(key)
    return entry ? this.paintBounds(entry) : null
  }

  /** Null if a drawing stays inside the body of its node. */
  paintBounds(entry: NodeEntry<N, E>): ScreenBounds | null {
    if (!entry.replacesBody && !entry.exceedsBody) return null
    // An entry belongs to one camera.
    if (entry.paintBounds) return entry.paintBounds
    const { node, snapshot } = entry.context
    const center = worldToScreen(snapshot.viewport, node.position)
    const { zoom } = snapshot.viewport
    return (entry.paintBounds = entry.replacesBody
      ? node.style.badges === undefined
        ? entry.screenBounds
        : withBadgeBounds(node, center, zoom, entry.screenBounds)
      : unionBounds(entry.screenBounds, nodeScreenBounds(node, center, zoom)))
  }

  hitNode(entry: NodeEntry<N, E>, localPoint: WorldPoint): boolean {
    return (
      contains(entry.context.bounds, localPoint) &&
      checkedHit(
        this.call(() => entry.definition.hitTest(localPoint, entry.context))
      )
    )
  }
  hitEdge(entry: EdgeEntry<N, E>, point: ScreenPoint): number | null {
    if (!contains(entry.bounds, point)) return null
    const hit = this.call(() => entry.definition.hitTest(point, entry.context))
    if (hit === false) return null
    if (hit === true) return 0
    if (typeof hit !== 'number')
      throw new TypeError(
        'Custom edge hitTest must return a boolean or distance.'
      )
    if (!Number.isFinite(hit) || hit < 0)
      throw new RangeError(
        'Custom edge hitTest distance must be finite and non-negative.'
      )
    return hit
  }

  private call<T>(callback: () => T): T {
    if (this.callbackActive)
      throw new Error(
        'Custom visual callbacks cannot reenter rendering or picking.'
      )
    this.callbackActive = true
    try {
      return callback()
    } finally {
      this.callbackActive = false
    }
  }
  private assertMutable(): void {
    if (this.callbackActive)
      throw new Error(
        'Custom visual callbacks must not configure or invalidate visuals synchronously.'
      )
  }
}

function exceedsBody(node: RenderNode, bounds: CanvasVisualBounds): boolean {
  const extent = nodeExtent(node)
  return (
    bounds.minX < -extent.x ||
    bounds.maxX > extent.x ||
    bounds.minY < -extent.y ||
    bounds.maxY > extent.y
  )
}

function captureDefinition<
  T extends {
    bounds: unknown
    draw: unknown
    hitTest: unknown
    exportStatus?: unknown
    svg?: unknown
    selectionBounds?: unknown
    body?: unknown
  }
>(definition: T): T {
  if (definition.svg !== undefined && typeof definition.svg !== 'function')
    throw new TypeError('Custom visual svg must be a function.')
  if (definition.body !== undefined && typeof definition.body !== 'function')
    throw new TypeError('Custom visual body must be a function.')
  const { bounds, draw, hitTest } = definition
  if (
    definition.exportStatus !== undefined &&
    typeof definition.exportStatus !== 'function'
  )
    throw new TypeError('Custom visual exportStatus must be a function.')
  if (
    typeof bounds !== 'function' ||
    typeof draw !== 'function' ||
    typeof hitTest !== 'function'
  )
    throw new TypeError(
      'Custom visuals require bounds, draw and hitTest functions.'
    )
  return Object.freeze({
    ...definition,
    bounds: bounds.bind(definition),
    draw: draw.bind(definition),
    hitTest: hitTest.bind(definition),
    ...(typeof definition.selectionBounds === 'function'
      ? { selectionBounds: definition.selectionBounds.bind(definition) }
      : {}),
    ...(typeof definition.svg === 'function'
      ? { svg: definition.svg.bind(definition) }
      : {}),
    ...(typeof definition.exportStatus === 'function'
      ? { exportStatus: definition.exportStatus.bind(definition) }
      : {})
  })
}

function checkedBounds(bounds: CanvasVisualBounds): CanvasVisualBounds {
  if (
    !bounds ||
    ![bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(
      Number.isFinite
    ) ||
    bounds.minX >= bounds.maxX ||
    bounds.minY >= bounds.maxY
  )
    throw new RangeError(
      'Custom visual bounds must be finite with positive width and height.'
    )
  return Object.freeze({
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: bounds.maxX,
    maxY: bounds.maxY
  })
}
function checkedHit(value: boolean): boolean {
  if (typeof value !== 'boolean')
    throw new TypeError('Custom visual hitTest must return a boolean.')
  return value
}
function checkedDraw(value: unknown): void {
  if (value !== null && typeof value === 'object' && 'then' in value)
    throw new TypeError('Custom visual draw callbacks must be synchronous.')
}
function contains(bounds: CanvasVisualBounds, point: ScreenPoint): boolean {
  return (
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  )
}
function clipBounds(
  context: CanvasRenderingContext2D,
  bounds: CanvasVisualBounds
): void {
  context.beginPath()
  context.rect(
    bounds.minX,
    bounds.minY,
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY
  )
  context.clip()
  context.beginPath()
}
function reduced(
  snapshot: RenderSnapshot,
  kind: 'node' | 'edge',
  id: GraphId
): boolean {
  const detail =
    snapshot.displayDetail?.[kind === 'node' ? 'nodeVisuals' : 'edgeVisuals'] ??
    snapshot.displayDetail?.[kind === 'node' ? 'nodeLabels' : 'edgeLabels'] ??
    'all'
  if (detail === 'all') return false
  if (detail === 'none') return true
  const state = snapshot.interaction
  return kind === 'node'
    ? !(
        state.selectedNodeIds.includes(id) ||
        state.focusedNodeId === id ||
        state.hoveredNodeId === id ||
        state.draggingNodeId === id
      )
    : !(
        state.selectedEdgeIds.includes(id) ||
        state.focusedEdgeId === id ||
        state.hoveredEdgeId === id
      )
}
