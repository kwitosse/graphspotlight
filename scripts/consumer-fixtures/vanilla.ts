/* global document, window */
import { createGraphEngine } from '@graphspotlight/engine'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { graph, theme } from './graph.js'
import { inspect } from './probe.js'
import './style.css'

const element = document.querySelector<HTMLDivElement>('#graph')!
const layout = createBrowserWorkerForceLayout({ seed: 82, iterations: 24 })
let engine: ReturnType<typeof createGraphEngine> | null = createGraphEngine({
  graph,
  layout,
  theme,
  renderer: new CanvasGraphRenderer(),
  viewport: createViewport({
    width: element.clientWidth,
    height: element.clientHeight
  })
})
engine.mount(element)
window.consumerFixture = {
  read: () => inspect(engine),
  dispose() {
    const previous = engine
    engine = null
    previous?.destroy()
    layout.dispose()
  }
}
window.addEventListener('pagehide', () => window.consumerFixture.dispose(), {
  once: true
})
void engine
  .runLayout({ fitToView: { padding: 48 } })
  .catch((error: unknown) => {
    element.dataset.error =
      error instanceof Error ? error.message : 'Layout failed'
  })
