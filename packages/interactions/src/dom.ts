import type { GraphId, RawGraphInput } from '@graphspotlight/core'
import type {
  GraphRenderer,
  PickResult,
  ScreenPoint,
  ViewportState
} from '@graphspotlight/renderer'
import {
  attachSharedScroll,
  graphTouchAction,
  isTrackpadScroll
} from './shared-scroll.js'
import {
  graphScreenPoint,
  resolveGraphItemAnchor,
  panBy,
  screenToWorld,
  CARD_ATTRIBUTE,
  focusFromPointer,
  isCardTarget
} from '@graphspotlight/renderer/internal'
import { isGraphKeyTarget } from './item-list.js'
import type { createRegionGesture } from './region-gesture.js'
import {
  createGraphHoverEffects,
  type GraphHoverEffectHost,
  type GraphHoverEffectOptions
} from './hover-effects.js'
import {
  contextMenuEventFromPick,
  isClickWithinDragThreshold,
  type GraphContextMenuEvent
} from './pointer-events.js'
import {
  createGraphInputController,
  prepareInput,
  type GraphInputHost,
  type GraphInputController,
  type GraphInputControllerOptions,
  type GraphInputPanLifecycleEvent,
  type GraphPointerInput
} from './pointer-controller.js'
import {
  createGraphSourceUpdates,
  type GraphSourceUpdateHost,
  type GraphSourceUpdateOptions,
  type GraphSourceUpdatePolicy,
  type GraphSourceUpdateResult
} from './graph-source-updates.js'
export type { GraphInputHost } from './pointer-controller.js'

/** Only the surface, its primary renderer Canvas or a node card may start graph gestures. */
export function isGraphInputTarget(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (target === surface) return true
  // An adopted canvas can retain its original window's prototype.
  const element = target as Element | null
  if (isCardTarget(surface, element)) return true
  if (
    element?.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
    element.localName !== 'canvas'
  )
    return false
  // The WebGL renderer wraps its own and its fallback canvas in one element.
  return (
    element.parentElement === surface ||
    element.closest('[data-graphora-renderer="webgl"]')?.parentElement ===
      surface
  )
}

/** Exclusive HTML layers may explicitly pass only wheel input to the graph. */
export function isGraphWheelTarget(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (isGraphInputTarget(surface, target)) return true
  const element = target as Element | null
  // The wheel over a button inside a card still zooms the graph.
  if (
    element?.closest?.(`[${CARD_ATTRIBUTE}]`) &&
    !element.closest('textarea,select')
  )
    return surface.contains(element)
  const layer = element?.closest?.('[data-graphora-layer]')
  return (
    layer?.parentElement === surface &&
    layer.getAttribute('data-graphora-wheel') === 'graph'
  )
}

/** The pointer that pressed a graph last. */
const pressed = new WeakMap<HTMLElement, number>()

/** Apply a DOM wheel event to the graph, or leave it to the page. */
export function handleGraphWheel(
  surface: HTMLElement,
  controller: Pick<GraphInputController, 'wheel'>,
  event: WheelEvent
): void {
  if (event.defaultPrevented || !isGraphWheelTarget(surface, event.target))
    return
  // The page must not scroll away under the item that a person holds.
  const holder = pressed.get(surface)
  if (holder !== undefined && surface.hasPointerCapture?.(holder))
    event.preventDefault()
  // Firefox can normalize legacy delta getters until deltaMode is read.
  const mode = event.deltaMode
  if (
    controller.wheel(
      graphScreenPoint(surface, event),
      event.deltaY,
      event.ctrlKey,
      {
        mode,
        pageHeight: surface.clientHeight,
        deltaX: event.deltaX,
        metaKey: event.metaKey,
        // Only `wheelAction: 'auto'` asks for it.
        get trackpad() {
          return isTrackpadScroll(surface, event)
        }
      }
    )
  )
    event.preventDefault()
}

/** Editable and exclusive descendants retain their Escape key. */
export function isGraphGestureEscape(event: KeyboardEvent): boolean {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return false
  const target = event.target as Element | null
  return !target?.closest?.(
    'input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),[data-graphora-layer]'
  )
}

export interface GraphDomInputOptions<N = unknown, E = unknown>
  extends GraphInputControllerOptions<N, E>, GraphHoverEffectOptions<N, E> {
  /** Focus the surface after it accepts pointer input. Default true. */
  readonly focusOnPointerDown?: boolean
  /** Original host data, before an optional layout or local source edits. */
  readonly initialGraph?: RawGraphInput<N, E>
  /** Completes a preserved graph before it is loaded, for example new nodes. */
  readonly preparePreservedGraph?: GraphSourceUpdateOptions<
    N,
    E
  >['preparePreservedGraph']
  readonly onDeferredGraphUpdateError?: (error: unknown) => void
  /** Return true or prevent the native event when the host opens a menu. */
  readonly onContextMenu?: (
    event: GraphContextMenuEvent<N, E> & {
      readonly nativeEvent: MouseEvent | KeyboardEvent
    }
  ) => unknown
  /**
   * 'native' lets the host decide synchronously when the browser requests a
   * menu. 'after-secondary-press' gives opted-in right-button pan priority
   * and can reserve the early native menu. Defaults to the latter only
   * when rightButtonPan is enabled.
   */
  readonly contextMenuTiming?: 'native' | 'after-secondary-press'
  /** Include visible renderer geometry in menu requests. Default false. */
  readonly includeItemAnchor?: boolean
  /** Suppress graph menu requests during a host-owned gesture. */
  readonly contextMenuBlocked?: () => boolean
  /** Pan with the right mouse button after the drag threshold. Default false. */
  readonly rightButtonPan?: boolean
}

// Editing can offer a normal viewer press and take it over after movement.
// Both SDK packages see the original DOM event, including through React.
const nodeBodyPressKey = Symbol.for('graphspotlight.editing.nodeBodyPress')

/**
 * Apply the shared DOM ownership and focus rules for an accepted pointer down.
 *
 * @internal
 */
export function handleGraphPointerDown(
  surface: HTMLElement,
  controller: Pick<GraphInputController, 'pointerDown'>,
  input: GraphPointerInput,
  preventDefault: () => void,
  focusOnPointerDown = true
): void {
  // On macOS the browser can report a primary pointer before contextmenu.
  if (
    input.pointerType === 'mouse' &&
    input.ctrlKey &&
    surface.ownerDocument.defaultView?.navigator.platform.startsWith('Mac')
  )
    return
  if (!controller.pointerDown(input)) return
  pressed.set(surface, input.pointerId)
  const press = input.nativeEvent
    ? (Reflect.get(input.nativeEvent, nodeBodyPressKey) as
        { releaseViewerPress?: () => void } | undefined)
    : undefined
  if (
    press &&
    'pointerCancel' in controller &&
    typeof controller.pointerCancel === 'function'
  ) {
    const { pointerCancel } = controller
    press.releaseViewerPress = () => pointerCancel(input.pointerId)
  }
  preventDefault()
  if (focusOnPointerDown) focusFromPointer(surface)
}

export interface GraphDomInputHandle<N = unknown, E = unknown> {
  /** Detach this input surface and discard any queued work. */
  (): void
  readonly controller: GraphInputController
  /** Reflect a live policy's touch ownership before the next gesture starts. */
  syncTouchAction(): void
  /** Uses preserve mode by default. Requires snapshot and loadGraph on the host. */
  updateGraph(
    graph: RawGraphInput<N, E>,
    policy?: GraphSourceUpdatePolicy
  ): GraphSourceUpdateResult
}

function hasGraphSource<N, E>(
  host: GraphInputHost<N, E>
): host is GraphInputHost<N, E> & GraphSourceUpdateHost<N, E> {
  return (
    'snapshot' in host &&
    typeof host.snapshot === 'function' &&
    'loadGraph' in host &&
    typeof host.loadGraph === 'function'
  )
}

/**
 * Adds mouse, touch and wheel input to an element: pan, zoom, select and drag.
 * `host` is usually the engine. Dispose the returned handle to remove the
 * listeners.
 */
export function attachGraphInput<N, E>(
  surface: HTMLElement,
  host: GraphInputHost<N, E>,
  renderer: Pick<
    GraphRenderer<N, E>,
    'pick' | 'getItemAnchor' | 'getItemAnchorResult'
  >,
  options: GraphDomInputOptions<N, E> = {},
  regionGesture?: typeof createRegionGesture
): GraphDomInputHandle<N, E> {
  const resolvePolicy = () =>
    typeof options.policy === 'function'
      ? options.policy()
      : (options.policy ?? {})
  const initialTouchAction = surface.style.getPropertyValue('touch-action')
  const initialTouchPriority = surface.style.getPropertyPriority('touch-action')
  let writtenTouchAction: string | undefined
  const ownsTouchAction = () =>
    writtenTouchAction !== undefined &&
    surface.style.getPropertyValue('touch-action') === writtenTouchAction &&
    surface.style.getPropertyPriority('touch-action') === ''
  const captured = new Set<number>()
  let lastItem: { type: 'node' | 'edge'; id: GraphId } | null = null
  let graphTouchMenu = false
  let disposed = false
  const syncTouchAction = () => {
    if (!disposed) {
      sharedScroll.sync()
      prepareInput(resolvePolicy())
    }
    if (disposed || (writtenTouchAction !== undefined && !ownsTouchAction()))
      return
    const policy = resolvePolicy()
    const action = graphTouchAction(policy)
    if (writtenTouchAction === action) return
    surface.style.setProperty('touch-action', action)
    writtenTouchAction = action
  }
  const sharedScroll = attachSharedScroll(surface, resolvePolicy, (target) =>
    isGraphWheelTarget(surface, target)
  )
  let suppressRightMenu = false
  let preventLateRightMenu = false
  const deferSecondaryMenu =
    options.rightButtonPan === true && options.contextMenuTiming !== 'native'

  let keyboardMenu: 'accepted' | 'declined' | undefined
  const hoverEffects = createGraphHoverEffects<N, E>(
    surface,
    host as GraphHoverEffectHost<N, E>,
    () => options
  )
  const publishPan = (event: GraphInputPanLifecycleEvent) => {
    hoverEffects.pan(event.phase === 'started')
    options.onPanLifecycle?.(event)
  }
  let rightPress: {
    readonly id: number
    readonly point: ScreenPoint
    readonly panEnabled: boolean
    /** Where the pointer moved the camera to. */
    last: ScreenPoint
    moved?: boolean
    /** The camera when the pan began. */
    pan?: ViewportState
    releaseMotion?: () => void
    menu?: MouseEvent
    handledMenu?: 'accepted' | 'declined'
  } | null = null
  const pick = (point: ScreenPoint) =>
    host.pick === undefined ? renderer.pick(point) : host.pick(point)
  const connectionOwners = Symbol.for('graphspotlight.editing.connectionOwners')
  const menuBlocked = () => {
    if (disposed || options.contextMenuBlocked?.() === true) return true
    const owners = Reflect.get(surface, connectionOwners) as
      Set<() => boolean> | undefined
    for (const ownsConnection of owners ?? []) {
      if (ownsConnection()) return true
    }
    return false
  }
  const publishMenu = (
    picked: PickResult<N, E> | null,
    nativeEvent: MouseEvent | KeyboardEvent,
    trigger: 'pointer' | 'keyboard'
  ): boolean => {
    if (!options.onContextMenu || menuBlocked()) return false
    const viewport = host.getViewport()
    const placement =
      options.includeItemAnchor &&
      (picked?.type === 'node' || picked?.type === 'edge')
        ? resolveGraphItemAnchor(
            renderer,
            {
              type: picked.type,
              id: picked.type === 'node' ? picked.nodeId : picked.edgeId
            },
            viewport
          )
        : undefined
    const event = contextMenuEventFromPick(picked, viewport, {
      trigger,
      anchor: placement?.status === 'visible' ? placement.anchor : undefined
    })
    if (!event) return false
    const wasPrevented = nativeEvent.defaultPrevented
    const handled = options.onContextMenu({ ...event, nativeEvent })
    const accepted =
      handled === true ||
      (handled !== false && !wasPrevented && nativeEvent.defaultPrevented)
    if (accepted && nativeEvent.type !== 'pointerdown')
      nativeEvent.preventDefault()
    return accepted
  }
  const controller = createGraphInputController(
    host,
    renderer,
    {
      surface,
      ...options,
      // Bindings pass a getter, because this handler can change after mounting.
      get onNodeDoubleClick() {
        return options.onNodeDoubleClick
      },
      get onPanLifecycle() {
        return options.cursorFeedback || options.onPanLifecycle
          ? publishPan
          : undefined
      },
      onHoverChange(picked) {
        hoverEffects.hover(picked)
        options.onHoverChange?.(picked)
      },
      onViewportChange(viewport) {
        hoverEffects.hideTooltip()
        options.onViewportChange?.(viewport)
      },
      onClick(picked, input) {
        lastItem =
          picked?.type === 'node' || picked?.type === 'edge'
            ? {
                type: picked.type,
                id: picked.type === 'node' ? picked.nodeId : picked.edgeId
              }
            : null
        options.onClick?.(picked, input)
      },
      onLongPress:
        options.onLongPress || options.onContextMenu
          ? (picked, input) => {
              options.onLongPress?.(picked, input)
              if (!disposed && input.nativeEvent)
                graphTouchMenu = publishMenu(
                  picked,
                  input.nativeEvent,
                  'pointer'
                )
            }
          : undefined,
      onCapture(id, active) {
        if (active) {
          captured.add(id)
          surface.setPointerCapture?.(id)
        } else {
          captured.delete(id)
          if (surface.hasPointerCapture?.(id)) surface.releasePointerCapture(id)
        }
        if (!active) updates?.captureReleased()
        options.onCapture?.(id, active)
      }
    },
    regionGesture
  )
  const updates = hasGraphSource(host)
    ? createGraphSourceUpdates(host, controller, {
        initialGraph: options.initialGraph,
        preparePreservedGraph: options.preparePreservedGraph,
        onDeferredError: options.onDeferredGraphUpdateError
      })
    : undefined
  syncTouchAction()
  const point = (event: MouseEvent) => graphScreenPoint(surface, event)
  const inside = (at: ScreenPoint) => {
    const { width, height } = host.getViewport()
    return at.x >= 0 && at.y >= 0 && at.x < width && at.y < height
  }
  const input = (event: PointerEvent): GraphPointerInput => ({
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    button: event.button,
    buttons: event.buttons,
    isPrimary: event.isPrimary,
    point: point(event),
    allowed: isGraphInputTarget(surface, event.target),
    nativeEvent: event,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey
  })
  const finishRight = (reason?: string, at?: ScreenPoint) => {
    const press = rightPress
    if (!press) return
    rightPress = null
    const outside = at !== undefined && !inside(at)
    suppressRightMenu =
      reason !== undefined ||
      outside ||
      press.moved === true ||
      press.pan !== undefined ||
      press.menu !== undefined ||
      press.handledMenu !== undefined
    preventLateRightMenu =
      press.handledMenu === 'accepted' ||
      (deferSecondaryMenu && press.panEnabled)
    const errors: unknown[] = []
    for (const cleanup of [
      press.releaseMotion,
      () => {
        if (surface.hasPointerCapture?.(press.id))
          surface.releasePointerCapture(press.id)
      },
      () => {
        if (press.pan !== undefined)
          publishPan(
            reason === undefined
              ? { phase: 'completed' }
              : { phase: 'cancelled', reason }
          )
      }
    ]) {
      try {
        cleanup?.()
      } catch (error) {
        errors.push(error)
      }
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1)
      throw new AggregateError(errors, 'Secondary pan cleanup failed.')
    if (
      reason === undefined &&
      !outside &&
      !press.moved &&
      press.pan === undefined &&
      !menuBlocked() &&
      press.menu
    )
      publishMenu(pick(point(press.menu)), press.menu, 'pointer')
  }
  const moveRight = (at: ScreenPoint) => {
    const press = rightPress
    if (!press || press.handledMenu === 'accepted') return
    const policy = resolvePolicy()
    if (!press.panEnabled) {
      if (!isClickWithinDragThreshold(press.point, at, policy.dragThresholdPx))
        press.moved = true
      return
    }
    if (policy.pan === false) {
      finishRight('policy-changed')
      return
    }
    if (!press.pan) {
      if (isClickWithinDragThreshold(press.point, at, policy.dragThresholdPx))
        return
      // Only a pan keeps the pointer. With a menu open, WebKit does not always
      // report that the button was released, and a press that kept the pointer
      // would then take the next click on the page.
      try {
        surface.setPointerCapture?.(press.id)
      } catch {
        rightPress = null
        return
      }
      host.setViewport(host.getViewport())
      if (rightPress !== press) return
      const initialPan = host.getViewport()
      const release = host.acquireMotion?.('pan')
      if (rightPress !== press) {
        release?.()
        return
      }
      press.releaseMotion = release
      press.pan = initialPan
      publishPan({ phase: 'started' })
      if (rightPress !== press) return
    }
    if (at.x === press.last.x && at.y === press.last.y) return
    press.last = at
    host.setViewport(
      panBy(press.pan, { x: at.x - press.point.x, y: at.y - press.point.y })
    )
    options.onViewportChange?.(host.getViewport())
  }
  const down = (event: PointerEvent) => {
    if (rightPress) return
    suppressRightMenu = false
    preventLateRightMenu = false
    graphTouchMenu = false
    keyboardMenu = undefined
    const panEnabled = !!options.rightButtonPan && resolvePolicy().pan !== false
    if (
      (panEnabled || options.onContextMenu) &&
      !menuBlocked() &&
      captured.size === 0 &&
      !event.defaultPrevented &&
      event.isPrimary !== false &&
      event.pointerType === 'mouse' &&
      event.button === 2 &&
      isGraphInputTarget(surface, event.target)
    ) {
      const at = point(event)
      rightPress = { id: event.pointerId, point: at, panEnabled, last: at }
      if (!panEnabled) return
      if (options.focusOnPointerDown !== false) focusFromPointer(surface)
      else event.preventDefault()
      return
    }
    handleGraphPointerDown(
      surface,
      controller,
      input(event),
      () => event.preventDefault(),
      options.focusOnPointerDown
    )
  }
  const move = (event: PointerEvent) => {
    if (rightPress) {
      if (rightPress.id !== event.pointerId) return
      if ((event.buttons & 2) === 0) finishRight('pointer-buttons-released')
      else {
        moveRight(point(event))
        if (rightPress?.pan) event.preventDefault()
      }
      return
    }
    if (controller.pointerMove(input(event))) event.preventDefault()
  }
  const up = (event: PointerEvent) => {
    if (rightPress) {
      if (rightPress.id !== event.pointerId) return
      const at = point(event)
      moveRight(at)
      if (rightPress?.pan) event.preventDefault()
      finishRight(undefined, at)
      return
    }
    if (controller.pointerUp(input(event))) event.preventDefault()
  }
  const cancel = (event: PointerEvent) => {
    if (rightPress?.id === event.pointerId) finishRight('pointer-cancel')
    controller.pointerCancel(event.pointerId)
  }
  const lostCapture = (event: PointerEvent) => {
    if (rightPress?.id === event.pointerId) finishRight('lost-pointer-capture')
    controller.pointerCancel(event.pointerId, 'lost-pointer-capture')
  }
  const contextMenu = (event: MouseEvent) => {
    if (event.defaultPrevented || !isGraphInputTarget(surface, event.target))
      return
    if (keyboardMenu && event.button !== 2 && !event.ctrlKey) {
      if (keyboardMenu === 'accepted') event.preventDefault()
      keyboardMenu = undefined
      return
    }
    if ('pointerType' in event && event.pointerType === 'touch') {
      if (
        options.onContextMenu &&
        graphTouchMenu &&
        resolvePolicy().touchOwnership !== 'page'
      )
        event.preventDefault()
      return
    }
    if (event.button === 2 && suppressRightMenu) {
      if (preventLateRightMenu) event.preventDefault()
      suppressRightMenu = false
      preventLateRightMenu = false
      return
    }
    if (menuBlocked() || captured.size > 0) return
    const at = point(event)
    if (event.button === 2 && rightPress) {
      const press = rightPress
      if (deferSecondaryMenu && press.panEnabled) {
        event.preventDefault()
        if (!press.pan && !press.moved) press.menu = event
      } else if (press.handledMenu === 'accepted') event.preventDefault()
      else if (
        press.handledMenu === undefined &&
        !press.pan &&
        !press.moved &&
        inside(at)
      ) {
        // The browser decides now. A handler that opens a menu owns the
        // press; a handler that declines leaves the native action available.
        press.handledMenu = publishMenu(pick(at), event, 'pointer')
          ? 'accepted'
          : 'declined'
      }
      return
    }
    if (inside(at)) publishMenu(pick(at), event, 'pointer')
  }
  const menuKey = (event: KeyboardEvent) => {
    keyboardMenu = undefined
    if (
      !isGraphKeyTarget(surface, event.target) ||
      event.defaultPrevented ||
      event.repeat ||
      rightPress !== null ||
      captured.size > 0 ||
      menuBlocked() ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))
    )
      return
    const { selectedNodeIds, selectedEdgeIds } = host.getInteractionState()
    const lastSelection =
      lastItem &&
      (lastItem.type === 'node' ? selectedNodeIds : selectedEdgeIds).includes(
        lastItem.id
      )
        ? lastItem
        : selectedNodeIds.length > 0
          ? { type: 'node' as const, id: selectedNodeIds.at(-1)! }
          : selectedEdgeIds.length > 0
            ? { type: 'edge' as const, id: selectedEdgeIds.at(-1)! }
            : undefined
    const focused = host.pickFocused?.(lastSelection, true)
    if (focused?.type === 'node' || focused?.type === 'edge') {
      keyboardMenu = publishMenu(focused, event, 'keyboard')
        ? 'accepted'
        : 'declined'
      return
    }
    const view = host.getViewport()
    const fallback = {
      x: Math.min(16, view.width / 2),
      y: Math.min(16, view.height / 2)
    }
    keyboardMenu = publishMenu(
      {
        type: 'canvas',
        screenPoint: fallback,
        worldPoint: screenToWorld(view, fallback)
      },
      event,
      'keyboard'
    )
      ? 'accepted'
      : 'declined'
  }
  const leave = (event: PointerEvent) => {
    if (rightPress && !rightPress.panEnabled) finishRight('pointer-left')
    // A fast drag can leave before the graph sees any other movement.
    else if (rightPress?.id === event.pointerId && (event.buttons & 2) !== 0)
      moveRight(point(event))
    controller.pointerLeave()
  }
  const escape = (event: KeyboardEvent) => {
    if (!isGraphGestureEscape(event)) return
    if (rightPress) finishRight('escape')
    else if (!controller.cancelGesture('escape')) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const wheel = (event: WheelEvent) => {
    if (rightPress?.pan) event.preventDefault()
    else if (!rightPress) handleGraphWheel(surface, controller, event)
  }
  const doubleClick = (event: MouseEvent) => {
    if (
      !event.defaultPrevented &&
      isGraphInputTarget(surface, event.target) &&
      controller.doubleClick(point(event), event.shiftKey, event)
    )
      event.preventDefault()
  }
  surface.addEventListener('dblclick', doubleClick)
  surface.addEventListener('pointerdown', down)
  surface.addEventListener('pointermove', move)
  surface.addEventListener('pointerup', up)
  surface.addEventListener('pointercancel', cancel)
  surface.addEventListener('lostpointercapture', lostCapture)
  surface.addEventListener('pointerleave', leave)
  surface.addEventListener('wheel', wheel, { passive: false })
  surface.addEventListener('keydown', escape, true)
  if (options.onContextMenu) surface.addEventListener('keydown', menuKey)
  if (options.onContextMenu || options.rightButtonPan)
    surface.addEventListener('contextmenu', contextMenu)
  const detach = () => {
    if (disposed) return
    disposed = true
    updates?.dispose()
    surface.removeEventListener('dblclick', doubleClick)
    surface.removeEventListener('pointerdown', down)
    surface.removeEventListener('pointermove', move)
    surface.removeEventListener('pointerup', up)
    surface.removeEventListener('pointercancel', cancel)
    surface.removeEventListener('lostpointercapture', lostCapture)
    surface.removeEventListener('pointerleave', leave)
    surface.removeEventListener('wheel', wheel)
    surface.removeEventListener('keydown', escape, true)
    surface.removeEventListener('keydown', menuKey)
    surface.removeEventListener('contextmenu', contextMenu)
    try {
      finishRight('disposed')
    } finally {
      try {
        controller.dispose()
      } finally {
        hoverEffects.dispose()
        sharedScroll.dispose()
        if (ownsTouchAction())
          surface.style.setProperty(
            'touch-action',
            initialTouchAction,
            initialTouchPriority
          )
      }
    }
  }
  return Object.assign(detach, {
    controller,
    syncTouchAction,
    updateGraph: (
      graph: RawGraphInput<N, E>,
      policy?: GraphSourceUpdatePolicy
    ) =>
      disposed
        ? 'disposed'
        : (updates?.updateGraph(graph, policy) ?? 'unsupported-host')
  })
}
