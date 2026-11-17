import {
  CanvasLayerRuntime,
  type GraphLayer,
  type GraphLayerHandle
} from './layers.js'
import { displayDetailAllowsLabel } from './display-detail.js'
import {
  CanvasVisualRuntime,
  type CanvasVisualsOptions,
  type ResolvedCanvasVisuals
} from './custom-visuals.js'
import {
  labelPriority,
  placeLabelsWithGeometry,
  type LabelPlacementOptions,
  type LabelPlacementReport
} from './label-placement.js'
import { isPreparedRenderSnapshot } from './immutable-snapshot.js'
import {
  createSpatialScene,
  inViewport,
  type SpatialScene
} from './spatial-scene.js'
import { nodeContains, nodeExtent, traceNodeShape } from './node-shapes.js'
import type {
  GraphImageExport,
  GraphImageExportOptions,
  GraphImageExportType,
  GraphRenderer,
  PickResult,
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type ViewportSize
} from './viewport.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'

const DEFAULT_SIZE: ViewportSize = Object.freeze({ width: 1, height: 1 })

export class CanvasGraphRenderer<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphRenderer<NodeData, EdgeData> {
  private container: HTMLElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private context: CanvasRenderingContext2D | null = null
  private size: ViewportSize = DEFAULT_SIZE
  private readonly pixelRatio: () => number
  private readonly labelOptions: ResolvedAutomaticLabelOptions
  private lastSnapshot: RenderSnapshot<NodeData, EdgeData> | null = null
  private cachedScene: {
    readonly snapshot: RenderSnapshot<NodeData, EdgeData>
    readonly scene: SpatialScene
  } | null = null
  private labelPlacements: LabelPlacementReport | null = null
  private readonly layers = new CanvasLayerRuntime<NodeData, EdgeData>(() =>
    this.invalidateLayers()
  )
  private invalidationHandler: (() => void) | null = null
  private invalidationVersion = 0
  private invalidationPending = false
  private destroyed = false
  private readonly visuals = new CanvasVisualRuntime<NodeData, EdgeData>(() => {
    this.cachedScene = null
    this.invalidateLayers()
  })

  constructor(options: CanvasGraphRendererOptions<NodeData, EdgeData> = {}) {
    this.pixelRatio = options.pixelRatio ?? defaultPixelRatio
    this.labelOptions = resolveLabelOptions(options.labels)
    if (options.visuals) this.visuals.configure(options.visuals)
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
    this.applyCanvasSize()
  }

  unmount(): void {
    this.invalidationVersion++
    this.invalidationPending = false
    const errors: unknown[] = []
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
    this.lastSnapshot = null
    this.cachedScene = null
    this.visuals.clearCache()
    this.labelPlacements = null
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

    this.labelPlacements = null
    this.size = { width: size.width, height: size.height }
    this.applyCanvasSize()
  }

  render(snapshot: RenderSnapshot<NodeData, EdgeData>): void {
    this.assertActive()
    this.lastSnapshot = snapshot
    this.labelPlacements = null

    if (this.context === null || this.canvas === null) {
      return
    }

    const context = this.context
    const width = snapshot.viewport.width
    const height = snapshot.viewport.height

    context.save()
    try {
      context.setTransform(
        this.effectivePixelRatio(),
        0,
        0,
        this.effectivePixelRatio(),
        0,
        0
      )
      context.clearRect(0, 0, width, height)
      context.globalAlpha = 1
      context.fillStyle = snapshot.theme.backgroundColor
      context.fillRect(0, 0, width, height)

      this.layers.drawCanvas('background', context, snapshot)
      const scene = this.spatialScene(snapshot)
      const geometries = scene?.geometries ?? resolveEdgeGeometries(snapshot)
      const visuals = this.visuals.prepare(snapshot, geometries)
      snapshot.edges.forEach((edge, index) => {
        if (
          scene === null ||
          inViewport(scene.edgeBounds[index], width, height)
        ) {
          this.drawEdge(
            context,
            edge,
            geometries.get(edge.key),
            snapshot.displayDetail?.arrows ?? true,
            visuals
          )
        }
      })

      this.layers.drawCanvas('underlay', context, snapshot)
      snapshot.nodes.forEach((node, index) => {
        if (
          scene === null ||
          inViewport(scene.nodeBounds[index], width, height)
        )
          this.drawNode(context, snapshot, node, visuals)
      })

      let labels: readonly PositionedLabel[]
      this.labelPlacements = null
      if (this.labelOptions.mode === 'placement') {
        const report = placeLabelsWithGeometry(
          snapshot,
          geometries,
          (label) => {
            context.font = `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            const metrics = context.measureText(label.text)
            const halfWidth = Math.max(
              metrics.width / 2,
              Math.abs(metrics.actualBoundingBoxLeft ?? 0),
              Math.abs(metrics.actualBoundingBoxRight ?? 0)
            )
            const halfHeight = Math.max(
              label.style.fontSize / 2,
              Math.abs(metrics.actualBoundingBoxAscent ?? 0),
              Math.abs(metrics.actualBoundingBoxDescent ?? 0)
            )
            return { width: halfWidth * 2 + 3, height: halfHeight * 2 + 3 }
          },
          this.labelOptions
        )
        this.labelPlacements = report
        const byId = new Map(snapshot.labels.map((label) => [label.id, label]))
        labels = report.placements
          .filter((item) => item.status === 'placed')
          .map((item) => ({
            ...byId.get(item.id)!,
            screenPoint: item.screenCenter!,
            layoutCenter: item.worldCenter!
          }))
      } else {
        labels = visibleLabels(
          snapshot,
          geometries,
          this.labelOptions,
          (text, candidate) => {
            context.font = `${candidate.style.fontWeight} ${candidate.style.fontSize}px ${candidate.style.fontFamily}`
            return context.measureText(text).width
          }
        )
      }
      for (const label of labels)
        this.drawLabel(context, label, snapshot.theme.backgroundColor)
      this.layers.drawCanvas('overlay', context, snapshot)
      this.layers.drawHtml(snapshot)
    } catch (error) {
      this.labelPlacements = null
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

    if (this.canvas === null) {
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
    const quality = validateExportQuality(options.quality)
    const dataUrl =
      quality === undefined
        ? this.canvas.toDataURL(type)
        : this.canvas.toDataURL(type, quality)

    return {
      dataUrl,
      type: detectExportType(dataUrl, type),
      width: this.canvas.width,
      height: this.canvas.height,
      displayWidth: this.size.width,
      displayHeight: this.size.height,
      pixelRatio: this.effectivePixelRatio(),
      backgroundColor: this.lastSnapshot.theme.backgroundColor,
      ...(this.layers.omittedLayerIds().length
        ? { omittedLayerIds: this.layers.omittedLayerIds() }
        : {})
    }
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
      const scene = this.spatialScene(snapshot)
      const geometries = scene?.geometries ?? resolveEdgeGeometries(snapshot)
      const visuals = this.visuals.prepare(snapshot, geometries)
      const nodeCandidates =
        scene === null
          ? snapshot.nodes
          : scene.nodes.query(point).map((index) => snapshot.nodes[index])
      const node = findPickedNode(nodeCandidates, worldPoint, (node, point) => {
        if (node.boundary === 'rectangle') return nodeContains(node, point)
        const custom = visuals?.nodes.get(node.key)
        return custom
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
        scene === null
          ? snapshot.edges
          : scene.edges.query(point).map((index) => snapshot.edges[index])
      for (const edge of edgeCandidates) {
        const custom = visuals?.edges.get(edge.key)
        if (
          !edge.style.visible ||
          edge.style.opacity <= 0 ||
          (edge.style.strokeWidth <= 0 && !custom)
        )
          continue
        const geometry = geometries.get(edge.key)
        if (geometry === undefined) continue
        const next = custom
          ? this.visuals.hitEdge(custom, point)
            ? 0
            : Infinity
          : distanceToEdgePath(point, geometry)
        if (
          next <= Math.max(6, edge.style.strokeWidth / 2) &&
          next <= distance
        ) {
          picked = edge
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

  private spatialScene(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): SpatialScene | null {
    if (!isPreparedRenderSnapshot(snapshot)) {
      this.cachedScene = null
      return null
    }
    if (this.cachedScene?.snapshot === snapshot) return this.cachedScene.scene
    const geometries = resolveEdgeGeometries(snapshot)
    const visuals = this.visuals.prepare(snapshot, geometries)
    const scene = createSpatialScene(snapshot, {
      geometries,
      ...(visuals
        ? {
            nodeBounds: new Map(
              [...visuals.nodes]
                .filter(
                  ([, entry]) => entry.context.node.boundary !== 'rectangle'
                )
                .map(([key, entry]) => [key, entry.screenBounds])
            ),
            edgeBounds: new Map(
              [...visuals.edges].map(([key, entry]) => [key, entry.bounds])
            )
          }
        : {})
    })
    this.cachedScene = { snapshot, scene }
    return scene
  }

  private drawEdge(
    context: CanvasRenderingContext2D,
    edge: RenderEdge<EdgeData>,
    geometry: EdgePathGeometry | undefined,
    arrows: boolean,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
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
      this.visuals.drawEdge(context, custom)
      return
    }

    context.save()
    context.globalAlpha = edge.style.opacity
    context.strokeStyle = edge.style.stroke
    context.lineWidth = edge.style.strokeWidth
    context.lineCap = 'round'
    context.beginPath()
    if (geometry.kind === 'loop') {
      context.arc(
        geometry.center.x,
        geometry.center.y,
        geometry.radius,
        geometry.startAngle,
        geometry.endAngle,
        geometry.counterclockwise
      )
    } else {
      context.moveTo(geometry.source.x, geometry.source.y)
      if (geometry.kind === 'polyline') {
        for (const point of geometry.points.slice(1))
          context.lineTo(point.x, point.y)
      } else if (geometry.kind === 'quadratic') {
        context.quadraticCurveTo(
          geometry.control.x,
          geometry.control.y,
          geometry.target.x,
          geometry.target.y
        )
      } else {
        context.lineTo(geometry.target.x, geometry.target.y)
      }
    }

    context.stroke()

    if (arrows && edge.directed && edge.style.arrow.end) {
      this.drawArrowhead(
        context,
        geometry.arrowFrom,
        geometry.target,
        edge.style.arrow.size,
        edge.style.stroke
      )
    }

    context.restore()
  }

  private drawNode(
    context: CanvasRenderingContext2D,
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    node: RenderNode<NodeData>,
    visuals: ResolvedCanvasVisuals<NodeData, EdgeData> | null
  ): void {
    if (!node.style.visible || node.style.opacity <= 0) {
      return
    }

    const custom = visuals?.nodes.get(node.key)
    if (custom && node.boundary !== 'rectangle') {
      this.visuals.drawNode(context, custom)
      return
    }

    const center = worldToScreen(snapshot.viewport, node.position)

    context.save()
    context.globalAlpha = node.style.opacity
    context.fillStyle = node.style.fill
    context.strokeStyle = node.style.stroke
    context.lineWidth = node.style.strokeWidth
    context.beginPath()
    traceNodeShape(context, node, center, snapshot.viewport.zoom)
    context.fill()

    if (node.style.strokeWidth > 0) {
      context.stroke()
    }

    context.restore()
    if (custom) this.visuals.drawNode(context, custom)
  }

  private drawLabel(
    context: CanvasRenderingContext2D,
    label: PositionedLabel,
    backgroundColor: string
  ): void {
    if (!label.style.visible || label.text.length === 0) {
      return
    }

    context.save()
    context.fillStyle = label.style.fill
    context.font = `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
    context.textAlign = 'center'
    context.textBaseline =
      label.ownerType === 'node' && label.layoutCenter === undefined
        ? 'top'
        : 'middle'
    context.strokeStyle = backgroundColor
    context.lineWidth = 3
    context.lineJoin = 'round'
    context.strokeText(label.text, label.screenPoint.x, label.screenPoint.y)
    context.fillText(label.text, label.screenPoint.x, label.screenPoint.y)
    context.restore()
  }

  private drawArrowhead(
    context: CanvasRenderingContext2D,
    source: ScreenPoint,
    target: ScreenPoint,
    size: number,
    fill: string
  ): void {
    if (size <= 0) {
      return
    }

    const angle = Math.atan2(target.y - source.y, target.x - source.x)
    const left = angle - Math.PI / 7
    const right = angle + Math.PI / 7

    context.beginPath()
    context.moveTo(target.x, target.y)
    context.lineTo(
      target.x - Math.cos(left) * size,
      target.y - Math.sin(left) * size
    )
    context.lineTo(
      target.x - Math.cos(right) * size,
      target.y - Math.sin(right) * size
    )
    context.closePath()
    context.fillStyle = fill
    context.fill()
  }

  private applyCanvasSize(): void {
    if (this.canvas === null || this.context === null) {
      return
    }

    const ratio = this.effectivePixelRatio()
    const width = Math.max(1, Math.round(this.size.width * ratio))
    const height = Math.max(1, Math.round(this.size.height * ratio))

    this.canvas.width = width
    this.canvas.height = height
    this.canvas.style.width = `${this.size.width}px`
    this.canvas.style.height = `${this.size.height}px`
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  private effectivePixelRatio(): number {
    const ratio = this.pixelRatio()

    return Number.isFinite(ratio) && ratio > 0 ? ratio : 1
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('CanvasGraphRenderer has been destroyed.')
    }
  }
}

export interface CanvasGraphRendererOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly pixelRatio?: () => number
  readonly labels?: AutomaticLabelOptions
  readonly visuals?: CanvasVisualsOptions<NodeData, EdgeData>
}

export interface AutomaticLabelOptions extends LabelPlacementOptions {
  readonly mode?: 'all' | 'automatic' | 'placement'
  readonly minZoom?: number
  readonly edgeMinZoom?: number
  readonly collisionPadding?: number
  readonly showEdgeLabels?: boolean
}

interface ResolvedAutomaticLabelOptions extends LabelPlacementOptions {
  readonly mode: 'all' | 'automatic' | 'placement'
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

function createCanvas(container: HTMLElement): HTMLCanvasElement {
  const document = container.ownerDocument ?? globalThis.document

  if (document === undefined) {
    throw new Error(
      'CanvasGraphRenderer requires a document to create a canvas.'
    )
  }

  return document.createElement('canvas')
}

function defaultPixelRatio(): number {
  return globalThis.devicePixelRatio ?? 1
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
  contains: (
    node: RenderNode<NodeData>,
    point: ScreenPoint
  ) => boolean = nodeContains
): { readonly node: RenderNode<NodeData>; readonly distance: number } | null {
  let pickedNode: RenderNode<NodeData> | null = null
  let pickedDistance = Number.POSITIVE_INFINITY

  for (const node of nodes) {
    if (!node.style.visible || node.style.opacity <= 0) {
      continue
    }

    const distance = Math.hypot(
      worldPoint.x - node.position.x,
      worldPoint.y - node.position.y
    )

    if (
      contains(node, {
        x: worldPoint.x - node.position.x,
        y: worldPoint.y - node.position.y
      }) &&
      distance <= pickedDistance
    ) {
      pickedNode = node
      pickedDistance = distance
    }
  }

  if (pickedNode === null) {
    return null
  }

  return {
    node: pickedNode,
    distance: pickedDistance
  }
}

interface PositionedLabel extends RenderLabel {
  readonly screenPoint: ScreenPoint
}

interface LabelBounds {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

export function resolveVisibleLabelIds<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  options: AutomaticLabelOptions = {}
): readonly (string | number)[] {
  if (options.mode === 'placement')
    return placeLabelsWithGeometry(
      snapshot,
      resolveEdgeGeometries(snapshot),
      (label) => ({
        width:
          Math.max(label.style.fontSize, estimateTextWidth(label.text, label)) +
          3,
        height: label.style.fontSize * 2 + 3
      }),
      options
    )
      .placements.filter((item) => item.status === 'placed')
      .map((item) => item.id)

  return visibleLabels(
    snapshot,
    resolveEdgeGeometries(snapshot),
    resolveLabelOptions(options)
  ).map((label) => label.id)
}

function visibleLabels<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  geometries: ReadonlyMap<string, EdgePathGeometry>,
  options: ResolvedAutomaticLabelOptions,
  measureText: LabelTextMeasurer = estimateTextWidth
): readonly PositionedLabel[] {
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const candidates = snapshot.labels
    .filter((label) => displayDetailAllowsLabel(snapshot, label))
    .filter((label) => label.style.visible && label.text.length > 0)
    .filter((label) => options.showEdgeLabels || label.ownerType !== 'edge')
    .map((label) => ({
      ...label,
      screenPoint:
        label.layoutCenter !== undefined
          ? worldToScreen(snapshot.viewport, label.layoutCenter)
          : label.ownerType === 'edge'
            ? (geometries.get(label.ownerKey)?.label ??
              worldToScreen(snapshot.viewport, label.position))
            : nodeLabelPoint(
                nodes.get(label.ownerKey),
                snapshot.viewport.zoom,
                worldToScreen(snapshot.viewport, label.position),
                label.style.fontSize
              ),
      priority: labelPriority(label, snapshot.interaction)
    }))

  if (options.mode === 'all') return candidates

  const accepted: Array<PositionedLabel & { priority: number }> = []
  const occupied: LabelBounds[] = []
  candidates.sort((a, b) => b.priority - a.priority)
  for (const label of candidates) {
    const emphasized = label.priority > 0
    const threshold =
      label.ownerType === 'edge' ? options.edgeMinZoom : options.minZoom
    if (!emphasized && snapshot.viewport.zoom < threshold) continue
    const bounds = labelBounds(
      label,
      options.collisionPadding,
      measureText(label.text, label)
    )
    if (!emphasized && occupied.some((other) => overlaps(bounds, other)))
      continue
    accepted.push(label)
    occupied.push(bounds)
  }
  return accepted
}

function nodeLabelPoint(
  node: RenderNode | undefined,
  zoom: number,
  point: ScreenPoint,
  fontSize: number
): ScreenPoint {
  return {
    x: point.x,
    y:
      point.y +
      (node === undefined ? 0 : nodeExtent(node).y) * zoom +
      Math.max(4, fontSize * 0.25)
  }
}

type LabelTextMeasurer = (text: string, label: RenderLabel) => number

function labelBounds(
  label: PositionedLabel,
  padding: number,
  measuredWidth: number
): LabelBounds {
  const width = Math.max(label.style.fontSize, measuredWidth)
  const top =
    label.ownerType === 'node' && label.layoutCenter === undefined
      ? label.screenPoint.y
      : label.screenPoint.y - label.style.fontSize / 2
  return {
    left: label.screenPoint.x - width / 2 - padding,
    right: label.screenPoint.x + width / 2 + padding,
    top: top - padding,
    bottom: top + label.style.fontSize + padding
  }
}

function estimateTextWidth(text: string, label: RenderLabel): number {
  const units = Array.from(text).reduce(
    (total, character) =>
      total + ((character.codePointAt(0) ?? 0) <= 0xff ? 0.65 : 1),
    0
  )
  return units * label.style.fontSize
}

function overlaps(a: LabelBounds, b: LabelBounds): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  )
}

function resolveLabelOptions(
  options: AutomaticLabelOptions | undefined
): ResolvedAutomaticLabelOptions {
  return {
    ...options,
    mode: options?.mode ?? 'all',
    minZoom: finiteNonNegative(options?.minZoom, 0.65),
    edgeMinZoom: finiteNonNegative(options?.edgeMinZoom, 1),
    collisionPadding: finiteNonNegative(options?.collisionPadding, 3),
    showEdgeLabels: options?.showEdgeLabels ?? true
  }
}

function finiteNonNegative(
  value: number | undefined,
  fallback: number
): number {
  return value === undefined || !Number.isFinite(value) || value < 0
    ? fallback
    : value
}

/** CSS-pixel distance to the resolved path used by built-in and custom picking. */
export function distanceToEdgePath(
  point: ScreenPoint,
  geometry: EdgePathGeometry
): number {
  if (geometry.kind === 'polyline') {
    let distance = Number.POSITIVE_INFINITY
    for (let i = 1; i < geometry.points.length; i += 1) {
      distance = Math.min(
        distance,
        segmentDistance(point, geometry.points[i - 1], geometry.points[i])
      )
    }
    return distance
  }
  if (geometry.kind === 'line')
    return segmentDistance(point, geometry.source, geometry.target)
  if (geometry.kind === 'quadratic')
    return curveDistance(
      point,
      geometry.source,
      geometry.control,
      geometry.target
    )
  let distance = Number.POSITIVE_INFINITY
  let previous = circlePoint(
    geometry.center,
    geometry.radius,
    geometry.startAngle
  )
  const sweepEnd = geometry.counterclockwise
    ? geometry.endAngle - Math.PI * 2
    : geometry.endAngle
  for (let index = 1; index <= 32; index += 1) {
    const angle =
      geometry.startAngle + ((sweepEnd - geometry.startAngle) * index) / 32
    const current = circlePoint(geometry.center, geometry.radius, angle)
    distance = Math.min(distance, segmentDistance(point, previous, current))
    previous = current
  }
  return distance
}

function circlePoint(
  center: ScreenPoint,
  radius: number,
  angle: number
): ScreenPoint {
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius
  }
}

function segmentDistance(
  point: ScreenPoint,
  start: ScreenPoint,
  end: ScreenPoint
): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point.x - start.x) * dx + (point.y - start.y) * dy) /
              lengthSquared
          )
        )
  return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy)
}

function curveDistance(
  point: ScreenPoint,
  start: ScreenPoint,
  control: ScreenPoint,
  end: ScreenPoint,
  depth = 0
): number {
  if (depth >= 12 || segmentDistance(control, start, end) <= 0.5) {
    return segmentDistance(point, start, end)
  }
  const left = { x: (start.x + control.x) / 2, y: (start.y + control.y) / 2 }
  const right = { x: (control.x + end.x) / 2, y: (control.y + end.y) / 2 }
  const middle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
  return Math.min(
    curveDistance(point, start, left, middle, depth + 1),
    curveDistance(point, middle, right, end, depth + 1)
  )
}
