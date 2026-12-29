import {
  attachGraphNotes,
  createGraphEngine,
  startInitialLayout,
  type GraphNotesHandle,
  type GraphNotesOptions
} from '@graphspotlight/engine'
import {
  attachGraphDrawing,
  attachGraphInput
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createViewport,
  type GraphNoteType
} from '@graphspotlight/renderer'

const types: readonly GraphNoteType[] = [
  { id: 'repair', name: 'Repair', color: '#b45309' },
  { id: 'wish', name: 'Wish', color: '#6d28d9' }
]

/** Drawings and notes in one registry. The bicycle is invented. */
export function mountBicycle(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: ['Frame', 'Front wheel', 'Rear wheel', 'Brakes', 'Chain'].map(
        (id) => ({ id, label: id })
      ),
      edges: [
        { id: 'a', source: 'Frame', target: 'Front wheel' },
        { id: 'b', source: 'Frame', target: 'Rear wheel' },
        { id: 'c', source: 'Rear wheel', target: 'Chain' },
        { id: 'd', source: 'Front wheel', target: 'Brakes' }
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

  const notes = createGraphAnnotations({
    version: 1,
    annotations: [
      {
        id: 'worn',
        text: 'The pads are worn.',
        anchor: { type: 'node', id: 'Brakes' },
        screenOffset: { x: 0, y: -56 },
        type: 'repair'
      }
    ]
  })
  // The drawing tools need the layer, so the app makes it and the list shares it.
  const layer = createGraphAnnotationLayer({
    id: 'notes',
    registry: notes,
    sourceContext: () => ({
      source: engine.snapshot(),
      view: engine.viewSnapshot()
    }),
    types,
    numbers: true
  })
  renderer.addLayer(layer)
  const drawing = attachGraphDrawing(surface, {
    engine,
    renderer,
    layer,
    annotations: notes
  })
  const input = attachGraphInput(surface, engine, renderer)

  const options: GraphNotesOptions = {
    notes,
    types,
    layer,
    author: 'Lee',
    defaultOpen: true,
    onError: (error) => report(String(error))
  }
  const list: GraphNotesHandle = attachGraphNotes(element, engine, options)
  notes.subscribe(({ annotations }) =>
    report(
      `${annotations.filter(({ state }) => state === 'done').length} of ${annotations.length} done`
    )
  )
  return {
    draw: () => drawing.setTool('ellipse'),
    show: () => list.goTo('worn'),
    addToChain: () => list.add({ type: 'node', id: 'Chain' }),
    readOnly: () => list.update({ ...options, readOnly: true }),
    destroy() {
      list()
      drawing.dispose()
      input()
      engine.destroy()
    }
  }
}
