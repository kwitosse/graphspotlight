// Runs in the browser: nodes that change below so many lines that WebGL keeps
// an image of the scene.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import {
  createGraphRenderer,
  type WebGLGraphRenderer
} from '@graphspotlight/renderer-webgl'

const host = document.querySelector<HTMLElement>('#graph')!
const NODES = 600
const EDGES = 28_000

let drawn = 0
const { drawArraysInstanced } = WebGL2RenderingContext.prototype
WebGL2RenderingContext.prototype.drawArraysInstanced = function (
  mode,
  first,
  count,
  instances
) {
  drawn += instances
  drawArraysInstanced.call(this, mode, first, count, instances)
}

let state = 11
const next = () => (state = (state * 48271) % 2147483647) / 2147483647

/** Not in the middle, with gaps, and a drawing of its own for every node. */
const gauge: CanvasNodeVisual<{ share: number }> = {
  bounds: () => ({ minX: -14, minY: -12, maxX: 24, maxY: 12 }),
  draw(context, { node }) {
    context.arc(0, 0, 11, 0, (node.data?.share ?? 0) * 2 * Math.PI)
    context.lineTo(0, 0)
    context.fill()
    context.strokeRect(16, -10, 6, 20)
  },
  hitTest: () => true
}
const shared: CanvasNodeVisual<{ share: number }> = {
  ...gauge,
  pictureKey: ({ data }) => `gauge ${data?.share}`
}

type Look = 'own' | 'shared' | 'icons' | 'plain'

/** Changes nodes, and returns how many instances each frame painted. */
async function change(
  look: Look,
  steps: number,
  pixelRatio: number,
  sizes: boolean
) {
  const renderer = createGraphRenderer<{ share: number }>({
    renderer: 'webgl',
    pixelRatio: () => pixelRatio,
    visuals: {
      ...(look === 'own' || look === 'shared'
        ? { node: () => (look === 'own' ? gauge : shared) }
        : {})
    }
  }) as WebGLGraphRenderer<{ share: number }>
  const style = (index: number) => ({
    radius: 8 + (index % 5) * 2,
    fill: ['#1d4ed8', '#0f766e', '#b45309'][index % 3],
    stroke: '#111827',
    strokeWidth: index % 3,
    // Something that is painted over a see-through node would stay visible.
    opacity: index % 2 ? 1 : 0.4,
    shape: (['circle', 'triangle', 'rounded-rect', 'hexagon'] as const)[
      index % 4
    ],
    ...(look === 'icons'
      ? {
          icon: (['server', 'document', 'image'] as const)[index % 3],
          badges: index % 4 ? [] : [{ text: '3' }]
        }
      : {})
  })
  const graph = {
    nodes: Array.from({ length: NODES }, (_, index) => ({
      id: `n${index}`,
      position: { x: (next() - 0.5) * 620, y: (next() - 0.5) * 460 },
      data: { share: next() },
      attributes: { [STYLE]: style(index) }
    })),
    // No two between the same nodes, because those would be curves.
    edges: Array.from({ length: EDGES }, (_, index) => ({
      id: `e${index}`,
      source: `n${index % NODES}`,
      target: `n${(index + 1 + Math.floor(index / NODES)) % NODES}`,
      attributes: {
        [STYLE]: {
          strokeWidth: 1,
          opacity: 0.02,
          shape: 'line' as const,
          endMarker: { shape: 'none' as const }
        }
      }
    }))
  }
  const engine = createGraphEngine<{ share: number }>({
    graph,
    renderer,
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 10
    }
  })
  engine.mount(host)
  const started = performance.now()
  while (renderer.getFrameReport()?.backend !== 'webgl') {
    if (performance.now() - started > 20_000) throw new Error('No WebGL')
    await new Promise(requestAnimationFrame)
  }
  // From here on, nothing is painted because of a rest on a slow computer.
  const { setTimeout } = window
  await new Promise((resolve) => setTimeout(resolve, 2_000))

  const picture = async () => {
    await new Promise(requestAnimationFrame)
    const copy = document.createElement('canvas')
    copy.width = host.clientWidth * pixelRatio
    copy.height = host.clientHeight * pixelRatio
    const context = copy.getContext('2d')!
    for (const canvas of host.querySelectorAll('canvas'))
      if (canvas.getContext('webgl2')) context.drawImage(canvas, 0, 0)
    return context.getImageData(0, 0, copy.width, copy.height).data
  }
  window.setTimeout = ((run: TimerHandler, delay = 0) =>
    setTimeout(run, delay * 1_000)) as typeof setTimeout
  const counts: number[] = []
  let last = new Uint8ClampedArray()
  for (let step = 0; step < steps; step++) {
    if (step === steps - 1) window.setTimeout = setTimeout
    drawn = 0
    const index = Math.floor(next() * NODES)
    if (step % 3 !== 1)
      engine.setInteractionState({
        hoveredNodeId: step % 7 === 0 ? null : `n${index}`
      })
    if (step % 3 !== 0)
      for (const id of [index, (index * 7) % NODES].slice(step % 2)) {
        engine.store.updateNodeData(`n${id}`, { share: next() })
        engine.store.updateNodeAttributes(`n${id}`, {
          [STYLE]: {
            ...style(id),
            // A new size also moves the ends of lines.
            ...(sizes && step % 10 === 4 ? { radius: 17 } : {}),
            fill: ['#be123c', '#7c3aed'][step % 2],
            opacity: next()
          }
        })
      }
    last = await picture()
    counts.push(drawn)
  }
  /** Paints everything: too far away for the kept image, and back. */
  repaint = async () => {
    engine.setViewport({ center: { x: 5_000, y: 0 } })
    await picture()
    drawn = 0
    engine.setViewport({ center: { x: 0, y: 0 } })
    const complete = await picture()
    let wrong = 0
    complete.forEach((value, at) => {
      if (Math.abs(value - last[at]) > 8) wrong++
    })
    return { all: drawn, wrong }
  }
  return counts
}
let repaint: () => Promise<{ all: number; wrong: number }>

const api = { change, repaint: () => repaint() }
declare global {
  interface Window {
    changing: typeof api
  }
}
window.changing = api
