// Runs in the browser: a graph that moves as a picture.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

const host = document.querySelector<HTMLElement>('#graph')!
const COLUMNS = 100
let engine: GraphEngine
let renderer: CanvasGraphRenderer
let paints = 0

async function open(x: number, zoom: number, count = 10_000): Promise<void> {
  await loadLargeGraphTools()
  const nodes = Array.from({ length: count }, (_, index) => ({
    id: `n${index}`,
    label: `Node ${index}`,
    position: {
      x: ((index % COLUMNS) - COLUMNS / 2) * 60,
      y: (Math.floor(index / COLUMNS) - count / COLUMNS / 2) * 40
    },
    attributes: {
      [STYLE]: { radius: 8, fill: ['#2563eb', '#f97316', '#16a34a'][index % 3] }
    }
  }))
  const edges = nodes.slice(1, count * 0.3).map(({ id }, index) => ({
    id: `e${index}`,
    source: `n${index}`,
    target: id
  }))
  // Each exact paint and each new picture draws thousands of names.
  let texts = 0
  const { fillText } = CanvasRenderingContext2D.prototype
  CanvasRenderingContext2D.prototype.fillText = function (...text) {
    if (texts++ === 0) queueMicrotask(() => (paints++, (texts = 0)))
    fillText.apply(this, text)
  }
  engine = createGraphEngine({
    graph: { nodes, edges },
    renderer: (renderer = new CanvasGraphRenderer()),
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x, y: 0 },
      zoom,
      minZoom: 0.01,
      maxZoom: 10
    }
  })
  engine.mount(host)
}

const api = {
  open,
  move: (x: number, zoom: number) =>
    engine.setViewport({ center: { x, y: 0 }, zoom }),
  /** The clock of the page tells that each frame of a move took this long. */
  async paintsAt(frameMs: number): Promise<number> {
    let now = performance.now()
    performance.now = () => now
    const before = paints
    for (let step = 1; step <= 20; step++) {
      now += frameMs
      api.move(step * 3, 1)
      await new Promise(requestAnimationFrame)
    }
    delete (performance as { now?: unknown }).now
    return paints - before
  },
  paints: () => paints,
  hover: (id: string | null) =>
    engine.setInteractionState({ hoveredNodeId: id }),
  /** Moves a node while the camera rests. */
  put: (id: string, x: number, y: number) =>
    engine.updateNodePosition(id, { x, y }),
  /** The drawn names of the nodes n0 to n<count>, in the pixels of the page. */
  names: (count: number) =>
    Array.from({ length: count }, (_, index) =>
      renderer.getItemLabels({ type: 'node', id: `n${index}` })
    ).flat()
}
declare global {
  interface Window {
    moving: typeof api
  }
}
window.moving = api
