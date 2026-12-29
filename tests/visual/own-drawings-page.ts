// Runs in the browser: own node and edge drawings, on both backends.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import {
  createCanvasEdgePatternVisual,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  type CanvasNodeVisual,
  type CanvasVisualsOptions
} from '@graphspotlight/renderer'
import {
  createGraphRenderer,
  type WebGLGraphRenderer
} from '@graphspotlight/renderer-webgl'

const host = document.querySelector<HTMLElement>('#graph')!

const contains: CanvasNodeVisual['hitTest'] = ({ x, y }) =>
  Math.hypot(x, y) < 18

/** Counts how often it draws, to see that nodes share it. */
let draws = 0
const star: CanvasNodeVisual = {
  bounds: () => ({ minX: -20, minY: -20, maxX: 20, maxY: 26 }),
  pictureKey: () => 'star',
  draw(context) {
    draws++
    for (let corner = 0; corner < 10; corner++) {
      const angle = (corner / 5) * Math.PI
      const radius = corner % 2 ? 8 : 18
      context.lineTo(Math.sin(angle) * radius, -Math.cos(angle) * radius)
    }
    context.closePath()
    context.fill()
    context.stroke()
    context.fillRect(-14, 21, 28, 3)
  },
  hitTest: contains
}
/** Different on every node, and not in the middle. */
const gauge: CanvasNodeVisual = {
  bounds: () => ({ minX: -18, minY: -18, maxX: 30, maxY: 18 }),
  draw(context, { node }) {
    const share = (node.attributes as { share: number }).share
    context.moveTo(0, 0)
    context.arc(0, 0, 16, 0, share * 2 * Math.PI)
    context.closePath()
    context.fill()
    context.beginPath()
    context.arc(0, 0, 16, 0, 2 * Math.PI)
    context.stroke()
    context.fillRect(20, 16 - 32 * share, 8, 32 * share)
  },
  hitTest: contains
}
/** Over the built-in body, which gets other colors. */
const cross: CanvasNodeVisual = {
  body: () => ({ fill: '#fde68a' }),
  bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
  pictureKey: () => 'cross',
  draw(context) {
    context.lineWidth = 4
    context.moveTo(-6, -6)
    context.lineTo(6, 6)
    context.moveTo(6, -6)
    context.lineTo(-6, 6)
    context.stroke()
  },
  hitTest: contains
}

const beads = createCanvasEdgePatternVisual({
  length: 14,
  width: 9,
  draw(context) {
    context.lineWidth = 1
    context.moveTo(0, 0)
    context.lineTo(14, 0)
    context.stroke()
    context.beginPath()
    context.arc(7, 0, 4, 0, 2 * Math.PI)
    context.fill()
  }
})
const arrows = createCanvasEdgePatternVisual({
  length: 12,
  width: 8,
  draw(context) {
    context.moveTo(3, -3)
    context.lineTo(8, 0)
    context.lineTo(3, 3)
    context.stroke()
  }
})
const NODE_VISUALS = { star, gauge, cross }
const EDGE_VISUALS = { beads, arrows }

const dashes = [
  { strokeDash: [6, 6] },
  { strokeDash: [10, 4, 2, 4], strokeWidth: 3 },
  { strokeDash: [1, 7], strokeWidth: 4, strokeDashOffset: 3 },
  { strokeDash: [5], opacity: 0.5, strokeWidth: 5 },
  { strokeDash: [12, 8], haloWidth: 3 },
  {}
]

const visuals: CanvasVisualsOptions = {
  node: ({ attributes }) =>
    NODE_VISUALS[
      (attributes as { visual: string }).visual as keyof typeof NODE_VISUALS
    ],
  edge: ({ attributes }) =>
    EDGE_VISUALS[
      (attributes as { visual: string }).visual as keyof typeof EDGE_VISUALS
    ]
}

type What = 'dashes' | 'patterns' | 'nodes'
let engine: GraphEngine

function draw(
  backend: 'canvas' | 'webgl',
  pixelRatio: number,
  zoom: number,
  what: readonly What[],
  animated = false
): void {
  const kinds = ['star', 'gauge', 'cross', 'none']
  const nodes = Array.from({ length: 40 }, (_, index) => {
    const column = index % 8,
      row = Math.floor(index / 8)
    return {
      id: `n${index}`,
      position: { x: (column - 3.5) * 76, y: (row - 2) * 84 },
      attributes: {
        share: ((index * 7) % 20) / 20 + 0.05,
        visual: what.includes('nodes') ? kinds[index % 4] : 'none',
        [STYLE]: {
          radius: 14,
          fill: ['#1d4ed8', '#0f766e', '#b45309'][index % 3],
          stroke: '#111827',
          strokeWidth: 2,
          opacity: row === 4 ? 0.5 : 1
        }
      }
    }
  })
  const edges = nodes.flatMap((_, index) => {
    const column = index % 8
    const style = {
      stroke: ['#334155', '#be123c'][index % 2],
      strokeWidth: 2,
      ...(what.includes('dashes') ? dashes[index % 6] : {}),
      ...(index % 5 === 0 ? { arrow: { target: 'triangle', size: 9 } } : {}),
      ...(index % 3 === 0 ? { curve: 'smoothstep' } : {})
    }
    const attributes = {
      visual: what.includes('patterns')
        ? ['beads', 'arrows', 'none'][index % 3]
        : 'none',
      [STYLE]: style
    }
    return [
      ...(column < 7
        ? [{ id: `a${index}`, source: `n${index}`, target: `n${index + 1}` }]
        : []),
      ...(index < 32 && index % 2
        ? [{ id: `b${index}`, source: `n${index}`, target: `n${index + 7}` }]
        : []),
      ...(index % 11 === 0
        ? [{ id: `c${index}`, source: `n${index}`, target: `n${index}` }]
        : [])
    ].map((edge) => ({ ...edge, attributes }))
  })
  const renderer = createGraphRenderer({
    renderer: backend,
    pixelRatio: () => pixelRatio,
    visuals: animated
      ? { node: () => ({ ...star, animated }) }
      : what.includes('nodes') || what.includes('patterns')
        ? visuals
        : {}
  })
  engine = createGraphEngine({
    graph: { nodes, edges },
    renderer,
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
  current = renderer as WebGLGraphRenderer
}
let current: WebGLGraphRenderer

const api = {
  draw,
  zoom: (zoom: number) => engine.setViewport({ zoom }),
  move: (x: number, y: number) => engine.setViewport({ center: { x, y } }),
  hover: (id: string | null) =>
    engine.setInteractionState({ hoveredNodeId: id }),
  drag: (id: string, x: number, y: number) =>
    engine.updateNodePosition(id, { x, y }),
  setVisuals: (none: boolean) => current.setVisuals(none ? {} : visuals),
  draws: () => draws,
  report: () => current.getFrameReport()
}
declare global {
  interface Window {
    drawings: typeof api
  }
}
window.drawings = api
