/** Only the container or its own Canvas may start an editing gesture. */
export function isEditingTarget(
  container: HTMLElement,
  target: EventTarget | null
): boolean {
  if (target === container) return true
  // An iframe or popup has its own HTMLCanvasElement class.
  const element = target as Element | null
  return element?.localName === 'canvas' && element.parentElement === container
}

/** On macOS the browser reports a primary press before the context menu. */
export function isMacContextPress(
  container: HTMLElement,
  event: PointerEvent
): boolean {
  return (
    event.pointerType === 'mouse' &&
    event.ctrlKey &&
    container.ownerDocument?.defaultView?.navigator?.platform.startsWith(
      'Mac'
    ) === true
  )
}
