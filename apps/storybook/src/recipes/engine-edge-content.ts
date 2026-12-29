import {
  attachGraphEdgeContent,
  attachGraphEdgeLine,
  createGraphEngine,
  startInitialLayout,
  type GraphEdgeContentHandle,
  type GraphEdgeContentItem,
  type GraphEdgeContentOptions,
  type GraphEdgeContentRenderOptions,
  type GraphEdgeLineItem,
  type GraphEdgeLineOptions,
  type GraphEdgeLineRenderOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'
import { createViewport } from '@graphspotlight/renderer'

interface Pipe {
  readonly litres: number
  readonly open: boolean
}

// Invented water pipes between reservoirs and districts.
const pipes: [source: string, target: string, litres: number][] = [
  ['North lake', 'Pumping station', 420],
  ['South lake', 'Pumping station', 380],
  ['Pumping station', 'Old town', 300],
  ['Pumping station', 'Harbor', 260],
  ['Pumping station', 'Hillside', 210]
]

const places: Record<string, [x: number, y: number]> = {
  'North lake': [0, 40],
  'South lake': [0, 220],
  'Pumping station': [260, 130],
  'Old town': [540, 0],
  Harbor: [560, 130],
  Hillside: [540, 260]
}

/** Own lines and buttons on them without React. The graphics card draws the rest. */
export function mountPipes(
  surface: HTMLElement,
  report: (text: string) => void
) {
  const renderer = createGraphRenderer<unknown, Pipe>({ renderer: 'webgl' })
  const edges = pipes.map(([source, target, litres]) => ({
    id: `${source} to ${target}`,
    source,
    target,
    label: `${litres} litres`,
    data: { litres, open: true }
  }))
  const nodes = Object.entries(places).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: { x, y }
  }))
  const engine = createGraphEngine<unknown, Pipe>({
    graph: { nodes, edges },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  const onlyLarge: GraphEdgeContentOptions<Pipe>['when'] = ({ data }) =>
    data!.litres >= 300
  const render = (element: HTMLElement, edge: GraphEdgeContentItem<Pipe>) => {
    const isOpen = edge.data!.open
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = isOpen ? edge.label : 'closed'
    button.ariaLabel = `${isOpen ? 'Close' : 'Open'} ${edge.id}`
    button.onclick = () => toggle(edge.id)
    element.replaceChildren(button)
  }
  const options: GraphEdgeContentRenderOptions<Pipe> = { render }
  const content: GraphEdgeContentHandle<typeof options> =
    attachGraphEdgeContent(engine, options)

  // Each line is a pipe with water in it. Closed ones are empty.
  const wide: GraphEdgeLineOptions<Pipe> = { minZoom: 0.15 }
  const pipeLines: GraphEdgeLineRenderOptions<Pipe> = {
    ...wide,
    render(group: SVGGElement, { path, data }: GraphEdgeLineItem<Pipe>) {
      const width = data!.litres / 40
      group.setAttribute('fill', 'none')
      group.replaceChildren(
        ...[
          { color: '#475569', size: width + 4 },
          { color: data!.open ? '#38bdf8' : '#e2e8f0', size: width }
        ].map(({ color, size }) => {
          const line = document.createElementNS(
            'http://www.w3.org/2000/svg',
            'path'
          )
          line.setAttribute('d', path)
          line.setAttribute('stroke', color)
          line.setAttribute('stroke-width', String(size))
          return line
        })
      )
    }
  }
  const lines = attachGraphEdgeLine(engine, pipeLines)

  function toggle(id: GraphEdgeContentItem['id']) {
    const pipe = engine.store.getEdge(id)!.data!
    engine.store.updateEdgeData(id, { ...pipe, open: !pipe.open })
    const open = engine.store.getEdges().filter(({ data }) => data!.open)
    report(`${open.length} pipes are open`)
  }

  return {
    showLarge: () => content.update({ ...options, when: onlyLarge }),
    destroy() {
      content()
      lines()
      input()
      engine.destroy()
    }
  }
}
