import type { GraphId } from '@graphora/core'
import type { RenderEdge, RenderNode, RenderSnapshot } from './contract.js'
import type { EdgePathGeometry } from './edge-geometry.js'
import { isPreparedRenderSnapshot } from './immutable-snapshot.js'
import { nodeExtent } from './node-shapes.js'
import type { ScreenBounds } from './spatial-scene.js'
import { worldToScreen, type ScreenPoint, type WorldPoint } from './viewport.js'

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
  /** Bounds validated within the existing measured body. */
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

export interface CanvasNodeVisual<NodeData = unknown, EdgeData = unknown> {
  bounds(node: RenderNode<NodeData>): CanvasVisualBounds
  /** Context origin is the node center; coordinates and bounds are world units. */
  draw(
    context: CanvasRenderingContext2D,
    visual: CanvasNodeVisualContext<NodeData, EdgeData>
  ): void
  hitTest(
    point: WorldPoint,
    visual: CanvasNodeVisualContext<NodeData, EdgeData>
  ): boolean
  /** Reduced LOD fallback; omitted means use built-in drawing and picking. */
  readonly simplified?: Omit<CanvasNodeVisual<NodeData, EdgeData>, 'simplified'>
}

export interface CanvasEdgeVisual<NodeData = unknown, EdgeData = unknown> {
  bounds(
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>
  ): CanvasVisualBounds
  /** Drawing replaces the complete edge (including any direction markers). */
  draw(
    context: CanvasRenderingContext2D,
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>
  ): void
  hitTest(
    point: ScreenPoint,
    visual: CanvasEdgeVisualContext<NodeData, EdgeData>
  ): boolean
  readonly simplified?: Omit<CanvasEdgeVisual<NodeData, EdgeData>, 'simplified'>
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

interface NodeEntry<N, E> {
  readonly definition: CanvasNodeVisual<N, E>
  readonly context: CanvasNodeVisualContext<N, E>
  readonly screenBounds: ScreenBounds
}
interface EdgeEntry<N, E> {
  readonly definition: CanvasEdgeVisual<N, E>
  readonly context: CanvasEdgeVisualContext<N, E>
  readonly bounds: CanvasVisualBounds
}
export interface ResolvedCanvasVisuals<N, E> {
  readonly nodes: ReadonlyMap<string, NodeEntry<N, E>>
  readonly edges: ReadonlyMap<string, EdgeEntry<N, E>>
}

/** Internal per-renderer registry/cache. No listeners, resources or global state. */
export class CanvasVisualRuntime<N, E> {
  private options: CanvasVisualsOptions<N, E> = Object.freeze({})
  private callbackActive = false
  private cached: {
    readonly snapshot: RenderSnapshot<N, E>
    readonly visuals: ResolvedCanvasVisuals<N, E>
  } | null = null

  constructor(private readonly invalidateRenderer: () => void) {}

  configure(options: CanvasVisualsOptions<N, E>): void {
    this.assertMutable()
    for (const resolver of [options.node, options.edge])
      if (resolver !== undefined && typeof resolver !== 'function')
        throw new TypeError('Visual resolvers must be functions.')
    this.options = Object.freeze({ node: options.node, edge: options.edge })
    this.invalidate()
  }

  invalidate(): void {
    this.assertMutable()
    this.cached = null
    this.invalidateRenderer()
  }

  clearCache(): void {
    this.cached = null
  }

  prepare(
    snapshot: RenderSnapshot<N, E>,
    geometries: ReadonlyMap<string, EdgePathGeometry>
  ): ResolvedCanvasVisuals<N, E> | null {
    if (!this.options.node && !this.options.edge) return null
    if (this.cached?.snapshot === snapshot) return this.cached.visuals
    const nodes = new Map<string, NodeEntry<N, E>>()
    const edges = new Map<string, EdgeEntry<N, E>>()
    const invalidate = () => this.invalidate()
    for (const node of snapshot.nodes) {
      if (!node.style.visible || node.style.opacity <= 0 || !this.options.node)
        continue
      const resolved = this.call(() => this.options.node!(node, snapshot))
      const chosen = reduced(snapshot, 'node', node.id)
        ? resolved?.simplified
        : resolved
      if (!chosen) continue
      const definition = captureDefinition(chosen)
      const bounds = checkedBounds(this.call(() => definition.bounds(node)))
      const extent = nodeExtent(node)
      if (
        bounds.minX < -extent.x ||
        bounds.maxX > extent.x ||
        bounds.minY < -extent.y ||
        bounds.maxY > extent.y
      )
        throw new RangeError(
          'Custom node visual bounds must fit the configured measured body envelope.'
        )
      const center = worldToScreen(snapshot.viewport, node.position)
      const zoom = snapshot.viewport.zoom
      nodes.set(node.key, {
        definition,
        context: Object.freeze({ node, snapshot, bounds, invalidate }),
        screenBounds: Object.freeze({
          minX: center.x + bounds.minX * zoom,
          minY: center.y + bounds.minY * zoom,
          maxX: center.x + bounds.maxX * zoom,
          maxY: center.y + bounds.maxY * zoom
        })
      })
    }
    for (const edge of snapshot.edges) {
      if (!edge.style.visible || edge.style.opacity <= 0 || !this.options.edge)
        continue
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
      edges.set(edge.key, { definition, context, bounds })
    }
    const visuals = { nodes, edges }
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
        this.call(() => entry.definition.draw(context, entry.context))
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
        this.call(() => entry.definition.draw(context, entry.context))
      )
    } finally {
      context.restore()
    }
  }

  hitNode(entry: NodeEntry<N, E>, localPoint: WorldPoint): boolean {
    return (
      contains(entry.context.bounds, localPoint) &&
      checkedHit(
        this.call(() => entry.definition.hitTest(localPoint, entry.context))
      )
    )
  }
  hitEdge(entry: EdgeEntry<N, E>, point: ScreenPoint): boolean {
    return (
      contains(entry.bounds, point) &&
      checkedHit(
        this.call(() => entry.definition.hitTest(point, entry.context))
      )
    )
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

function captureDefinition<
  T extends { bounds: unknown; draw: unknown; hitTest: unknown }
>(definition: T): T {
  const { bounds, draw, hitTest } = definition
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
    hitTest: hitTest.bind(definition)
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
