// A graph with its real input: pointer, wheel, touch and keyboard events go
// through the same code as in an app.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  attachGraphItemList
} from '@graphspotlight/interactions'
import { GRAPHORA_STYLE_ATTRIBUTE as STYLE } from '@graphspotlight/renderer'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

import { createLoadGraph } from '../load-graph.mjs'

const host = document.querySelector('#graph')
const node = { [STYLE]: { fill: '#2563eb', radius: 5, strokeWidth: 0 } }
const edge = {
  [STYLE]: { stroke: '#94a3b8', strokeWidth: 0.6, arrow: { end: false } }
}

let engine
let start
let delays = []
let waiting = []
let work = []
let handling = 0

// The script time from the events up to the frame that shows them. Unlike the
// delay, it does not contain the time of a software GPU.
const timed = (callback, done) =>
  function (...values) {
    const before = performance.now()
    try {
      return typeof callback === 'function'
        ? callback.apply(this, values)
        : callback.handleEvent(...values)
    } finally {
      done(performance.now() - before)
    }
  }
const nextFrame = window.requestAnimationFrame.bind(window)
let frame = { time: 0, ms: 0 }
window.requestAnimationFrame = (callback) =>
  nextFrame((time) => {
    // All callbacks of one frame get the same time.
    if (time !== frame.time) {
      frame = { time, ms: handling }
      // Without an event before it, a frame shows no input.
      if (handling > 0) work.push(frame)
      handling = 0
    }
    timed(callback, (ms) => {
      frame.ms += ms
    })(time)
  })
const listen = HTMLElement.prototype.addEventListener
HTMLElement.prototype.addEventListener = function (type, callback, options) {
  return listen.call(
    this,
    type,
    timed(callback, (ms) => {
      handling += ms
    }),
    options
  )
}

const painted = new MessageChannel()
painted.port1.onmessage = () => {
  const now = performance.now()
  for (const time of waiting.splice(0)) delays.push(now - time)
}
/** Time from the event until the frame that shows it is ready. */
const watch = (event) => {
  waiting.push(event.timeStamp)
  // After this event, so that the frame of the graph comes first.
  queueMicrotask(() => nextFrame(() => painted.port2.postMessage(null)))
}
for (const type of [
  'pointerdown',
  'pointermove',
  'pointerup',
  'wheel',
  'keydown'
])
  addEventListener(type, watch, { capture: true, passive: true })

window.bench = {
  /** `zoom: 'all'` shows every node, a number shows a part. */
  mount(backend, nodes, zoom, drawCalls) {
    if (!drawCalls)
      // A software GPU needs seconds for this. Only the script counts then.
      for (const name of [
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced'
      ])
        WebGL2RenderingContext.prototype[name] = () => {}
    const graph = createLoadGraph(nodes)
    const side = Math.sqrt(nodes) * 40
    const renderer = createGraphRenderer({ renderer: backend })
    engine = createGraphEngine({
      graph: {
        nodes: graph.nodes.map(({ id, x, y }) => ({
          id,
          label: `Node ${id}`,
          position: { x, y },
          attributes: node
        })),
        edges: graph.edges.map((item) => ({ ...item, attributes: edge }))
      },
      renderer,
      viewport: {
        width: host.clientWidth,
        height: host.clientHeight,
        center: { x: side / 2, y: side / 2 },
        zoom: zoom === 'all' ? (0.95 * host.clientHeight) / side : zoom,
        minZoom: 1e-3,
        maxZoom: 100
      }
    })
    engine.mount(host)
    start = engine.getViewport()
    attachGraphInput(host, engine, renderer)
    attachGraphItemList(host, engine, {
      onSelectionChange: ({ selectedNodeIds, selectedEdgeIds }) =>
        engine.setInteractionState({ selectedNodeIds, selectedEdgeIds })
    })
  },
  reset() {
    engine.setViewport(start)
    engine.setInteractionState({
      ...engine.getInteractionState(),
      hoveredNodeId: null,
      selectedNodeIds: [],
      selectedEdgeIds: []
    })
  },
  /** Free screen points of nodes, spread over the view. */
  targets(count) {
    const { center, zoom, width, height } = engine.getViewport()
    const found = []
    for (const { id, position } of engine.snapshot().nodes) {
      const x = (position.x - center.x) * zoom + width / 2
      const y = (position.y - center.y) * zoom + height / 2
      if (x < 200 || y < 200 || x > width - 200 || y > height - 200) continue
      if (engine.pick({ x, y })?.nodeId === id) found.push({ id, x, y })
    }
    const step = Math.max(1, Math.floor(found.length / count))
    return found.filter((_, index) => index % step === 0).slice(0, count)
  },
  /** A point without a node or an edge. */
  background() {
    const { width, height } = engine.getViewport()
    for (let x = width / 2; x < width; x += 3)
      for (let y = height / 2; y < height; y += 7) {
        const type = engine.pick({ x, y })?.type
        if (type !== 'node' && type !== 'edge') return { x, y }
      }
    // Every point is covered: outside of the graph.
    return { x: 40, y: height / 2 }
  },
  state: () => {
    const { center, zoom } = engine.getViewport()
    const { hoveredNodeId, selectedNodeIds, focusedNodeId } =
      engine.getInteractionState()
    return JSON.stringify([
      center,
      zoom,
      hoveredNodeId,
      selectedNodeIds,
      focusedNodeId,
      engine.store.getVersion()
    ])
  },
  take() {
    const result = { delays, work: work.map(({ ms }) => ms) }
    delays = []
    work = []
    handling = 0
    return result
  }
}
