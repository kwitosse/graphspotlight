import type { RawGraph } from '@graphspotlight/core'
import type { GraphRenderer } from '@graphspotlight/renderer'
import {
  createGraphInputController,
  type GraphInputHost,
  type GraphInputController,
  type GraphInputControllerOptions,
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
  const controller = createGraphInputController(host, renderer, {
    ...options,
    onCapture(id, active) {
      if (active) surface.setPointerCapture?.(id)
      else if (surface.hasPointerCapture?.(id))
        surface.releasePointerCapture(id)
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
  const down = (event: PointerEvent) => {
    handleGraphPointerDown(
      surface,
      controller,
      input(event),
      () => event.preventDefault(),
      options.focusOnPointerDown
    )
  }
  const move = (event: PointerEvent) => {
    if (controller.pointerMove(input(event))) event.preventDefault()
  }
  const up = (event: PointerEvent) => {
    if (controller.pointerUp(input(event))) event.preventDefault()
  }
  const cancel = (event: PointerEvent) =>
    controller.pointerCancel(event.pointerId)
  const lostCapture = (event: PointerEvent) =>
    controller.pointerCancel(event.pointerId, 'lost-pointer-capture')
  const leave = () => controller.pointerLeave()
  const escape = (event: KeyboardEvent) => {
    if (isGraphGestureEscape(event) && controller.cancelGesture('escape')) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }
  const wheel = (event: WheelEvent) => {
    if (event.defaultPrevented || !isGraphWheelTarget(surface, event.target))
      return
    if (
      controller.wheel(point(event), event.deltaY, event.ctrlKey, {
        mode: event.deltaMode,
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
  let disposed = false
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
    try {
      controller.dispose()
    } finally {
      if (surface.style.touchAction === touchAction)
        surface.style.touchAction = previousTouchAction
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
