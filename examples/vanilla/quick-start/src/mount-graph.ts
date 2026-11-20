import type { GraphId, RawGraph } from '@graphora/core'
import { createGraphEngine } from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import { createCircularLayout } from '@graphora/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import { colors } from '../../../shared/quick-start'

export function mountGraph(
  container: HTMLElement,
  graph: RawGraph,
  onNodeClick: (id: GraphId) => void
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
    theme: colors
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
  try {
    engine.mount(container)
    detachInput = attachGraphInput(container, engine, renderer, {
      onClick(pick) {
        if (pick?.type === 'node') onNodeClick(pick.nodeId)
      }
    })
  } catch (error) {
    dispose()
    throw error
  }

  const draw = () =>
    engine.runLayout({
      fitToView: { padding: 40 }
    })
  return {
    ready: draw(),
    async load(next: RawGraph) {
      engine.loadGraph(next)
      await draw()
    },
    dispose
  }
}
