import { createGraphEngine, type NodeStyleRule } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

/** 150 survey answers. Similar ones lie close together and cover each other. */
function createAnswers() {
  const topics = [
    { name: 'Price', x: -110, y: -50, fill: '#2563eb' },
    { name: 'Delivery', x: 100, y: -70, fill: '#c2410c' },
    { name: 'Support', x: 10, y: 90, fill: '#15803d' }
  ]
  const nodes = Array.from({ length: 150 }, (_, index) => {
    const topic = topics[index % 3]!
    // A spiral, so that the middle of a topic is the most crowded.
    const angle = index * 0.8
    const distance = index * 0.42
    return {
      id: `a${index}`,
      label: `${topic.name} ${Math.floor(index / 3) + 1}`,
      position: {
        x: topic.x + Math.cos(angle) * distance,
        y: topic.y + Math.sin(angle) * distance
      },
      attributes: { 'graphora:style': { fill: topic.fill } }
    }
  })
  return { nodes, edges: [] }
}

export function mountCrowdedNodes(
  surface: HTMLElement,
  /** Largest size of a node on screen in CSS pixels, or undefined for none. */
  maxSize?: number
) {
  const rules = (maxSize?: number): { nodes: readonly NodeStyleRule[] } => ({
    nodes: [
      { id: 'largest-size', appearance: { node: { radius: 8, maxSize } } }
    ]
  })
  const engine = createGraphEngine({
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    styleRules: rules(maxSize),
    graph: createAnswers()
  })
  engine.mount(surface)
  engine.fitToView({ padding: 24 })
  return {
    limit: (next?: number) => engine.setStyleRules(rules(next)),
    closeUp: () => engine.setViewport({ center: { x: -110, y: -50 }, zoom: 5 }),
    overview: () => engine.fitToView({ padding: 24 }),
    destroy: () => engine.destroy()
  }
}
