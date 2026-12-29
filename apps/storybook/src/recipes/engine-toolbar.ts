import {
  attachGraphToolbar,
  createGraphEngine,
  startInitialLayout,
  type GraphToolbarHandle,
  type GraphToolbarOptions,
  type GraphToolbarTexts
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

// Invented tram stops.
const line = ['Harbor', 'Market', 'Theater', 'University', 'Zoo']

export function mountTram(
  surface: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: line.map((id) => ({ id, label: id })),
      edges: line.slice(1).map((target, index) => ({
        id: `${line[index]}-${target}`,
        source: line[index]!,
        target
      }))
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer, {
    policy: { regionSelection: { activation: 'shift', shape: 'rectangle' } }
  })

  // Children of the element come before the buttons.
  const element = surface.appendChild(document.createElement('div'))
  const title = element.appendChild(document.createElement('strong'))
  title.style.padding = '0 6px'
  const labels: GraphToolbarTexts = {
    toolbar: (stops) => `Actions for ${stops.length} stops`
  }
  const options: GraphToolbarOptions = {
    labels,
    items: (stops, graph) => [
      {
        label: 'Hide',
        // Draw an icon of your own, and clean up after it.
        icon(place) {
          place.textContent = '✕'
          return () => place.replaceChildren()
        },
        onSelect() {
          const nodeIds = stops.flatMap((stop) =>
            stop.type === 'node' ? [stop.node.id] : []
          )
          graph.hideItems({ nodeIds })
          report(`Hidden: ${nodeIds.join(', ')}`)
        }
      }
    ],
    onItemsChange: (stops) =>
      (title.textContent = stops.length > 1 ? String(stops.length) : ''),
    onError: (error) => report(String(error))
  }
  const toolbar: GraphToolbarHandle = attachGraphToolbar(
    element,
    engine,
    options
  )

  return {
    moveBelow: () => toolbar.update({ ...options, side: 'bottom' }),
    destroy() {
      toolbar()
      input()
      engine.destroy()
      element.remove()
    }
  }
}
