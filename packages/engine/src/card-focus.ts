import type { ViewportState } from '@graphspotlight/renderer'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'

/** Space between the edge of the graph and what the camera moves to. */
const MARGIN = 24

/**
 * The Tab key also reaches a button in a card that nobody can see. The camera
 * then moves just far enough to show the card, or the button if the card is
 * larger than the graph.
 *
 * @returns the new camera, or null if everything stays
 */
export function revealFocus(
  target: EventTarget | null,
  layer: HTMLElement | null,
  engine: Pick<GraphEngine<never, never>, 'getViewport' | 'setViewport'> | null
): ViewportState | null {
  const view = engine?.getViewport()
  if (!layer || !view || !(target instanceof HTMLElement)) return null
  // A press would move the card away from the pointer.
  if (!target.matches(':focus-visible') || target.matches(':active'))
    return null
  const card = target.closest<HTMLElement>(`[${CARD_ATTRIBUTE}]`)
  if (!card || !(card.offsetWidth > 0)) return null
  // The page can still show the last camera, so all of this is in graph units.
  const origin = layer.getBoundingClientRect()
  const scale = card.getBoundingClientRect().width / card.offsetWidth
  const { center, zoom } = view
  const width = view.width / zoom
  const height = view.height / zoom
  const margin = MARGIN / zoom
  const wayTo = (element: HTMLElement) => {
    const box = element.getBoundingClientRect()
    const left = (box.left - origin.left) / scale
    const top = (box.top - origin.top) / scale
    return {
      x: outside(left, box.width / scale, center.x - width / 2, width, margin),
      y: outside(top, box.height / scale, center.y - height / 2, height, margin)
    }
  }
  let way = wayTo(target)
  if (way.x === 0 && way.y === 0) return null
  if (
    card.offsetWidth + 2 * margin <= width &&
    card.offsetHeight + 2 * margin <= height
  )
    way = wayTo(card)
  return engine!.setViewport({
    center: { x: center.x + way.x, y: center.y + way.y }
  })
}

/** How far to move so that a span is inside the view with some space. */
function outside(
  from: number,
  size: number,
  start: number,
  room: number,
  margin: number
): number {
  if (from < start) return from - start - margin
  const over = from + size - (start + room)
  return over > 0 ? over + margin : 0
}
