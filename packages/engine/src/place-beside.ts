import type { Point } from '@graphspotlight/core'
import { graphScreenPoint } from '@graphspotlight/renderer/internal'

import type { GraphItemBounds } from './item-place.js'

/** Where a popover sits next to its item. */
export type GraphPopoverSide = 'top' | 'right' | 'bottom' | 'left'

/** Room between the item and the panel. */
const GAP = 10
/** Room between the panel and the edge of the graph. */
export const MARGIN = 8

/** Moves an element of the graph to a point in the graph. */
export function moveInGraph(
  element: HTMLElement,
  surface: HTMLElement,
  point: Point
): void {
  // The element may sit in another positioned element, so measure where it is.
  const box = element.getBoundingClientRect()
  const from = graphScreenPoint(surface, {
    clientX: box.left,
    clientY: box.top
  })
  const [, x = 0, y = 0] =
    /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/
      .exec(element.style.transform)
      ?.map(Number) ?? []
  const moveX = Math.round(point.x - from.x + x)
  const moveY = Math.round(point.y - from.y + y)
  element.style.transform = `translate(${moveX}px, ${moveY}px)`
}

/**
 * Finds the top left corner of a box next to an item. It never covers the item
 * or its labels while one side has room for it.
 */
export function placeBeside(
  {
    bounds,
    labels
  }: {
    readonly bounds: GraphItemBounds
    readonly labels: readonly { readonly bounds: GraphItemBounds }[]
  },
  size: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
  side: GraphPopoverSide = 'top'
): { readonly x: number; readonly y: number } {
  const all = [bounds, ...labels.map((label) => label.bounds)]
  const box = {
    left: Math.min(...all.map(({ left }) => left)),
    top: Math.min(...all.map(({ top }) => top)),
    right: Math.max(...all.map(({ right }) => right)),
    bottom: Math.max(...all.map(({ bottom }) => bottom))
  }
  const room: Record<GraphPopoverSide, number> = {
    top: box.top - size.height,
    bottom: view.height - box.bottom - size.height,
    left: box.left - size.width,
    right: view.width - box.right - size.width
  }
  const order: readonly GraphPopoverSide[] =
    side === 'top' || side === 'bottom'
      ? [side, side === 'top' ? 'bottom' : 'top', 'right', 'left']
      : [side, side === 'right' ? 'left' : 'right', 'top', 'bottom']
  const chosen =
    order.find((candidate) => room[candidate] >= GAP + MARGIN) ??
    order.reduce((a, b) => (room[b] > room[a] ? b : a))
  const inside = (at: number, length: number, limit: number) =>
    Math.max(MARGIN, Math.min(at, limit - MARGIN - length))
  const x =
    chosen === 'left'
      ? box.left - GAP - size.width
      : chosen === 'right'
        ? box.right + GAP
        : (bounds.left + bounds.right - size.width) / 2
  const y =
    chosen === 'top'
      ? box.top - GAP - size.height
      : chosen === 'bottom'
        ? box.bottom + GAP
        : (bounds.top + bounds.bottom - size.height) / 2
  return {
    x: inside(x, size.width, view.width),
    y: inside(y, size.height, view.height)
  }
}
