import type { ResolvedTheme } from '@graphspotlight/renderer'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

const SVG = 'http://www.w3.org/2000/svg'

/** Draws path data on a 24 x 24 grid in the color of the text. */
export function drawPath(
  document: Document,
  path: string,
  size: number
): SVGSVGElement {
  const picture = document.createElementNS(SVG, 'svg')
  picture.setAttribute('viewBox', '0 0 24 24')
  picture.setAttribute('width', String(size))
  picture.setAttribute('height', String(size))
  picture.setAttribute('fill', 'currentColor')
  const shape = document.createElementNS(SVG, 'path')
  shape.setAttribute('d', path)
  picture.append(shape)
  return picture
}

/** The color of an action that destroys something. */
export const dangerColor = (theme: ResolvedTheme): string =>
  renderColorScheme(theme) === 'dark' ? '#ff8a7d' : '#a01818'
