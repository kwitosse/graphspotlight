import type { GraphId, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  type SelectionStateInput
} from '@graphspotlight/interactions'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  type RenderThemeInput
} from '@graphspotlight/renderer'
import { colors } from '../../../shared/quick-start'

export function mountGraph(
  container: HTMLElement,
  graph: RawGraph,
  onEdgeSelection: (id: GraphId | undefined) => void,
  theme: RenderThemeInput = colors
) {
  const width = container.clientWidth
  const height = container.clientHeight
  if (!width || !height)
    throw new Error('Give the graph container a width and height.')

  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({ width, height }),
    layout: createCircularLayout({ preserveExistingPositions: true }),
    theme
  })
  const lifetime = new AbortController()
  let detachInput: (() => void) | undefined
  function dispose() {
    if (lifetime.signal.aborted) return
    lifetime.abort()
    try {
      detachInput?.()
    } finally {
      engine.destroy()
    }
  }
  function select(selection: SelectionStateInput) {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      ...selection
    })
    onEdgeSelection(selection.selectedEdgeIds?.[0])
  }
  try {
    engine.mount(container)
    engine.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize'))
        engine.fitToView({ padding: 24, extent: 'rendered' })
    })
    detachInput = attachGraphInput(container, engine, renderer, {
      onSelectionChange: select
    })
  } catch (error) {
    dispose()
    throw error
  }

  const draw = () =>
    engine.runLayout({
      fitToView: { padding: 24, extent: 'rendered' }
    })
  return {
    ready: draw(),
    load(next: RawGraph) {
      engine.loadGraph(next)
    },
    selectDependency(id: GraphId) {
      select({ selectedNodeIds: [], selectedEdgeIds: [id] })
    },
    dispose
  }
}
