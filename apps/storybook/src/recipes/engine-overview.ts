import {
  createGraphEngine,
  createGraphStructure,
  startInitialLayout,
  type GraphOverviewOptions,
  type GraphPresentation
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

// Invented pages of a handbook: 12 chapters with 40 pages each.
const nodes = Array.from({ length: 480 }, (_, id) => ({
  id,
  label: id % 40 === 0 ? `Chapter ${id / 40 + 1}` : `Page ${id}`,
  data: { chapter: Math.floor(id / 40) + 1 }
}))
const edges = nodes.map(({ id }) => ({
  source: id,
  target: id % 40 === 0 ? (id + 40) % nodes.length : id - (id % 40)
}))
type Page = (typeof nodes)[number]['data']

const overview: GraphOverviewOptions<Page> = {
  groupBy: [({ data }) => data && `Chapter ${data.chapter}`]
}

/** An overview of closed groups, for an app without a framework. */
export function mountHandbook(
  container: HTMLElement,
  report: (shown: number) => void
) {
  const renderer = new CanvasGraphRenderer<Page>()
  const engine = createGraphEngine<Page>({
    graph: { nodes, edges },
    renderer,
    overview,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })
  // Draws the boxes and buttons of the groups and remembers which are closed.
  let shown: GraphPresentation<Page>['viewGroups']
  const structure = createGraphStructure<Page>({
    onChange: sync,
    onCollapsedGroupsChange: () => {},
    onCollapsedNodesChange: () => {},
    onError: console.error
  })
  function sync() {
    const { viewGroups } = structure.update({})
    if (viewGroups === shown) return
    shown = viewGroups
    engine.setViewGroups(viewGroups)
    startInitialLayout(engine, { rearrange: true })
  }
  engine.mount(container)
  structure.update({})
  const removeStructure = structure.mount(engine, renderer)
  const removeInput = attachGraphInput(container, engine, renderer)
  const stop = engine.onLifecycle('layout:completed', () =>
    report(engine.viewSnapshot().nodes.length)
  )
  startInitialLayout(engine)

  return {
    /** Off: every page is drawn. */
    showChapters: (enabled: boolean) =>
      engine.setOverview(enabled ? overview : false),
    destroy() {
      stop()
      removeInput()
      removeStructure()
      engine.destroy()
    }
  }
}
