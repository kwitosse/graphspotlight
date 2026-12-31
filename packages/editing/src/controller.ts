import type { GraphId, GraphNode } from '@graphspotlight/core'
import type {
  GraphEdgeAnchorResolver,
  GraphEngine,
  GraphExtension
} from '@graphspotlight/engine'
import {
  graphScreenPoint,
  resolveEdgeGeometries,
  screenToWorld,
  type EdgeAutoPanOptions,
  type GraphLayer,
  type GraphLayerContext,
  type GraphLayerHandle,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { createEdgeAutoPan, drawnNode } from '@graphspotlight/renderer/internal'
import {
  commitEdgeEdit,
  planCreateEdge,
  planDeleteEdges,
  planReconnect,
  resolveEndpoint,
  validateConnection,
  type ConnectionEndpoint,
  type ConnectionRejectionReason,
  type ConnectionRules,
  type ConnectionValidation,
  type CreateEdgeRequest,
  type EdgeEditPlan,
  type EdgeEditPlanResult,
  type EdgeEnd
} from './connections.js'
import { offerNodesInView } from './handle-moves.js'
import type { GraphBatchMutationResult } from '@graphspotlight/core'
import { isEditingTarget, isFieldKey, isMacContextPress } from './dom-events.js'
import type { EditHistory } from './history.js'
import {
  createPortAnchorResolver,
  createPortModel,
  portPosition,
  type PortDirection,
  type PortModel
} from './ports.js'
import {
  hasResizeHit,
  registerHandleDistance,
  siblingHandleDistance
} from './resize-handle-claims.js'

/**
 * Layer registration surface; a `CanvasGraphRenderer` satisfies it.
 *
 * @experimental
 */
export interface EdgeEditingLayerRegistrar<N = unknown, E = unknown> {
  addLayer(layer: GraphLayer<N, E>): GraphLayerHandle
}

/** @experimental */
export interface EdgeEditingColors {
  readonly portFill: string
  readonly portIn: string
  readonly portOut: string
  readonly portBoth: string
  readonly endpoint: string
  readonly valid: string
  readonly invalid: string
  readonly preview: string
}

const DEFAULT_COLORS: EdgeEditingColors = Object.freeze({
  portFill: '#ffffff',
  portIn: '#059669',
  portOut: '#2563eb',
  portBoth: '#475569',
  endpoint: '#d97706',
  valid: '#16a34a',
  invalid: '#dc2626',
  preview: '#0f172a'
})

/**
 * Screen-space port handle from the most recent overlay draw.
 *
 * @experimental
 */
export interface PortHandle {
  readonly nodeId: GraphId
  readonly nodeKey: string
  readonly portId: string
  readonly direction: PortDirection
  readonly point: ScreenPoint
}

/**
 * Screen-space grab handle at one end of a selected or hovered edge.
 *
 * @experimental
 */
export interface EndpointHandle {
  readonly edgeId: GraphId
  readonly end: EdgeEnd
  readonly point: ScreenPoint
}

/** @experimental */
export type EdgeEditingGesture = 'reconnect' | 'create'

/** @experimental */
export type EdgeEditingState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'dragging' | 'confirming'
      readonly gesture: EdgeEditingGesture
      /** Reconnect only. */
      readonly edgeId?: GraphId
      /** The end being moved. */
      readonly end: EdgeEnd
      readonly fixed: ConnectionEndpoint
      readonly pointer: ScreenPoint
      /** Current drop target under or near the pointer. */
      readonly target: ConnectionEndpoint | null
      readonly validation: ConnectionValidation | null
    }

/** @experimental */
export type EdgeEditingCancelReason =
  | 'escape'
  | 'pointer-cancel'
  | 'empty-target'
  | 'invalid-target'
  | 'declined'
  | 'stale'
  | 'disabled'
  | 'api'

/** @experimental */
export interface EdgeEditEvent<N = unknown, E = unknown> {
  readonly kind: 'create' | 'reconnect' | 'delete'
  readonly plan: EdgeEditPlan<N, E>
  readonly result: GraphBatchMutationResult
}

/**
 * A validated edit offered to a host that owns graph data.
 *
 * @experimental
 */
export interface EdgeEditProposal<N = unknown, E = unknown> {
  readonly plan: EdgeEditPlan<N, E>
  /** Check again before applying an asynchronously handled proposal. */
  isCurrent(): boolean
}

/** @experimental */
export interface EdgeEditCancelEvent {
  readonly gesture: EdgeEditingGesture | 'delete'
  readonly reason: EdgeEditingCancelReason
  readonly rejection?: ConnectionRejectionReason
  readonly message?: string
}

/**
 * Begin an edit by ID. Starting from an input-only port moves the source end.
 *
 * @experimental
 */
export type EdgeConnectionStart =
  | { readonly kind: 'create'; readonly from: ConnectionEndpoint }
  | {
      readonly kind: 'reconnect'
      readonly edgeId: GraphId
      readonly end: EdgeEnd
    }

/** @experimental */
export interface EdgeConnectionFailure {
  readonly ok: false
  readonly reason:
    | ConnectionRejectionReason
    | 'busy'
    | 'disabled'
    | 'declined'
    | 'empty-target'
  readonly message: string
}

/**
 * A single edit attempt for host controls such as native buttons and selects.
 *
 * @experimental
 */
export interface EdgeConnectionSession<N = unknown, E = unknown> {
  /** Select and validate a target. Failed choices can be replaced. */
  chooseTarget(
    to: ConnectionEndpoint
  ): EdgeEditPlanResult<N, E> | EdgeConnectionFailure
  /** Revalidate the selected target, then commit or deliver a proposal. */
  confirm(): Promise<EdgeEditPlanResult<N, E> | EdgeConnectionFailure>
  /** The host decides which control receives focus after cancellation. */
  cancel(reason?: 'api' | 'escape'): boolean
}

/** @experimental */
export interface EdgeEditingOptions<N = unknown, E = unknown> extends Omit<
  ConnectionRules<N, E>,
  'ports'
> {
  readonly renderer: EdgeEditingLayerRegistrar<N, E>
  /** The graph host element that also owns graph input. */
  readonly container: HTMLElement
  readonly id?: string
  readonly ports?: PortModel<N>
  readonly gestures?: {
    readonly reconnect?: boolean
    readonly create?: boolean
    /** Also start a connection drag on a portless node body. Default false. */
    readonly createFromNode?:
      boolean | ((node: GraphNode<N>, event: PointerEvent) => boolean)
    /** Delete/Backspace removes selected edges. */
    readonly delete?: boolean
  }
  /** Install a port anchor resolver when the engine has none. Default true. */
  readonly installAnchors?: boolean
  readonly showPorts?: boolean
  /** Drawn handle radius in CSS pixels. Default 5. */
  readonly handleRadius?: number
  /** Pointer distance that grabs a handle. Default 10. */
  readonly hitRadius?: number
  /**
   * Distance that grabs a handle with a touch pointer. Beyond `hitRadius`,
   * node bodies and closer handles keep priority, and an edge body keeps
   * priority over a port. Never smaller than
   * `hitRadius`, which is also the default. Use 22 for a 44 CSS pixel target.
   */
  readonly touchHitRadius?: number
  /** Below this zoom, idle pointer handles are hidden and cannot start edits. Default 0. */
  readonly minimumHandleZoom?: number
  /** Opt in to edge auto-pan during a pointer connection. */
  readonly edgeAutoPan?: false | EdgeAutoPanOptions
  /** Pointer distance that snaps a drag to a port. Default 18. */
  readonly snapRadius?: number
  readonly colors?: Partial<EdgeEditingColors>
  /** Identity, label, data or attributes for a created edge. */
  readonly newEdge?: (endpoints: {
    readonly source: ConnectionEndpoint
    readonly target: ConnectionEndpoint
  }) => Omit<CreateEdgeRequest<E>, 'source' | 'target'> | undefined
  /** Record committed edits as undoable steps (`createEditHistory`). */
  readonly history?: Pick<EditHistory<N, E>, 'commit'>
  /** App-owned (possibly asynchronous) approval before commit or proposal delivery. */
  readonly confirm?: (plan: EdgeEditPlan<N, E>) => boolean | Promise<boolean>
  /** Deliver a validated edit to the host without committing it or recording history. */
  readonly onProposal?: (proposal: EdgeEditProposal<N, E>) => void
  readonly onEdit?: (event: EdgeEditEvent<N, E>) => void
  readonly onCancel?: (event: EdgeEditCancelEvent) => void
  readonly onStateChange?: (state: EdgeEditingState) => void
}

/** @experimental */
export interface EdgeEditingController<
  N = unknown,
  E = unknown
> extends GraphExtension<N, E> {
  /** Start a non-pointer connection. One connection or pointer gesture can be active. */
  startConnection(
    input: EdgeConnectionStart
  ):
    | { readonly ok: true; readonly session: EdgeConnectionSession<N, E> }
    | EdgeConnectionFailure
  /** Current pointer gesture state. */
  getState(): EdgeEditingState
  /** Port handles from the most recent draw, for tests and assistive UI. */
  getPortHandles(): readonly PortHandle[]
  getEndpointHandles(): readonly EndpointHandle[]
  /** Abort an active gesture without mutating the graph. */
  cancel(reason?: EdgeEditingCancelReason): boolean
  /** Validate and commit or propose deletion; returns the plan or rejection. */
  deleteEdges(
    ids: readonly GraphId[]
  ): Promise<EdgeEditPlanResult<N, E> | { ok: false; reason: 'declined' }>
}

interface ConnectionEdit {
  readonly gesture: EdgeEditingGesture
  readonly edgeId?: GraphId
  readonly end: EdgeEnd
  readonly fixed: ConnectionEndpoint
}

interface ProgrammaticConnection extends ConnectionEdit {
  readonly version: number
  target: ConnectionEndpoint | null
  confirming: boolean
  closed?: EdgeEditingCancelReason
}

interface Gesture extends ConnectionEdit {
  readonly pointerId: number
  readonly fixedPoint: ScreenPoint
  fixedWorld?: ScreenPoint
  pointer: ScreenPoint
  target: ConnectionEndpoint | null
  targetPoint: ScreenPoint | null
  validation: ConnectionValidation<unknown, unknown> | null
  /** Source ownership advances only for an admitted graph refresh. */
  version: number
  validityVersion?: number
  readonly validity: Map<string, ConnectionValidation<unknown, unknown>>
  status: 'dragging' | 'confirming'
}

type ConnectionOwner = Gesture | ProgrammaticConnection

interface NodeBodyPress<N> {
  readonly pointerId: number
  readonly point: ScreenPoint
  readonly node: GraphNode<N>
  releaseViewerPress?: () => void
}

// The shared DOM input adapter supplies the release callback on the same
// native press. It can deliver an ordinary click until editing takes over.
const nodeBodyPressKey = Symbol.for('graphspotlight.editing.nodeBodyPress')
const nodeBodyDragThreshold = 4

const editFailure = (
  reason: EdgeConnectionFailure['reason'],
  message: string
): EdgeConnectionFailure => ({ ok: false, reason, message })

const staleMessage = 'The graph changed during the edit.'

function nonNegative(
  value: number | undefined,
  fallback: number,
  name: string
) {
  const result = value ?? fallback
  if (!Number.isFinite(result) || result < 0)
    throw new TypeError(`${name} must be a finite nonnegative number.`)
  return result
}

const distance = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y)

const editableSelector =
  'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-graphora-layer]'

/**
 * Optional edge editing mode: drag an edge end to reconnect it, drag from a
 * port to create an edge, and delete selected edges. Install it with
 * `installGraphExtension`; disabling it returns to the plain viewer.
 *
 * @experimental
 */
export function createEdgeEditing<N = unknown, E = unknown>(
  options: EdgeEditingOptions<N, E>
): EdgeEditingController<N, E> {
  if (
    options === null ||
    typeof options !== 'object' ||
    typeof options.renderer?.addLayer !== 'function'
  )
    throw new TypeError('Edge editing needs a renderer with addLayer().')
  if (
    typeof options.container !== 'object' ||
    options.container === null ||
    typeof options.container.addEventListener !== 'function'
  )
    throw new TypeError('Edge editing needs a container element.')
  const id = options.id ?? 'graphora-edge-editing'
  if (typeof id !== 'string' || id.trim() === '')
    throw new TypeError('Edge editing id must be nonempty.')
  const model = options.ports ?? createPortModel<N>()
  const rules: ConnectionRules<N, E> = { ...options, ports: model }
  const gestures = {
    reconnect: options.gestures?.reconnect ?? true,
    create: options.gestures?.create ?? true,
    createFromNode: options.gestures?.createFromNode ?? false,
    delete: options.gestures?.delete ?? true
  }
  const handleRadius = nonNegative(options.handleRadius, 5, 'handleRadius')
  const hitRadius = nonNegative(options.hitRadius, 10, 'hitRadius')
  const touchHitRadius = Math.max(
    hitRadius,
    nonNegative(options.touchHitRadius, hitRadius, 'touchHitRadius')
  )
  const minimumHandleZoom = nonNegative(
    options.minimumHandleZoom,
    0,
    'minimumHandleZoom'
  )
  const snapRadius = nonNegative(options.snapRadius, 18, 'snapRadius')
  const colors: EdgeEditingColors = { ...DEFAULT_COLORS, ...options.colors }
  const showPorts = options.showPorts ?? true
  const container = options.container

  const propose = options.onProposal
  let engine: GraphEngine<N, E> | null = null
  let activation: object | null = null
  let pendingEdit: { owner: ConnectionOwner | null; applying: boolean } | null =
    null
  let gesture: Gesture | null = null
  let nodeBodyPress: NodeBodyPress<N> | null = null
  let connection: ProgrammaticConnection | null = null
  let portHandles: readonly PortHandle[] = []
  let nodesInView: RenderSnapshot<N, E>['nodes'] = []
  let endpointHandles: readonly EndpointHandle[] = []
  let protectedEndpoints: readonly EndpointHandle[] = []
  let hoverApproach: { edgeId: GraphId; point: ScreenPoint } | null = null
  let hovered: PortHandle | EndpointHandle | null = null
  let cursorOwned = false
  let previousCursor = ''
  let refreshPointerTarget = false
  const handlesActive = (zoom: number) =>
    gesture !== null || zoom >= minimumHandleZoom

  const snapshotState = (): EdgeEditingState => {
    if (gesture === null) return Object.freeze({ status: 'idle' })
    return Object.freeze({
      status: gesture.status,
      gesture: gesture.gesture,
      ...(gesture.edgeId === undefined ? {} : { edgeId: gesture.edgeId }),
      end: gesture.end,
      fixed: gesture.fixed,
      pointer: gesture.pointer,
      target: gesture.target,
      validation: gesture.validation
    })
  }
  const publish = () => {
    options.onStateChange?.(snapshotState())
  }
  const invalidate = () => {
    try {
      engine?.invalidateRender()
    } catch {
      // A destroyed engine no longer renders; cleanup follows.
    }
  }
  const setCursor = (cursor: string | null) => {
    if (cursor === null) {
      if (cursorOwned) container.style.cursor = previousCursor
      cursorOwned = false
      return
    }
    if (!cursorOwned) previousCursor = container.style.cursor
    cursorOwned = true
    container.style.cursor = cursor
  }
  const point = (event: MouseEvent) => graphScreenPoint(container, event)
  const allowedTarget = (target: EventTarget | null) =>
    isEditingTarget(container, target)
  const nearest = <T extends { readonly point: ScreenPoint }>(
    items: readonly T[],
    at: ScreenPoint,
    radius: number,
    accept: (item: T) => boolean = () => true
  ): T | null => {
    let best: T | null = null
    let bestDistance = radius
    for (const item of items) {
      const d = distance(item.point, at)
      if (d <= bestDistance && accept(item)) {
        best = item
        bestDistance = d
      }
    }
    return best
  }

  /** Extra touch reach, after exact hits, node bodies and closer tools. */
  const nearestTouch = (at: ScreenPoint) => {
    if (touchHitRadius <= hitRadius) return null
    const body = engine?.pick(at)?.type
    if (body === 'node') return null
    const endpoint = gestures.reconnect
      ? nearest(endpointHandles, at, touchHitRadius)
      : null
    // A tap on an edge near its port still selects the edge.
    const port =
      gestures.create && body !== 'edge'
        ? nearest(portHandles, at, touchHitRadius)
        : null
    // An endpoint sits on its port, so a tie keeps the reconnect gesture.
    const reach = Math.min(
      endpoint ? distance(endpoint.point, at) : Infinity,
      port ? distance(port.point, at) : Infinity
    )
    if (
      reach === Infinity ||
      siblingHandleDistance(container, controller, at) < reach
    )
      return null
    return endpoint && distance(endpoint.point, at) === reach
      ? { endpoint, port: null }
      : { endpoint: null, port }
  }

  const endpointKey = (endpoint: ConnectionEndpoint) =>
    `${typeof endpoint.nodeId}:${String(endpoint.nodeId)}|${endpoint.portId ?? ''}`

  const validate = (
    current: Gesture,
    to: ConnectionEndpoint
  ): ConnectionValidation<unknown, unknown> => {
    const store = engine!.store
    const version = store.getVersion()
    if (version !== current.validityVersion) {
      current.validity.clear()
      current.validityVersion = version
    }
    const key = endpointKey(to)
    const cached = current.validity.get(key)
    if (cached) return cached
    const result =
      current.gesture === 'reconnect'
        ? validateConnection(
            store,
            {
              kind: 'reconnect',
              edgeId: current.edgeId!,
              end: current.end,
              to
            },
            rules
          )
        : validateConnection(store, createRequest(current, to), rules)
    current.validity.set(key, result as ConnectionValidation<unknown, unknown>)
    return result as ConnectionValidation<unknown, unknown>
  }
  const createRequest = (
    current: ConnectionEdit,
    to: ConnectionEndpoint
  ): { kind: 'create' } & CreateEdgeRequest<E> => {
    const source = current.end === 'source' ? to : current.fixed
    const target = current.end === 'target' ? to : current.fixed
    return {
      kind: 'create',
      ...(options.newEdge?.({ source, target }) ?? {}),
      source,
      target
    }
  }

  /** Resolve the drop target near a pointer: a port, else a node body. */
  const resolveTarget = (
    current: Gesture,
    at: ScreenPoint
  ): { endpoint: ConnectionEndpoint; point: ScreenPoint } | null => {
    const port = nearest(portHandles, at, snapRadius)
    if (port)
      return {
        endpoint: { nodeId: port.nodeId, portId: port.portId },
        point: port.point
      }
    let picked
    try {
      picked = engine!.pick(at)
    } catch {
      return null
    }
    if (picked?.type !== 'node') return null
    const nodePorts = portHandles.filter(
      (handle) => handle.nodeKey === picked.node.key
    )
    if (nodePorts.length === 0)
      return { endpoint: { nodeId: picked.nodeId }, point: at }
    // Dropping on a body with ports chooses its nearest valid port.
    const ranked = [...nodePorts].sort(
      (a, b) => distance(a.point, at) - distance(b.point, at)
    )
    const valid =
      ranked.find(
        (handle) =>
          validate(current, { nodeId: handle.nodeId, portId: handle.portId }).ok
      ) ?? ranked[0]
    return {
      endpoint: { nodeId: valid.nodeId, portId: valid.portId },
      point: valid.point
    }
  }

  const updateTarget = (current: Gesture, at: ScreenPoint) => {
    current.pointer = at
    const target = resolveTarget(current, at)
    current.target = target?.endpoint ?? null
    current.targetPoint = target?.point ?? null
    current.validation = target ? validate(current, target.endpoint) : null
  }

  const autoPan = createEdgeAutoPan(
    () => engine!.getViewport(),
    (next) => {
      const current = gesture
      if (!engine || !current || current.status !== 'dragging') return false
      const before = engine.getViewport()
      const viewport = engine.setViewport(next)
      if (gesture !== current) return false
      if (
        viewport.center.x === before.center.x &&
        viewport.center.y === before.center.y
      )
        return false
      refreshPointerTarget = true
      try {
        engine.render()
        if (gesture === current) publish()
      } finally {
        refreshPointerTarget = false
      }
      return gesture === current
    }
  )

  const releaseCapture = (pointerId: number) => {
    try {
      if (container.hasPointerCapture?.(pointerId))
        container.releasePointerCapture(pointerId)
    } catch {
      // Capture may already be gone.
    }
  }

  const end = (
    reason: EdgeEditingCancelReason | null,
    detail: { rejection?: ConnectionRejectionReason; message?: string } = {}
  ) => {
    const current = gesture
    if (current === null) return false
    gesture = null
    autoPan.stop()
    if (reason !== null && pendingEdit?.owner === current) pendingEdit = null
    releaseCapture(current.pointerId)
    detachWindow()
    if (reason !== null)
      options.onCancel?.({ gesture: current.gesture, reason, ...detail })
    publish()
    invalidate()
    return true
  }

  const endConnection = (
    owner: ProgrammaticConnection,
    reason: EdgeEditingCancelReason | null,
    detail: { rejection?: ConnectionRejectionReason; message?: string } = {}
  ) => {
    if (connection !== owner) return false
    connection = null
    if (reason !== null) {
      owner.closed = reason
      if (pendingEdit?.owner === owner) pendingEdit = null
      options.onCancel?.({ gesture: owner.gesture, reason, ...detail })
    }
    return true
  }

  const retireChangedConnection = (version: number) => {
    if (connection && connection.version !== version && !pendingEdit?.applying)
      endConnection(connection, 'stale', {
        rejection: 'stale',
        message: staleMessage
      })
  }

  const commit = async (
    kind: 'create' | 'reconnect' | 'delete',
    planned: EdgeEditPlanResult<N, E>,
    owner: ConnectionOwner | null
  ): Promise<EdgeEditPlanResult<N, E> | { ok: false; reason: 'declined' }> => {
    const activeEngine = engine
    if (!planned.ok) return planned
    if (activeEngine === null || activation === null)
      return { ok: false, reason: 'declined' }
    const activeActivation = activation
    const isCurrent = () =>
      activation === activeActivation &&
      activeEngine.store.getVersion() === planned.plan.baseVersion
    const isOwned = () =>
      activation === activeActivation &&
      (owner === null || gesture === owner || connection === owner)
    const endOwner = (
      reason: EdgeEditingCancelReason | null,
      detail?: { rejection?: ConnectionRejectionReason; message?: string }
    ) => {
      if (owner === null) return
      if ('pointerId' in owner) end(reason, detail)
      else endConnection(owner, reason, detail)
    }
    if (
      !isOwned() ||
      pendingEdit ||
      (owner === null && (gesture || connection))
    )
      return { ok: false, reason: 'declined' }
    const pending = { owner, applying: false }
    pendingEdit = pending
    const stale = (message: string) => {
      if (owner && isOwned()) endOwner('stale', { rejection: 'stale', message })
      else
        options.onCancel?.({
          gesture: kind,
          reason: 'stale',
          rejection: 'stale',
          message
        })
      return { ok: false as const, reason: 'stale' as const, message }
    }
    try {
      if (options.confirm) {
        if (owner && 'pointerId' in owner) {
          owner.status = 'confirming'
          publish()
          if (!isOwned()) return { ok: false, reason: 'declined' }
        }
        let approved = false
        try {
          approved = await options.confirm(planned.plan)
        } catch {
          approved = false
        }
        if (!isOwned()) {
          if (owner && !('pointerId' in owner) && owner.closed === 'stale')
            return { ok: false, reason: 'stale', message: staleMessage }
          return { ok: false, reason: 'declined' }
        }
        if (!approved) {
          if (owner) endOwner('declined')
          else options.onCancel?.({ gesture: 'delete', reason: 'declined' })
          return { ok: false, reason: 'declined' }
        }
      }
      if (!isCurrent())
        return stale('The graph changed before the edit could be applied.')
      const isEdgeEditable = rules.isEdgeEditable
      const readOnlyEdge = isEdgeEditable
        ? planned.plan.edgeIds.find((id) => {
            const edge = activeEngine.store.getEdge(id)
            return edge !== undefined && !isEdgeEditable(edge)
          })
        : undefined
      if (!isOwned()) return { ok: false, reason: 'declined' }
      if (readOnlyEdge !== undefined) {
        const message = `Edge ${String(readOnlyEdge)} is read-only.`
        const detail = { rejection: 'read-only' as const, message }
        if (owner) endOwner('invalid-target', detail)
        else
          options.onCancel?.({
            gesture: kind,
            reason: 'invalid-target',
            ...detail
          })
        return { ok: false, reason: 'read-only', message }
      }
      if (propose) {
        if (!isCurrent())
          return stale('The graph changed before the edit could be proposed.')
        endOwner(null)
        if (!isCurrent())
          return stale('The graph changed before the edit could be proposed.')
        propose(Object.freeze({ plan: planned.plan, isCurrent }))
        return planned
      }
      if (!isCurrent())
        return stale('The graph changed before the edit could be applied.')
      pending.applying = true
      const committed = options.history
        ? options.history.commit(planned.plan)
        : commitEdgeEdit(activeEngine.store, planned.plan)
      if (!committed.ok) return stale(committed.message)
      endOwner(null)
      options.onEdit?.({ kind, plan: planned.plan, result: committed.result })
      return planned
    } catch (error) {
      // A throwing host rule, history or observer must not keep the pointer.
      if (owner && 'pointerId' in owner && isOwned())
        if (pending.applying && !isCurrent()) end(null)
        else
          end('invalid-target', {
            message: error instanceof Error ? error.message : String(error)
          })
      throw error
    } finally {
      if (pendingEdit === pending) pendingEdit = null
    }
  }

  const planConnection = (
    current: ConnectionEdit,
    target: ConnectionEndpoint
  ) => {
    const store = engine!.store
    return current.gesture === 'reconnect'
      ? planReconnect(
          store,
          { edgeId: current.edgeId!, end: current.end, to: target },
          rules
        )
      : planCreateEdge(store, createRequest(current, target), rules)
  }

  const finish = (current: Gesture) => {
    if (current.target === null) {
      end('empty-target')
      return
    }
    const planned = planConnection(current, current.target)
    if (!planned.ok) {
      end('invalid-target', {
        rejection: planned.reason,
        message: planned.message
      })
      return
    }
    void commit(current.gesture, planned, current)
  }

  // --- DOM input -----------------------------------------------------------

  const clearBodyPress = () => {
    if (nodeBodyPress === null) return
    nodeBodyPress = null
    detachWindow()
  }

  const cancelBodyPress = () => {
    const press = nodeBodyPress
    clearBodyPress()
    press?.releaseViewerPress?.()
  }

  const startPointerEdit = (next: Gesture, event: PointerEvent) => {
    if (engine === null) return
    event.stopImmediatePropagation()
    event.preventDefault()
    if (options.edgeAutoPan)
      next.fixedWorld = screenToWorld(engine.getViewport(), next.fixedPoint)
    gesture = next
    try {
      container.setPointerCapture?.(event.pointerId)
    } catch {
      // Synthetic or already released pointers cannot be captured.
    }
    attachWindow()
    updateTarget(next, next.pointer)
    setCursor('grabbing')
    publish()
    invalidate()
  }

  const onPointerDown = (event: PointerEvent) => {
    if (engine === null) return
    if (connection !== null) {
      if (event.isPrimary && event.button === 0 && allowedTarget(event.target))
        event.stopImmediatePropagation()
      return
    }
    if (gesture !== null || pendingEdit !== null) {
      // A second pointer never starts another edit while this one is active.
      event.stopImmediatePropagation()
      return
    }
    clearBodyPress()
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      isMacContextPress(container, event)
    )
      return
    if (
      !allowedTarget(event.target) ||
      !handlesActive(engine.getViewport().zoom)
    )
      return
    const at = point(event)
    let next: Gesture | null = null
    let protectedHandle = false
    const exactEndpoint = gestures.reconnect
      ? nearest(endpointHandles, at, hitRadius)
      : null
    const exactPort = gestures.create
      ? nearest(portHandles, at, hitRadius)
      : null
    const reached =
      event.pointerType === 'touch' && !exactEndpoint && !exactPort
        ? nearestTouch(at)
        : null
    if (gestures.reconnect) {
      const handle = exactEndpoint ?? reached?.endpoint
      if (handle) {
        const edge = engine.store.getEdge(handle.edgeId)
        if (edge && (rules.isEdgeEditable?.(edge) ?? true)) {
          const ports = model.getEdgePorts(edge)
          const fixedEnd: EdgeEnd =
            handle.end === 'source' ? 'target' : 'source'
          const fixedPortId = ports[fixedEnd]
          const other = endpointHandles.find(
            (item) => item.edgeId === handle.edgeId && item.end === fixedEnd
          )
          next = {
            pointerId: event.pointerId,
            gesture: 'reconnect',
            edgeId: edge.id,
            end: handle.end,
            fixed: {
              nodeId: fixedEnd === 'source' ? edge.source : edge.target,
              ...(fixedPortId === undefined ? {} : { portId: fixedPortId })
            },
            fixedPoint: other?.point ?? handle.point,
            pointer: at,
            target: null,
            targetPoint: null,
            validation: null,
            version: engine.store.getVersion(),
            validity: new Map(),
            status: 'dragging'
          }
        } else protectedHandle = true
      }
    }
    if (next === null && gestures.create) {
      const port = exactPort ?? reached?.port
      if (port) {
        // Dragging from an input-only port draws the source end.
        next = {
          pointerId: event.pointerId,
          gesture: 'create',
          end: port.direction === 'in' ? 'source' : 'target',
          fixed: { nodeId: port.nodeId, portId: port.portId },
          fixedPoint: port.point,
          pointer: at,
          target: null,
          targetPoint: null,
          validation: null,
          version: engine.store.getVersion(),
          validity: new Map(),
          status: 'dragging'
        }
      }
    }
    if (next) {
      startPointerEdit(next, event)
      return
    }
    // A clipped edge endpoint can also hit the adjacent node at its outline.
    // Keep that exact spot inert without reserving an invisible handle-sized
    // area over the ordinary draggable node body.
    const endpoint = nearest(protectedEndpoints, at, 1)
    const interaction = engine.getInteractionState()
    const edge =
      endpoint &&
      (interaction.selectedEdgeIds.includes(endpoint.edgeId) ||
        interaction.hoveredEdgeId === endpoint.edgeId ||
        hoverApproach?.edgeId === endpoint.edgeId)
        ? engine.store.getEdge(endpoint.edgeId)
        : undefined
    if (protectedHandle || (edge && rules.isEdgeEditable?.(edge) === false)) {
      event.stopImmediatePropagation()
      event.preventDefault()
      return
    }
    if (
      gestures.create &&
      gestures.createFromNode &&
      !hasResizeHit(container, at)
    ) {
      const currentEngine = engine
      const picked = currentEngine.pick(at)
      const node =
        picked?.type === 'node'
          ? currentEngine.store.getNode(picked.nodeId)
          : undefined
      if (
        node &&
        model.getPorts(node).length === 0 &&
        (gestures.createFromNode === true ||
          gestures.createFromNode(node, event)) &&
        engine === currentEngine &&
        gesture === null &&
        connection === null &&
        pendingEdit === null &&
        currentEngine.store.getNode(node.id) === node
      ) {
        nodeBodyPress = { pointerId: event.pointerId, point: at, node }
        Reflect.set(event, nodeBodyPressKey, nodeBodyPress)
        attachWindow()
      }
    }
  }

  const onPointerMove = (event: PointerEvent) => {
    if (engine === null) return
    const press = nodeBodyPress
    if (press?.pointerId === event.pointerId) {
      const at = point(event)
      const currentEngine = engine
      const currentActivation = activation
      if (
        event.buttons === 0 ||
        currentEngine.store.getNode(press.node.id) !== press.node
      ) {
        clearBodyPress()
        return
      }
      if (distance(at, press.point) <= nodeBodyDragThreshold) {
        // A viewer with a smaller threshold must not move the node while
        // the editor still reserves this press as a possible connection.
        event.stopImmediatePropagation()
        return
      }
      clearBodyPress()
      press.releaseViewerPress?.()
      if (
        engine !== currentEngine ||
        activation !== currentActivation ||
        gesture !== null ||
        connection !== null ||
        pendingEdit !== null ||
        currentEngine.store.getNode(press.node.id) !== press.node
      )
        return
      startPointerEdit(
        {
          pointerId: press.pointerId,
          gesture: 'create',
          end: 'target',
          fixed: { nodeId: press.node.id },
          fixedPoint: press.point,
          pointer: at,
          target: null,
          targetPoint: null,
          validation: null,
          version: currentEngine.store.getVersion(),
          validity: new Map(),
          status: 'dragging'
        },
        event
      )
      if (gesture) autoPan.update(at, options.edgeAutoPan ?? false)
      return
    }
    const current = gesture
    if (current !== null) {
      if (event.pointerId !== current.pointerId) return
      event.stopImmediatePropagation()
      if (current.status !== 'dragging') return
      const at = point(event)
      updateTarget(current, at)
      autoPan.update(at, options.edgeAutoPan ?? false)
      publish()
      invalidate()
      return
    }
    if (
      !allowedTarget(event.target) ||
      !handlesActive(engine.getViewport().zoom)
    ) {
      hoverApproach = null
      if (hovered) {
        hovered = null
        setCursor(null)
        invalidate()
      }
      return
    }
    const at = point(event)
    const reached = nearest(protectedEndpoints, at, 1)
    const edgeId =
      engine.getInteractionState().hoveredEdgeId ??
      (reached?.edgeId === hoverApproach?.edgeId ? reached?.edgeId : undefined)
    hoverApproach =
      gestures.reconnect && edgeId !== undefined ? { edgeId, point: at } : null
    const next =
      (gestures.reconnect ? nearest(endpointHandles, at, hitRadius) : null) ??
      (gestures.create ? nearest(portHandles, at, hitRadius) : null)
    if (next !== hovered) {
      hovered = next
      setCursor(next === null ? null : 'crosshair')
      invalidate()
    }
  }

  const onPointerLeave = () => {
    if (hoverApproach === null) return
    hoverApproach = null
    invalidate()
  }

  const onPointerUp = (event: PointerEvent) => {
    if (nodeBodyPress?.pointerId === event.pointerId) clearBodyPress()
    const current = gesture
    if (current === null || event.pointerId !== current.pointerId) return
    event.stopImmediatePropagation()
    event.preventDefault()
    if (current.status !== 'dragging') return
    autoPan.stop()
    const at = point(event)
    setCursor(null)
    updateTarget(current, at)
    finish(current)
  }

  const onPointerCancel = (event: PointerEvent) => {
    if (nodeBodyPress?.pointerId === event.pointerId) clearBodyPress()
    const current = gesture
    if (current === null || event.pointerId !== current.pointerId) return
    event.stopImmediatePropagation()
    if (current.status === 'dragging') {
      setCursor(null)
      end('pointer-cancel')
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') cancelBodyPress()
    if (event.key === 'Escape' && gesture !== null) {
      event.preventDefault()
      event.stopImmediatePropagation()
      setCursor(null)
      end('escape')
    }
  }

  const onContainerKeyDown = (event: KeyboardEvent) => {
    if (
      engine === null ||
      gesture !== null ||
      connection !== null ||
      !gestures.delete ||
      (event.key !== 'Delete' && event.key !== 'Backspace') ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      isFieldKey(event, editableSelector)
    )
      return
    const selected = engine.getInteractionState().selectedEdgeIds
    if (selected.length === 0) return
    event.preventDefault()
    void controller.deleteEdges(selected)
  }

  const onWindowPointerEnd = (event: PointerEvent) => {
    if (nodeBodyPress?.pointerId === event.pointerId) clearBodyPress()
  }
  let windowTarget: Window | null = null
  const attachWindow = () => {
    windowTarget = container.ownerDocument?.defaultView ?? null
    windowTarget?.addEventListener('keydown', onKeyDown, true)
    if (nodeBodyPress) {
      windowTarget?.addEventListener('blur', cancelBodyPress)
      windowTarget?.addEventListener('pointerup', onWindowPointerEnd, true)
      windowTarget?.addEventListener('pointercancel', onWindowPointerEnd, true)
    }
  }
  const detachWindow = () => {
    windowTarget?.removeEventListener('keydown', onKeyDown, true)
    windowTarget?.removeEventListener('blur', cancelBodyPress)
    windowTarget?.removeEventListener('pointerup', onWindowPointerEnd, true)
    windowTarget?.removeEventListener('pointercancel', onWindowPointerEnd, true)
    windowTarget = null
  }

  // --- Overlay -------------------------------------------------------------

  const collectHandles = (
    snapshot: RenderSnapshot<N, E>,
    layer: GraphLayerContext<N, E>
  ) => {
    if (!handlesActive(snapshot.viewport.zoom)) {
      portHandles = Object.freeze([])
      endpointHandles = Object.freeze([])
      protectedEndpoints = Object.freeze([])
      hoverApproach = null
      hovered = null
      setCursor(null)
      return
    }
    nodesInView = snapshot.nodes
    const ports: PortHandle[] = []
    for (const node of snapshot.nodes) {
      for (const port of model.getPorts(node)) {
        ports.push({
          nodeId: node.id,
          nodeKey: node.key,
          portId: port.id,
          direction: port.direction,
          point: layer.worldToScreen(
            portPosition(drawnNode(node, layer.viewport.zoom), port, model)
          )
        })
      }
    }
    portHandles = Object.freeze(ports)
    if (!gestures.reconnect) return

    const interaction = snapshot.interaction
    const wanted = new Set<GraphId>(interaction.selectedEdgeIds)
    if (interaction.hoveredEdgeId !== null)
      wanted.add(interaction.hoveredEdgeId)
    if (gesture?.edgeId !== undefined) wanted.add(gesture.edgeId)
    const endpoints: EndpointHandle[] = []
    const protectedEnds: EndpointHandle[] = []
    if (wanted.size > 0 || hoverApproach !== null) {
      const geometries = resolveEdgeGeometries(snapshot)
      for (const edge of snapshot.edges) {
        const active = wanted.has(edge.id)
        const approach =
          hoverApproach?.edgeId === edge.id ? hoverApproach.point : undefined
        if (
          (!active && approach === undefined) ||
          edge.provenance !== undefined
        )
          continue
        const geometry = geometries.get(edge.key)
        if (geometry === undefined || geometry.kind === 'loop') continue
        const source = engine?.store.getEdge(edge.id)
        if (!source) continue
        const handles: EndpointHandle[] = [
          { edgeId: edge.id, end: 'source', point: geometry.source },
          { edgeId: edge.id, end: 'target', point: geometry.target }
        ]
        if (rules.isEdgeEditable?.(source) ?? true) {
          if (active) endpoints.push(...handles)
        } else if (active) protectedEnds.push(...handles)
        else if (approach) {
          // Node-first picking clears the edge hover at its clipped endpoint.
          // Retain only the exact former endpoint reached from that hover.
          const reached = nearest(handles, approach, 1)
          if (reached) protectedEnds.push(reached)
        }
      }
    }
    if (
      hoverApproach &&
      !wanted.has(hoverApproach.edgeId) &&
      !protectedEnds.some(({ edgeId }) => edgeId === hoverApproach?.edgeId)
    )
      hoverApproach = null
    endpointHandles = Object.freeze(endpoints)
    protectedEndpoints = Object.freeze(protectedEnds)
    const previousHover = hovered
    if (
      previousHover &&
      'end' in previousHover &&
      !endpoints.some(
        ({ edgeId, end }) =>
          edgeId === previousHover.edgeId && end === previousHover.end
      )
    ) {
      hovered = null
      setCursor(null)
    }
  }

  const circle = (
    context: CanvasRenderingContext2D,
    at: ScreenPoint,
    radius: number,
    fill: string,
    stroke: string,
    width = 2
  ) => {
    context.beginPath()
    context.arc(at.x, at.y, radius, 0, Math.PI * 2)
    context.fillStyle = fill
    context.fill()
    context.lineWidth = width
    context.strokeStyle = stroke
    context.stroke()
  }

  const portColor = (direction: PortDirection) =>
    direction === 'in'
      ? colors.portIn
      : direction === 'out'
        ? colors.portOut
        : colors.portBoth

  const draw = (
    context: CanvasRenderingContext2D,
    layer: GraphLayerContext<N, E>
  ) => {
    collectHandles(layer.snapshot, layer)
    context.save()
    const current = gesture
    if (current && refreshPointerTarget) updateTarget(current, current.pointer)
    if (showPorts || current !== null) {
      for (const handle of portHandles) {
        let stroke = portColor(handle.direction)
        let radius = handleRadius
        if (current !== null) {
          const result = validate(current, {
            nodeId: handle.nodeId,
            portId: handle.portId
          })
          const isFixed =
            String(handle.nodeId) === String(current.fixed.nodeId) &&
            handle.portId === current.fixed.portId
          if (!isFixed) {
            stroke = result.ok ? colors.valid : colors.invalid
            context.globalAlpha = result.ok ? 1 : 0.45
          }
        }
        if (hovered === handle) radius += 2
        circle(context, handle.point, radius, colors.portFill, stroke)
        context.globalAlpha = 1
      }
    }
    for (const handle of endpointHandles) {
      if (
        current !== null &&
        current.edgeId === handle.edgeId &&
        current.end === handle.end
      )
        continue
      circle(
        context,
        handle.point,
        hovered === handle ? handleRadius + 2 : handleRadius,
        colors.endpoint,
        colors.portFill
      )
    }
    if (current !== null) {
      const to = current.targetPoint ?? current.pointer
      const ok = current.validation?.ok === true
      const color =
        current.target === null
          ? colors.preview
          : ok
            ? colors.valid
            : colors.invalid
      context.beginPath()
      context.setLineDash([6, 4])
      context.lineWidth = 2
      context.strokeStyle = color
      const from = current.fixedWorld
        ? layer.worldToScreen(current.fixedWorld)
        : current.fixedPoint
      context.moveTo(from.x, from.y)
      context.lineTo(to.x, to.y)
      context.stroke()
      context.setLineDash([])
      if (current.target !== null)
        circle(context, to, handleRadius + 3, 'rgba(0,0,0,0)', color, 3)
    }
    context.restore()
  }

  const controller: EdgeEditingController<N, E> = {
    id,
    category: 'behavior',
    activate(scope) {
      const activeEngine = scope.engine
      engine = activeEngine
      activation = {}
      let installedAnchors: GraphEdgeAnchorResolver<N, E> | null = null
      if (
        (options.installAnchors ?? true) &&
        activeEngine.getEdgeAnchors() === null
      ) {
        installedAnchors = createPortAnchorResolver<N, E>(model)
        activeEngine.setEdgeAnchors(installedAnchors)
      }
      const layer = options.renderer.addLayer({
        id: `${id}-overlay`,
        type: 'canvas',
        order: 'overlay',
        coordinates: 'screen',
        draw
      })
      container.addEventListener('pointerdown', onPointerDown, true)
      container.addEventListener('pointermove', onPointerMove, true)
      container.addEventListener('pointerleave', onPointerLeave)
      container.addEventListener('pointerup', onPointerUp, true)
      container.addEventListener('pointercancel', onPointerCancel, true)
      container.addEventListener('lostpointercapture', onPointerCancel, true)
      container.addEventListener('keydown', onContainerKeyDown)
      scope.onCleanup(
        registerHandleDistance(container, controller, (at) =>
          Math.min(
            Infinity,
            ...[
              ...(gestures.reconnect ? endpointHandles : []),
              ...(gestures.create ? portHandles : [])
            ].map((handle) => distance(handle.point, at))
          )
        )
      )
      // Shared with the optional DOM context menu adapter, without imposing
      // its policy on the editor or the native browser menu.
      const connectionOwners = Symbol.for(
        'graphspotlight.editing.connectionOwners'
      )
      const owners =
        (Reflect.get(container, connectionOwners) as
          Set<() => boolean> | undefined) ?? new Set<() => boolean>()
      const ownsConnection = () => gesture !== null || connection !== null
      owners.add(ownsConnection)
      Reflect.set(container, connectionOwners, owners)
      const offGraph = activeEngine.store.on('graph:changed', (event) => {
        const version = activeEngine.store.getVersion()
        retireChangedConnection(version)
        const current = gesture
        if (current === null || version === current.version) return

        const reload = event.reason === 'load' || event.reason === 'clear'
        if (
          reload &&
          current.status === 'dragging' &&
          activeEngine.isGraphInputRefreshCompatible(
            event.version,
            current.target === null
              ? [current.fixed.nodeId]
              : [current.fixed.nodeId, current.target.nodeId],
            current.edgeId
          )
        ) {
          current.version = version
          current.validity.clear()
          return
        }
        if (reload || propose) {
          setCursor(null)
          end('stale', {
            rejection: 'stale',
            message: staleMessage
          })
        }
      })
      scope.onCleanup(() => {
        owners.delete(ownsConnection)
        if (owners.size === 0)
          Reflect.deleteProperty(container, connectionOwners)
        activation = null
        pendingEdit = null
        cancelBodyPress()
        offGraph()
        end('disabled')
        if (connection) endConnection(connection, 'disabled')
        container.removeEventListener('pointerdown', onPointerDown, true)
        container.removeEventListener('pointermove', onPointerMove, true)
        container.removeEventListener('pointerleave', onPointerLeave)
        container.removeEventListener('pointerup', onPointerUp, true)
        container.removeEventListener('pointercancel', onPointerCancel, true)
        container.removeEventListener(
          'lostpointercapture',
          onPointerCancel,
          true
        )
        container.removeEventListener('keydown', onContainerKeyDown)
        setCursor(null)
        hovered = null
        portHandles = Object.freeze([])
        nodesInView = []
        endpointHandles = Object.freeze([])
        protectedEndpoints = Object.freeze([])
        hoverApproach = null
        layer.dispose()
        try {
          if (
            installedAnchors !== null &&
            activeEngine.getEdgeAnchors() === installedAnchors
          )
            activeEngine.setEdgeAnchors(null)
        } catch {
          // The engine is being destroyed.
        }
        if (engine === activeEngine) engine = null
      })
    },
    startConnection(input) {
      if (engine === null || activation === null || !gestures[input.kind])
        return editFailure('disabled', 'This connection action is disabled.')
      if (gesture || connection || pendingEdit)
        return editFailure('busy', 'Another edge edit is in progress.')

      const store = engine.store
      let draft: ConnectionEdit
      if (input.kind === 'create') {
        const from = resolveEndpoint(
          store,
          model,
          input.from,
          rules.requirePorts ?? true
        )
        if ('ok' in from) return from
        draft = {
          gesture: 'create',
          fixed: { ...input.from },
          end: from.port?.direction === 'in' ? 'source' : 'target'
        }
      } else {
        const edge = store.getEdge(input.edgeId)
        if (!edge)
          return editFailure(
            'missing-edge',
            `Edge ${String(input.edgeId)} is missing.`
          )
        if (rules.isEdgeEditable && !rules.isEdgeEditable(edge))
          return editFailure(
            'read-only',
            `Edge ${String(edge.id)} is read-only.`
          )
        const fixedEnd = input.end === 'source' ? 'target' : 'source'
        const portId = model.getEdgePorts(edge)[fixedEnd]
        draft = {
          gesture: 'reconnect',
          edgeId: edge.id,
          end: input.end,
          fixed: {
            nodeId: edge[fixedEnd],
            ...(portId === undefined ? {} : { portId })
          }
        }
      }
      const owner: ProgrammaticConnection = {
        ...draft,
        version: store.getVersion(),
        target: null,
        confirming: false
      }
      connection = owner
      const retired = () => {
        if (connection === owner) retireChangedConnection(store.getVersion())
        if (connection !== owner)
          return editFailure(
            'stale',
            owner.closed === 'stale'
              ? staleMessage
              : 'This connection is no longer active.'
          )
        return undefined
      }
      const unavailable = () =>
        retired() ??
        (owner.confirming
          ? editFailure('busy', 'This connection is awaiting confirmation.')
          : undefined)
      return {
        ok: true,
        session: {
          chooseTarget(to) {
            const failure = unavailable()
            if (failure) return failure
            owner.target = { ...to }
            const planned = planConnection(owner, owner.target)
            return retired() ?? planned
          },
          async confirm() {
            const failure = unavailable()
            if (failure) return failure
            if (owner.target === null)
              return editFailure('empty-target', 'Choose a destination port.')
            owner.confirming = true
            try {
              const planned = planConnection(owner, owner.target)
              const inactive = retired()
              if (inactive) return inactive
              if (!planned.ok) return planned
              const result = await commit(owner.gesture, planned, owner)
              return !result.ok && result.reason === 'declined'
                ? editFailure(
                    'declined',
                    owner.closed === 'declined'
                      ? 'The connection was declined.'
                      : 'The connection was cancelled.'
                  )
                : result
            } finally {
              owner.confirming = false
            }
          },
          cancel: (reason = 'api') => endConnection(owner, reason)
        }
      }
    },
    getState: snapshotState,
    getPortHandles: () => portHandles,
    getEndpointHandles: () => endpointHandles,
    cancel(reason = 'api') {
      cancelBodyPress()
      if (connection !== null) return endConnection(connection, reason)
      if (gesture === null) return false
      setCursor(null)
      return end(reason)
    },
    async deleteEdges(ids) {
      if (engine === null)
        return {
          ok: false,
          reason: 'stale',
          message: 'Edge editing is not active.'
        }
      const planned = planDeleteEdges(engine.store, ids, rules)
      if (!planned.ok) {
        options.onCancel?.({
          gesture: 'delete',
          reason: 'invalid-target',
          rejection: planned.reason,
          message: planned.message
        })
        return planned
      }
      return commit('delete', planned, null)
    }
  }
  offerNodesInView(controller, () => nodesInView.map(({ id }) => id))
  return controller
}
