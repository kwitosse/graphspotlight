// React components as nodes, in a tree with straight edges. React Flow gets the
// same component, camera and data.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph } from '@graphspotlight/react'
import { Handle, Position, ReactFlow } from '@xyflow/react'
import css from '@xyflow/react/dist/base.css'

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
const ZOOM = 0.5
const props = {
  layout: null,
  graphUpdatePolicy: 'preserve',
  defaultViewport: { center: { x: 0, y: 0 }, zoom: ZOOM },
  ariaLabel: 'Services',
  style: { width: '1280px', height: '800px' },
  renderNode: ({ data }) => h(Card, data)
}
const root = createRoot(document.querySelector('#graph'))
let nodes
let edges

const flowProps = {
  defaultViewport: { x: 640, y: 400, zoom: ZOOM },
  minZoom: 0.01,
  nodeOrigin: [0.5, 0.5],
  // As in the graph above, where the pointer moves the view.
  nodesDraggable: false,
  nodeTypes: {
    card: React.memo(({ data }) =>
      h(
        React.Fragment,
        null,
        h(Handle, { type: 'target', position: Position.Top }),
        h(Card, data),
        h(Handle, { type: 'source', position: Position.Bottom })
      )
    )
  }
}
const views = {
  'graphspotlight-react': () => h(Graph, { ...props, graph: { nodes, edges } }),
  'react-flow': () => h(ReactFlow, { ...flowProps, nodes, edges }),
  'react-flow-visible': () =>
    h(ReactFlow, {
      ...flowProps,
      nodes,
      edges,
      onlyRenderVisibleElements: true
    })
}
let show

window.bench = {
  async mount(library, count) {
    const flow = library.startsWith('react-flow')
    if (flow) {
      const style = document.createElement('style')
      style.textContent = css
      document.head.append(style)
    }
    show = () => root.render(views[library]())
    const columns = Math.ceil(Math.sqrt(count))
    nodes = Array.from({ length: count }, (_, i) => ({
      id: `n${i}`,
      label: `Service ${i}`,
      position: {
        x: ((i % columns) - columns / 2) * 240,
        y: (Math.floor(i / columns) - columns / 2) * 140
      },
      data: { name: `Service ${i}`, load: i % 100 },
      ...(flow ? { type: 'card' } : {})
    }))
    edges = nodes.slice(1).map(({ id }, i) => ({
      id: `e${i}`,
      source: `n${i >> 1}`,
      target: id,
      ...(flow ? { type: 'straight' } : {})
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
