import type { GraphData, Options } from './model'

const ICONS = {
  zoomIn: 'M8 3v10M3 8h10',
  zoomOut: 'M3 8h10',
  fit: 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4',
  arrange: 'M13 8a5 5 0 1 1-1.5-3.5M13 2v3h-3',
  table: 'M2 3h12v10H2zM2 6.5h12M6.5 6.5V13',
  image: 'M8 2v8M5 7l3 3 3-3M2.5 13.5h11'
}

export interface Actions {
  /** Buttons without an action are left out. */
  zoom(factor: number): void
  fit(): void
  arrange?(): void
  saveImage?(): void
  toggleTable(): void
}

export function createToolbar(document: Document, actions: Actions) {
  const bar = document.createElement('div')
  bar.className = 'graphspotlight-bar'
  // Notebooks bind single keys, for example to delete a cell.
  bar.addEventListener('keydown', (event) => event.stopPropagation())
  const place = (name: string) => {
    const element = document.createElement('div')
    element.className = `graphspotlight-${name}`
    return element
  }
  const search = place('search')
  const filter = place('filter')
  const path = place('path')
  const history = place('history')
  const count = document.createElement('span')
  count.className = 'graphspotlight-count'
  bar.append(search, count, history, filter, path)

  const button = (
    icon: keyof typeof ICONS,
    title: string,
    action: (() => void) | undefined
  ) => {
    const element = document.createElement('button')
    element.type = 'button'
    element.title = title
    element.setAttribute('aria-label', title)
    element.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>`
    if (action) {
      element.addEventListener('click', action)
      bar.append(element)
    }
    return element
  }
  button('zoomIn', 'Zoom in', () => actions.zoom(1.4))
  button('zoomOut', 'Zoom out', () => actions.zoom(1 / 1.4))
  button('fit', 'Show the whole graph', actions.fit)
  button('arrange', 'Arrange again', actions.arrange)
  const table = button('table', 'Table', actions.toggleTable)
  button('image', 'Save as PNG', actions.saveImage)

  return {
    element: bar,
    search,
    filter,
    path,
    history,
    showTable(isOpen: boolean) {
      table.setAttribute('aria-pressed', String(isOpen))
    },
    update({ nodes, edges }: GraphData, options: Options) {
      const { toolbar } = options
      bar.hidden = !toolbar
      bar.style.display = toolbar ? '' : 'none'
      table.style.display = options.table ? '' : 'none'
      const words = (value: number, one: string) =>
        `${value.toLocaleString('en')} ${value === 1 ? one : `${one}s`}`
      count.textContent = `${words(nodes.length, 'node')}, ${words(edges.length, 'edge')}`
    }
  }
}
