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
  let views: GraphSavedViewsHandle = attachGraphSavedViews(
    element,
    engine,
    options
  )
  return {
    addExample() {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: ['Crane']
      })
      views.save('At the crane')
    },
    /** Visitors get the stored views and start with the first one. */
    publish() {
      const stored = JSON.stringify(views.getViews())
      views()
      const defaultViews: readonly GraphNamedView[] = JSON.parse(stored)
      views = attachGraphSavedViews(element, engine, {
        ...options,
        defaultViews,
        defaultViewId: defaultViews[0]?.id,
        readOnly: true
      })
      const size = JSON.stringify(defaultViews.map(({ view }) => view)).length
      report(`${defaultViews.length} views in ${size} characters`)
    },
    openLast() {
      const last = views.getViews().at(-1)
      if (last) views.open(last.id)
    },
    editAgain: () => views.update({ ...options, readOnly: false }),
    startOver: () => views.setViews([]),
    destroy() {
      views()
      input()
      engine.destroy()
    }
  }
}
