import { createGraphEngine, frameInitialGraph } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const saved = {
  nodes: [
    { id: 'Orders', label: 'Orders', position: { x: 4000, y: 2600 } },
    { id: 'Payments', label: 'Payments', position: { x: 4180, y: 2660 } }
  ],
  edges: [{ id: 'pays', source: 'Orders', target: 'Payments' }]
}

export function mountSavedServices(
  container: HTMLElement,
  onRender: (waiting: boolean) => void
) {
  const engine = createGraphEngine({
    graph: { nodes: [], edges: [] },
    renderer: new CanvasGraphRenderer()
  })
  engine.mount(container)
  // The graph is still empty, so this waits for the first nodes.
  const framing = frameInitialGraph(engine)
  engine.onLifecycle('render:after', () => onRender(framing.pending))
  return {
    load: () => engine.loadGraph(saved),
    dispose: () => engine.destroy()
  }
}
