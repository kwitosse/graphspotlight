// The same small changes to a large graph through the engine and as an app of a
// framework makes them: with a new graph object in which most items are the
// same objects as before.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { createGraphEngine } from '@graphspotlight/engine'
import { Graph as ReactGraph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { Graph as VueGraph } from '@graphspotlight/vue'

import { createLoadGraph } from '../load-graph.mjs'
import { COLORS, others, throughProps } from './updates-others.mjs'

const NEW_NODES = 5
const SIZE = { width: 1280, height: 800 }

const styleRules = {
  nodes: [
    {
      id: 'state',
      appearance: ({ data }) => ({ node: { fill: COLORS[data.state] } })
    }
  ]
}
const props = {
  styleRules,
  layout: null,
  graphUpdatePolicy: 'preserve',
  fitToViewOnLayout: true,
  ariaLabel: 'Services',
  style: { width: '1280px', height: '800px' }
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const host = document.querySelector('#graph')
const adapters = {
  ...others,
  graphspotlight(graph) {
    const side = Math.sqrt(graph.nodes.length) * 40
    const engine = createGraphEngine({
      graph,
      styleRules,
      renderer: new CanvasGraphRenderer(),
      viewport: {
        ...SIZE,
        center: { x: side / 2, y: side / 2 },
        zoom: 760 / side,
        minZoom: 0.001,
        maxZoom: 10
      }
    })
    engine.mount(host)
    engine.render()
    return {
      engine: () => engine,
      setData: (place, data) =>
        engine.store.updateNodeData(graph.nodes[place].id, data),
      // The edges go with their nodes.
      replace: (amount, nodes, edges) =>
        engine.store.applyBatch([
          ...Array.from({ length: amount }, (_, index) => ({
            type: 'remove-node',
            id: `n${removed + index}`
          })),
          ...nodes.map((node) => ({ type: 'add-node', node })),
          ...edges.map((edge) => ({ type: 'add-edge', edge }))
        ])
    }
  },
  'graphspotlight-react'(graph) {
    const root = createRoot(host)
    let ready
    const onReady = (view) => (ready = view)
    return {
      ...throughProps(graph, (next) =>
        root.render(
          React.createElement(ReactGraph, { ...props, onReady, graph: next })
        )
      ),
      engine: () => ready.getEngine()
    }
  },
  'graphspotlight-vue'(graph) {
    const current = shallowRef(graph)
    let ready
    const onReady = (view) => (ready = view)
    createApp({
      render: () => h(VueGraph, { ...props, onReady, graph: current.value })
    }).mount(host)
    return {
      ...throughProps(graph, (next) => (current.value = next)),
      engine: () => ready.getEngine()
    }
  }
}

let app
let places
let count
let changes = 0
let added = 0
/** The oldest nodes go first. */
let removed = 0

const nodeAt = (index, x, y) => ({
  id: `n${index}`,
  label: `Service ${index}`,
  position: { x, y },
  data: { state: index % COLORS.length }
})

const actions = {
  change() {
    const place = (changes++ * 37) % count
    app.setData(place, { state: changes % COLORS.length })
  },
  add: () => addNodes(NEW_NODES),
  /** The graph has to find the places. */
  addUnplaced: () => addNodes(NEW_NODES, false),
  remove: () => replaceNodes(NEW_NODES, 0),
  /** As in a graph that shows the last minutes. */
  replace: () => replaceNodes(NEW_NODES, NEW_NODES)
}

function replaceNodes(old, amount) {
  addNodes(amount, true, old)
  removed += old
}

/** Each new node has an edge to an old one and stands beside it. */
function addNodes(amount, hasPlace = true, old = 0) {
  const nodes = []
  const edges = []
  for (let i = 0; i < amount; i++) {
    const index = count + added++
    const first = removed + old
    // Spread over the graph. A multiple of `index` would always lead to `first`.
    const neighbor = first + ((added * 37) % (count + added - 1 - first))
    const { x, y } = places[neighbor]
    const { position, ...node } = nodeAt(index, x + 30, y + 12)
    places.push(position)
    nodes.push(hasPlace ? { ...node, position } : node)
    edges.push({
      id: `new${index}`,
      source: `n${index}`,
      target: `n${neighbor}`
    })
  }
  if (app.replace) app.replace(old, nodes, edges)
  else app.add(nodes, edges)
}

window.bench = {
  /** Resolves when the graph stands still and all on-demand code is there. */
  async mount(library, nodes, spacing = 1) {
    count = nodes
    const load = createLoadGraph(nodes)
    places = load.nodes.map(({ x, y }) => ({
      x: x * spacing,
      y: y * spacing
    }))
    app = await adapters[library]({
      nodes: places.map(({ x, y }, index) => nodeAt(index, x, y)),
      edges: load.edges
    })
    await pause(1500)
  },
  /**
   * Adds one node after the other, at this many per second, as live data does.
   * Returns the number of nodes and the time between frames, how long pointer
   * events waited, and how many of the first nodes did not keep their place.
   * With `isWindow`, the oldest nodes go when new ones come.
   */
  async stream(perSecond, seconds, isWindow = false) {
    const start = performance.now()
    const frames = []
    const delays = []
    const watch = (event) => {
      const now = performance.now()
      // The browser joins moves that happen within one frame.
      for (const { timeStamp } of event.getCoalescedEvents())
        delays.push(now - timeStamp)
    }
    window.addEventListener('pointermove', watch, { capture: true })
    const { store } = app.engine()
    const first = store.snapshot().nodes.slice(0, count)
    const moved = new Set()
    let checkAt = start
    let sent = 0
    let last = start
    while (last - start < seconds * 1000) {
      const due = Math.floor(((performance.now() - start) / 1000) * perSecond)
      if (due > sent) replaceNodes(isWindow ? due - sent : 0, due - sent)
      sent = due
      const now = await frame()
      frames.push(now - last)
      last = now
      await pause(0)
      if (now < checkAt) continue
      checkAt = now + 1000
      for (const { id, position } of first) {
        const at = store.getNode(id)?.position
        if (!position || (isWindow && !at)) continue
        if (at?.x !== position.x || at.y !== position.y) moved.add(id)
      }
    }
    window.removeEventListener('pointermove', watch, { capture: true })
    return { sent, frames, delays, moved: moved.size }
  },
  /** One change per frame. */
  async play(action, frames) {
    for (let i = 0; i < frames; i++) {
      actions[action]()
      // Between two frames, or a framework could show two changes in one.
      await frame()
      await pause(0)
    }
  }
}
