import type { GraphId, Point } from '@graphspotlight/core'
import type {
  EdgeAutoPanOptions,
  PickResult,
  GraphItemRef,
  LabelHit,
  InteractionRenderState,
  ScreenPoint,
  WorldPoint,
  ViewportState
} from '@graphspotlight/renderer'
import {
  panBy,
  screenToWorld,
  zoomAt,
  setViewport,
  createEdgeAutoPan
} from '@graphspotlight/renderer/internal'
import type {
  GraphGroupDragOptions,
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupSession,
  GraphNodeDragGroupStart,
  GraphNodeDragGroupState
} from '@graphspotlight/renderer'
import { zoomViewportByWheel } from './pan-zoom.js'
import { sameLabelHit } from './label-hit.js'
import { selectItem, toggleSelection } from './selection.js'
import { guardRegionPolicy } from './region-proposal.js'
import {
  resolveRegionSelectionPolicy,
  regionPolicyKey,
  queryRegionSelection,
  applyRegionSelection,
  RegionSelectionError,
  type RegionSelectionPolicy,
  type ResolvedRegionSelectionPolicy,
  type GraphRegionEvent
} from './region-selection.js'
import type {
  GraphRegionCaptureOptions,
  GraphRegionCaptureStart,
  GraphRegionContext,
  GraphRegionCaptureData,
  GraphRegionProposal,
  GraphRegionSelection
} from '@graphspotlight/renderer'
import {
  reprojectLasso,
  startLasso,
  updateLasso,
  type LassoState
} from './lasso.js'

/** Texts of the short hint while a person scrolls past the graph. */
export interface SharedScrollOptions {
  /** Shown for the mouse wheel. An empty string shows none. Defaults to English. */
  readonly wheelHint?: string
  /** Shown for one finger. An empty string shows none. Defaults to English. */
  readonly touchHint?: string
}

/** Paddings of the group boxes on screen. */
export interface GraphGroupDragArea {
  readonly padding?: number
  readonly nestedPadding?: number
}

export interface GraphInputPolicy {
  readonly hover?: boolean
  readonly click?: boolean
  readonly selection?: boolean
  /** Add or toggle nodes and edges on a Control/Meta-modified primary click. */
  readonly modifiedClickSelection?: false | 'add' | 'toggle'
  readonly drag?: boolean
  /** Restore drag-start positions on cancellation while input still owns them. Default 'keep'. */
  readonly dragCancelBehavior?: 'keep' | 'restore'
  /** In preserve mode, queue the latest source update from node/edge press through release. Default 'cancel'. */
  readonly dragGraphUpdate?: 'cancel' | 'defer'
  readonly pan?: boolean
  /**
   * The graph glides on when a person lets go of it while moving, and stops at
   * the next press, wheel or camera change. People who ask their system for
   * less motion do not get it. The right mouse button moves without it.
   * Default false.
   */
  readonly panInertia?: boolean
  readonly zoom?: boolean
  /**
   * What a plain wheel or two-finger scroll does. `zoom` zooms at the pointer.
   * `pan` moves the graph. `page` leaves the event to the page. Pinching and
   * Ctrl or Command with the wheel zoom in every mode. `auto` moves the graph
   * for a trackpad and zooms for a mouse wheel. Browsers do not name the device,
   * so this is a guess that can be wrong. Default 'zoom'.
   */
  readonly wheelAction?: 'zoom' | 'pan' | 'page' | 'auto'
  /**
   * Share scrolling with the page around the graph: a plain wheel and one finger
   * scroll the page, Ctrl or Command with the wheel zooms, and two fingers move
   * and zoom the graph. A tap still selects. A short hint explains this. Replaces
   * `wheelAction` and `touchOwnership`. Default false.
   */
  readonly sharedScroll?: boolean | SharedScrollOptions
  /** Enable wheel and Ctrl+wheel zoom while a non-touch pointer pans or drags. Default false. */
  readonly wheelZoomDuringGesture?: boolean
  /** Exponential sensitivity per CSS pixel for regular wheel events. */
  readonly wheelZoomSensitivity?: number
  /** CSS pixels per line-mode wheel unit. Default 16. */
  readonly wheelLineHeightPx?: number
  /** Fixed factor per nonzero non-pinch DOM line-mode event. Omit for continuous zoom. */
  readonly wheelLineStepFactor?: false | number
  /** Exponential sensitivity per CSS pixel for browser-reported Ctrl+wheel pinch. */
  readonly pinchZoomSensitivity?: number
  /** Allow mouse button 1 to pan anywhere on the graph. Default false. */
  readonly middleButtonPan?: boolean
  /** Set an anchored background double-click zoom factor greater than one. Shift uses its inverse. */
  readonly doubleClickZoom?: false | number
  /** Camera animation duration for a background double click. Default 0. */
  readonly doubleClickZoomDurationMs?: number
  /** Whether graph updates cancel an animated double-click zoom. Default 'cancel'. */
  readonly doubleClickZoomGraphUpdates?: 'cancel' | 'continue'
  readonly touch?: boolean
  /**
   * `graph`, the default, moves the graph with the fingers. `page` leaves
   * scrolling and pinching to the browser. A tap still clicks and selects.
   */
  readonly touchOwnership?: 'graph' | 'page'
  readonly dragThresholdPx?: number
  readonly longPressMs?: number
  readonly dragSelectedNodes?: boolean
  /**
   * Lets people drag an open group by its box and a closed one by its node. All
   * nodes inside move along. A drag on the background of a box then moves the
   * group instead of the camera. Pass the paddings of the boxes when they differ
   * from those of `createGroupBackgroundLayer`; the framework components do so.
   * Off by default.
   */
  readonly dragGroups?: boolean | GraphGroupDragArea
  readonly maxDragNodes?: number
  readonly maxDragSelectionIds?: number
  readonly maxDragViewNodes?: number
  readonly regionSelection?: false | RegionSelectionPolicy
  /** Opt in to edge auto-pan while dragging nodes or making a region. */
  readonly edgeAutoPan?: false | EdgeAutoPanOptions
}
export interface GraphPointerInput {
  readonly pointerId: number
  readonly point: Readonly<Point>
  readonly pointerType?: string
  readonly button?: number
  /** Current pressed-button mask, when the input adapter can report it. */
  readonly buttons?: number
  readonly isPrimary?: boolean
  readonly allowed?: boolean
  readonly nativeEvent?: PointerEvent
  readonly shiftKey?: boolean
  readonly altKey?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
}
export interface GraphInputHost<N = unknown, E = unknown> {
  getViewport(): ViewportState
  setViewport(viewport: ViewportState): unknown
  /** Apply a zoom gesture, even when the resulting zoom was clamped. */
  setZoomViewport?(viewport: ViewportState): unknown
  animateViewport?(
    target: Pick<ViewportState, 'center' | 'zoom'>,
    options: {
      readonly durationMs: number
      readonly graphUpdates?: 'cancel' | 'continue'
      readonly easing?: 'ease-out'
    }
  ): {
    cancel(): void
    readonly finished: Promise<{ readonly status: 'completed' | 'cancelled' }>
  }
  getInteractionState(): InteractionRenderState
  setInteractionState(state: InteractionRenderState): unknown
  pick?(point: Readonly<Point>): PickResult<N, E> | null
  /** Focused node or edge used by keyboard context actions on a DOM surface. */
  pickFocused?(
    fallback?: GraphItemRef,
    useRenderedAnchor?: boolean
  ): PickResult<N, E> | null
  canDragNode?(id: GraphId): boolean
  /** A person has moved these nodes and let go of them. */
  nodesMoved?(ids: readonly GraphId[]): void
  startNodeDragGroup?(
    options: GraphNodeDragGroupOptions
  ): GraphNodeDragGroupStart
  /** The innermost open group whose box contains a point. */
  pickGroup?(point: Readonly<Point>, area: GraphGroupDragArea): string | null
  /** Starts a drag of all nodes in a group. */
  startGroupDrag?(options: GraphGroupDragOptions): GraphNodeDragGroupStart
  captureRegionSelection?(
    options: GraphRegionCaptureOptions
  ): GraphRegionCaptureStart
  updateNodePosition?(id: GraphId, position: Point): unknown
  store: { updateNodePosition(id: GraphId, position: Point): unknown }
  /** Optional owner-scoped display motion; each returned release is independent. */
  acquireMotion?(reason: string): () => void
}
export interface GraphInputDragEvent<N = unknown> {
  readonly nodeId: GraphId
  readonly data: N | undefined
  readonly position: Readonly<Point>
  readonly previousPosition: Readonly<Point> | null
  readonly input: GraphPointerInput
  readonly group?: GraphNodeDragGroupState
  /**
   * Only at the end of a drag that something interrupted, for example `escape`
   * or a second finger. `position` is where the node is now.
   */
  readonly cancelReason?: string
}
/** Threshold-based drag notification. Cancellation reports the resulting position. */
export type GraphInputDragLifecycleEvent<N = unknown> =
  GraphInputDragEvent<N> & { readonly viewport: ViewportState } & (
      | { readonly phase: 'started' | 'completed' }
      | { readonly phase: 'cancelled'; readonly reason: string }
    )

export interface GraphNodeDoubleClickEvent<N = unknown> {
  readonly nodeId: GraphId
  readonly data: N | undefined
  /** Set when the pointer was on the node's label. */
  readonly label?: LabelHit
  readonly screenPoint: ScreenPoint
  readonly worldPoint: WorldPoint
  readonly viewport: ViewportState
  readonly nativeEvent: MouseEvent
}

/** Lifecycle of a double-click zoom that requests a viewport change. */
export interface GraphInputDoubleClickZoomEvent {
  readonly phase: 'started' | 'completed' | 'cancelled'
  readonly viewport: ViewportState
}

/** A moving pan has one start and one completion or cancellation. */
export type GraphInputPanLifecycleEvent =
  | { readonly phase: 'started' }
  | { readonly phase: 'completed' }
  | { readonly phase: 'cancelled'; readonly reason: string }

export interface GraphInputControllerOptions<N = unknown, E = unknown> {
  readonly policy?: GraphInputPolicy | (() => GraphInputPolicy)
  readonly onCapture?: (pointerId: number, captured: boolean) => void
  readonly onClick?: (
    pick: PickResult<N, E> | null,
    input: GraphPointerInput
  ) => void
  readonly onSelectionChange?: (
    selection: {
      readonly selectedNodeIds: readonly GraphId[]
      readonly selectedEdgeIds: readonly GraphId[]
    },
    proposal?: GraphRegionProposal
  ) => void
  /** For region proposals; defaults to whether onSelectionChange is supplied. */
  readonly selectionControlled?: boolean | (() => boolean)
  readonly onRegionChange?: (event: GraphRegionEvent) => void
  readonly onHoverChange?: (pick: PickResult<N, E> | null) => void
  readonly onViewportChange?: (viewport: ViewportState) => void
  /**
   * Reports a double click on a node while the `click` policy is on. Needs the
   * native event as the last argument of `doubleClick`.
   */
  readonly onNodeDoubleClick?: (event: GraphNodeDoubleClickEvent<N>) => void
  /** Reports the start and terminal state without changing onViewportChange timing. */
  readonly onDoubleClickZoomLifecycle?: (
    event: GraphInputDoubleClickZoomEvent
  ) => void
  /** Reports a cancelled, captured pan once after its input has been released. */
  readonly onPanCancel?: (reason: string) => void
  readonly onPanLifecycle?: (event: GraphInputPanLifecycleEvent) => void
  readonly onDragStart?: (event: GraphInputDragEvent<N>) => void
  readonly onDrag?: (event: GraphInputDragEvent<N>) => void
  /**
   * Follows every `onDragStart` once. After a cancelled drag, `cancelReason` is
   * set and `position` is the current one. It is not called when new graph data
   * or the end of the graph stops the drag; `onDragLifecycle` reports those too.
   */
  readonly onDragEnd?: (event: GraphInputDragEvent<N>) => void
  /** Observe one start and one terminal event per drag that crosses the movement threshold. */
  readonly onDragLifecycle?: (event: GraphInputDragLifecycleEvent<N>) => void
  readonly onDragGroupReject?: (reason: string) => void
  readonly onLongPress?: (
    pick: PickResult<N, E> | null,
    input: GraphPointerInput
  ) => void
}
export interface GraphInputController {
  pointerDown(input: GraphPointerInput): boolean
  pointerMove(input: GraphPointerInput): boolean
  pointerUp(input: GraphPointerInput): boolean
  pointerCancel(
    pointerId?: number,
    reason?: 'pointer-cancel' | 'lost-pointer-capture' | 'graph-updated'
  ): void
  /**
   * Cancel a gesture when its target changes. A non-null result defers the
   * replacement and identifies the dragged nodes whose positions it must keep.
   * For a pending press, read this list after capture releases.
   */
  deferGraphUpdate(changed: {
    readonly node: (id: GraphId) => boolean
    readonly edge: (id: GraphId) => boolean
    readonly nodeRemoved?: (id: GraphId) => boolean
    readonly edgeRemoved?: (id: GraphId) => boolean
  }): readonly GraphId[] | null
  /** Cancels only an active gesture, leaving inactive keyboard handling to apps. */
  cancelGesture(reason?: string): boolean
  pointerLeave(): void
  wheel(
    point: Readonly<Point>,
    deltaY: number,
    pinch?: boolean,
    units?: {
      readonly mode: number
      readonly pageHeight: number
      readonly deltaX?: number
      readonly metaKey?: boolean
      /** For `wheelAction: 'auto'`. */
      readonly trackpad?: boolean
    }
  ): boolean
  doubleClick(
    point: Readonly<Point>,
    shift?: boolean,
    nativeEvent?: MouseEvent
  ): boolean
  /** Release owned input. A terminal host can no longer read or publish interaction state. */
  dispose(options?: { readonly hostDestroyed?: boolean }): void
}

interface Drag {
  readonly draggingNodeId: GraphId | null
  readonly startScreenPoint: Readonly<Point> | null
  readonly startNodePosition: Readonly<Point> | null
  readonly currentNodePosition: Readonly<Point> | null
  /** In the units of the graph. */
  readonly delta: Readonly<Point>
}

const NO_DRAG: Drag = {
  draggingNodeId: null,
  startScreenPoint: null,
  startNodePosition: null,
  currentNodePosition: null,
  delta: { x: 0, y: 0 }
}

const beginDrag = (
  draggingNodeId: GraphId,
  position: Readonly<Point>,
  startScreenPoint: Readonly<Point>
): Drag => {
  const start = Object.freeze({ x: position.x, y: position.y })
  return {
    ...NO_DRAG,
    draggingNodeId,
    startScreenPoint,
    startNodePosition: start,
    currentNodePosition: start
  }
}

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] }

/** What input does when an app sets nothing. */
export const DEFAULT_INPUT_POLICY: Required<GraphInputPolicy> = Object.freeze({
  hover: true,
  click: true,
  selection: true,
  modifiedClickSelection: false,
  drag: true,
  dragCancelBehavior: 'keep',
  dragGraphUpdate: 'cancel',
  pan: true,
  panInertia: false,
  zoom: true,
  wheelAction: 'zoom',
  sharedScroll: false,
  wheelZoomSensitivity: 0.002,
  wheelZoomDuringGesture: false,
  wheelLineHeightPx: 16,
  wheelLineStepFactor: false,
  pinchZoomSensitivity: 0.002,
  middleButtonPan: false,
  doubleClickZoom: false,
  doubleClickZoomDurationMs: 0,
  doubleClickZoomGraphUpdates: 'cancel',
  touch: true,
  touchOwnership: 'graph',
  dragThresholdPx: 4,
  longPressMs: 500,
  dragSelectedNodes: false,
  dragGroups: false,
  maxDragNodes: 256,
  maxDragSelectionIds: 4096,
  maxDragViewNodes: 20000,
  regionSelection: false,
  edgeAutoPan: false
})
/** Undefined turns these off. For every other option it means the default. */
const SWITCHES = 'hover click selection drag pan zoom touch'

/** The speed of a pan comes from this last part of it. */
const GLIDE_SAMPLE_MS = 80
/** Slower than this in CSS pixels per second, a person means to stop. */
const GLIDE_MIN_SPEED = 100
/** CSS pixels per second, per second. */
const GLIDE_SLOWING = 2500
const GLIDE_MAX_SECONDS = 1.2

/** A graph store can tell; a smaller custom host keeps its own rules. */
function isRemoved(store: GraphInputHost['store'], id: GraphId): boolean {
  return (
    'getNode' in store &&
    typeof store.getNode === 'function' &&
    store.getNode(id) === undefined
  )
}

/** One pointer state machine, shared by native DOM and React adapters. */
export function createGraphInputController<N, E>(
  host: GraphInputHost<N, E>,
  renderer: { pick(point: Readonly<Point>): PickResult<N, E> | null },
  options: GraphInputControllerOptions<N, E> = {}
): GraphInputController {
  const pointers = new Map<number, GraphPointerInput>()
  let disposed = false,
    start: Readonly<Point> | null = null,
    suppressClick = false,
    pressMoved = false,
    longPressed = false
  let pressTarget: {
    readonly type: 'node' | 'edge'
    readonly id: GraphId
  } | null = null
  let modifiedClickSelection: GraphInputPolicy['modifiedClickSelection'] = false
  /** A touch that the page owns. It is a tap unless the page scrolls. */
  let pageTouch: GraphPointerInput | null = null
  /** With shared scrolling, the first finger where it is now. */
  let firstTouch: GraphPointerInput | null = null
  let drag = NO_DRAG
  /** Where the camera and the pointer were when the pan began. */
  let pan: {
    readonly from: Readonly<Point>
    readonly viewport: ViewportState
  } | null = null
  let dragData: N | undefined
  let dragGrab: Readonly<Point> | null = null
  let legacyDragStarted = false
  let deferredDragIds: GraphId[] = []
  let restoreDragOnCancel = false
  let dragLifecycle:
    | {
        observe: NonNullable<
          GraphInputControllerOptions<N, E>['onDragLifecycle']
        >
        viewport: ViewportState
        started: boolean
      }
    | undefined
  let group: {
    session: GraphNodeDragGroupSession
    grab: Readonly<Point>
    input: GraphPointerInput
    /** The members of a view group instead of the selection. */
    isViewGroup: boolean
    off: () => void
  } | null = null
  let gestureRevision = 0
  let inputCallToken: object | null = null,
    gestureOwnerToken: object | null = null
  let region: {
    context: GraphRegionContext
    data: GraphRegionCaptureData
    state: LassoState
    policy: ResolvedRegionSelectionPolicy
    id: number
    pointerId: number
    off: () => void
    cameraTracked: boolean
  } | null = null
  let elementRegionPress: {
    input: GraphPointerInput
    settings: ResolvedRegionSelectionPolicy
  } | null = null
  let pendingRegion: {
    context: GraphRegionContext
    proposal: GraphRegionProposal
    selection: GraphRegionSelection
    id: number
    off: () => void
    publishing: boolean
    reason?: string
    owner: object | null
  } | null = null
  let pinch: {
    viewport: ViewportState
    midpoint: Readonly<Point>
    anchor: Readonly<Point>
    distance: number
  } | null = null
  let longPress: ReturnType<typeof setTimeout> | null = null
  let releaseGesture: (() => void) | undefined
  let releaseWheel: (() => void) | undefined
  let wheelIdle: ReturnType<typeof setTimeout> | null = null
  const endGestureMotion = (): void => {
    autoPan.stop()
    const release = releaseGesture
    releaseGesture = undefined
    release?.()
  }
  const holdWheelMotion = (): void => {
    releaseWheel ??= host.acquireMotion?.('wheel')
    if (wheelIdle !== null) clearTimeout(wheelIdle)
    wheelIdle = setTimeout(endWheelMotion, 120)
  }
  const endWheelMotion = (): void => {
    if (wheelIdle !== null) clearTimeout(wheelIdle)
    wheelIdle = null
    const release = releaseWheel
    releaseWheel = undefined
    release?.()
  }
  const beginGestureMotion = (reason: string): void => {
    if (releaseGesture) return
    const owner = gestureOwnerToken
    const release = host.acquireMotion?.(reason)
    if (
      disposed ||
      pointers.size === 0 ||
      owner !== gestureOwnerToken ||
      releaseGesture
    )
      release?.()
    else releaseGesture = release
  }
  const viewportChanged = (next: ViewportState): boolean => {
    const previous = host.getViewport()
    return (
      previous.zoom !== next.zoom ||
      previous.center.x !== next.center.x ||
      previous.center.y !== next.center.y
    )
  }
  type ZoomTransition = {
    from: ViewportState
    observe?: GraphInputControllerOptions<N, E>['onDoubleClickZoomLifecycle']
    animation?: ReturnType<NonNullable<GraphInputHost<N, E>['animateViewport']>>
    settled: boolean
  }
  let zoomTransition: ZoomTransition | undefined
  const settleZoom = (
    transition: ZoomTransition,
    phase: 'completed' | 'cancelled',
    viewport: ViewportState
  ): void => {
    if (transition.settled) return
    transition.settled = true
    if (zoomTransition === transition) zoomTransition = undefined
    transition.observe?.({ phase, viewport })
  }
  const cancelZoom = (hostDestroyed = false): void => {
    const transition = zoomTransition
    if (!transition) return
    const viewport = hostDestroyed ? transition.from : host.getViewport()
    try {
      if (!hostDestroyed) transition.animation?.cancel()
    } finally {
      settleZoom(transition, 'cancelled', viewport)
    }
  }
  let hoverLabel: LabelHit | undefined
  let panStarted = false
  const takePanEnd = (reason?: string) => {
    if (!panStarted) return
    panStarted = false
    return () =>
      options.onPanLifecycle?.(
        reason === undefined
          ? { phase: 'completed' }
          : { phase: 'cancelled', reason }
      )
  }
  const policy = (): Required<GraphInputPolicy> => {
    const source =
      typeof options.policy === 'function'
        ? options.policy()
        : (options.policy ?? {})
    const result = { ...DEFAULT_INPUT_POLICY, ...source } as Mutable<
      Required<GraphInputPolicy>
    >
    for (const [key, value] of Object.entries(DEFAULT_INPUT_POLICY))
      if (!SWITCHES.includes(key))
        Object.assign(result, {
          [key]: source[key as keyof GraphInputPolicy] ?? value
        })
    if (result.sharedScroll) {
      result.wheelAction = 'page'
      result.touchOwnership = 'page'
    }
    if (
      ![result.wheelZoomSensitivity, result.pinchZoomSensitivity].every(
        (sensitivity) => Number.isFinite(sensitivity) && sensitivity > 0
      ) ||
      (result.doubleClickZoom !== false &&
        (!Number.isFinite(result.doubleClickZoom) ||
          result.doubleClickZoom <= 1)) ||
      !Number.isFinite(result.wheelLineHeightPx) ||
      result.wheelLineHeightPx <= 0 ||
      (result.wheelLineStepFactor !== false &&
        (!Number.isFinite(result.wheelLineStepFactor) ||
          result.wheelLineStepFactor <= 1)) ||
      !Number.isFinite(result.doubleClickZoomDurationMs) ||
      result.doubleClickZoomDurationMs < 0 ||
      !['cancel', 'continue'].includes(result.doubleClickZoomGraphUpdates) ||
      !['zoom', 'pan', 'page', 'auto'].includes(result.wheelAction) ||
      !['boolean', 'object'].includes(typeof result.sharedScroll) ||
      typeof result.middleButtonPan !== 'boolean' ||
      typeof result.wheelZoomDuringGesture !== 'boolean' ||
      typeof result.panInertia !== 'boolean'
    )
      throw new TypeError('Invalid graph navigation policy.')
    if (
      !['keep', 'restore'].includes(result.dragCancelBehavior) ||
      !['cancel', 'defer'].includes(result.dragGraphUpdate)
    )
      throw new TypeError('Invalid drag cancellation or graph update policy.')
    if (
      !['graph', 'page'].includes(result.touchOwnership) ||
      !Number.isFinite(result.dragThresholdPx) ||
      result.dragThresholdPx < 0 ||
      !Number.isFinite(result.longPressMs) ||
      result.longPressMs < 0
    )
      throw new Error('Invalid graph pointer policy.')
    if (
      typeof result.dragSelectedNodes !== 'boolean' ||
      (typeof result.dragGroups !== 'boolean' &&
        (typeof result.dragGroups !== 'object' ||
          ![
            result.dragGroups.padding ?? 0,
            result.dragGroups.nestedPadding ?? 0
          ].every((value) => value >= 0 && value < Infinity))) ||
      ![
        [result.maxDragNodes, 2048],
        [result.maxDragSelectionIds, 16384],
        [result.maxDragViewNodes, 100000]
      ].every(
        ([value, max]) =>
          Number.isSafeInteger(value) && value > 0 && value <= max
      )
    )
      throw new Error('Invalid group drag policy.')
    if (result.regionSelection !== false)
      resolveRegionSelectionPolicy(result.regionSelection)
    return result
  }
  policy()
  const pick = (point: Readonly<Point>) =>
    host.pick === undefined ? renderer.pick(point) : host.pick(point)
  const sync = (state: Partial<InteractionRenderState>) =>
    host.setInteractionState({ ...host.getInteractionState(), ...state })
  const zoomViewport = (next: ViewportState) => {
    if (host.setZoomViewport) host.setZoomViewport(next)
    else host.setViewport(next)
  }
  const viewport = (next: ViewportState, reason = 'pan'): void => {
    const owner = gestureOwnerToken
    if (viewportChanged(next)) beginGestureMotion(reason)
    if (disposed || pointers.size === 0 || owner !== gestureOwnerToken) return
    host.setViewport(next)
    options.onViewportChange?.(host.getViewport())
  }
  const clearTimer = (): void => {
    if (longPress !== null) clearTimeout(longPress)
    longPress = null
  }
  const emitRegion = (event: GraphRegionEvent) =>
    options.onRegionChange?.(Object.freeze(event))
  const sameSelection = (a: GraphRegionSelection, b: GraphRegionSelection) =>
    a.selectedNodeIds.length === b.selectedNodeIds.length &&
    a.selectedEdgeIds.length === b.selectedEdgeIds.length &&
    a.selectedNodeIds.every((id, index) => id === b.selectedNodeIds[index]) &&
    a.selectedEdgeIds.every((id, index) => id === b.selectedEdgeIds[index])
  const invalidatePendingRegion = (reason: string) => {
    const item = pendingRegion
    if (!item) return
    pendingRegion = null
    item.reason = reason
    const errors: unknown[] = []
    for (const close of [
      item.off,
      () => item.context.end(reason),
      () => {
        if (!item.publishing)
          emitRegion({
            regionId: item.id,
            phase: 'invalidated',
            reason,
            proposal: item.proposal,
            selectionOutcome: 'proposed'
          })
      }
    ])
      try {
        close()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Pending region cleanup failed.')
  }
  const installPendingRegion = (
    context: GraphRegionContext,
    proposal: GraphRegionProposal,
    selection: GraphRegionSelection,
    id: number
  ) => {
    const item: NonNullable<typeof pendingRegion> = {
      context,
      proposal,
      selection,
      id,
      off: () => {},
      publishing: true,
      owner: gestureOwnerToken
    }
    pendingRegion = item
    item.off = context.onInvalidated((reason) => {
      if (pendingRegion !== item) return
      pendingRegion = null
      item.reason = reason
      item.off()
      if (!item.publishing) {
        const accepted =
          reason === 'interaction-changed' &&
          sameSelection(host.getInteractionState(), item.selection)
        emitRegion({
          regionId: id,
          phase: accepted ? 'accepted' : 'invalidated',
          reason,
          proposal,
          ...(accepted ? { selection: item.selection } : {}),
          selectionOutcome: accepted ? 'applied' : 'proposed'
        })
      }
    })
    return item
  }
  const cancelRegion = (
    reason: string,
    keepPointers = false,
    phase: 'cancelled' | 'rejected' = 'cancelled'
  ) => {
    const item = region
    if (!item) return
    region = null
    const ids = keepPointers ? [] : [...pointers.keys()]
    if (!keepPointers) {
      pointers.clear()
      start = null
      pan = null
      suppressClick = true
    }
    clearTimer()
    const errors: unknown[] = []
    for (const action of [
      endGestureMotion,
      item.off,
      () => item.context.end(reason),
      ...ids.map((id) => () => {
        if (!pointers.has(id)) options.onCapture?.(id, false)
      }),
      () =>
        emitRegion({
          regionId: item.id,
          phase,
          reason,
          selectionOutcome: 'none'
        })
    ])
      try {
        action()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Region gesture cleanup failed.')
  }
  const regionPoint = (
    input: GraphPointerInput,
    data: GraphRegionCaptureData
  ) => ({
    x: Math.min(data.viewport.width, Math.max(0, input.point.x)),
    y: Math.min(data.viewport.height, Math.max(0, input.point.y))
  })
  const commitClick = (
    input: GraphPointerInput,
    p: Required<GraphInputPolicy>,
    operation: GraphInputPolicy['modifiedClickSelection'],
    revision: number
  ) => {
    if (!disposed && gestureRevision === revision) {
      const picked = pick(input.point)
      if (p.click && picked !== null && picked.type !== 'miss')
        options.onClick?.(picked, input)
      if (
        p.selection &&
        !disposed &&
        gestureRevision === revision &&
        picked !== null &&
        picked.type !== 'miss'
      ) {
        const current = operation ? host.getInteractionState() : null
        const selection =
          current &&
          operation &&
          (picked.type === 'node' || picked.type === 'edge')
            ? (operation === 'add' ? selectItem : toggleSelection)(
                {
                  selectedNodeIds: current.selectedNodeIds,
                  selectedEdgeIds: current.selectedEdgeIds
                },
                picked
              ).state
            : {
                selectedNodeIds: picked.type === 'node' ? [picked.nodeId] : [],
                selectedEdgeIds: picked.type === 'edge' ? [picked.edgeId] : []
              }
        if (options.onSelectionChange) options.onSelectionChange(selection)
        else sync(selection)
      }
    }
  }
  const beginRegion = (
    input: GraphPointerInput,
    settings: RegionSelectionPolicy,
    alreadyCaptured = false
  ) => {
    const id = gestureRevision,
      normalized = resolveRegionSelectionPolicy(settings)
    const reject = (reason: string) => {
      if (gestureRevision === id && pointers.get(input.pointerId) === input) {
        pointers.delete(input.pointerId)
        start = null
        suppressClick = true
        if (alreadyCaptured) options.onCapture?.(input.pointerId, false)
      }
      emitRegion({
        regionId: id,
        phase: 'rejected',
        reason,
        selectionOutcome: 'none'
      })
      return true
    }
    clearTimer()
    const prior = host.getInteractionState(),
      hadHover =
        prior.hoveredNodeId !== null ||
        prior.hoveredEdgeId !== null ||
        hoverLabel !== undefined
    hoverLabel = undefined
    if (hadHover) {
      sync({ hoveredNodeId: null, hoveredEdgeId: null })
      options.onHoverChange?.(null)
    }
    if (
      disposed ||
      gestureRevision !== id ||
      pointers.get(input.pointerId) !== input
    )
      return false
    const cameraTracked = policy().edgeAutoPan !== false
    host.setViewport(host.getViewport())
    if (disposed || pointers.get(input.pointerId) !== input) return false
    const result = captureRegion(normalized, cameraTracked)
    if (!result?.ok) return reject(result?.reason ?? 'unsupported-host')
    const context = result.context,
      data = context.getData()
    if (
      !data ||
      !context.isCurrent() ||
      disposed ||
      gestureRevision !== id ||
      pointers.get(input.pointerId) !== input
    ) {
      context.end('superseded')
      return reject('owner-changed')
    }
    let state: LassoState
    try {
      state = startLasso({
        pointerId: input.pointerId,
        screenPoint: regionPoint(input, data),
        viewport: data.viewport,
        mode: normalized.shape
      }).state
    } catch {
      context.end('geometry')
      return reject('geometry')
    }
    const item: NonNullable<typeof region> = {
      context,
      data,
      state,
      policy: normalized,
      id,
      pointerId: input.pointerId,
      off: () => {},
      cameraTracked
    }
    region = item
    watchRegion(item)
    if (region !== item || !pointers.has(input.pointerId)) return false
    if (!alreadyCaptured) options.onCapture?.(input.pointerId, true)
    if (region === item)
      emitRegion({
        regionId: id,
        phase: 'started',
        state,
        viewport: data.viewport,
        selectionOutcome: 'none'
      })
    return true
  }
  const moveRegion = (input: GraphPointerInput) => {
    const item = region
    if (!item || item.pointerId !== input.pointerId) return false
    const current = policy()
    if (
      !canTouch(input, current) ||
      !current.selection ||
      current.regionSelection === false ||
      regionPolicyKey(resolveRegionSelectionPolicy(current.regionSelection)) !==
        regionPolicyKey(item.policy)
    ) {
      if (region === item) cancelRegion('policy-changed')
      return true
    }
    if (!item.context.isCurrent() || region !== item) return false
    let next: LassoState
    try {
      next = updateLasso(item.state, {
        pointerId: input.pointerId,
        screenPoint: regionPoint(input, item.data),
        viewport: item.data.viewport,
        appendThreshold: 2
      }).state
    } catch {
      cancelRegion('geometry', false, 'rejected')
      return true
    }
    if (next.screenPoints.length > item.policy.limits.maxPoints) {
      cancelRegion('point-budget', false, 'rejected')
      return true
    }
    item.state = next
    emitRegion({
      regionId: item.id,
      phase: 'updated',
      state: next,
      viewport: item.data.viewport,
      selectionOutcome: 'none'
    })
    return true
  }
  const captureRegion = (
    settings: ResolvedRegionSelectionPolicy,
    includeOffscreen: boolean
  ) =>
    host.captureRegionSelection?.({
      limits: settings.limits,
      includeNodeBounds: settings.nodeMatch !== 'center',
      nodeBounds: settings.nodeBounds,
      includeOffscreen
    })
  const watchRegion = (item: NonNullable<typeof region>) => {
    item.off = item.context.onInvalidated((reason) => {
      if (region === item) cancelRegion(reason)
    })
  }

  const autoPan = createEdgeAutoPan(
    () => host.getViewport(),
    (next) => {
      const input = pointers.values().next().value
      if (!input || disposed || policy().edgeAutoPan === false) return false
      const item = region
      if (!item && (!legacyDragStarted || drag.draggingNodeId === null))
        return false
      const before = host.getViewport()
      const revision = gestureRevision
      if (item) {
        if (!item.context.isCurrent()) return false
        item.off()
      }
      try {
        beginGestureMotion('edge-auto-pan')
        host.setViewport(next)
        const applied = host.getViewport()
        if (item && region === item) {
          const captured = captureRegion(item.policy, item.cameraTracked)
          const data = captured?.ok ? captured.context.getData() : null
          if (!captured?.ok || !data) {
            cancelRegion('camera-changed')
            return false
          }
          item.context = captured.context
          item.state = reprojectLasso(
            item.state,
            item.data.viewport,
            data.viewport
          )
          item.data = data
          watchRegion(item)
          if (region === item) moveRegion(input)
        } else if (
          !item &&
          gestureRevision === revision &&
          pointers.has(input.pointerId)
        ) {
          controller.pointerMove({ ...input, buttons: undefined })
        }
        if (!disposed) options.onViewportChange?.(applied)
        return (
          applied.center.x !== before.center.x ||
          applied.center.y !== before.center.y
        )
      } catch (error) {
        if (gestureRevision === revision && pointers.has(input.pointerId)) {
          try {
            cancel('input-error')
          } catch (cleanupError) {
            throw new AggregateError(
              [error, cleanupError],
              'Edge auto-pan cleanup failed.'
            )
          }
        }
        throw error
      }
    }
  )

  const finishRegion = (input: GraphPointerInput) => {
    const item = region
    if (!item) return false
    endGestureMotion()
    moveRegion(input)
    if (region !== item || !item.context.isCurrent()) return true
    const first = item.state.startScreenPoint!
    if (
      !item.state.screenPoints.some(
        (point) =>
          Math.hypot(point.x - first.x, point.y - first.y) >
          policy().dragThresholdPx
      )
    ) {
      cancelRegion('below-threshold')
      return true
    }
    let hits: ReturnType<typeof queryRegionSelection>,
      selection: GraphRegionSelection,
      changed: boolean
    try {
      hits = queryRegionSelection(item.state, item.data, item.policy)
      const composed = applyRegionSelection(
        item.data.selection,
        hits,
        item.policy
      )
      selection = composed.state
      changed = composed.changed
    } catch (error) {
      if (error instanceof RegionSelectionError) {
        cancelRegion(error.code, false, 'rejected')
        return true
      }
      throw error
    }
    const controlledValue =
      typeof options.selectionControlled === 'function'
        ? options.selectionControlled()
        : (options.selectionControlled ??
          options.onSelectionChange !== undefined)
    if (
      typeof controlledValue !== 'boolean' ||
      (controlledValue && !options.onSelectionChange)
    )
      throw new TypeError('Invalid controlled region selection policy.')
    if (region !== item || !item.context.isCurrent()) return true
    const base = changed ? item.context.prepareProposal(item.id) : null
    const expectedPolicy = regionPolicyKey(item.policy)
    const proposal = base
      ? guardRegionPolicy(item.context, base, () => {
          const settings = policy()
          return (
            !disposed &&
            settings.selection &&
            settings.regionSelection !== false &&
            regionPolicyKey(
              resolveRegionSelectionPolicy(settings.regionSelection)
            ) === expectedPolicy
          )
        })
      : null
    if (changed && !proposal) {
      cancelRegion('owner-changed')
      return true
    }
    const trackedPointer = pointers.get(input.pointerId)
    item.off()
    region = null
    const pending = proposal
      ? installPendingRegion(item.context, proposal, selection, item.id)
      : null
    if (!changed) item.context.end('unchanged')
    if (
      gestureRevision === item.id &&
      pointers.get(input.pointerId) === trackedPointer
    ) {
      pointers.delete(input.pointerId)
      start = null
      pan = null
      suppressClick = true
      clearTimer()
      options.onCapture?.(input.pointerId, false)
    }
    if (gestureRevision !== item.id) {
      pending?.context.end('superseded')
      emitRegion({
        regionId: item.id,
        phase: 'cancelled',
        reason: 'superseded',
        selectionOutcome: 'none'
      })
      return true
    }
    if (!changed) {
      emitRegion({
        regionId: item.id,
        phase: 'unchanged',
        selectionOutcome: 'none',
        nodeHits: hits.nodeIds.length,
        edgeHits: hits.edgeIds.length,
        checks: hits.checks
      })
      return true
    }
    let outcome: GraphRegionEvent['selectionOutcome'] = 'none',
      failed = false,
      cause: unknown
    try {
      if (!proposal!.isCurrent())
        throw new RegionSelectionError(
          'owner-changed',
          'Region owner changed before proposal.'
        )
      if (options.onSelectionChange) {
        outcome = 'proposed'
        options.onSelectionChange(selection, proposal!)
      }
      if (
        !controlledValue &&
        !sameSelection(host.getInteractionState(), selection)
      ) {
        if (!proposal!.isCurrent())
          throw new RegionSelectionError(
            'owner-changed',
            'Region owner changed before selection publication.'
          )
        outcome = 'unknown'
        host.setInteractionState({
          ...host.getInteractionState(),
          ...selection
        })
      }
      if (
        !controlledValue &&
        sameSelection(host.getInteractionState(), selection)
      )
        outcome = 'applied'
    } catch (error) {
      failed = true
      cause = error
      try {
        if (sameSelection(host.getInteractionState(), selection))
          outcome = 'applied'
      } catch {
        /* A destroyed host cannot prove whether its setter published. */
      }
    }
    if (pending && controlledValue && !failed) pending.publishing = false
    if ((!controlledValue || failed) && pendingRegion === pending) {
      try {
        invalidatePendingRegion(failed ? 'callback-error' : 'completed')
      } catch (error) {
        if (failed)
          cause = new AggregateError(
            [cause, error],
            'Region proposal and cleanup failed.'
          )
        else {
          failed = true
          cause = error
        }
      }
    }
    try {
      emitRegion({
        regionId: item.id,
        phase: failed
          ? 'rejected'
          : controlledValue
            ? 'proposed'
            : outcome === 'applied'
              ? 'applied'
              : 'cancelled',
        reason: failed
          ? cause instanceof RegionSelectionError
            ? cause.code
            : 'callback-error'
          : undefined,
        proposal: proposal!,
        selection,
        proposalSent: options.onSelectionChange !== undefined,
        selectionOutcome: outcome,
        nodeHits: hits.nodeIds.length,
        edgeHits: hits.edgeIds.length,
        checks: hits.checks
      })
    } catch (error) {
      if (failed)
        throw new AggregateError(
          [cause, error],
          'Region proposal and terminal observer failed.'
        )
      throw error
    }
    if (failed) throw cause
    return true
  }
  const dragEvent = (
    input: GraphPointerInput,
    previous: Readonly<Point> | null
  ): GraphInputDragEvent<N> | null =>
    drag.draggingNodeId === null || drag.currentNodePosition === null
      ? null
      : {
          nodeId: drag.draggingNodeId,
          data: dragData,
          position: drag.currentNodePosition,
          previousPosition: previous,
          input,
          ...(group ? { group: group.session.getState() } : {})
        }
  const endDrag = (
    input: GraphPointerInput,
    reason: string | null = null,
    hostActive = true
  ): void => {
    const lifecycle = dragLifecycle
    const legacyStarted = legacyDragStarted
    const captured = group,
      revision = gestureRevision
    let event = dragEvent(input, drag.startNodePosition)
    const origin = drag.startNodePosition
    const rollback =
      reason !== null &&
      hostActive &&
      legacyStarted &&
      restoreDragOnCancel &&
      reason !== 'owner-changed' &&
      event !== null &&
      origin !== null &&
      (captured?.session.isCurrent() ??
        host.getInteractionState().draggingNodeId === event.nodeId)
    restoreDragOnCancel = false
    group = null
    drag = NO_DRAG
    dragData = undefined
    dragGrab = null
    dragLifecycle = undefined
    legacyDragStarted = false
    const groupReason =
      reason === 'graph-updated' || reason === 'lost-pointer-capture'
        ? 'pointer-cancel'
        : (reason ?? 'completed')
    try {
      captured?.off()
      try {
        if (rollback && origin && event) {
          if (captured) {
            const restored = captured.session.move({ x: 0, y: 0 })
            if ('error' in restored) throw restored.error
          } else if (
            event.position.x !== origin.x ||
            event.position.y !== origin.y
          ) {
            if (host.updateNodePosition)
              host.updateNodePosition(event.nodeId, origin)
            else host.store.updateNodePosition(event.nodeId, origin)
            event = { ...event, position: origin }
          }
        }
      } finally {
        captured?.session.end(groupReason)
      }
      if (event && hostActive && !captured && revision === gestureRevision)
        sync({ draggingNodeId: null })
    } finally {
      if (event !== null) {
        const finalGroup = captured?.session.getState()
        const nodeKey = String(event.nodeId)
        const position = finalGroup?.members.find(
          (member) => member.key === nodeKey
        )?.position
        const finalEvent = finalGroup
          ? {
              ...event,
              group: finalGroup,
              position: position ?? event.position
            }
          : event
        const moved =
          origin !== null &&
          (finalEvent.position.x !== origin.x ||
            finalEvent.position.y !== origin.y)
        try {
          if (hostActive && legacyStarted && reason === null && moved)
            host.nodesMoved?.(
              finalGroup?.members.map(({ id }) => id) ?? [event.nodeId]
            )
          // After new data, the dragged position is out of date.
          if (hostActive && legacyStarted && reason !== 'graph-updated')
            options.onDragEnd?.(
              reason === null
                ? finalEvent
                : { ...finalEvent, cancelReason: reason }
            )
        } finally {
          if (lifecycle?.started)
            lifecycle.observe({
              ...finalEvent,
              viewport: lifecycle.viewport,
              ...(reason === null
                ? { phase: 'completed' }
                : { phase: 'cancelled', reason })
            })
        }
      }
    }
  }
  /** Takes over a drag of several nodes. False when it has ended already. */
  const ownGroup = (
    session: GraphNodeDragGroupSession,
    input: GraphPointerInput,
    isViewGroup: boolean
  ): boolean => {
    const captured: NonNullable<typeof group> = {
      session,
      grab: screenToWorld(host.getViewport(), input.point),
      input,
      isViewGroup,
      off: () => {}
    }
    group = captured
    captured.off = session.onEnd((state) => {
      if (group === captured) cancel(state.reason)
    })
    return group === captured && pointers.has(input.pointerId)
  }
  /** Starts to drag the group under the pointer. False when there is none. */
  const startViewGroup = (
    input: GraphPointerInput,
    picked: PickResult<N, E> | null,
    p: ReturnType<typeof policy>
  ): boolean => {
    const { provenance } = (picked ?? {}) as {
      provenance?: { kind: string; groupId?: string }
    }
    const groupId =
      picked?.type === 'node'
        ? provenance?.kind === 'group'
          ? provenance.groupId
          : undefined
        : host.pickGroup?.(
            input.point,
            typeof p.dragGroups === 'object' ? p.dragGroups : {}
          )
    if (groupId === undefined || groupId === null) return false
    const result = host.startGroupDrag?.({
      groupId,
      maxDragViewNodes: p.maxDragViewNodes
    }) ?? { ok: false as const, reason: 'unsupported-host' }
    if (!result.ok) {
      options.onDragGroupReject?.(result.reason)
      return false
    }
    if (!ownGroup(result.session, input, true)) return true
    // The first member stands for the group in the events.
    const [first] = result.session.getState().members
    const viewport = host.getViewport()
    drag = beginDrag(first.id, first.position, input.point)
    dragData = undefined
    restoreDragOnCancel = p.dragCancelBehavior === 'restore'
    const observe = options.onDragLifecycle
    dragLifecycle = observe ? { observe, viewport, started: false } : undefined
    return true
  }
  const cancel = (reason = 'cancelled', hostActive = true): void => {
    if (region) {
      const owned = region,
        pending = pendingRegion,
        errors: unknown[] = []
      for (const action of [
        endGestureMotion,
        () => {
          if (pendingRegion === pending) invalidatePendingRegion(reason)
        },
        () => {
          if (region === owned) cancelRegion(reason)
        }
      ])
        try {
          action()
        } catch (error) {
          errors.push(error)
        }
      if (errors.length)
        throw new AggregateError(errors, 'Region input cleanup failed.')
      return
    }
    const errors: unknown[] = []
    const attempt = (action: () => void) => {
      try {
        action()
      } catch (error) {
        errors.push(error)
      }
    }
    const endPan = takePanEnd(reason)
    attempt(() => invalidatePendingRegion(reason))
    attempt(endGestureMotion)
    clearTimer()
    const lastInput = pointers.values().next().value
    const ids = [...pointers.keys()]
    pointers.clear()
    elementRegionPress = null
    start = null
    pinch = null
    const captured = group
    const wasPanning = pan !== null
    pan = null
    suppressClick = true
    longPressed = false
    const dragInput = captured?.input ?? lastInput
    if (dragInput) attempt(() => endDrag(dragInput, reason, hostActive))
    const hadLabel = hoverLabel !== undefined
    hoverLabel = undefined
    if (hostActive) {
      let previousHover: InteractionRenderState | undefined
      attempt(() => {
        previousHover = host.getInteractionState()
      })
      if (pointers.size === 0)
        attempt(() =>
          sync({
            ...(captured ? {} : { draggingNodeId: null }),
            hoveredNodeId: null,
            hoveredEdgeId: null
          })
        )
      if (
        !disposed &&
        (previousHover?.hoveredNodeId !== null ||
          previousHover?.hoveredEdgeId !== null ||
          hadLabel)
      )
        attempt(() => options.onHoverChange?.(null))
    }
    for (const id of ids)
      if (!pointers.has(id)) attempt(() => options.onCapture?.(id, false))
    if (wasPanning) attempt(() => options.onPanCancel?.(reason))
    if (endPan) attempt(endPan)
    if (errors.length)
      throw new AggregateError(errors, 'Graph gesture cleanup failed.')
  }
  /** The last positions of a pan, for its speed when it ends. */
  let trail: { readonly at: Readonly<Point>; readonly time: number }[] = []
  let glide: { cancel(): void } | undefined
  const leaveTrail = (input: GraphPointerInput): void => {
    const time = input.nativeEvent?.timeStamp ?? performance.now()
    trail = trail.filter((step) => time - step.time < GLIDE_SAMPLE_MS)
    trail.push({ at: input.point, time })
  }
  /** Lets the camera slow down evenly instead of stopping at once. */
  const startGlide = (input: GraphPointerInput): void => {
    leaveTrail(input)
    const [from] = trail
    const to = trail.at(-1)!
    const seconds = (to.time - from.time) / 1000
    const move = { x: to.at.x - from.at.x, y: to.at.y - from.at.y }
    const speed = Math.hypot(move.x, move.y) / seconds
    if (
      !(speed > GLIDE_MIN_SPEED && speed < Infinity) ||
      disposed ||
      pointers.size > 0 ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return
    const slowing = Math.min(speed / GLIDE_SLOWING, GLIDE_MAX_SECONDS)
    // An even slowdown covers half the way of a steady movement.
    const share = slowing / 2 / seconds
    const animation = host.animateViewport?.(
      panBy(host.getViewport(), { x: move.x * share, y: move.y * share }),
      {
        durationMs: slowing * 1000,
        easing: 'ease-out',
        graphUpdates: 'continue'
      }
    )
    glide = animation
    const finish = () => {
      if (glide === animation) glide = undefined
      if (!disposed) options.onViewportChange?.(host.getViewport())
    }
    void animation?.finished.then(finish, finish)
  }
  const beginPan = (input: GraphPointerInput): void => {
    trail = []
    // Freeze a host-owned camera animation before establishing a grab origin.
    host.setViewport(host.getViewport())
    pan = { from: input.point, viewport: host.getViewport() }
  }
  const canTouch = (input: GraphPointerInput, p: Required<GraphInputPolicy>) =>
    input.pointerType !== 'touch' ||
    (p.touch &&
      (p.touchOwnership === 'graph' || (!!p.sharedScroll && pointers.size > 0)))
  const ownedByPage = (
    input: GraphPointerInput,
    p: Required<GraphInputPolicy>
  ) =>
    input.pointerType === 'touch' &&
    p.touch &&
    p.touchOwnership === 'page' &&
    !(p.sharedScroll && pointers.size > 0)
  const staysInPlace = (
    from: GraphPointerInput,
    to: GraphPointerInput,
    p: Required<GraphInputPolicy>
  ) =>
    Math.hypot(to.point.x - from.point.x, to.point.y - from.point.y) <=
    p.dragThresholdPx
  const controller: GraphInputController = {
    pointerDown(input) {
      if (disposed || input.allowed === false) return false
      const p = policy()
      if (ownedByPage(input, p)) {
        const first = firstTouch
        pageTouch =
          pointers.size === 0 && input.isPrimary !== false ? input : null
        firstTouch = p.sharedScroll ? pageTouch : null
        if (!p.sharedScroll || !first || pageTouch || (!p.pan && !p.zoom))
          return false
        // The second finger takes the gesture back from the page.
        invalidatePendingRegion('new-gesture')
        if (disposed || pointers.size > 0) return false
        pointers.set(first.pointerId, first)
        gestureRevision++
        gestureOwnerToken = inputCallToken
        deferredDragIds = []
        start = first.point
        pressTarget = null
        modifiedClickSelection = false
        pressMoved = true
        options.onCapture?.(first.pointerId, true)
        if (disposed || !pointers.has(first.pointerId)) return false
      }
      const middlePan =
        input.pointerType === 'mouse' &&
        input.button === 1 &&
        p.pan &&
        p.middleButtonPan
      if (
        !canTouch(input, p) ||
        (!middlePan && (input.button ?? 0) !== 0) ||
        (!p.drag &&
          !p.pan &&
          !p.click &&
          !p.selection &&
          !(
            input.pointerType === 'touch' &&
            options.onLongPress !== undefined &&
            p.longPressMs > 0
          ) &&
          !(input.pointerType === 'touch' && p.zoom))
      )
        return false
      if (pointers.has(input.pointerId) || pointers.size >= 2) return false
      if (pointers.size === 1) {
        const first = [...pointers.values()][0]
        if (
          first.pointerType !== 'touch' ||
          input.pointerType !== 'touch' ||
          (!p.pan && !p.zoom)
        )
          return false
        elementRegionPress = null
        if (region) cancelRegion('pinch', true)
        clearTimer()
        autoPan.stop()
        endDrag(first, 'pinch')
        if (disposed || !pointers.has(first.pointerId)) return false
        pan = null
        takePanEnd('pinch')?.()
        if (disposed || !pointers.has(first.pointerId)) return false
        suppressClick = true
        longPressed = false
        pointers.set(input.pointerId, input)
        host.setViewport(host.getViewport())
        const midpoint = {
            x: (first.point.x + input.point.x) / 2,
            y: (first.point.y + input.point.y) / 2
          },
          current = host.getViewport()
        pinch = {
          viewport: current,
          midpoint,
          anchor: screenToWorld(current, midpoint),
          distance: Math.max(
            1,
            Math.hypot(
              first.point.x - input.point.x,
              first.point.y - input.point.y
            )
          )
        }
        options.onCapture?.(input.pointerId, true)
        return true
      }
      if (input.isPrimary === false) return false
      const before = gestureRevision
      invalidatePendingRegion('new-gesture')
      if (disposed || pointers.size > 0 || gestureRevision !== before)
        return false
      pointers.set(input.pointerId, input)
      gestureRevision++
      gestureOwnerToken = inputCallToken
      deferredDragIds = []
      start = input.point
      // A press that stops the graph does nothing else.
      suppressClick = glide !== undefined
      glide?.cancel()
      pressMoved = false
      longPressed = false
      if (middlePan) {
        pressTarget = null
        suppressClick = true
        beginPan(input)
        if (disposed || !pointers.has(input.pointerId)) return false
        options.onCapture?.(input.pointerId, true)
        return true
      }
      const picked = pick(input.point)
      pressTarget =
        picked?.type === 'node'
          ? { type: 'node', id: picked.nodeId }
          : picked?.type === 'edge'
            ? { type: 'edge', id: picked.edgeId }
            : null
      modifiedClickSelection =
        p.selection &&
        (picked?.type === 'node' || picked?.type === 'edge') &&
        input.pointerType !== 'touch' &&
        !(input.shiftKey ?? input.nativeEvent?.shiftKey) &&
        !(input.altKey ?? input.nativeEvent?.altKey) &&
        ((input.ctrlKey ?? input.nativeEvent?.ctrlKey) ||
          (input.metaKey ?? input.nativeEvent?.metaKey))
          ? p.modifiedClickSelection
          : false
      if (p.selection && p.regionSelection !== false) {
        const settings = resolveRegionSelectionPolicy(p.regionSelection)
        const canStart =
          settings.startOnElement ||
          picked === null ||
          picked.type === 'canvas' ||
          picked.type === 'miss'
        if (
          canStart &&
          (settings.activation === 'background' ||
            (input.pointerType !== 'touch' &&
              (input.shiftKey ?? input.nativeEvent?.shiftKey) === true))
        )
          if (picked?.type === 'node' || picked?.type === 'edge') {
            elementRegionPress = { input, settings }
            options.onCapture?.(input.pointerId, true)
            return true
          } else return beginRegion(input, settings)
      }
      const synthetic = (picked as { provenance?: { kind: string } } | null)
        ?.provenance?.kind
      if (
        picked?.type === 'node' &&
        !modifiedClickSelection &&
        p.drag &&
        (host.canDragNode?.(picked.nodeId) ?? true) &&
        (synthetic === undefined || synthetic === 'source')
      ) {
        const selected = host.getInteractionState().selectedNodeIds
        if (
          p.dragSelectedNodes &&
          (selected.length > p.maxDragSelectionIds ||
            selected.some((id) => String(id) === String(picked.nodeId)))
        ) {
          const result =
            selected.length > p.maxDragSelectionIds
              ? { ok: false as const, reason: 'selection-budget' }
              : (host.startNodeDragGroup?.({
                  anchorId: picked.nodeId,
                  selectedNodeIds: selected,
                  maxDragNodes: p.maxDragNodes,
                  maxDragSelectionIds: p.maxDragSelectionIds,
                  maxDragViewNodes: p.maxDragViewNodes
                }) ?? { ok: false as const, reason: 'unsupported-host' })
          if (!result.ok) {
            pointers.delete(input.pointerId)
            start = null
            suppressClick = true
            options.onDragGroupReject?.(result.reason)
            return false
          }
          if (!ownGroup(result.session, input, false)) return false
        }
        const anchor = group?.session
          .getState()
          .members.find((node) => String(node.id) === String(picked.nodeId))
        const viewport = host.getViewport()
        drag = beginDrag(
          picked.nodeId,
          anchor?.position ?? picked.node.position,
          input.point
        )
        dragData = picked.node.data
        dragGrab =
          p.edgeAutoPan === false ? null : screenToWorld(viewport, input.point)
        restoreDragOnCancel = p.dragCancelBehavior === 'restore'
        const observe = options.onDragLifecycle
        dragLifecycle = observe
          ? { observe, viewport, started: false }
          : undefined
        sync({ draggingNodeId: picked.nodeId })
        if (host.getInteractionState().draggingNodeId !== picked.nodeId) {
          cancel()
          return false
        }
      } else if (
        !modifiedClickSelection &&
        p.drag &&
        p.dragGroups !== false &&
        startViewGroup(input, picked, p)
      ) {
        if (group === null || !pointers.has(input.pointerId)) return false
      } else if (p.pan && !modifiedClickSelection) beginPan(input)
      if (input.pointerType === 'touch') {
        const previous = host.getInteractionState()
        const hadLabel = hoverLabel !== undefined
        hoverLabel = undefined
        sync({ hoveredNodeId: null, hoveredEdgeId: null })
        if (
          previous.hoveredNodeId !== null ||
          previous.hoveredEdgeId !== null ||
          hadLabel
        )
          options.onHoverChange?.(null)
      }
      if (disposed || !pointers.has(input.pointerId)) return false
      options.onCapture?.(input.pointerId, true)
      if (
        input.pointerType === 'touch' &&
        options.onLongPress !== undefined &&
        p.longPressMs > 0
      ) {
        longPress = setTimeout(() => {
          longPress = null
          if (disposed || pointers.size !== 1 || suppressClick) return
          suppressClick = true
          longPressed = true
          endDrag(input, 'long-press')
          pan = null
          if (!disposed) options.onLongPress?.(pick(input.point), input)
        }, p.longPressMs)
      }
      return true
    },
    pointerMove(input) {
      if (disposed) return false
      const p = policy(),
        tracked = pointers.has(input.pointerId)
      if (firstTouch?.pointerId === input.pointerId) firstTouch = input
      if (
        pageTouch?.pointerId === input.pointerId &&
        !staysInPlace(pageTouch, input, p)
      )
        pageTouch = null
      if (tracked && input.pointerType === 'mouse' && input.buttons === 0) {
        cancel('pointer-buttons-released')
        return true
      }
      if (tracked && elementRegionPress) {
        const press = elementRegionPress
        if (
          !p.selection ||
          p.regionSelection === false ||
          regionPolicyKey(resolveRegionSelectionPolicy(p.regionSelection)) !==
            regionPolicyKey(press.settings)
        ) {
          cancel('policy-changed')
          return true
        }
        if (
          Math.hypot(
            input.point.x - press.input.point.x,
            input.point.y - press.input.point.y
          ) <= p.dragThresholdPx
        ) {
          return true
        }
        elementRegionPress = null
        beginRegion(press.input, press.settings, true)
        return region ? controller.pointerMove(input) : true
      }
      if (region) {
        if (!tracked) return false
        if (
          !canTouch(input, p) ||
          !p.selection ||
          p.regionSelection === false ||
          regionPolicyKey(resolveRegionSelectionPolicy(p.regionSelection)) !==
            regionPolicyKey(region.policy)
        ) {
          cancelRegion('policy-changed')
          return true
        }
        pointers.set(input.pointerId, input)
        autoPan.update(
          input.point,
          region.cameraTracked ? p.edgeAutoPan : false
        )
        return moveRegion(input)
      }
      const ownedGroup = group
      if (
        tracked &&
        ownedGroup &&
        (!p.drag ||
          !(ownedGroup.isViewGroup ? p.dragGroups : p.dragSelectedNodes) ||
          !ownedGroup.session.isCurrent())
      ) {
        if (group === ownedGroup)
          cancel(ownedGroup.session.getState().reason ?? 'policy-changed')
        return false
      }
      if (
        tracked &&
        (!canTouch(input, p) || (drag.draggingNodeId !== null && !p.drag))
      ) {
        cancel('policy-changed')
        return false
      }
      if (
        tracked &&
        drag.draggingNodeId !== null &&
        host.getInteractionState().draggingNodeId !== drag.draggingNodeId
      ) {
        cancel('owner-changed')
        return false
      }
      if (!tracked) {
        if (
          pointers.size === 0 &&
          p.hover &&
          input.pointerType !== 'touch' &&
          input.allowed !== false
        ) {
          const picked = pick(input.point),
            current = host.getInteractionState(),
            node = picked?.type === 'node' ? picked.nodeId : null,
            edge = picked?.type === 'edge' ? picked.edgeId : null,
            label =
              picked?.type === 'node' || picked?.type === 'edge'
                ? picked.label
                : undefined,
            labelChanged = !sameLabelHit(hoverLabel, label)
          hoverLabel = label
          const ownerChanged =
            node !== current.hoveredNodeId || edge !== current.hoveredEdgeId
          if (ownerChanged || labelChanged) {
            if (ownerChanged) sync({ hoveredNodeId: node, hoveredEdgeId: edge })
            options.onHoverChange?.(picked)
          }
        }
        return false
      }
      pointers.set(input.pointerId, input)
      if (pinch !== null) {
        const [a, b] = [...pointers.values()]
        const midpoint = {
            x: (a.point.x + b.point.x) / 2,
            y: (a.point.y + b.point.y) / 2
          },
          distance = Math.max(
            1,
            Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y)
          )
        const zoomed = setViewport(pinch.viewport, {
          zoom: p.zoom
            ? (pinch.viewport.zoom * distance) / pinch.distance
            : pinch.viewport.zoom
        })
        const anchorPoint = p.pan ? midpoint : pinch.midpoint
        viewport(
          setViewport(zoomed, {
            center: {
              x:
                pinch.anchor.x -
                (anchorPoint.x - zoomed.width / 2) / zoomed.zoom,
              y:
                pinch.anchor.y -
                (anchorPoint.y - zoomed.height / 2) / zoomed.zoom
            }
          }),
          'pinch'
        )
        return true
      }
      const moved =
        start !== null &&
        Math.hypot(input.point.x - start.x, input.point.y - start.y) >
          p.dragThresholdPx
      if (moved) {
        clearTimer()
        suppressClick = true
      }
      if (longPressed) return true
      if (input.pointerType === 'touch' && !moved) return true
      if (drag.draggingNodeId !== null && p.drag) {
        if (!moved && !legacyDragStarted) return true
        // The app can remove the node, or replace the graph, during the drag.
        if (!group && isRemoved(host.store, drag.draggingNodeId)) {
          cancel('graph-updated')
          return false
        }
        const revision = gestureRevision
        const lifecycle = dragLifecycle
        if (lifecycle) {
          lifecycle.viewport = host.getViewport()
          if (!lifecycle.started) {
            const event = dragEvent(input, null)
            if (event) {
              lifecycle.started = true
              lifecycle.observe({
                ...event,
                viewport: lifecycle.viewport,
                phase: 'started'
              })
              if (dragLifecycle !== lifecycle) return false
            }
          }
        }
        if (!legacyDragStarted) {
          const event = dragEvent(input, null)
          if (event) {
            legacyDragStarted = true
            deferredDragIds.push(
              ...(group?.session
                .getState()
                .members.map((member) => member.id) ?? [event.nodeId])
            )
            options.onDragStart?.(event)
            if (
              !legacyDragStarted ||
              revision !== gestureRevision ||
              !pointers.has(input.pointerId)
            )
              return false
          }
        }
        autoPan.update(input.point, p.edgeAutoPan)
        const previous = drag.currentNodePosition
        if (group) {
          const captured = group
          captured.input = input
          const world = screenToWorld(host.getViewport(), input.point)
          const result = captured.session.move({
            x: world.x - captured.grab.x,
            y: world.y - captured.grab.y
          })
          if (group !== captured) {
            if ('error' in result) throw result.error
            return false
          }
          if (!result.current) {
            try {
              cancel(result.state.reason)
            } catch (error) {
              if (!('error' in result)) throw error
            }
            if ('error' in result) throw result.error
            return false
          }
          const anchor = result.state.members.find(
            (node) => String(node.id) === String(drag.draggingNodeId)
          )!
          drag = {
            ...drag,
            currentNodePosition: anchor.position,
            delta: result.state.delta
          }
          if (result.published) {
            beginGestureMotion('drag')
            const event = dragEvent(input, previous)
            if (event)
              try {
                options.onDrag?.(event)
              } catch (error) {
                try {
                  cancel('callback-error')
                } catch {
                  /* Preserve the original callback failure. */
                }
                throw error
              }
          }
          return true
        }
        const view = host.getViewport()
        const from = drag.startNodePosition!
        const world = screenToWorld(view, input.point)
        const delta = dragGrab
          ? { x: world.x - dragGrab.x, y: world.y - dragGrab.y }
          : {
              x: (input.point.x - drag.startScreenPoint!.x) / view.zoom,
              y: (input.point.y - drag.startScreenPoint!.y) / view.zoom
            }
        drag = {
          ...drag,
          delta,
          currentNodePosition: Object.freeze({
            x: from.x + delta.x,
            y: from.y + delta.y
          })
        }
        if (drag.currentNodePosition !== null) {
          if (
            previous !== null &&
            (previous.x !== drag.currentNodePosition.x ||
              previous.y !== drag.currentNodePosition.y)
          )
            beginGestureMotion('drag')
          if (host.updateNodePosition)
            host.updateNodePosition(
              drag.draggingNodeId!,
              drag.currentNodePosition
            )
          else
            host.store.updateNodePosition(
              drag.draggingNodeId!,
              drag.currentNodePosition
            )
        }
        const event = dragEvent(input, previous)
        if (event !== null) options.onDrag?.(event)
      } else if (p.pan && pan !== null) {
        if (p.panInertia) leaveTrail(input)
        const current = pan
        const next = panBy(pan.viewport, {
          x: input.point.x - pan.from.x,
          y: input.point.y - pan.from.y
        })
        if (!panStarted && options.onPanLifecycle && viewportChanged(next)) {
          panStarted = true
          options.onPanLifecycle({ phase: 'started' })
          if (disposed || !pointers.has(input.pointerId) || pan !== current)
            return false
        }
        viewport(next)
      }
      return true
    },
    pointerUp(input) {
      if (firstTouch?.pointerId === input.pointerId) firstTouch = null
      if (!disposed && pageTouch?.pointerId === input.pointerId) {
        const pressed = pageTouch,
          p = policy()
        pageTouch = null
        if (ownedByPage(input, p) && staysInPlace(pressed, input, p)) {
          invalidatePendingRegion('new-gesture')
          commitClick(input, p, false, gestureRevision)
        }
        return false
      }
      if (disposed || !pointers.has(input.pointerId)) return false
      if (elementRegionPress) {
        const press = elementRegionPress
        if (
          Math.hypot(
            input.point.x - press.input.point.x,
            input.point.y - press.input.point.y
          ) > policy().dragThresholdPx
        ) {
          controller.pointerMove({ ...input, buttons: undefined })
          if (!pointers.has(input.pointerId)) return true
        }
        elementRegionPress = null
      }
      if (region) return finishRegion(input)
      if (group) {
        // A pointerup reports no pressed buttons even after a normal release.
        controller.pointerMove({ ...input, buttons: undefined })
        if (!pointers.has(input.pointerId)) return false
      }
      if (
        drag.draggingNodeId !== null &&
        host.getInteractionState().draggingNodeId !== drag.draggingNodeId
      ) {
        cancel('owner-changed')
        return false
      }
      const p = policy(),
        wasPinch = pinch !== null
      const endPan = takePanEnd()
      const glides = p.panInertia && !wasPinch && p.pan && pan && trail.length
      let click: boolean
      let revision: number
      let operation: typeof modifiedClickSelection
      try {
        endGestureMotion()
        pointers.delete(input.pointerId)
        options.onCapture?.(input.pointerId, false)
        clearTimer()
        if (wasPinch) {
          pinch = null
          suppressClick = true
          const remaining = [...pointers.values()][0]
          if (remaining !== undefined && p.pan) beginPan(remaining)
          start = remaining?.point ?? null
          return true
        }
        click =
          !suppressClick &&
          start !== null &&
          Math.hypot(start.x - input.point.x, start.y - input.point.y) <=
            p.dragThresholdPx
        // A middle-button pan is no part of a double click.
        pressMoved = !click && input.button !== 1
        pan = null
        start = null
        revision = gestureRevision
        operation = modifiedClickSelection
        endDrag(input)
      } finally {
        if (endPan && pointers.size === 0) {
          clearTimer()
          pan = null
          start = null
        }
        endPan?.()
      }
      if (click) commitClick(input, p, operation, revision)
      else if (glides) startGlide(input)
      return true
    },
    pointerCancel(pointerId, reason = 'pointer-cancel') {
      if (pointerId === undefined || pageTouch?.pointerId === pointerId)
        pageTouch = null
      if (pointerId === undefined || firstTouch?.pointerId === pointerId)
        firstTouch = null
      if (
        !disposed &&
        pointers.size > 0 &&
        (pointerId === undefined || pointers.has(pointerId))
      )
        cancel(reason)
    },
    deferGraphUpdate(changed) {
      if (disposed || pointers.size === 0) return null
      if (region) return []
      const members = group?.session.getState().members
      if (
        policy().dragGraphUpdate === 'defer' &&
        (drag.draggingNodeId !== null ||
          (!suppressClick && pressTarget !== null))
      ) {
        const ids =
          members?.map((member) => member.id) ??
          (drag.draggingNodeId !== null ? [drag.draggingNodeId] : [])
        const targetRemoved =
          pressTarget?.type === 'edge'
            ? changed.edgeRemoved?.(pressTarget.id)
            : pressTarget?.type === 'node'
              ? changed.nodeRemoved?.(pressTarget.id)
              : false
        if (
          targetRemoved ||
          (changed.nodeRemoved !== undefined && ids.some(changed.nodeRemoved))
        ) {
          cancel('graph-updated')
          return null
        }
        // A click must use incoming positions. A subsequent drag takes ownership
        // of its members only once it crosses the movement threshold.
        return deferredDragIds
      }
      const affected =
        (members?.some((member) => changed.node(member.id)) ?? false) ||
        (drag.draggingNodeId !== null && changed.node(drag.draggingNodeId)) ||
        (!suppressClick &&
          pressTarget !== null &&
          changed[pressTarget.type](pressTarget.id))
      if (affected) {
        cancel('graph-updated')
        return null
      }
      return members?.map((member) => member.id) ?? null
    },
    cancelGesture(reason = 'cancelled') {
      if (disposed) return false
      if (reason === 'escape' && pendingRegion) {
        invalidatePendingRegion(reason)
        return true
      }
      if (pointers.size === 0) return false
      if (
        reason === 'escape' &&
        group === null &&
        region === null &&
        elementRegionPress === null &&
        !legacyDragStarted &&
        !dragLifecycle?.started
      )
        return false
      cancel(reason)
      return true
    },
    pointerLeave() {
      if (!disposed && pointers.size === 0) {
        const state = host.getInteractionState()
        const hadLabel = hoverLabel !== undefined
        hoverLabel = undefined
        sync({ hoveredNodeId: null, hoveredEdgeId: null })
        if (
          state.hoveredNodeId !== null ||
          state.hoveredEdgeId !== null ||
          hadLabel
        )
          options.onHoverChange?.(null)
      }
    },
    wheel(point, deltaY, pinchWheel = false, units) {
      if (disposed) return false
      const p = policy()
      const action =
        p.wheelAction === 'auto'
          ? units?.trackpad
            ? 'pan'
            : 'zoom'
          : p.wheelAction
      if (action !== 'zoom' && !pinchWheel && !units?.metaKey) {
        if (action === 'page' || !p.pan || pointers.size > 0) return false
        const scale =
          units?.mode === 1
            ? p.wheelLineHeightPx
            : units?.mode === 2
              ? units.pageHeight
              : 1
        const next = panBy(host.getViewport(), {
          x: -(units?.deltaX ?? 0) * scale,
          y: -deltaY * scale
        })
        if (viewportChanged(next)) {
          holdWheelMotion()
          host.setViewport(next)
          if (!disposed) options.onViewportChange?.(host.getViewport())
        }
        // Consume the event at a camera limit too, so the page stays put.
        return true
      }
      if (!p.zoom) return false
      const held =
        pointers.size === 1 ? pointers.values().next().value : undefined
      const dragHeld = !!held && p.drag && drag.draggingNodeId !== null
      const panHeld = !!held && p.pan && pan !== null
      if (
        pointers.size > 0 &&
        (!p.wheelZoomDuringGesture ||
          held?.pointerType === 'touch' ||
          region !== null ||
          elementRegionPress !== null ||
          (!dragHeld && !panHeld))
      )
        return false
      const current = host.getViewport()
      if (dragHeld && !group && dragGrab === null) {
        const world = screenToWorld(current, held.point)
        dragGrab = { x: world.x - drag.delta.x, y: world.y - drag.delta.y }
      }
      const screenPoint = dragHeld ? held.point : point
      const step = p.wheelLineStepFactor
      const next =
        !pinchWheel &&
        units?.mode === 1 &&
        step !== false &&
        Number.isFinite(deltaY) &&
        deltaY !== 0
          ? zoomAt(
              current,
              screenPoint,
              deltaY < 0
                ? Math.min(current.maxZoom, current.zoom * step)
                : Math.max(current.minZoom, current.zoom / step)
            )
          : zoomViewportByWheel(current, {
              screenPoint,
              deltaY:
                deltaY *
                (units?.mode === 1
                  ? p.wheelLineHeightPx
                  : units?.mode === 2
                    ? units.pageHeight
                    : 1),
              sensitivity: pinchWheel
                ? p.pinchZoomSensitivity
                : p.wheelZoomSensitivity
            }).viewport
      if (viewportChanged(next)) {
        holdWheelMotion()
      }
      const revision = gestureRevision
      zoomViewport(next)
      const applied = host.getViewport()
      if (
        held &&
        panHeld &&
        !disposed &&
        gestureRevision === revision &&
        pointers.has(held.pointerId)
      )
        pan = { from: held.point, viewport: applied }
      if (!disposed) options.onViewportChange?.(applied)
      return true
    },
    doubleClick(point, shift = false, nativeEvent) {
      // Browsers also report a double click when the second press was a drag.
      if (disposed || pointers.size > 0 || pressMoved) return false
      const p = policy()
      const onNode =
        p.click && nativeEvent ? options.onNodeDoubleClick : undefined
      const zooms = p.zoom && p.doubleClickZoom !== false
      if (!onNode && !zooms) return false
      const target = pick(point)
      if (onNode && target?.type === 'node') {
        onNode({
          nodeId: target.nodeId,
          data: target.node.data as N | undefined,
          ...(target.label === undefined ? {} : { label: target.label }),
          screenPoint: target.screenPoint,
          worldPoint: target.worldPoint,
          viewport: host.getViewport(),
          nativeEvent: nativeEvent!
        })
        return true
      }
      if (!p.zoom || p.doubleClickZoom === false) return false
      if (target?.type === 'node' || target?.type === 'edge') return false
      cancelZoom()
      if (disposed || pointers.size > 0) return true
      const current = host.getViewport()
      const zoom =
        current.zoom * (shift ? 1 / p.doubleClickZoom : p.doubleClickZoom)
      const next = zoomAt(current, point, zoom)
      if (!viewportChanged(next)) {
        zoomViewport(next)
        options.onViewportChange?.(host.getViewport())
        return true
      }
      const transition: ZoomTransition = {
        from: current,
        observe: options.onDoubleClickZoomLifecycle,
        settled: false
      }
      zoomTransition = transition
      try {
        transition.observe?.({ phase: 'started', viewport: current })
        if (zoomTransition !== transition || disposed) return true
        if (p.doubleClickZoomDurationMs > 0 && host.animateViewport) {
          const animation = host.animateViewport(next, {
            durationMs: p.doubleClickZoomDurationMs,
            ...(p.doubleClickZoomGraphUpdates === 'continue'
              ? { graphUpdates: 'continue' as const }
              : {})
          })
          transition.animation = animation
          void animation.finished.then(
            ({ status }) => {
              if (transition.settled) return
              const applied = host.getViewport()
              settleZoom(transition, status, applied)
              if (!disposed && !zoomTransition && status === 'completed')
                options.onViewportChange?.(applied)
            },
            () => {
              if (!transition.settled)
                settleZoom(transition, 'cancelled', host.getViewport())
            }
          )
        } else {
          zoomViewport(next)
          if (zoomTransition !== transition || disposed) return true
          const applied = host.getViewport()
          settleZoom(transition, 'completed', applied)
          if (!disposed && !zoomTransition) options.onViewportChange?.(applied)
        }
      } catch (error) {
        if (!transition.settled) settleZoom(transition, 'cancelled', current)
        throw error
      }
      return true
    },
    dispose({ hostDestroyed = false } = {}) {
      if (disposed) return
      disposed = true
      try {
        endWheelMotion()
        if (!hostDestroyed) glide?.cancel()
        cancelZoom(hostDestroyed)
      } finally {
        cancel('disposed', !hostDestroyed)
      }
    }
  }
  // Exceptions from user callbacks/hosts must not strand an owned motion handle.
  for (const name of [
    'pointerDown',
    'pointerMove',
    'pointerUp',
    'pointerCancel',
    'deferGraphUpdate',
    'cancelGesture',
    'pointerLeave',
    'wheel',
    'doubleClick',
    'dispose'
  ] as const) {
    const method = controller[name] as (...args: unknown[]) => unknown
    Object.assign(controller, {
      [name]: (...args: unknown[]) => {
        const callToken = {},
          parentCall = inputCallToken,
          ownerBefore = gestureOwnerToken,
          freshDown = name === 'pointerDown' && pointers.size === 0
        inputCallToken = callToken
        try {
          return method(...args)
        } catch (error) {
          const errors = [error]
          const owned = freshDown
            ? gestureOwnerToken === callToken
            : gestureOwnerToken === ownerBefore
          if (owned && (group || region || pointers.size > 0))
            try {
              cancel('input-error')
            } catch (cleanupError) {
              errors.push(cleanupError)
            }
          if (
            pendingRegion &&
            pendingRegion.owner === (freshDown ? callToken : ownerBefore)
          )
            try {
              invalidatePendingRegion('input-error')
            } catch (cleanupError) {
              errors.push(cleanupError)
            }
          // Cleanup callbacks may have started a newer owner after `owned` was read.
          const stillOwned = freshDown
            ? gestureOwnerToken === callToken
            : gestureOwnerToken === ownerBefore
          for (const release of stillOwned
            ? [endGestureMotion, endWheelMotion]
            : []) {
            try {
              release()
            } catch (cleanupError) {
              errors.push(cleanupError)
            }
          }
          if (errors.length > 1)
            throw new AggregateError(
              errors,
              'Graph input and motion cleanup failed.'
            )
          throw error
        } finally {
          inputCallToken = parentCall
        }
      }
    })
  }
  return controller
}
