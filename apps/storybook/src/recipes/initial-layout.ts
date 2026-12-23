import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export function mountServices(container: HTMLElement) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: ['Gateway', 'Orders', 'Payments'].map((id) => ({ id, label: id })),
      edges: [
        { id: 'a', source: 'Gateway', target: 'Orders', directed: true },
        { id: 'b', source: 'Orders', target: 'Payments', directed: true }
      ]
    }
  })
  engine.mount(container)
  const detach = attachGraphInput(container, engine, renderer)
  return {
    /** Returns undefined once the nodes have positions. */
    arrange: () => startInitialLayout(engine)?.finished,
    places: () =>
      new Set(
        engine.snapshot().nodes.map(({ position }) => JSON.stringify(position))
      ).size,
    dispose() {
      detach()
      engine.destroy()
    }
  }
}
