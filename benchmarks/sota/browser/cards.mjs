// React components as nodes, in a tree with its edges on the canvas.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph } from '@graphspotlight/react'

const h = React.createElement
const STYLE = {
  width: 180,
  padding: 10,
  border: '1px solid #cbd5e1',
  borderRadius: 8,
  background: '#fff',
  font: '12px sans-serif'
}
const Card = React.memo(({ name, load }) =>
  h(
    'div',
    { style: STYLE },
    h('strong', null, name),
    h('p', { style: { margin: '4px 0' } }, `Load ${load} %`),
    h('button', null, 'Open')
  )
)
const props = {
  layout: null,
  graphUpdatePolicy: 'preserve',
  defaultViewport: { center: { x: 0, y: 0 }, zoom: 0.5 },
  ariaLabel: 'Services',
  style: { width: '1280px', height: '800px' },
  renderNode: ({ data }) => h(Card, data)
}
const root = createRoot(document.querySelector('#graph'))
let nodes
let edges
const show = () => root.render(h(Graph, { ...props, graph: { nodes, edges } }))

window.bench = {
  async mount(count) {
    const columns = Math.ceil(Math.sqrt(count))
    nodes = Array.from({ length: count }, (_, i) => ({
      id: `n${i}`,
      label: `Service ${i}`,
      position: {
        x: ((i % columns) - columns / 2) * 240,
        y: (Math.floor(i / columns) - columns / 2) * 140
      },
      data: { name: `Service ${i}`, load: i % 100 }
    }))
    edges = nodes.slice(1).map(({ id }, i) => ({
      id: `e${i}`,
      source: `n${i >> 1}`,
      target: id
    }))
    show()
    await new Promise((resolve) => setTimeout(resolve, 1500))
  },
  change(place) {
    const { data } = nodes[place]
    nodes = [...nodes]
    nodes[place] = {
      ...nodes[place],
      data: { ...data, load: (data.load + 1) % 100 }
    }
    show()
  }
}
