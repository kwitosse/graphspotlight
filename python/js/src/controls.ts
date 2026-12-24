import { OTHER, PALETTE, RANGE, type Mode } from './theme'
import type { ColorScale, GraphData, Options } from './model'

const ICONS = {
  zoomIn: 'M8 3v10M3 8h10',
  zoomOut: 'M3 8h10',
  fit: 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4',
  arrange: 'M13 8a5 5 0 1 1-1.5-3.5M13 2v3h-3',
  image: 'M8 2v8M5 7l3 3 3-3M2.5 13.5h11'
}

export interface Actions {
  zoom(factor: number): void
  fit(): void
  arrange(): void
  saveImage(): void
  /** Selects the first node with this name and brings it into view. */
  find(name: string): boolean
}

export function createToolbar(document: Document, actions: Actions) {
  const bar = document.createElement('div')
  bar.className = 'graphspotlight-bar'
  const search = document.createElement('input')
  search.type = 'search'
  search.placeholder = 'Find a node'
  search.setAttribute('aria-label', 'Find a node')
  const run = () => {
    const name = search.value.trim()
    search.setAttribute('aria-invalid', String(!!name && !actions.find(name)))
  }
  search.addEventListener('change', run)
  search.addEventListener('input', () => search.removeAttribute('aria-invalid'))
  // Notebooks bind single keys, for example to delete a cell.
  bar.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.key === 'Enter' && event.target === search) run()
  })
  const count = document.createElement('span')
  count.className = 'graphspotlight-count'
  bar.append(search, count)

  const button = (
    icon: keyof typeof ICONS,
    title: string,
    action: () => void
  ) => {
    const element = document.createElement('button')
    element.type = 'button'
    element.title = title
    element.setAttribute('aria-label', title)
    element.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>`
    element.addEventListener('click', action)
    bar.append(element)
  }
  button('zoomIn', 'Zoom in', () => actions.zoom(1.4))
  button('zoomOut', 'Zoom out', () => actions.zoom(1 / 1.4))
  button('fit', 'Show the whole graph', actions.fit)
  button('arrange', 'Arrange again', actions.arrange)
  button('image', 'Save as PNG', actions.saveImage)

  return {
    element: bar,
    update({ nodes, edges }: GraphData, { toolbar }: Options) {
      bar.hidden = !toolbar
      bar.style.display = toolbar ? '' : 'none'
      const words = (value: number, one: string) =>
        `${value.toLocaleString('en')} ${value === 1 ? one : `${one}s`}`
      count.textContent = `${words(nodes.length, 'node')}, ${words(edges.length, 'edge')}`
    }
  }
}

export function renderLegend(
  legend: HTMLElement,
  { nodeColor, edgeColor }: Options,
  mode: Mode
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
          key(PALETTE[mode][index]!, label, edge)
        )
      )
    else {
      const item = key(
        `linear-gradient(90deg, ${RANGE[mode].join(', ')})`,
        scale.max,
        edge
      )
      ;(item.firstChild as HTMLElement).dataset.range = ''
      item.prepend(scale.min)
      items.push(item)
    }
    if (scale.other) items.push(key(OTHER[mode], scale.other, edge))
    return items
  }
  legend.replaceChildren(...part(nodeColor, false), ...part(edgeColor, true))
}
