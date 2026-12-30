import {
  attachGraphSavedViews,
  createGraphEngine,
  startInitialLayout,
  type GraphNamedView,
  type GraphSavedViewsHandle,
  type GraphSavedViewsOptions
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

/** A tour through an invented harbor, with views that nobody can change. */
export function mountHarbor(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: ['Lighthouse', 'Pier', 'Crane', 'Warehouse', 'Railway'].map(
        (id) => ({ id, label: id })
      ),
      edges: [
        { id: 'a', source: 'Lighthouse', target: 'Pier' },
        { id: 'b', source: 'Pier', target: 'Crane' },
        { id: 'c', source: 'Crane', target: 'Warehouse' },
        { id: 'd', source: 'Warehouse', target: 'Railway' }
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

  const options: GraphSavedViewsOptions = {
    defaultOpen: true,
    onViewsChange: (views: readonly GraphNamedView[]) =>
      report(`${views.length} views`),
    onError: (error) => report(String(error))
  }
  const views: GraphSavedViewsHandle = attachGraphSavedViews(
    element,
    engine,
    options
  )
  return {
    /** An author saves the stops. Visitors only open them. */
    publish() {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: ['Crane']
      })
      views.save('At the crane')
      views.update({ ...options, readOnly: true })
    },
    destroy() {
      views()
      input()
      engine.destroy()
    }
  }
}
