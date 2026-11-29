import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createCircularLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { graph } from '../shared/graph'

const container = document.querySelector<HTMLElement>('#graph')!
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  layout: createCircularLayout()
})
engine.mount(container)
attachGraphInput(container, engine, renderer)
await engine.runLayout({ fitToView: { padding: 32 } })
document.body.dataset.ready = 'true'
