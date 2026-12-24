import type { ScreenPoint } from './viewport.js'

/**
 * Converts the page position of a mouse, pointer or wheel event to the
 * `ScreenPoint` that `pick` and `screenToWorld` expect. `surface` is the
 * element the graph is mounted in. Its padding, border and any CSS scale of
 * the page around it are taken into account; a CSS rotation is not.
 */
export function graphScreenPoint(
  surface: HTMLElement,
  event: { readonly clientX: number; readonly clientY: number }
): ScreenPoint {
  const box = surface.getBoundingClientRect()
  const x = cssScale(box.width, surface.offsetWidth)
  const y = cssScale(box.height, surface.offsetHeight)
  let { left, top } = box
  for (
    let child = surface.firstElementChild;
    child;
    child = child.nextElementSibling
  )
    if (child.hasAttribute('data-graphora-renderer')) {
      ;({ left, top } = child.getBoundingClientRect())
      break
    }
  return { x: (event.clientX - left) / x, y: (event.clientY - top) / y }
}

function cssScale(drawn: number, layout: number): number {
  // The layout size is a whole number, so a small difference is no scale.
  return drawn > 0 && layout > 0 && Math.abs(drawn - layout) > 1
    ? drawn / layout
    : 1
}
