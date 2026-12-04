import type { GraphId, RawGraph } from '@graphspotlight/core'
import {
  screenToWorld,
  worldToScreen,
  type GraphRenderer,
  type PickResult,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { startPan, updatePan, type PanState } from './pan-zoom.js'
import {
  contextMenuEventFromPick,
  isClickWithinDragThreshold,
  type GraphContextMenuEvent
} from './pointer-events.js'
import {
  createGraphInputController,
  type GraphInputHost,
  type GraphInputController,
  type GraphInputControllerOptions,
  type GraphInputPanLifecycleEvent,
  type GraphPointerInput
} from './pointer-controller.js'
import {
  createGraphSourceUpdates,
  type GraphSourceUpdateHost,
  type GraphSourceUpdatePolicy,
  type GraphSourceUpdateResult
} from './graph-source-updates.js'
export type { GraphInputHost } from './pointer-controller.js'

/** Only the surface or its primary renderer Canvas may start graph gestures. */
export function isGraphInputTarget(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (target === surface) return true
  // An adopted canvas can retain its original window's prototype.
  const element = target as Element | null
  return (
    element?.parentElement === surface &&
    element.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
    element.localName === 'canvas'
  )
}

/** Exclusive HTML layers may explicitly pass only wheel input to the graph. */
export function isGraphWheelTarget(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (isGraphInputTarget(surface, target)) return true
  const layer = (target as Element | null)?.closest?.('[data-graphora-layer]')
  return (
    layer?.parentElement === surface &&
    layer.getAttribute('data-graphora-wheel') === 'graph'
  )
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

export interface GraphDomInputOptions<
  N = unknown,
  E = unknown
> extends GraphInputControllerOptions<N, E> {
  /** Focus the surface after it accepts pointer input. Default true. */
  readonly focusOnPointerDown?: boolean
  /** Original host data, before an optional layout or local source edits. */
  readonly initialGraph?: RawGraph<N, E>
  readonly onDeferredGraphUpdateError?: (error: unknown) => void
  /** Host-owned pointer, keyboard and graph-touch actions. The native event can prevent the browser menu. */
  readonly onContextMenu?: (
    event: GraphContextMenuEvent<N, E> & {
      readonly nativeEvent: MouseEvent | KeyboardEvent
    }
  ) => void
  /** Pan with the right mouse button after the drag threshold. Default false. */
  readonly rightButtonPan?: boolean
  /** Show a pointer over graph items and a grabbing cursor while panning. Default false. */
  readonly cursorFeedback?: boolean
}

// Editing can offer a normal viewer press and take it over after movement.
// Both SDK packages see the original DOM event, including through React.
const nodeBodyPressKey = Symbol.for('graphspotlight.editing.nodeBodyPress')

/** Apply the shared DOM ownership and focus rules for an accepted pointer down. */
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
  if (focusOnPointerDown) surface.focus?.({ preventScroll: true })
}

export interface GraphDomInputHandle<N = unknown, E = unknown> {
  /** Detach this input surface and discard any queued work. */
  (): void
  readonly controller: GraphInputController
  /** Uses preserve mode by default. Requires snapshot and loadGraph on the host. */
  updateGraph(
    graph: RawGraph<N, E>,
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

export function attachGraphInput<N, E>(
  surface: HTMLElement,
  host: GraphInputHost<N, E>,
  renderer: Pick<GraphRenderer<N, E>, 'pick'>,
  options: GraphDomInputOptions<N, E> = {}
): GraphDomInputHandle<N, E> {
  const resolvePolicy = () =>
    typeof options.policy === 'function'
      ? options.policy()
      : (options.policy ?? {})
  const previousTouchAction = surface.style.touchAction
  const touchAction =
    resolvePolicy().touchOwnership === 'page' || resolvePolicy().touch === false
      ? 'auto'
      : 'none'
  const captured = new Set<number>()
  let anchor: {
    type: 'node' | 'edge'
    id: GraphId
    point: ScreenPoint
  } | null = null
  let graphTouchMenu = false
  let disposed = false
  let suppressRightMenu = false
  let keyboardMenu = false
  let pointerOverItem = false
  let panning = false
  type InlineCursor = { value: string; priority: string }
  let cursor: { before: InlineCursor; written: InlineCursor } | undefined
  let cursorYielded = false
  const setCursor = (next: string | null) => {
    if (!options.cursorFeedback) return
    const current = {
      value: surface.style.getPropertyValue('cursor'),
      priority: surface.style.getPropertyPriority('cursor')
    }
    if (
      cursor &&
      (cursor.written.value !== current.value ||
        cursor.written.priority !== current.priority)
    ) {
      cursor = undefined
      cursorYielded = true
    }
    if (next === null) {
      if (cursor)
        surface.style.setProperty(
          'cursor',
          cursor.before.value,
          cursor.before.priority
        )
      cursor = undefined
      cursorYielded = false
      return
    }
    if (cursorYielded) return
    const before = cursor?.before ?? current
    const written = { value: next, priority: before.priority }
    surface.style.setProperty('cursor', written.value, written.priority)
    cursor = { before, written }
  }
  const updateCursor = () =>
    setCursor(panning ? 'grabbing' : pointerOverItem ? 'pointer' : null)
  const publishPan = (event: GraphInputPanLifecycleEvent) => {
    panning = event.phase === 'started'
    updateCursor()
    options.onPanLifecycle?.(event)
  }
  let rightPress: {
    readonly id: number
    readonly point: ScreenPoint
    pan?: PanState
    releaseMotion?: () => void
    menu?: MouseEvent
  } | null = null
  const pick = (point: ScreenPoint) =>
    host.pick === undefined ? renderer.pick(point) : host.pick(point)
  const publishMenu = (
    picked: PickResult<N, E> | null,
    nativeEvent: MouseEvent | KeyboardEvent,
    trigger: 'pointer' | 'keyboard'
  ) => {
    const event = contextMenuEventFromPick(picked, host.getViewport(), {
      trigger
    })
    if (event) options.onContextMenu?.({ ...event, nativeEvent })
  }
  const controller = createGraphInputController(host, renderer, {
    ...options,
    onPanLifecycle:
      options.cursorFeedback || options.onPanLifecycle ? publishPan : undefined,
    onHoverChange(picked) {
      pointerOverItem = picked?.type === 'node' || picked?.type === 'edge'
      updateCursor()
      options.onHoverChange?.(picked)
    },
    onClick(picked, input) {
      anchor =
        picked?.type === 'node' || picked?.type === 'edge'
          ? {
              type: picked.type,
              id: picked.type === 'node' ? picked.nodeId : picked.edgeId,
              point: picked.worldPoint
            }
          : null
      options.onClick?.(picked, input)
    },
    onLongPress:
      options.onLongPress || options.onContextMenu
        ? (picked, input) => {
            options.onLongPress?.(picked, input)
            if (!disposed && options.onContextMenu && input.nativeEvent) {
              graphTouchMenu = true
              publishMenu(picked, input.nativeEvent, 'pointer')
            }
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
  })
  const updates = hasGraphSource(host)
    ? createGraphSourceUpdates(host, controller, {
        initialGraph: options.initialGraph,
        onDeferredError: options.onDeferredGraphUpdateError
      })
    : undefined
  surface.style.touchAction = touchAction
  const point = (event: MouseEvent) => {
    const box = surface.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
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
      press.pan !== undefined ||
      press.menu !== undefined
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
      press.pan === undefined &&
      press.menu
    )
      publishMenu(pick(point(press.menu)), press.menu, 'pointer')
  }
  const moveRight = (at: ScreenPoint) => {
    const press = rightPress
    if (!press) return
    const policy = resolvePolicy()
    if (policy.pan === false) {
      finishRight('policy-changed')
      return
    }
    if (!press.pan) {
      if (isClickWithinDragThreshold(press.point, at, policy.dragThresholdPx))
        return
      host.setViewport(host.getViewport())
      if (rightPress !== press) return
      const initialPan = startPan({
        pointerId: press.id,
        screenPoint: press.point,
        viewport: host.getViewport()
      }).state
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
    const update = updatePan(press.pan, {
      pointerId: press.id,
      screenPoint: at
    })
    press.pan = update.state
    if (update.changed && update.viewport) {
      host.setViewport(update.viewport)
      options.onViewportChange?.(host.getViewport())
    }
  }
  const down = (event: PointerEvent) => {
    if (rightPress) return
    suppressRightMenu = false
    graphTouchMenu = false
    keyboardMenu = false
    if (
      options.rightButtonPan &&
      resolvePolicy().pan !== false &&
      captured.size === 0 &&
      !event.defaultPrevented &&
      event.isPrimary !== false &&
      event.pointerType === 'mouse' &&
      event.button === 2 &&
      isGraphInputTarget(surface, event.target)
    ) {
      rightPress = { id: event.pointerId, point: point(event) }
      try {
        surface.setPointerCapture?.(event.pointerId)
      } catch {
        rightPress = null
        return
      }
      if (options.focusOnPointerDown !== false)
        surface.focus?.({ preventScroll: true })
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
      keyboardMenu = false
      return
    }
    if ('pointerType' in event && event.pointerType === 'touch') {
      if (
        options.onContextMenu &&
        (graphTouchMenu || captured.size > 0) &&
        resolvePolicy().touchOwnership !== 'page'
      )
        event.preventDefault()
      return
    }
    if (event.button === 2 && (rightPress || suppressRightMenu)) {
      event.preventDefault()
      if (rightPress && !rightPress.pan) rightPress.menu = event
      else suppressRightMenu = false
      return
    }
    if (options.onContextMenu) publishMenu(pick(point(event)), event, 'pointer')
  }
  const menuKey = (event: KeyboardEvent) => {
    keyboardMenu = false
    if (
      event.target !== surface ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))
    )
      return
    keyboardMenu = true
    const focused = host.pickFocused?.()
    if (focused && focused.type !== 'miss') {
      publishMenu(focused, event, 'keyboard')
      return
    }
    const view = host.getViewport()
    if (anchor) {
      const at = worldToScreen(view, anchor.point)
      if (inside(at)) {
        const candidate = pick(at)
        if (
          (candidate?.type === 'node' &&
            anchor.type === 'node' &&
            candidate.nodeId === anchor.id) ||
          (candidate?.type === 'edge' &&
            anchor.type === 'edge' &&
            candidate.edgeId === anchor.id)
        ) {
          publishMenu(candidate, event, 'keyboard')
          return
        }
      }
    }
    const fallback = {
      x: Math.min(16, view.width / 2),
      y: Math.min(16, view.height / 2)
    }
    publishMenu(
      {
        type: 'canvas',
        screenPoint: fallback,
        worldPoint: screenToWorld(view, fallback)
      },
      event,
      'keyboard'
    )
  }
  const leave = () => controller.pointerLeave()
  const escape = (event: KeyboardEvent) => {
    if (!isGraphGestureEscape(event)) return
    if (rightPress) finishRight('escape')
    else if (!controller.cancelGesture('escape')) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const wheel = (event: WheelEvent) => {
    if (
      rightPress ||
      event.defaultPrevented ||
      !isGraphWheelTarget(surface, event.target)
    )
      return
    // Firefox can normalize legacy delta getters until deltaMode is read.
    const mode = event.deltaMode
    if (
      controller.wheel(point(event), event.deltaY, event.ctrlKey, {
        mode,
        pageHeight: surface.clientHeight
      })
    )
      event.preventDefault()
  }
  const doubleClick = (event: MouseEvent) => {
    if (
      !event.defaultPrevented &&
      isGraphInputTarget(surface, event.target) &&
      controller.doubleClick(point(event), event.shiftKey)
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
        setCursor(null)
        if (surface.style.touchAction === touchAction)
          surface.style.touchAction = previousTouchAction
      }
    }
  }
  return Object.assign(detach, {
    controller,
    updateGraph: (graph: RawGraph<N, E>, policy?: GraphSourceUpdatePolicy) =>
      disposed
        ? 'disposed'
        : (updates?.updateGraph(graph, policy) ?? 'unsupported-host')
  })
}
