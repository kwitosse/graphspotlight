// Runs in the browser: many labels, which WebGL paints from textures.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { GRAPHORA_STYLE_ATTRIBUTE as STYLE } from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

const words = [
  'Größe',
  'Äpfel',
  '東京',
  '서울',
  'مرحبا',
  'שלום',
  '🚀 👩‍💻',
  'office',
  'Ελλάδα',
  'नमस्ते',
  'สวัสดี',
  'Ångström'
]
const COLUMNS = 80
const ROWS = 60

const host = document.querySelector<HTMLElement>('#graph')!
let engine: GraphEngine

/** `hasLongNames` adds a name and a slanted label too large for a texture. */
function draw(
  pixelRatio: number,
  center = { x: 0, y: 0 },
  hasLongNames = false
): void {
  const at = (index: number) => ({
    x: ((index % COLUMNS) - COLUMNS / 2 + 0.5) * 48,
    y: (Math.floor(index / COLUMNS) - ROWS / 2 + 0.5) * 36
  })
  const nodes = Array.from({ length: COLUMNS * ROWS }, (_, index) => ({
    id: `n${index}`,
    position: at(index),
    label: `${words[index % words.length]} ${index % 100}`,
    attributes: {
      [STYLE]: {
        radius: 2,
        strokeWidth: 0,
        ...(index % 7 === 0
          ? {
              label: {
                backgroundFill: '#fde68a',
                backgroundPadding: 2,
                backgroundStroke: '#b45309'
              }
            }
          : {})
      }
    }
  }))
  const edges = Array.from({ length: 150 }, (_, index) => ({
    id: `e${index}`,
    source: `n${index * 28}`,
    target: `n${index * 28 + 1 + COLUMNS * 2}`,
    label: words[index % words.length],
    attributes: { [STYLE]: { label: { rotation: 'along-edge' as const } } }
  }))
  const long = {
    nodes: [
      { id: 'long', position: { x: 0, y: -200 }, label: 'Long '.repeat(500) },
      { id: 'top', position: { x: -300, y: -500 } },
      { id: 'bottom', position: { x: 300, y: 500 } }
    ].map((node) => ({
      ...node,
      attributes: { [STYLE]: { radius: 2, label: { maxWidth: 9000 } } }
    })),
    edges: [
      {
        id: 'slanted',
        source: 'top',
        target: 'bottom',
        label: 'Slanted '.repeat(18),
        attributes: {
          [STYLE]: {
            label: { rotation: 'along-edge' as const, maxWidth: 9000 }
          }
        }
      }
    ]
  }
  engine = createGraphEngine({
    graph: hasLongNames
      ? {
          nodes: [...nodes, ...long.nodes],
          edges: [...edges, ...long.edges]
        }
      : { nodes, edges },
    renderer: new WebGLGraphRenderer({
      pixelRatio: () => pixelRatio,
      labels: { mode: 'all' }
    }),
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center,
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 8
    },
    theme: { label: { fontSize: 11 } }
  })
  engine.mount(host)
}

/** Hides the canvas for text, so only labels from textures stay. */
function hideText(): void {
  host.querySelector<HTMLElement>(
    '[data-graphora-renderer-layer="labels"]'
  )!.style.visibility = 'hidden'
}

const api = {
  draw,
  repaint: () => engine.render(),
  move: (x: number, y: number) => engine.setViewport({ center: { x, y } }),
  hover: (id: string) => engine.setInteractionState({ hoveredNodeId: id }),
  hideText
}
declare global {
  interface Window {
    manyLabels: typeof api
  }
}
window.manyLabels = api
