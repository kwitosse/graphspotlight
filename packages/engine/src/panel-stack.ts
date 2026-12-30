import { PANEL_ATTRIBUTE } from '@graphspotlight/renderer/internal'

/** Room between two panels that would cover each other, in CSS pixels. */
const GAP = 8
/** A panel moves only where at least this much of it stays inside the graph. */
const MIN_ROOM = 120

/** Moves a panel away from its edge. Its `top` or `bottom` reads it. */
const SHIFT = '--graphspotlight-shift'
/** The same length for `max-height`, one frame later. */
const TAKEN = '--graphspotlight-taken'
/** Lets the open list of a panel lie above the panels after it. */
const ORDER = '--graphspotlight-order'

/**
 * The place of a panel, for its inline style or stylesheet. Panels at the bottom
 * also stay above a timeline.
 *
 * @internal
 */
export const PANEL_TOP = `calc(12px + var(${SHIFT}, 0px))`
/** @internal */
export const PANEL_BOTTOM = `calc(12px + var(--graphspotlight-bottom, 0px) + var(${SHIFT}, 0px))`
/** Height of a panel that scrolls inside the graph. @internal */
export const PANEL_MAX_HEIGHT = `calc(100% - 24px - var(${TAKEN}, 0px))`
/** Above the details, so that an open list covers them. @internal */
export const LIST_PANEL_Z_INDEX = `calc(102 + var(${ORDER}, 0))`

interface Stack {
  /** Panels with the edge that they are at. */
  readonly panels: Map<HTMLElement, () => 'top' | 'bottom' | null>
  readonly observer: ResizeObserver | null
  frame: number
}

/** The panels of each graph, by the element that they are placed in. */
const stacks = new WeakMap<Element, Stack>()

interface Box {
  readonly left: number
  readonly right: number
  /** Distances from the edge of the panel. */
  readonly near: number
  readonly far: number
}

/**
 * Puts the panels of a graph below each other where they would cover each other.
 * The first one in the document keeps its place. A panel that the app has moved
 * with its own style stays there, and the others make room for it.
 *
 * `getEdge` returns null while the panel is not in a corner. Returns a function
 * that takes the panel out.
 *
 * @internal
 */
export function stackPanel(
  panel: HTMLElement,
  getEdge: () => 'top' | 'bottom' | null
): () => void {
  panel.setAttribute(PANEL_ATTRIBUTE, '')
  const frame = panel.offsetParent ?? panel.parentElement
  if (!frame) return () => {}
  let stack = stacks.get(frame)
  if (!stack) {
    const Observer = panel.ownerDocument.defaultView?.ResizeObserver
    stack = {
      panels: new Map(),
      observer: Observer ? new Observer(() => arrangePanels(frame)) : null,
      frame: 0
    }
    stacks.set(frame, stack)
    stack.observer?.observe(frame)
  }
  const { panels, observer } = stack
  panels.set(panel, getEdge)
  observer?.observe(panel)
  arrangePanels(frame)
  return () => {
    panels.delete(panel)
    observer?.unobserve(panel)
    for (const name of [SHIFT, TAKEN, ORDER]) panel.style.removeProperty(name)
    if (panels.size > 0) return arrangePanels(frame)
    observer?.disconnect()
    stacks.delete(frame)
  }
}

/** Arranges the panels around an element at once, before something measures it. */
export function arrangePanelsAround(element: Element): void {
  for (let frame: Element | null = element; frame; frame = frame.parentElement)
    if (stacks.has(frame)) return arrangePanels(frame)
}

function arrangePanels(frame: Element): void {
  const stack = stacks.get(frame)
  if (!stack) return
  const height = frame.clientHeight
  const panels = [...stack.panels.keys()].sort((a, b) =>
    a.compareDocumentPosition(b) & 4 /* DOCUMENT_POSITION_FOLLOWING */ ? -1 : 1
  )
  const placed: Record<'top' | 'bottom', Box[]> = { top: [], bottom: [] }
  panels.forEach((panel, index) => {
    const edge = stack.panels.get(panel)!()
    setLength(panel, SHIFT, 0)
    panel.style.setProperty(ORDER, String(panels.length - 1 - index))
    if (!edge || panel.offsetHeight === 0) return
    const read = (): Box => {
      const { offsetTop, offsetHeight, offsetLeft, offsetWidth } = panel
      const near =
        edge === 'top' ? offsetTop : height - offsetTop - offsetHeight
      return {
        left: offsetLeft,
        right: offsetLeft + offsetWidth,
        near,
        far: near + offsetHeight
      }
    }
    const box = read()
    const others = placed[edge].filter(
      ({ left, right }) => left < box.right && right > box.left
    )
    let shift = 0
    // Every step passes at least one of the others.
    for (let moved = true; moved;) {
      moved = false
      for (const { near, far } of others)
        if (box.near + shift < far + GAP && box.far + shift > near - GAP) {
          shift = far + GAP - box.near
          moved = true
        }
    }
    const room = height - box.near - shift
    if (shift > 0 && room >= Math.min(box.far - box.near, MIN_ROOM))
      setLength(panel, SHIFT, shift)
    placed[edge].push(shift > 0 ? read() : box)
  })
  // A changed height inside of the observer would make browsers report a loop.
  const view = frame.ownerDocument.defaultView
  view?.cancelAnimationFrame(stack.frame)
  stack.frame =
    view?.requestAnimationFrame(() => {
      for (const panel of stack.panels.keys())
        setLength(
          panel,
          TAKEN,
          parseFloat(panel.style.getPropertyValue(SHIFT)) || 0
        )
    }) ?? 0
}

function setLength(panel: HTMLElement, name: string, length: number): void {
  if (length > 0) panel.style.setProperty(name, `${length}px`)
  else panel.style.removeProperty(name)
}
