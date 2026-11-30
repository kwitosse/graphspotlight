import type { GraphRenderer } from '@graphspotlight/renderer'
import {
  createGraphInputController,
  type GraphInputHost,
  type GraphInputControllerOptions,
  type GraphPointerInput
} from './pointer-controller.js'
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

export function attachGraphInput<N, E>(
  surface: HTMLElement,
  host: GraphInputHost<N, E>,
  renderer: Pick<GraphRenderer<N, E>, 'pick'>,
  options: GraphInputControllerOptions<N, E> = {}
): () => void {
  const resolvePolicy = () =>
    typeof options.policy === 'function'
      ? options.policy()
      : (options.policy ?? {})
  const previousTouchAction = surface.style.touchAction
  const touchAction =
    resolvePolicy().touchOwnership === 'page' || resolvePolicy().touch === false
      ? 'auto'
      : 'none'
  surface.style.touchAction = touchAction
  const controller = createGraphInputController(host, renderer, {
    ...options,
    onCapture(id, active) {
      if (active) surface.setPointerCapture?.(id)
      else if (surface.hasPointerCapture?.(id))
        surface.releasePointerCapture(id)
      options.onCapture?.(id, active)
    }
  })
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
    if (controller.pointerDown(input(event))) event.preventDefault()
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
    if (!isGraphInputTarget(surface, event.target)) return
    const delta =
      event.deltaY *
      (event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? surface.clientHeight
          : 1)
    if (controller.wheel(point(event), delta, event.ctrlKey))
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
  return () => {
    if (disposed) return
    disposed = true
    surface.removeEventListener('dblclick', doubleClick)
    surface.removeEventListener('pointerdown', down)
    surface.removeEventListener('pointermove', move)
    surface.removeEventListener('pointerup', up)
    surface.removeEventListener('pointercancel', cancel)
    surface.removeEventListener('lostpointercapture', lostCapture)
    surface.removeEventListener('pointerleave', leave)
    surface.removeEventListener('wheel', wheel)
    surface.removeEventListener('keydown', escape, true)
    controller.dispose()
    if (surface.style.touchAction === touchAction)
      surface.style.touchAction = previousTouchAction
  }
}
