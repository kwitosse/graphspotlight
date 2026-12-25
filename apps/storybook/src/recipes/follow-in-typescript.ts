import {
  createGraphEngine,
  createNewNodeFollower,
  type GraphNewNodeFollower
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

/** Draws a chain of deliveries and keeps every new one in view. */
export function mountDeliveries(
  host: HTMLElement,
  onViewportChange: () => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 0, label: 'Stop 1', position: { x: 0, y: 0 } }] },
    renderer,
    viewport: createViewport({ zoom: 1 })
  })
  engine.mount(host)

  const follower: GraphNewNodeFollower = createNewNodeFollower(engine)
  follower.update({ maxZoom: 1.5 })
  const detachInput = attachGraphInput(host, engine, renderer, {
    // Only the app knows that a person moved the camera.
    onViewportChange() {
      follower.pause()
      onViewportChange()
    }
  })

  let count = 1
  return {
    add() {
      const position = { x: count * 140, y: 0 }
      engine.store.addNode({ id: count, label: `Stop ${count + 1}`, position })
      engine.store.addEdge({ source: count - 1, target: count })
      count++
    },
    follow() {
      const lastStop = engine.getFitViewport({ nodeIds: [count - 1] })
      engine.animateViewport(lastStop, { durationMs: 300 })
      follower.resume()
    },
    dispose() {
      follower.dispose()
      detachInput()
      engine.destroy()
    }
  }
}
