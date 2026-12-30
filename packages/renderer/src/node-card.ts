/** Marks the element around a node that the app draws as HTML. */
export const CARD_ATTRIBUTE = 'data-graphspotlight-card'
/** Marks an element that lies over the graph and belongs to no item. */
export const PANEL_ATTRIBUTE = 'data-graphspotlight-panel'
const CARD_CONTROLS =
  'a[href],button,input,textarea,select,label,summary,audio,video,iframe,[contenteditable]:not([contenteditable="false"]),[data-graphspotlight-control]'

/** A node drawn as HTML behaves like a drawn node, except for its controls. */
export function isCardTarget(
  surface: HTMLElement,
  element: Element | null
): boolean {
  const card = element?.closest?.(`[${CARD_ATTRIBUTE}]`)
  if (!card || !surface.contains(card)) return false
  const control = element!.closest(CARD_CONTROLS)
  return control === null || !card.contains(control)
}
