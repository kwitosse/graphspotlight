import {
  getSourceNodeSize,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type GraphNode
} from '@graphspotlight/core'
import {
  resizeCorners,
  signs,
  rectangleLimits,
  resizeRectangle,
  type ResizeCorner,
  type RectangleResizeOptions
} from './rectangle-resize.js'
import {
  legacyHandleEnabled,
  legacyRectangleDirections,
  legacyRectangleLimits,
  resizeLegacyRectangle,
  type LegacyRectangleResizeOptions,
  type RectangleResizeHandle
} from './legacy-rectangle-resize.js'
import type {
  GraphAttributes,
  GraphAttributeValue,
  GraphId,
  RawNode
} from '@graphspotlight/core'
import type { GraphEngine, GraphExtension } from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  graphScreenPoint,
  resolveEdgeGeometries,
  screenToWorld,
  worldToScreen,
  type GraphLayerContext,
  type RenderEdge,
  type RenderSnapshot,
  type ScreenPoint,
  type WorldPoint
} from '@graphspotlight/renderer'
import { drawnNode, focusFromPointer } from '@graphspotlight/renderer/internal'
import type { EdgeEditingLayerRegistrar } from './controller.js'
import { isEditingTarget, isMacContextPress } from './dom-events.js'
import {
  createEditHistory,
  type EditHistory,
  type EditTransaction
} from './history.js'
import { offerHandleMoves } from './handle-moves.js'
import {
  axisOf,
  hasRightAngles,
  moveSegment,
  visibleMiddle,
  type SquareEdge
} from './right-angles.js'
import { createPortModel, nodeHalfExtent, type PortModel } from './ports.js'
import {
  registerHandleDistance,
  registerResizeHitTest,
  siblingHandleDistance
} from './resize-handle-claims.js'

/** @experimental */
export type DiagramToolKind =
  'resize' | 'bend-move' | 'bend-add' | 'bend-remove' | 'label'

/** @experimental */
export interface DiagramToolEvent {
  readonly kind: DiagramToolKind
  readonly itemType: 'node' | 'edge'
  readonly id: GraphId
}

/** @experimental */
export interface DiagramToolHandle {
  /** `segment` is a straight part of a right-angled edge. */
  readonly kind: 'resize' | 'bend' | 'bend-add' | 'segment'
  readonly itemType: 'node' | 'edge'
  readonly id: GraphId
  readonly corner?: ResizeCorner
  /** Named side or corner when using the Alpha.2 opt-in. */
  readonly resizeHandle?: RectangleResizeHandle
  /** Index of a bend or segment, or insertion index for `bend-add`. */
  readonly index?: number
  /** The way a segment runs. It moves across. */
  readonly direction?: 'horizontal' | 'vertical'
  readonly point: ScreenPoint
}

/** @experimental */
export interface DiagramToolsOptions<N = unknown, E = unknown> {
  readonly renderer: EdgeEditingLayerRegistrar<N, E>
  readonly container: HTMLElement
  readonly id?: string
  /** Shares the bend attribute with port anchors. */
  readonly ports?: PortModel<N>
  /** Records each finished tool action as one undo step. */
  readonly history?: EditHistory<N, E>
  readonly tools?: {
    readonly resize?: boolean
    readonly bends?: boolean
    readonly labels?: boolean
  }
  /** Enable corner handles for rectangles declared by the application. */
  readonly rectangles?: Omit<RectangleResizeOptions, 'aspectRatio'>
  /** World radius limits for resizing. Default 8..240. */
  readonly minRadius?: number
  readonly maxRadius?: number
  /** Optional world grid for resize and bend placement. */
  readonly grid?: () => number | null
  /** Pointer distance that grabs a handle. Default 9. */
  readonly hitRadius?: number
  /**
   * Distance that grabs a handle with a touch pointer. Beyond `hitRadius`,
   * node bodies and closer handles keep priority, and a new bend starts only
   * after the finger moves. Never smaller than `hitRadius`, which is also the
   * default. Use 22 for a 44 CSS pixel target.
   */
  readonly touchHitRadius?: number
  /** Focus the graph container when a pointer gesture starts on a tool handle. Default false. */
  readonly focusOnPointerDown?: boolean
  readonly onEdit?: (event: DiagramToolEvent) => void
  readonly onCancel?: (event: {
    readonly kind: DiagramToolKind
    readonly reason: 'escape' | 'pointer-cancel' | 'disabled' | 'source-change'
  }) => void
}

/**
 * Diagram tools using the Alpha.2 rectangle handle and cancellation contract.
 *
 * @experimental
 */
export interface LegacyDiagramToolsOptions<
  N = unknown,
  E = unknown
> extends Omit<DiagramToolsOptions<N, E>, 'rectangles' | 'onCancel'> {
  /** Opt into eight side and corner handles. False keeps rectangle resizing off. */
  readonly resizeRectangles: boolean | LegacyRectangleResizeOptions
  readonly onCancel?: (event: {
    readonly kind: DiagramToolKind
    readonly reason: 'escape' | 'pointer-cancel' | 'disabled' | 'graph-updated'
  }) => void
}

/** @experimental */
export interface DiagramToolsController<
  N = unknown,
  E = unknown
> extends GraphExtension<N, E> {
  /** Handles from the most recent draw, for tests and assistive UI. */
  getHandles(): readonly DiagramToolHandle[]
  /** Resize in world units, keeping the opposite corner stationary. */
  resizeRectangle(
    id: GraphId,
    size: { width: number; height: number },
    corner?: ResizeCorner
  ): boolean
  /** Open the inline label editor for a node or edge. */
  editLabel(itemType: 'node' | 'edge', id: GraphId): boolean
  cancel(): boolean
}

/**
 * Delta-based rectangle resizing for the explicit Alpha.2 opt-in.
 *
 * @experimental
 */
export interface LegacyDiagramToolsController<
  N = unknown,
  E = unknown
> extends Omit<DiagramToolsController<N, E>, 'resizeRectangle'> {
  /** Apply a world-unit delta to an Alpha.2 side or corner handle. */
  resizeRectangle(
    id: GraphId,
    handle: RectangleResizeHandle,
    delta: WorldPoint
  ): boolean
}

type ToolCancelReason = Parameters<
  NonNullable<DiagramToolsOptions['onCancel']>
>[0]['reason']

interface ToolGesture {
  readonly pointerId: number
  readonly kind: 'resize' | 'bend-move' | 'bend-add'
  readonly itemType: 'node' | 'edge'
  readonly id: GraphId
  readonly index: number
  readonly transaction: EditTransaction
  /** Set until a press on an add handle or a segment moves. */
  pendingBend?: ScreenPoint
  readonly segment?: MovingSegment
  /** How large the node is drawn, as a part of its size at this zoom. */
  readonly share: number
}

interface MovingSegment extends SquareEdge {
  readonly handle: DiagramToolHandle
  /** The middle of the segment. */
  at: WorldPoint
}

const addBendThreshold = 4
/** A shorter part of a line has no room for a handle. */
const MIN_SEGMENT = 24
/** Stands for the keyboard, which has no pointer. */
const KEYBOARD = -1

const distance = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y)

function styleOf(attributes: Readonly<GraphAttributes>): GraphAttributes {
  const value = attributes[GRAPHORA_STYLE_ATTRIBUTE]
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? { ...(value as GraphAttributes) }
    : {}
}

/**
 * Diagram tools for edit mode: resize selected nodes with a corner handle,
 * add/move/remove bend points of selected edges, and edit labels inline by
 * double-click. Every finished action is one atomic undo step; Escape or
 * pointer cancel restores the start state.
 *
 * @experimental
 */
export function createDiagramTools<N = unknown, E = unknown>(
  options: LegacyDiagramToolsOptions<N, E> &
    Partial<Record<'rectangles', never>>
): LegacyDiagramToolsController<N, E>
/** @experimental */
export function createDiagramTools<N = unknown, E = unknown>(
  options: DiagramToolsOptions<N, E> &
    Partial<Record<'resizeRectangles', never>>
): DiagramToolsController<N, E>
/** @experimental */
export function createDiagramTools<N = unknown, E = unknown>(
  options:
    | (DiagramToolsOptions<N, E> & Partial<Record<'resizeRectangles', never>>)
    | (LegacyDiagramToolsOptions<N, E> & Partial<Record<'rectangles', never>>)
): DiagramToolsController<N, E> | LegacyDiagramToolsController<N, E> {
  if (typeof options?.renderer?.addLayer !== 'function')
    throw new TypeError('Diagram tools need a renderer with addLayer().')
  if (typeof options.container?.addEventListener !== 'function')
    throw new TypeError('Diagram tools need a container element.')
  const id = options.id ?? 'graphora-diagram-tools'
  const model = options.ports ?? createPortModel<N>()
  const tools = {
    resize: options.tools?.resize ?? true,
    bends: options.tools?.bends ?? true,
    labels: options.tools?.labels ?? true
  }
  const minRadius = options.minRadius ?? 8
  const maxRadius = options.maxRadius ?? 240
  if (!(minRadius > 0 && maxRadius >= minRadius))
    throw new TypeError('Radius limits must satisfy 0 < min <= max.')
  const hitRadius = options.hitRadius ?? 9
  const requestedTouchRadius = options.touchHitRadius ?? hitRadius
  if (!Number.isFinite(requestedTouchRadius) || requestedTouchRadius < 0)
    throw new TypeError('touchHitRadius must be a finite nonnegative number.')
  const touchHitRadius = Math.max(hitRadius, requestedTouchRadius)
  const container = options.container

  let engine: GraphEngine<N, E> | null = null
  let history: EditHistory<N, E> | null = null
  let handles: readonly DiagramToolHandle[] = []
  let gesture: ToolGesture | null = null
  let squareEdges = new Map<GraphId, SquareEdge>()
  /** Nodes that their largest size holds back, see `ToolGesture.share`. */
  const drawnShares = new Map<GraphId, number>()
  let lastPointerType = ''
  if (
    options.rectangles !== undefined &&
    options.resizeRectangles !== undefined
  )
    throw new TypeError('Supply only one of rectangles and resizeRectangles.')
  const limits = options.rectangles && rectangleLimits(options.rectangles)
  const legacy = options.resizeRectangles
  const legacyLimits = legacy
    ? legacyRectangleLimits(legacy === true ? {} : legacy)
    : null
  let rectangle:
    | ({
        pointerId: number
        source: GraphNode<N>
        origin: WorldPoint
        preview: ReturnType<typeof resizeRectangle<N>>
      } & (
        | { corner: ResizeCorner }
        | { resizeHandle: RectangleResizeHandle; zoom: number }
      ))
    | null = null
  let editor: {
    input: HTMLInputElement
    close: (commit: boolean) => void
  } | null = null

  const snap = (value: number) => {
    const grid = options.grid?.() ?? null
    return grid && grid > 0 ? Math.round(value / grid) * grid : value
  }
  const point = (event: MouseEvent) => graphScreenPoint(container, event)
  const allowedTarget = (target: EventTarget | null) =>
    isEditingTarget(container, target)
  const invalidate = () => {
    try {
      engine?.invalidateRender()
    } catch {
      // Destroyed engines no longer render.
    }
  }
  const hit = (at: ScreenPoint, radius = hitRadius) => {
    let best: DiagramToolHandle | null = null
    let bestDistance = radius
    for (const handle of handles) {
      const d = distance(handle.point, at)
      // Existing bends win over add handles at equal distance.
      if (d < bestDistance || (d === bestDistance && handle.kind === 'bend')) {
        best = handle
        bestDistance = d
      }
    }
    return best
  }
  /** Extra touch reach, after exact hits, node bodies and closer tools. */
  const hitTouch = (at: ScreenPoint) => {
    if (touchHitRadius <= hitRadius) return null
    const handle = hit(at, touchHitRadius)
    if (
      handle === null ||
      engine?.pick(at)?.type === 'node' ||
      siblingHandleDistance(container, controller, at) <=
        distance(handle.point, at)
    )
      return null
    return handle
  }

  const collect = (
    snapshot: RenderSnapshot<N, E>,
    layer: GraphLayerContext<N, E>
  ) => {
    const next: DiagramToolHandle[] = []
    const zoom = snapshot.viewport.zoom
    const selectedNodes = new Set(snapshot.interaction.selectedNodeIds)
    const selectedEdges = new Set(snapshot.interaction.selectedEdgeIds)
    if (tools.resize && selectedNodes.size > 0)
      for (const node of snapshot.nodes) {
        if (!selectedNodes.has(node.id)) continue
        if (node.boundary === 'rectangle') {
          const source = engine?.store.getNode(node.id)
          const size = source && getSourceNodeSize(source.attributes)
          if (
            legacyLimits &&
            size &&
            source?.position &&
            node.style.visible &&
            node.style.opacity > 0
          ) {
            const preview =
              rectangle?.source === source ? rectangle?.preview : null
            const center = preview?.position ?? node.position
            for (const resizeHandle of Object.keys(
              legacyRectangleDirections
            ) as RectangleResizeHandle[]) {
              if (!legacyHandleEnabled(resizeHandle, size, legacyLimits))
                continue
              const [x, y] = legacyRectangleDirections[resizeHandle]
              next.push({
                kind: 'resize',
                itemType: 'node',
                id: node.id,
                resizeHandle,
                point: layer.worldToScreen({
                  x: center.x + (x * (preview?.width ?? size.width)) / 2,
                  y: center.y + (y * (preview?.height ?? size.height)) / 2
                })
              })
            }
          }
          if (limits && size && source?.position)
            for (const corner of resizeCorners) {
              const sign = signs(corner)
              next.push({
                kind: 'resize',
                itemType: 'node',
                id: node.id,
                corner,
                point: layer.worldToScreen({
                  x: source.position.x + (sign.x * size.width) / 2,
                  y: source.position.y + (sign.y * size.height) / 2
                })
              })
            }
          continue
        }
        const drawn = drawnNode(node, zoom)
        const extent = nodeHalfExtent(drawn)
        drawnShares.set(node.id, drawn.radius / node.radius)
        const center = layer.worldToScreen(node.position)
        next.push({
          kind: 'resize',
          itemType: 'node',
          id: node.id,
          point: {
            x: center.x + extent.x * zoom,
            y: center.y + extent.y * zoom
          }
        })
      }
    if (tools.bends && selectedEdges.size > 0) {
      squareEdges = new Map()
      const geometries = resolveEdgeGeometries(snapshot)
      for (const edge of snapshot.edges) {
        if (!selectedEdges.has(edge.id) || edge.provenance !== undefined)
          continue
        const geometry = geometries.get(edge.key)
        if (geometry === undefined || geometry.kind === 'loop') continue
        if (model.hasRightAngles?.(edge)) {
          next.push(...collectSegments(edge, snapshot, layer))
          continue
        }
        const bends = model.getEdgeBends(edge)
        const screenBends = bends.map((bend) => layer.worldToScreen(bend))
        screenBends.forEach((bendPoint, index) =>
          next.push({
            kind: 'bend',
            itemType: 'edge',
            id: edge.id,
            index,
            point: bendPoint
          })
        )
        // Add handles sit between the visible ends and existing bends.
        const chain = [geometry.source, ...screenBends, geometry.target]
        for (let index = 0; index < chain.length - 1; index += 1)
          next.push({
            kind: 'bend-add',
            itemType: 'edge',
            id: edge.id,
            index,
            point: {
              x: (chain[index].x + chain[index + 1].x) / 2,
              y: (chain[index].y + chain[index + 1].y) / 2
            }
          })
      }
    }
    handles = Object.freeze(next)
  }
  const collectSegments = (
    edge: RenderEdge<E>,
    snapshot: RenderSnapshot<N, E>,
    layer: GraphLayerContext<N, E>
  ): DiagramToolHandle[] => {
    const moving = gesture?.id === edge.id ? gesture.segment : undefined
    // The others would change their places and numbers under the pointer.
    if (moving)
      return [{ ...moving.handle, point: layer.worldToScreen(moving.at) }]
    const reachOf = (key: string, anchor: WorldPoint | undefined) => {
      const node = anchor
        ? undefined
        : snapshot.nodes.find((item) => item.key === key)
      return node ? nodeHalfExtent(node) : { x: 0, y: 0 }
    }
    const line = [
      edge.sourceAnchor ?? edge.sourcePoint,
      ...(edge.route?.slice(1, -1) ?? []),
      edge.targetAnchor ?? edge.targetPoint
    ]
    if (!hasRightAngles(line)) return []
    const square: SquareEdge = {
      line,
      reach: [
        reachOf(edge.sourceKey, edge.sourceAnchor),
        reachOf(edge.targetKey, edge.targetAnchor)
      ]
    }
    squareEdges.set(edge.id, square)
    return line.slice(1).flatMap((end, index): DiagramToolHandle[] => {
      const middle = visibleMiddle(
        square,
        index,
        MIN_SEGMENT / snapshot.viewport.zoom
      )
      return middle
        ? [
            {
              kind: 'segment',
              itemType: 'edge',
              id: edge.id,
              index,
              direction:
                axisOf(line[index], end) === 'x' ? 'horizontal' : 'vertical',
              point: layer.worldToScreen(middle)
            }
          ]
        : []
    })
  }

  const draw = (
    context: CanvasRenderingContext2D,
    layer: GraphLayerContext<N, E>
  ) => {
    collect(layer.snapshot, layer)
    context.save()
    context.lineWidth = 2
    if (rectangle?.preview) {
      const { position, width, height } = rectangle.preview
      const at = layer.worldToScreen({
        x: position.x - width / 2,
        y: position.y - height / 2
      })
      context.strokeStyle = '#7c3aed'
      context.strokeRect(
        at.x,
        at.y,
        width * layer.viewport.zoom,
        height * layer.viewport.zoom
      )
    }
    for (const handle of handles) {
      context.beginPath()
      if (handle.kind === 'resize') {
        context.rect(handle.point.x - 5, handle.point.y - 5, 10, 10)
        context.fillStyle = '#ffffff'
        context.strokeStyle = '#7c3aed'
      } else if (handle.kind === 'bend') {
        context.rect(handle.point.x - 4.5, handle.point.y - 4.5, 9, 9)
        context.fillStyle = '#7c3aed'
        context.strokeStyle = '#ffffff'
      } else if (handle.kind === 'segment') {
        const [width, height] =
          handle.direction === 'horizontal' ? [16, 7] : [7, 16]
        context.rect(
          handle.point.x - width / 2,
          handle.point.y - height / 2,
          width,
          height
        )
        context.fillStyle = '#7c3aed'
        context.strokeStyle = '#ffffff'
      } else {
        context.arc(handle.point.x, handle.point.y, 4, 0, Math.PI * 2)
        context.fillStyle = 'rgba(255,255,255,0.9)'
        context.strokeStyle = '#7c3aed'
      }
      context.fill()
      context.stroke()
    }
    context.restore()
  }

  const bendsOf = (edgeId: GraphId): WorldPoint[] => {
    const edge = engine!.store.getEdge(edgeId)
    return edge ? [...model.getEdgeBends(edge)] : []
  }
  const writeBends = (edgeId: GraphId, bends: readonly WorldPoint[]) => {
    const value: GraphAttributeValue = bends.map((bend) => ({
      x: bend.x,
      y: bend.y
    }))
    engine!.store.updateEdgeAttributes(edgeId, {
      [model.bendsAttribute]: value
    })
  }
  const insertBend = (edgeId: GraphId, index: number, at: ScreenPoint) => {
    const bends = bendsOf(edgeId)
    const world = screenToWorld(engine!.getViewport(), at)
    bends.splice(index, 0, { x: snap(world.x), y: snap(world.y) })
    writeBends(edgeId, bends)
  }
  const writeRadius = (nodeId: GraphId, radius: number) => {
    const node = engine!.store.getNode(nodeId)
    if (!node) return
    engine!.store.updateNodeAttributes(nodeId, {
      [GRAPHORA_STYLE_ATTRIBUTE]: { ...styleOf(node.attributes), radius }
    })
  }

  const commitRectangle = (
    source: GraphNode<N>,
    next: ReturnType<typeof resizeRectangle<N>>
  ) => {
    const size = getSourceNodeSize(source.attributes)
    if (
      !next ||
      !size ||
      !history ||
      history.getState().recording ||
      source !== engine?.store.getNode(source.id) ||
      (size.width === next.width && size.height === next.height)
    )
      return false
    history.apply('Resize node', [
      {
        type: 'update-node-attributes',
        id: source.id,
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
            ...size,
            width: next.width,
            height: next.height
          }
        }
      },
      { type: 'update-node-position', id: source.id, position: next.position }
    ])
    options.onEdit?.({ kind: 'resize', itemType: 'node', id: source.id })
    return true
  }
  const notifyCancel = (kind: DiagramToolKind, reason: ToolCancelReason) => {
    if (options.resizeRectangles !== undefined)
      options.onCancel?.({
        kind,
        reason: reason === 'source-change' ? 'graph-updated' : reason
      })
    else options.onCancel?.({ kind, reason })
  }
  const finish = (commit: boolean, reason: ToolCancelReason = 'escape') => {
    if (rectangle) {
      const current = rectangle
      rectangle = null
      try {
        if (container.hasPointerCapture?.(current.pointerId))
          container.releasePointerCapture(current.pointerId)
      } catch {
        /* capture already released */
      }
      if (commit) commitRectangle(current.source, current.preview)
      else notifyCancel('resize', reason)
      invalidate()
      return true
    }
    const current = gesture
    if (current === null) return false
    gesture = null
    try {
      if (container.hasPointerCapture?.(current.pointerId))
        container.releasePointerCapture(current.pointerId)
    } catch {
      // Capture already released.
    }
    if (commit) {
      const entry = current.transaction.end()
      if (entry)
        options.onEdit?.({
          kind: current.kind,
          itemType: current.itemType,
          id: current.id
        })
    } else {
      current.transaction.rollback()
      notifyCancel(current.kind, reason)
    }
    invalidate()
    return true
  }

  const startRectangle = (
    handle: DiagramToolHandle,
    at: ScreenPoint,
    pointerId: number
  ): boolean => {
    const source = engine!.store.getNode(handle.id)
    if (!source?.position || !getSourceNodeSize(source.attributes)) return false
    const viewport = engine!.getViewport()
    rectangle = {
      pointerId,
      source,
      preview: null,
      ...(handle.resizeHandle
        ? {
            resizeHandle: handle.resizeHandle,
            origin: at,
            zoom: viewport.zoom
          }
        : { corner: handle.corner!, origin: screenToWorld(viewport, at) })
    }
    return true
  }
  const startGesture = (
    handle: DiagramToolHandle,
    at: ScreenPoint,
    pointerId: number
  ) => {
    const kind =
      handle.kind === 'resize'
        ? 'resize'
        : handle.kind === 'bend' || handle.kind === 'segment'
          ? 'bend-move'
          : 'bend-add'
    const square = handle.kind === 'segment' && squareEdges.get(handle.id)
    const transaction = history!.begin(
      kind === 'resize'
        ? 'Resize node'
        : kind === 'bend-add'
          ? 'Add bend'
          : square
            ? 'Move line'
            : 'Move bend',
      handle.itemType === 'node'
        ? { nodeIds: [handle.id] }
        : { edgeIds: [handle.id] }
    )
    const index = handle.index ?? 0
    gesture = {
      pointerId,
      kind,
      itemType: handle.itemType,
      id: handle.id,
      index,
      transaction,
      share: drawnShares.get(handle.id) ?? 1,
      // A click or double click must not change the edge.
      ...(kind === 'bend-add' || square ? { pendingBend: at } : {}),
      ...(square && {
        segment: {
          ...square,
          handle,
          at: screenToWorld(engine!.getViewport(), handle.point)
        }
      })
    }
  }

  const onPointerDown = (event: PointerEvent) => {
    lastPointerType = event.pointerType
    if (
      engine === null ||
      gesture !== null ||
      rectangle !== null ||
      editor !== null
    )
      return
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      isMacContextPress(container, event) ||
      !allowedTarget(event.target)
    )
      return
    const at = point(event)
    const exact = hit(at)
    const handle =
      exact ?? (event.pointerType === 'touch' ? hitTouch(at) : null)
    if (
      handle === null ||
      (handle.resizeHandle && history?.getState().recording)
    )
      return
    event.stopImmediatePropagation()
    event.preventDefault()
    if (handle.corner || handle.resizeHandle) {
      if (!startRectangle(handle, at, event.pointerId)) return
      if (handle.resizeHandle) focusFromPointer(container)
      try {
        container.setPointerCapture?.(event.pointerId)
      } catch {
        /* synthetic input */
      }
      if (options.focusOnPointerDown && !handle.resizeHandle)
        focusFromPointer(container)
      return
    }
    startGesture(handle, at, event.pointerId)
    try {
      container.setPointerCapture?.(event.pointerId)
    } catch {
      // Synthetic pointers cannot be captured.
    }
    if (options.focusOnPointerDown) focusFromPointer(container)
  }

  const previewRectangle = (event: PointerEvent) =>
    rectangle?.pointerId === event.pointerId && resizeTo(point(event))
  const resizeTo = (at: ScreenPoint) => {
    if (!engine || !rectangle) return false
    if ('resizeHandle' in rectangle && legacyLimits) {
      rectangle.preview = resizeLegacyRectangle(
        rectangle.source,
        rectangle.resizeHandle,
        {
          x: (at.x - rectangle.origin.x) / rectangle.zoom,
          y: (at.y - rectangle.origin.y) / rectangle.zoom
        },
        legacyLimits,
        options.grid?.() ?? null
      )
      invalidate()
      return true
    }
    if (!limits || !('corner' in rectangle)) return false
    const size = getSourceNodeSize(rectangle.source.attributes)!
    const world = screenToWorld(engine.getViewport(), at)
    const sign = signs(rectangle.corner)
    rectangle.preview =
      world.x === rectangle.origin.x && world.y === rectangle.origin.y
        ? null
        : resizeRectangle(
            rectangle.source,
            rectangle.corner,
            {
              width: size.width + sign.x * (world.x - rectangle.origin.x),
              height: size.height + sign.y * (world.y - rectangle.origin.y)
            },
            limits,
            snap
          )
    invalidate()
    return true
  }
  const onPointerMove = (event: PointerEvent) => {
    if (
      rectangle?.pointerId === event.pointerId &&
      'resizeHandle' in rectangle &&
      event.pointerType === 'mouse' &&
      event.buttons === 0
    ) {
      event.stopImmediatePropagation()
      finish(false, 'pointer-cancel')
      return
    }
    if (previewRectangle(event)) {
      event.stopImmediatePropagation()
      return
    }
    const current = gesture
    if (current === null || event.pointerId !== current.pointerId || !engine)
      return
    event.stopImmediatePropagation()
    moveGesture(current, point(event))
  }
  const moveGesture = (current: ToolGesture, at: ScreenPoint) => {
    if (!engine) return
    const viewport = engine.getViewport()
    if (current.kind === 'resize') {
      const node = engine.store.getNode(current.id)
      if (!node?.position) return
      const center = worldToScreen(viewport, node.position)
      const raw =
        Math.max(Math.abs(at.x - center.x), Math.abs(at.y - center.y)) /
        (viewport.zoom * current.share)
      writeRadius(
        current.id,
        Math.min(maxRadius, Math.max(minRadius, snap(raw)))
      )
    } else {
      if (current.pendingBend) {
        if (distance(current.pendingBend, at) <= addBendThreshold) return
        current.pendingBend = undefined
        if (!current.segment) insertBend(current.id, current.index, at)
      }
      const world = screenToWorld(viewport, at)
      if (current.segment) {
        moveLine(current.id, current.index, current.segment, world)
        return
      }
      const bends = bendsOf(current.id)
      if (current.index >= bends.length) return
      bends[current.index] = { x: snap(world.x), y: snap(world.y) }
      writeBends(current.id, bends)
    }
  }

  const moveLine = (
    edgeId: GraphId,
    index: number,
    segment: MovingSegment,
    world: WorldPoint
  ) => {
    const { at, handle } = segment
    const next =
      handle.direction === 'horizontal'
        ? { x: at.x, y: snap(world.y) }
        : { x: snap(world.x), y: at.y }
    if (next.x === at.x && next.y === at.y) return
    segment.at = next
    writeBends(edgeId, moveSegment(segment, index, next))
  }

  const onPointerUp = (event: PointerEvent) => {
    const current = gesture
    if (
      !previewRectangle(event) &&
      (current === null || event.pointerId !== current.pointerId)
    )
      return
    event.stopImmediatePropagation()
    event.preventDefault()
    finish(true)
  }
  const onPointerCancel = (event: PointerEvent) => {
    if (event.pointerId === (rectangle ?? gesture)?.pointerId) {
      event.stopImmediatePropagation()
      finish(false, 'pointer-cancel')
    }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const active = gesture ?? rectangle
    // The control with the focus handles the keys of a keyboard change.
    if (active === null || active.pointerId === KEYBOARD) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      finish(false, 'escape')
    }
  }

  const openEditor = (
    itemType: 'node' | 'edge',
    itemId: GraphId,
    at?: ScreenPoint
  ) => {
    if (engine === null || !tools.labels) return false
    const item =
      itemType === 'node'
        ? engine.store.getNode(itemId)
        : engine.store.getEdge(itemId)
    if (item === undefined) return false
    editor?.close(false)
    const viewport = engine.getViewport()
    let anchor = at
    if (anchor === undefined && itemType === 'node') {
      const position = (item as { position: WorldPoint | null }).position
      anchor = position
        ? worldToScreen(viewport, position)
        : { x: viewport.width / 2, y: viewport.height / 2 }
    }
    anchor ??= { x: viewport.width / 2, y: viewport.height / 2 }
    const document = container.ownerDocument
    const input = document.createElement('input')
    input.type = 'text'
    input.value = item.label ?? ''
    input.setAttribute(
      'aria-label',
      `${itemType === 'node' ? 'Node' : 'Connection'} label for ${String(itemId)}`
    )
    input.dataset.graphoraLabelEditor = ''
    input.style.cssText = `position:absolute;left:${String(Math.round(anchor.x - 80))}px;top:${String(Math.round(anchor.y - 14))}px;width:160px;z-index:10;font:inherit;padding:2px 6px;`
    // Phones zoom into the page for a smaller text.
    if (document.defaultView?.matchMedia?.('(pointer: coarse)').matches)
      input.style.fontSize = '16px'
    const previousPosition = container.style.position
    const restorePosition =
      document.defaultView?.getComputedStyle(container).position === 'static'
    if (restorePosition) container.style.position = 'relative'
    let closed = false
    const close = (commit: boolean, refocus = true) => {
      if (closed) return
      closed = true
      editor = null
      input.removeEventListener('keydown', onEditorKey)
      input.removeEventListener('blur', onBlur)
      const value = input.value.trim()
      input.remove()
      if (restorePosition) container.style.position = previousPosition
      if (!commit || engine === null) {
        notifyCancel('label', 'escape')
        container.focus?.()
        return
      }
      const current =
        itemType === 'node'
          ? engine.store.getNode(itemId)
          : engine.store.getEdge(itemId)
      const label = value === '' ? undefined : value
      if (current && current.label !== label) {
        history!.apply(
          itemType === 'node' ? 'Rename node' : 'Rename connection',
          [
            itemType === 'node'
              ? { type: 'update-node-label', id: itemId, label }
              : { type: 'update-edge-label', id: itemId, label }
          ]
        )
        options.onEdit?.({ kind: 'label', itemType, id: itemId })
      }
      if (refocus) container.focus?.()
    }
    const onEditorKey = (event: KeyboardEvent) => {
      event.stopPropagation()
      // The input method owns its keys. Safari reports them as code 229.
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Enter') {
        event.preventDefault()
        close(true)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        close(false)
      }
    }
    // Leave the focus with the control the person moved to.
    const onBlur = (event: FocusEvent) => close(true, !event.relatedTarget)
    input.addEventListener('keydown', onEditorKey)
    input.addEventListener('blur', onBlur)
    container.append(input)
    editor = { input, close }
    input.focus()
    input.select()
    return true
  }

  const removeBend = (edgeId: GraphId, index: number): boolean => {
    const edge = engine?.store.getEdge(edgeId)
    const bends = bendsOf(edgeId)
    if (
      !edge ||
      !bends.length ||
      (!model.hasRightAngles?.(edge) && index >= bends.length)
    )
      return false
    // A right-angled line goes back to the way that it finds by itself.
    if (model.hasRightAngles?.(edge)) bends.length = 0
    else bends.splice(index, 1)
    const attributes: GraphAttributes = { ...edge.attributes }
    if (bends.length)
      attributes[model.bendsAttribute] = bends.map((b) => ({
        x: b.x,
        y: b.y
      }))
    else delete attributes[model.bendsAttribute]
    history!.apply('Remove bend', [
      {
        type: 'update-edge-attributes',
        id: edgeId,
        mode: 'replace',
        attributes
      }
    ])
    options.onEdit?.({ kind: 'bend-remove', itemType: 'edge', id: edgeId })
    return true
  }

  const onDoubleClick = (event: MouseEvent) => {
    if (engine === null || gesture !== null || !allowedTarget(event.target))
      return
    const at = point(event)
    const handle =
      hit(at) ?? (lastPointerType === 'touch' ? hitTouch(at) : null)
    if (
      (handle?.kind === 'bend' || handle?.kind === 'segment') &&
      tools.bends
    ) {
      event.preventDefault()
      event.stopImmediatePropagation()
      removeBend(handle.id, handle.index!)
      return
    }
    if (!tools.labels) return
    const picked = engine.pick(at)
    if (picked?.type !== 'node' && picked?.type !== 'edge') return
    const opened = openEditor(
      picked.type,
      picked.type === 'node' ? picked.nodeId : picked.edgeId,
      at
    )
    // A derived item, such as a collapsed group, has no label to edit.
    if (!opened) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  let windowTarget: Window | null = null
  const controller: DiagramToolsController<N, E> &
    LegacyDiagramToolsController<N, E> = {
    id,
    category: 'behavior',
    activate(scope) {
      const activeEngine = scope.engine
      engine = activeEngine
      const ownHistory = options.history === undefined
      history =
        options.history ?? createEditHistory(activeEngine.store, { limit: 1 })
      const layer = options.renderer.addLayer({
        id: `${id}-overlay`,
        type: 'canvas',
        order: 'overlay',
        coordinates: 'screen',
        draw
      })
      windowTarget = container.ownerDocument?.defaultView ?? null
      container.addEventListener('pointerdown', onPointerDown, true)
      container.addEventListener('pointermove', onPointerMove, true)
      container.addEventListener('pointerup', onPointerUp, true)
      container.addEventListener('pointercancel', onPointerCancel, true)
      container.addEventListener('dblclick', onDoubleClick, true)
      windowTarget?.addEventListener('keydown', onKeyDown, true)
      const cancelLostInput = () => {
        if (rectangle) finish(false, 'pointer-cancel')
      }
      container.addEventListener('lostpointercapture', onPointerCancel, true)
      windowTarget?.addEventListener('blur', cancelLostInput)
      const unregisterResize = registerResizeHitTest(
        container,
        (at) =>
          engine === activeEngine &&
          gesture === null &&
          rectangle === null &&
          editor === null &&
          hit(at)?.kind === 'resize'
      )
      scope.onCleanup(
        registerHandleDistance(container, controller, (at) =>
          Math.min(
            Infinity,
            ...handles.map((handle) => distance(handle.point, at))
          )
        )
      )
      const unsubscribe = activeEngine.store.onAny(() => {
        if (
          rectangle &&
          activeEngine.store.getNode(rectangle.source.id) !== rectangle.source
        )
          finish(false, 'source-change')
        // Replacing the graph drops the open history step of this gesture.
        else if (gesture && !history?.getState().recording)
          finish(false, 'source-change')
      })
      scope.onCleanup(() => {
        unregisterResize()
        unsubscribe()
        container.removeEventListener(
          'lostpointercapture',
          onPointerCancel,
          true
        )
        windowTarget?.removeEventListener('blur', cancelLostInput)
        finish(false, 'disabled')
        editor?.close(false)
        container.removeEventListener('pointerdown', onPointerDown, true)
        container.removeEventListener('pointermove', onPointerMove, true)
        container.removeEventListener('pointerup', onPointerUp, true)
        container.removeEventListener('pointercancel', onPointerCancel, true)
        container.removeEventListener('dblclick', onDoubleClick, true)
        windowTarget?.removeEventListener('keydown', onKeyDown, true)
        windowTarget = null
        handles = Object.freeze([])
        layer.dispose()
        if (ownHistory) history?.dispose()
        history = null
        if (engine === activeEngine) engine = null
      })
    },
    getHandles: () => handles,
    resizeRectangle(
      id: GraphId,
      sizeOrHandle: { width: number; height: number } | RectangleResizeHandle,
      cornerOrDelta: ResizeCorner | WorldPoint = 'se'
    ) {
      const source = engine?.store.getNode(id)
      if (!tools.resize || !source || gesture || rectangle) return false
      if (typeof sizeOrHandle === 'string')
        return !!(
          legacyLimits &&
          !editor &&
          Object.hasOwn(legacyRectangleDirections, sizeOrHandle) &&
          typeof cornerOrDelta === 'object' &&
          cornerOrDelta &&
          commitRectangle(
            source,
            resizeLegacyRectangle(
              source,
              sizeOrHandle,
              cornerOrDelta,
              legacyLimits,
              options.grid?.() ?? null
            )
          )
        )
      return !!(
        limits &&
        typeof cornerOrDelta === 'string' &&
        resizeCorners.includes(cornerOrDelta) &&
        commitRectangle(
          source,
          resizeRectangle(source, cornerOrDelta, sizeOrHandle, limits, snap)
        )
      )
    },
    editLabel: (itemType, itemId) => openEditor(itemType, itemId),
    cancel: () =>
      finish(false, 'escape') || (editor ? (editor.close(false), true) : false)
  }

  /** Keeps the place in graph units, so that a moved view changes nothing. */
  const startKeyMove = (handle: DiagramToolHandle) => {
    if (!engine || gesture || rectangle || editor) return null
    if (!history || history.getState().recording) return null
    const isRectangle = !!(handle.corner ?? handle.resizeHandle)
    if (isRectangle) {
      if (!startRectangle(handle, handle.point, KEYBOARD)) return null
    } else startGesture(handle, handle.point, KEYBOARD)
    const activeRectangle = () => rectangle
    const own = gesture ?? activeRectangle()
    const isOpen = () => own !== null && (gesture ?? rectangle) === own
    const [signX, signY] = handle.corner
      ? [signs(handle.corner).x, signs(handle.corner).y]
      : handle.resizeHandle
        ? legacyRectangleDirections[handle.resizeHandle]
        : [1, 1]
    const source = activeRectangle()?.source
    const size = source && getSourceNodeSize(source.attributes)
    const ratio = size ? size.height / size.width : 1
    // One key changes both sides of a circle or of a rectangle that keeps its
    // proportions.
    const isUniform = isRectangle
      ? !!limits?.preserveAspectRatio || legacyLimits?.aspectRatio !== undefined
      : handle.kind === 'resize'
    const origin = screenToWorld(engine.getViewport(), handle.point)
    let at = origin
    const place = () => {
      if (rectangle) {
        const { width, height } = rectangle.preview ?? size!
        return `${String(width)} ${String(height)}`
      }
      const item =
        handle.itemType === 'node'
          ? engine?.store.getNode(handle.id)
          : engine?.store.getEdge(handle.id)
      return JSON.stringify(
        handle.itemType === 'node'
          ? styleOf(item?.attributes ?? {}).radius
          : bendsOf(handle.id)
      )
    }
    const start = place()
    return {
      isOpen,
      size() {
        if (handle.itemType === 'edge') return null
        if (size) {
          const { width, height } = activeRectangle()?.preview ?? size
          return { width, height }
        }
        const node = engine?.store.getNode(handle.id)
        const { radius } = styleOf(node?.attributes ?? {})
        return typeof radius === 'number'
          ? { width: 2 * radius, height: 2 * radius }
          : null
      },
      move({ x, y }: WorldPoint) {
        if (!isOpen() || !engine) return false
        const outward = x * signX + y * signY
        const next = isUniform
          ? {
              x: at.x + signX * outward,
              y: at.y + signY * outward * ratio
            }
          : { x: at.x + x, y: at.y + y }
        const before = place()
        const viewport = engine.getViewport()
        const to = worldToScreen(viewport, next)
        if (rectangle && 'resizeHandle' in rectangle) {
          rectangle.origin = worldToScreen(viewport, origin)
          rectangle.zoom = viewport.zoom
        }
        if (rectangle) resizeTo(to)
        else {
          // A small step is meant, unlike a finger that trembles.
          if (gesture!.pendingBend) {
            gesture!.pendingBend = undefined
            if (!gesture!.segment) insertBend(gesture!.id, gesture!.index, to)
          }
          moveGesture(gesture!, to)
        }
        if (place() === before) return false
        at = next
        return true
      },
      end(commit: boolean) {
        if (!isOpen()) return false
        const isChanged = place() !== start
        finish(commit, 'escape')
        return commit && isChanged
      }
    }
  }
  offerHandleMoves(controller, {
    start: startKeyMove,
    removeBend: (edgeId, index) =>
      !gesture && !rectangle && removeBend(edgeId, index),
    grid: () => options.grid?.() ?? null
  })
  return controller
}

/** @experimental */
export interface NodePaletteOptions<N = unknown, E = unknown> {
  readonly engine: GraphEngine<N, E>
  /** Graph host; a drop inside it adds the node. */
  readonly container: HTMLElement
  readonly history?: EditHistory<N, E>
  /** Build the node. An omitted position falls back to the drop or keyboard point. */
  readonly createNode: (key: string, position: WorldPoint) => RawNode<N>
  readonly onAdd?: (nodeId: GraphId) => void
  readonly onCancel?: (reason: 'outside' | 'escape' | 'pointer-cancel') => void
}

/**
 * Palette drag-and-drop: drag an element marked `data-graphora-palette-item`
 * onto the graph to add a node there; dropping outside or Escape cancels.
 * The factory receives the drop point or, for Enter/Space, the viewport center.
 * A position returned by the factory takes precedence.
 *
 * @experimental
 */
export function attachNodePalette<N = unknown, E = unknown>(
  palette: HTMLElement,
  options: NodePaletteOptions<N, E>
): () => void {
  const { engine, container } = options
  const document = palette.ownerDocument
  const view = document.defaultView
  let drag: { pointerId: number; key: string; ghost: HTMLElement } | null = null

  const freshId = (base: GraphId): GraphId => {
    if (engine.store.getNode(base) === undefined) return base
    let id = String(base)
    for (let index = 2; engine.store.getNode(id) !== undefined; index += 1)
      id = `${String(base)}-${String(index)}`
    return id
  }
  const add = (key: string, position: WorldPoint) => {
    const node = options.createNode(key, position)
    const id = freshId(node.id)
    const operation = {
      type: 'add-node' as const,
      node: {
        ...node,
        id,
        position: node.position === undefined ? position : node.position
      }
    }
    if (options.history) options.history.apply('Add node', [operation])
    else engine.store.applyBatch([operation])
    options.onAdd?.(id)
  }
  const itemOf = (target: EventTarget | null) =>
    (target as Element | null)?.closest?.<HTMLElement>(
      '[data-graphora-palette-item]'
    ) ?? null
  const stop = () => {
    drag?.ghost.remove()
    drag = null
    view?.removeEventListener('pointermove', onMove, true)
    view?.removeEventListener('pointerup', onUp, true)
    view?.removeEventListener('pointercancel', onCancel, true)
    view?.removeEventListener('keydown', onKey, true)
  }
  const place = (event: PointerEvent) => {
    if (!drag) return
    drag.ghost.style.left = `${String(event.clientX + 6)}px`
    drag.ghost.style.top = `${String(event.clientY + 6)}px`
  }
  const onDown = (event: PointerEvent) => {
    const item = itemOf(event.target)
    if (!item || !palette.contains(item) || event.button !== 0 || drag) return
    const key = item.dataset.graphoraPaletteItem ?? ''
    event.preventDefault()
    const ghost = item.cloneNode(true) as HTMLElement
    ghost.removeAttribute('id')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.style.cssText +=
      ';position:fixed;pointer-events:none;opacity:0.75;z-index:1000;margin:0;'
    document.body.append(ghost)
    drag = { pointerId: event.pointerId, key, ghost }
    place(event)
    view?.addEventListener('pointermove', onMove, true)
    view?.addEventListener('pointerup', onUp, true)
    view?.addEventListener('pointercancel', onCancel, true)
    view?.addEventListener('keydown', onKey, true)
  }
  const onMove = (event: PointerEvent) => {
    if (drag && event.pointerId === drag.pointerId) place(event)
  }
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return
    const key = drag.key
    stop()
    const box = container.getBoundingClientRect()
    // A palette can float over the graph. A node dropped there would be hidden.
    const over = document.elementFromPoint?.(event.clientX, event.clientY)
    const onPalette =
      palette.contains(over ?? null) &&
      !(palette.contains(container) && container.contains(over ?? null))
    const inside =
      !onPalette &&
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom
    if (!inside) {
      options.onCancel?.('outside')
      return
    }
    add(
      key,
      screenToWorld(engine.getViewport(), graphScreenPoint(container, event))
    )
  }
  // Scrolling would take a finger away from the drag.
  const onTouchMove = (event: TouchEvent) => {
    if (drag && event.cancelable) event.preventDefault()
  }
  const onCancel = (event: PointerEvent) => {
    if (drag && event.pointerId === drag.pointerId) {
      stop()
      options.onCancel?.('pointer-cancel')
    }
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && drag) {
      event.preventDefault()
      event.stopImmediatePropagation()
      stop()
      options.onCancel?.('escape')
    }
  }
  const onClick = (event: MouseEvent) => {
    // Pointer clicks are handled as drags; detail 0 is keyboard activation.
    if (event.detail !== 0) return
    const item = itemOf(event.target)
    if (!item || !palette.contains(item)) return
    event.preventDefault()
    add(item.dataset.graphoraPaletteItem ?? '', engine.getViewport().center)
  }
  palette.addEventListener('pointerdown', onDown)
  palette.addEventListener('click', onClick)
  palette.addEventListener('touchmove', onTouchMove, { passive: false })
  return () => {
    stop()
    palette.removeEventListener('pointerdown', onDown)
    palette.removeEventListener('click', onClick)
    palette.removeEventListener('touchmove', onTouchMove)
  }
}
