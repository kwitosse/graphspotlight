// Runs in the browser: nodes that stop to grow while people zoom in.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  createCanvasRingVisual,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

const host = document.querySelector<HTMLElement>('#graph')!
const COLUMNS = 30
let engine: GraphEngine

export interface LargestSizeOptions {
  readonly backend: 'canvas' | 'webgl'
  readonly zoom: number
  readonly nodes: number
  /** Rings of the app in place of every second node. */
  readonly own?: boolean
}

const shapes = ['circle', 'square', 'hexagon', 'diamond', 'pill'] as const

async function open(options: LargestSizeOptions): Promise<void> {
  await loadLargeGraphTools()
  const nodes = Array.from({ length: options.nodes }, (_, index) => ({
    id: `n${index}`,
    position: {
      x: ((index % COLUMNS) - COLUMNS / 2) * 46 + (index % 7),
      y: (Math.floor(index / COLUMNS) - options.nodes / COLUMNS / 2) * 40
    },
    attributes: {
      [STYLE]: {
        radius: 8 + (index % 4) * 3,
        fill: ['#2563eb', '#f97316', '#16a34a'][index % 3],
        stroke: '#111827',
        strokeWidth: 2,
        opacity: index % 5 ? 1 : 0.5,
        shape: shapes[index % shapes.length],
        // Some nodes have no limit, others the usual one.
        ...(index % 5 && { maxSize: index % 6 && 24 + (index % 3) * 8 }),
        ...(index % 9 === 1 && !options.own
          ? { icon: 'server', badges: [{ text: 3 }] }
          : {})
      }
    }
  }))
  const edges = nodes.slice(1).map(({ id }, index) => ({
    id: `e${index}`,
    source: `n${index}`,
    // Loops, and lines down to the next row.
    target: index % 13 === 0 ? `n${index}` : (nodes[index + COLUMNS]?.id ?? id),
    directed: index % 2 === 0,
    attributes: {
      [STYLE]: {
        strokeWidth: 1 + (index % 3),
        ...(index % 5 === 0 ? { arrow: { both: true } } : {}),
        shape: index % 7 === 0 ? 'curve' : 'line'
      }
    }
  }))
  const ring = createCanvasRingVisual({ radius: 14 })
  engine = createGraphEngine({
    graph: { nodes, edges },
    renderer: createGraphRenderer({
      renderer: options.backend,
      pixelRatio: () => 1,
      ...(options.own
        ? {
            visuals: {
              node: ({ id }) =>
                Number(String(id).slice(1)) % 2 ? ring : undefined
            }
          }
        : {})
    }),
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom: options.zoom,
      minZoom: 0.01,
      maxZoom: 100
    }
  })
  engine.mount(host)
}

const api = {
  open,
  zoom: (zoom: number) => engine.setViewport({ zoom }),
  hover: (id: string | null) =>
    engine.setInteractionState({ hoveredNodeId: id }),
  drag: (id: string, x: number, y: number) =>
    engine.updateNodePosition(id, { x, y })
}
declare global {
  interface Window {
    largest: typeof api
  }
}
window.largest = api
