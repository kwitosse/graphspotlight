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
let paints = 0

async function open(x: number, zoom: number): Promise<void> {
  await loadLargeGraphTools()
  const nodes = Array.from({ length: 10_000 }, (_, index) => ({
    id: `n${index}`,
    label: `Node ${index}`,
    position: {
      x: ((index % COLUMNS) - COLUMNS / 2) * 60,
      y: (Math.floor(index / COLUMNS) - COLUMNS / 2) * 40
    },
    attributes: {
      [STYLE]: { radius: 8, fill: ['#2563eb', '#f97316', '#16a34a'][index % 3] }
    }
  }))
  const edges = nodes.slice(1, 3_000).map(({ id }, index) => ({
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
    renderer: new CanvasGraphRenderer(),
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
  paints: () => paints
}
declare global {
  interface Window {
    moving: typeof api
  }
}
window.moving = api
