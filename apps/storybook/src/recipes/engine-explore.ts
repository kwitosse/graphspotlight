import {
  attachGraphContextMenu,
  attachGraphDetails,
  attachGraphFilter,
  attachGraphSearch,
  createGraphEngine,
  startInitialLayout,
  type GraphContextMenuOptions,
  type GraphDetailsOptions,
  type GraphFilterOptions,
  type GraphSearchControlOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Line {
  stops: number
}

// An invented tram network. The edges carry the name of the line.
const stops = ['Harbor', 'Market', 'Museum', 'Station', 'Park', 'Airport']
const lines: Record<string, string[]> = {
  'Line 1': ['Harbor', 'Market', 'Station', 'Airport'],
  'Line 2': ['Museum', 'Market', 'Park']
}

/** The controls behind the React components, for an app without React. */
export function mountTrams(
  surface: HTMLElement,
  elements: {
    search: HTMLElement
    filter: HTMLElement
    details: HTMLElement
  },
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<Line, { line: string }>()
  const engine = createGraphEngine<Line, { line: string }>({
    graph: {
      nodes: stops.map((id) => ({
        id,
        label: id,
        data: {
          stops: Object.values(lines).filter((line) => line.includes(id)).length
        }
      })),
      edges: Object.entries(lines).flatMap(([line, names]) =>
        names.slice(1).map((target, index) => ({
          id: `${line}-${target}`,
          source: names[index]!,
          target,
          data: { line }
        }))
      )
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  const search: GraphSearchControlOptions<Line> = {
    onResult: (item) => report(item.type === 'node' ? item.node.label! : '')
  }
  const filter: GraphFilterOptions<Line, { line: string }> = {
    facets: [{ label: 'Line', edgeValue: ({ data }) => data?.line }]
  }
  const details: GraphDetailsOptions<Line> = { position: 'top-right' }
  const menu: GraphContextMenuOptions<Line> = {
    items: (target) =>
      target.type === 'node'
        ? [
            {
              label: 'Travel from here',
              onSelect: () => report(`From ${target.node.label}`)
            }
          ]
        : []
  }

  const controls = [
    attachGraphSearch(elements.search, engine, search),
    attachGraphFilter(elements.filter, engine, filter),
    attachGraphDetails(elements.details, engine, details),
    attachGraphContextMenu(engine, menu)
  ]
  return () => {
    for (const remove of controls) remove()
    input()
    engine.destroy()
  }
}
