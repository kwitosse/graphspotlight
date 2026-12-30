import {
  attachGraphLayoutPicker,
  createGraphEngine,
  startInitialLayout,
  type GraphLayoutPickerHandle,
  type GraphLayoutPickerOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

/** An invented bus network with a list of layouts next to it. */
export function mountBuses(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const stops = ['Station', 'Market', 'School', 'Museum', 'Harbor', 'Park']
  const ring = stops.map((source, index) => ({
    id: `ring-${index}`,
    source,
    target: stops[(index + 1) % stops.length]!
  }))
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [...stops, 'Airport', 'Zoo', 'Lake'].map((id) => ({
        id,
        label: id
      })),
      edges: [
        ...ring,
        { id: 'fast', source: 'Station', target: 'Airport' },
        { id: 'zoo', source: 'Park', target: 'Zoo' },
        { id: 'lake', source: 'Zoo', target: 'Lake' }
      ]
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

  const options: GraphLayoutPickerOptions = {
    defaultOpen: true,
    layouts: ['circle', 'rings', 'top-down'],
    onChoiceChange: (choice) => report(choice ?? 'original'),
    onError: (error) => report(String(error))
  }
  const picker: GraphLayoutPickerHandle = attachGraphLayoutPicker(
    element,
    engine,
    options
  )
  return {
    async showRing() {
      await picker.setChoice('circle')
      report(`${picker.getChoice()} is ready`)
    },
    offerLess: () => picker.update({ ...options, layouts: ['circle'] }),
    destroy() {
      picker()
      input()
      engine.destroy()
    }
  }
}
