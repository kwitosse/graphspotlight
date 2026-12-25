/**
 * Focuses an element that was pressed with a pointer.
 *
 * Browsers draw their focus ring on elements that a script focuses, even after
 * a mouse press. The ring stays away until the next key press, so people who
 * use the keyboard still see it. A focus style of the application is kept.
 *
 * @hidden
 */
export function focusFromPointer(element: HTMLElement): void {
  element.focus?.({ preventScroll: true })
  const view = element.ownerDocument?.defaultView
  // Only the default ring of a browser has this style.
  if (view?.getComputedStyle?.(element).outlineStyle !== 'auto') return
  const { style } = element
  const own = style.getPropertyValue('outline-style')
  const priority = style.getPropertyPriority('outline-style')
  style.setProperty('outline-style', 'none')
  const show = () => {
    element.removeEventListener('keydown', onKey, true)
    element.removeEventListener('blur', show)
    if (style.getPropertyValue('outline-style') === 'none')
      style.setProperty('outline-style', own, priority)
  }
  const onKey = ({ key }: KeyboardEvent) => {
    // Held together with a mouse press, for example to select more nodes.
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(key)) show()
  }
  element.addEventListener('keydown', onKey, true)
  element.addEventListener('blur', show)
}
