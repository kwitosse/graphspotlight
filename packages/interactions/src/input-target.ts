import {
  CARD_ATTRIBUTE,
  PANEL_ATTRIBUTE,
  graphScreenPoint,
  isCardTarget
} from '@graphspotlight/renderer/internal'
import type { ScreenPoint } from '@graphspotlight/renderer'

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

export const LIST_ATTRIBUTE = 'data-graphspotlight-item-list'

/**
 * True when a key press belongs to the graph: its surface or its item list.
 *
 * @internal
 */
export function isGraphKeyTarget(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (target === surface) return true
  const element = target as Element | null
  return (
    element?.parentElement === surface && element.hasAttribute(LIST_ATTRIBUTE)
  )
}

/**
 * What lies under a pointer that has not moved since `event`: a point of the
 * graph, something that covers the graph, or a layer that keeps the hover, such
 * as a tooltip.
 */
export function underPointer(
  surface: HTMLElement,
  event: MouseEvent
): ScreenPoint | 'covered' | 'layer' {
  const root = surface.getRootNode?.() as
    Partial<DocumentOrShadowRoot> | undefined
  const top = root?.elementFromPoint?.(event.clientX, event.clientY)
  // A page without layout, as in a test, cannot tell.
  if (!top) return graphScreenPoint(surface, event)
  if (!surface.contains(top) || top.closest(`[${PANEL_ATTRIBUTE}]`) !== null)
    return 'covered'
  // A button in a card still belongs to the node of the card.
  return isGraphInputTarget(surface, top) || top.closest(`[${CARD_ATTRIBUTE}]`)
    ? graphScreenPoint(surface, event)
    : 'layer'
}

/**
 * The element inside a card or layer that the browser would scroll with this
 * wheel event, or null when nothing there can move further in its direction.
 */
export function scrollerInside(
  surface: HTMLElement,
  event: WheelEvent
): Element | null {
  const target = event.target as Element | null
  if (!target?.closest?.(`[${CARD_ATTRIBUTE}],[data-graphora-layer]`))
    return null
  const { deltaX, deltaY } = event
  // Firefox reports the wheel with Shift as vertical and scrolls sideways.
  const isVertical = !event.shiftKey && Math.abs(deltaY) >= Math.abs(deltaX)
  const delta = isVertical ? deltaY : deltaX || deltaY
  if (!delta) return null
  // The path also reaches into web components.
  for (const part of event.composedPath()) {
    if (part === surface) break
    const element = part as Element
    const room = isVertical
      ? element.scrollHeight - element.clientHeight
      : element.scrollWidth - element.clientWidth
    // Rounded sizes can differ by one pixel without anything to scroll.
    if (!(room > 1)) continue
    const style = surface.ownerDocument.defaultView!.getComputedStyle(element)
    if (!/auto|scroll/.test(isVertical ? style.overflowY : style.overflowX))
      continue
    const from = isVertical
      ? element.scrollTop
      : element.scrollLeft + (style.direction === 'rtl' ? room : 0)
    if (delta < 0 ? from >= 1 : from <= room - 1) return element
  }
  return null
}
