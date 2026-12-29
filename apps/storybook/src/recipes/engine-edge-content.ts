import {
  attachGraphEdgeContent,
  createGraphEngine,
  startInitialLayout,
  type GraphEdgeContentHandle,
  type GraphEdgeContentItem,
  type GraphEdgeContentOptions,
  type GraphEdgeContentRenderOptions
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

/** The same content on lines that the graphics card draws, without React. */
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
  const nodes = [...new Set(pipes.flatMap(([a, b]) => [a, b]))].map((id) => ({
    id,
    label: id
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
      input()
      engine.destroy()
    }
  }
}
