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

const COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626']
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
      setData: (place, data) =>
        engine.store.updateNodeData(graph.nodes[place].id, data),
      add: (nodes, edges) =>
        engine.store.applyBatch([
          ...nodes.map((node) => ({ type: 'add-node', node })),
          ...edges.map((edge) => ({ type: 'add-edge', edge }))
        ])
    }
  },
  'graphspotlight-react'(graph) {
    const root = createRoot(host)
    return throughProps(graph, (next) =>
      root.render(React.createElement(ReactGraph, { ...props, graph: next }))
    )
  },
  'graphspotlight-vue'(graph) {
    const current = shallowRef(graph)
    createApp({
      render: () => h(VueGraph, { ...props, graph: current.value })
    }).mount(host)
    return throughProps(graph, (next) => (current.value = next))
  }
}

function throughProps({ nodes, edges }, show) {
  show({ nodes, edges })
  return {
    setData(place, data) {
      nodes = [...nodes]
      nodes[place] = { ...nodes[place], data }
      show({ nodes, edges })
    },
    add(newNodes, newEdges) {
      nodes = [...nodes, ...newNodes]
      edges = [...edges, ...newEdges]
      show({ nodes, edges })
    }
  }
}

let app
let count
let changes = 0
let added = 0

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
  add() {
    const side = Math.sqrt(count) * 40
    const nodes = []
    const edges = []
    for (let i = 0; i < NEW_NODES; i++) {
      const index = count + added++
      nodes.push(nodeAt(index, (index * 97) % side, (index * 61) % side))
      edges.push({
        id: `new${index}`,
        source: `n${index}`,
        target: `n${(index * 7) % count}`
      })
    }
    app.add(nodes, edges)
  }
}

window.bench = {
  /** Resolves when the graph stands still and all on-demand code is there. */
  async mount(library, nodes) {
    count = nodes
    const load = createLoadGraph(nodes)
    app = adapters[library]({
      nodes: load.nodes.map(({ x, y }, index) => nodeAt(index, x, y)),
      edges: load.edges
    })
    await pause(1500)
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
