// Runs in the browser: the ready-made edge styles, on both backends.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  createChevronEdgeVisual,
  createCometEdgeVisual,
  createDoubleEdgeVisual,
  createFlowEdgeVisual,
  createGradientEdgeVisual,
  createNeonEdgeVisual,
  createProgressEdgeVisual,
  createRailEdgeVisual,
  createRoadEdgeVisual,
  createTaperedEdgeVisual,
  createWaveEdgeVisual,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  type CanvasEdgeVisual
} from '@graphspotlight/renderer'
import {
  createGraphRenderer,
  type WebGLGraphRenderer
} from '@graphspotlight/renderer-webgl'

const host = document.querySelector<HTMLElement>('#graph')!

const still: Record<string, CanvasEdgeVisual> = {
  gradient: createGradientEdgeVisual({ width: 4 }),
  tapered: createTaperedEdgeVisual(),
  double: createDoubleEdgeVisual(),
  road: createRoadEdgeVisual({ color: '#fef3c7', centerLine: '#b45309' }),
  rail: createRailEdgeVisual(),
  wave: createWaveEdgeVisual(),
  zigzag: createWaveEdgeVisual({ shape: 'zigzag' }),
  progress: createProgressEdgeVisual({ value: () => 0.6 }),
  neon: createNeonEdgeVisual(),
  chevrons: createChevronEdgeVisual()
}
const moving: Record<string, CanvasEdgeVisual> = {
  flow: createFlowEdgeVisual(),
  comet: createCometEdgeVisual(),
  back: createCometEdgeVisual({ speed: -90 }),
  chevrons: createChevronEdgeVisual({ speed: 30 })
}

let engine: GraphEngine
let renderer: WebGLGraphRenderer

function draw(
  backend: 'canvas' | 'webgl',
  pixelRatio: number,
  zoom: number,
  moves: boolean
): void {
  const visuals = moves ? moving : still
  const names = Object.keys(visuals)
  const variants = [
    {},
    { shape: 'curve', arrow: { target: 'triangle', size: 9 } },
    { shape: 'curve-vertical', opacity: 0.5 },
    { haloWidth: 4, endMarker: { shape: 'crow-many' } }
  ]
  const place = (row: number, column: number) => ({
    x: (column - 3.5) * 76,
    y: (row - (names.length - 1) / 2) * 44 + (column % 2) * 20
  })
  engine = createGraphEngine({
    graph: {
      nodes: names.flatMap((name, row) =>
        Array.from({ length: 8 }, (_, column) => ({
          id: `${name}${column}`,
          position: place(row, column),
          attributes: {
            [STYLE]: {
              radius: 6,
              fill: column % 2 ? '#be123c' : '#1d4ed8'
            }
          }
        }))
      ),
      edges: names.flatMap((name, row) =>
        variants.map((style, column) => ({
          id: `${name}-${column}`,
          source: `${name}${column * 2}`,
          target: `${name}${column * 2 + 1}`,
          attributes: {
            visual: name,
            [STYLE]: {
              stroke: ['#334155', '#0f766e'][row % 2],
              strokeWidth: 2,
              ...style
            }
          }
        }))
      )
    } as never,
    renderer: (renderer = createGraphRenderer({
      renderer: backend,
      pixelRatio: () => pixelRatio,
      visuals: {
        edge: ({ attributes }) =>
          visuals[(attributes as { visual: string }).visual]
      }
    }) as WebGLGraphRenderer),
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom,
      minZoom: 0.01,
      maxZoom: 100
    }
  })
  engine.mount(host)
}

const api = {
  draw,
  zoom: (zoom: number) => engine.setViewport({ zoom }),
  hover: (id: string | null) =>
    engine.setInteractionState({ hoveredEdgeId: id }),
  drag: (id: string, x: number, y: number) =>
    engine.updateNodePosition(id, { x, y }),
  recolor: (id: string, fill: string) =>
    engine.store.updateNodeAttributes(id, { [STYLE]: { radius: 6, fill } }),
  report: () => renderer.getFrameReport?.()
}
declare global {
  interface Window {
    styles: typeof api
  }
}
window.styles = api
