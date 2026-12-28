import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createSelectionState,
  selectionToInteractionRenderState
} from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { describe, graph } from './graph'
import './style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector<HTMLElement>('#details')!

const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  layout: createHierarchicalLayout({ nodeSpacing: 100 })
})
engine.mount(container)

const detach = attachGraphInput(container, engine, renderer, {
  onSelectionChange(selection) {
    // The second argument keeps highlighted neighbors, if you turn them on.
    engine.setInteractionState(
      selectionToInteractionRenderState(
        createSelectionState(selection),
        engine.getInteractionState()
      )
    )
    details.textContent = describe(selection.selectedNodeIds)
  }
})
void engine.runLayout({ fitToView: { padding: 32, extent: 'rendered' } })

// Release the canvas and its listeners when Vite replaces this module.
import.meta.hot?.dispose(() => {
  detach()
  engine.destroy()
})
