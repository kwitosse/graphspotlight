import type { ColorScale, Options } from './model'
import type { Colors } from './theme'

/** Explains the colors of a view that the legend of the library cannot filter. */
export function renderKeys(
  legend: HTMLElement,
  { nodeColor, edgeColor }: Options,
  colors: Colors
): void {
  const { ownerDocument: document } = legend
  const key = (color: string, text: string, edge: boolean) => {
    const element = document.createElement('span')
    element.className = 'graphspotlight-key'
    const swatch = document.createElement('i')
    swatch.style.background = color
    if (edge) swatch.dataset.edge = ''
    element.append(swatch, text)
    return element
  }
  const part = (scale: ColorScale | null, edge: boolean): Node[] => {
    if (!scale) return []
    const title = document.createElement('strong')
    title.textContent = scale.title
    const items: Node[] = [title]
    if (scale.kind === 'categories')
      items.push(
        ...scale.labels.map((label, index) =>
          key(colors.groups[index]!, label, edge)
        )
      )
    else {
      const item = key(
        `linear-gradient(90deg, ${colors.range.join(', ')})`,
        scale.max,
        edge
      )
      ;(item.firstChild as HTMLElement).dataset.range = ''
      item.prepend(scale.min)
      items.push(item)
    }
    if (scale.other) items.push(key(colors.other, scale.other, edge))
    return items
  }
  legend.replaceChildren(...part(nodeColor, false), ...part(edgeColor, true))
}
