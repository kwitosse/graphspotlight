import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

import { createLoadGraph, createRandom } from '../load-graph.mjs'
import { customizations, type Call, type Service } from './customizations.js'

const host = document.querySelector<HTMLElement>('#graph')!
const frame = () => new Promise<number>(requestAnimationFrame)
const KINDS = ['api', 'database', 'queue', 'web'] as const

function createGraph(count: number) {
  const random = createRandom(11)
  const { nodes, edges } = createLoadGraph(count)
  return {
    nodes: nodes.map(({ id, x, y }) => ({
      id,
      label: id,
      position: { x, y },
      data: {
        kind: KINDS[Math.floor(random() * 4)],
        load: random(),
        failed: random() < 0.02,
        alerts: random() < 0.05 ? 1 + Math.floor(random() * 9) : 0,
        history: Array.from({ length: 8 }, random)
      } satisfies Service
    })),
    edges: edges.map(({ id, source, target }) => ({
      id,
      source,
      target,
      data: { traffic: random(), planned: random() < 0.1 } satisfies Call
    }))
  }
}

async function mount(
  name: keyof typeof customizations,
  count: number,
  backend: 'canvas' | 'webgl'
) {
  const { options, visuals, install } = customizations[name]()
  // The plain look of the other browser measurements, see adapters.mjs.
  const theme = {
    node: { radius: 5, strokeWidth: 0 },
    edge: { strokeWidth: 0.6, arrow: { end: false } }
  }
  const graph = createGraph(count)
  const side = Math.sqrt(count) * 40
  const start = {
    center: { x: side / 2, y: side / 2 },
    zoom: (0.95 * Math.min(host.clientWidth, host.clientHeight)) / side
  }
  if (backend === 'webgl') {
    // Without a graphics card, drawing takes seconds. The script is the same.
    WebGL2RenderingContext.prototype.drawArrays = () => {}
    WebGL2RenderingContext.prototype.drawArraysInstanced = () => {}
  }
  const renderer =
    backend === 'webgl'
      ? createGraphRenderer<Service, Call>({ renderer: 'webgl', visuals })
      : new CanvasGraphRenderer<Service, Call>({ visuals })
  const engine = createGraphEngine<Service, Call>({
    theme,
    ...options,
    graph,
    renderer,
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      minZoom: 1e-4,
      maxZoom: 100,
      ...start
    }
  })
  engine.mount(host)
  engine.render()
  if (renderer instanceof CanvasGraphRenderer) install?.(engine, renderer)
  else if (name === 'brandTheme') install?.(engine, renderer as never)
  // Code that loads on demand is there afterwards.
  await new Promise((resolve) => setTimeout(resolve, 300))

  let drawing = 0
  let drawingSince = 0
  engine.onLifecycle('render:before', () => {
    drawingSince = performance.now()
  })
  engine.onLifecycle('render:after', () => {
    drawing += performance.now() - drawingSince
  })

  let step = 0
  const wave = (progress: number) => Math.sin(progress * 2 * Math.PI)
  const actions = {
    pan: (progress: number) =>
      engine.setViewport({
        ...start,
        center: {
          x: start.center.x + (wave(progress) * 200) / start.zoom,
          y: start.center.y
        }
      }),
    zoom: (progress: number) =>
      engine.setViewport({
        ...start,
        zoom: start.zoom * 4 ** Math.sin(progress * Math.PI)
      }),
    'pan-near': (progress: number) =>
      engine.setViewport({
        zoom: 1,
        center: {
          x: start.center.x + wave(progress) * 200,
          y: start.center.y
        }
      }),
    hover: () =>
      engine.setInteractionState({
        hoveredNodeId: graph.nodes[(step * 37) % count].id
      }),
    update: () => {
      const { id, data } = graph.nodes[(step * 37) % count]
      engine.store.updateNodeData(id, { ...data, load: (step % 10) / 10 })
    },
    /** The same rules as a new configuration, so that all items run again. */
    rules: () => {
      if (options?.styleRules) engine.setStyleRules({ ...options.styleRules })
    }
  }
  /** Script time of each frame: the change itself and the drawing after it. */
  async function play(action: keyof typeof actions, frames: number) {
    engine.setInteractionState({ hoveredNodeId: null })
    engine.setViewport(start)
    await frame()
    await frame()
    const samples: number[] = []
    for (let index = -5; index < frames; index++) {
      step++
      const before = performance.now()
      actions[action](Math.max(0, index) / frames)
      const changed = performance.now() - before
      drawing = 0
      await frame()
      await frame()
      if (index >= 0) samples.push(changed + drawing)
    }
    return samples
  }
  return { play }
}

Object.assign(window, { mountCustomization: mount })
