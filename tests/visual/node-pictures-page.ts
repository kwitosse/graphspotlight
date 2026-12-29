// Runs in the browser: nodes with icons, images and badges, on both backends.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { GRAPHORA_STYLE_ATTRIBUTE as STYLE } from '@graphspotlight/renderer'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

const host = document.querySelector<HTMLElement>('#graph')!
const HEART =
  'M12 21l-1.5-1.3C5.4 15 2 12 2 8.5A5.5 5.5 0 0 1 12 5.1 5.5 5.5 0 0 1 22 8.5c0 3.5-3.4 6.5-8.5 11.2z'
/** Reaches past its grid. */
const WIDE = 'M-4 8H28V16H-4z'

function photo(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 240
  canvas.height = 160
  const context = canvas.getContext('2d')!
  for (const [x, color] of ['#f59e0b', '#10b981', '#6366f1'].entries()) {
    context.fillStyle = color
    context.fillRect(x * 80, 0, 80, 160)
  }
  context.fillStyle = '#111827'
  context.fillRect(100, 60, 40, 40)
  return canvas.toDataURL()
}

const shapes = [
  'circle',
  'square',
  'diamond',
  'triangle',
  'hexagon',
  'rounded-rect'
] as const

function styles(): object[] {
  const image = photo()
  return [
    { icon: 'server' },
    { icon: HEART, iconColor: '#fde047' },
    { icon: WIDE },
    { icon: 'document', badges: [{ text: 3 }] },
    { badges: [{ text: 'new', position: 'bottom-left', color: '#15803d' }] },
    { icon: 'image', opacity: 0.4, badges: [{ icon: HEART }] },
    { image },
    { image, imageFit: 'contain', badges: [{}, { text: '12' }] },
    // Canvas paints an outline below the image as well, so it is darker.
    { image, opacity: 0.5, strokeWidth: 0 },
    { image: 'data:image/png;base64,broken', icon: 'server' },
    { icon: 'server', radius: 6, minSize: 30 },
    // The backends draw the corners of a glow differently.
    { icon: 'server', haloWidth: 6, shape: 'circle' }
  ]
}

let engine: GraphEngine
let renderer: ReturnType<typeof createGraphRenderer>
function draw(
  backend: 'canvas' | 'webgl',
  pixelRatio: number,
  zoom: number,
  more: { important?: boolean } = {}
): void {
  const all = styles()
  const nodes = Array.from({ length: 72 }, (_, index) => {
    const column = index % 12,
      row = Math.floor(index / 12)
    return {
      id: `n${index}`,
      // Rows overlap, so that some nodes cover a part of others.
      position: { x: (column - 5.5) * 50 + row * 3, y: (row - 2.5) * 34 },
      attributes: {
        [STYLE]: {
          radius: 20,
          fill: ['#1d4ed8', '#fef3c7', '#0f766e'][index % 3],
          stroke: '#334155',
          strokeWidth: 2,
          shape: shapes[(row + column) % shapes.length],
          ...all[column]
        }
      }
    }
  })
  renderer = createGraphRenderer({
    renderer: backend,
    pixelRatio: () => pixelRatio
  })
  engine = createGraphEngine({
    graph: { nodes, edges: [] },
    renderer,
    ...(more.important ? { displayDetail: { mode: 'minimal' as const } } : {}),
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
  move: (x: number, y: number) => engine.setViewport({ center: { x, y } }),
  hover: (id: string | null) =>
    engine.setInteractionState({ hoveredNodeId: id }),
  drag: (id: string, x: number, y: number) =>
    engine.updateNodePosition(id, { x, y }),
  /** Leaves one node without a picture, and has own drawings drawn again. */
  withoutPictures(): void {
    engine.loadGraph({
      nodes: [{ id: 'plain', position: { x: 0, y: 0 } }],
      edges: []
    })
    engine.render()
    renderer.invalidateVisuals?.()
    engine.render()
  },
  /** Whether Canvas painted something over the WebGL picture. */
  usesCanvas(): boolean {
    const canvas = host.querySelector<HTMLCanvasElement>(
      '[data-graphora-renderer-layer="labels"]'
    )!
    const { data } = canvas
      .getContext('2d')!
      .getImageData(0, 0, canvas.width, canvas.height)
    return data.some((value) => value > 0)
  }
}
declare global {
  interface Window {
    pictures: typeof api
  }
}
window.pictures = api
