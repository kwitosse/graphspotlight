import '@xyflow/react/dist/base.css'

import {
  Handle,
  Position,
  ReactFlow,
  type Node,
  type NodeProps,
  type ReactFlowInstance
} from '@xyflow/react'
import { createElement as h, Fragment, memo } from 'react'
import { createRoot } from 'react-dom/client'

import { nextFrame, runPage } from './page'

type DotNode = Node<{ color: string; size: number }, 'dot'>

const centred = {
  left: '50%',
  top: '50%',
  width: 1,
  height: 1,
  minWidth: 0,
  minHeight: 0,
  border: 0,
  opacity: 0,
  transform: 'translate(-50%, -50%)'
}
// Memoized and declared outside, as the React Flow performance guide asks.
const Dot = memo(({ data }: NodeProps<DotNode>) =>
  h(
    Fragment,
    null,
    h('div', {
      style: {
        width: data.size,
        height: data.size,
        borderRadius: '50%',
        background: data.color
      }
    }),
    h(Handle, { type: 'target', position: Position.Top, style: centred }),
    h(Handle, { type: 'source', position: Position.Bottom, style: centred })
  )
)
const nodeTypes = { dot: Dot }

runPage(async ({ host, graph, camera }) => {
  const width = host.clientWidth
  const height = host.clientHeight
  const toViewport = (value: typeof camera) => ({
    x: width / 2 - value.x * value.zoom,
    y: height / 2 - value.y * value.zoom,
    zoom: value.zoom
  })
  const nodes = graph.nodes.map((node): DotNode => ({
    id: node.id,
    type: 'dot',
    position: { x: node.x - node.radius, y: node.y - node.radius },
    data: { color: node.color, size: node.radius * 2 }
  }))
  const edges = graph.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: 'straight',
    style: { stroke: edge.color, strokeWidth: edge.width }
  }))
  const instance = await new Promise<ReactFlowInstance<DotNode>>((resolve) =>
    createRoot(host).render(
      h(ReactFlow<DotNode>, {
        defaultNodes: nodes,
        defaultEdges: edges,
        nodeTypes,
        defaultViewport: toViewport(camera),
        // The default lower limit of 0.5 cannot show a large graph as a whole.
        minZoom: 0.001,
        maxZoom: 100,
        onInit: resolve
      })
    )
  )
  // Edges appear only after React Flow has measured the nodes.
  const paths = host.getElementsByClassName('react-flow__edge-path')
  while (paths.length < edges.length) await nextFrame()
  const viewport = host.querySelector('.react-flow__viewport')!
  return {
    getCamera: () => {
      const { x, y, zoom } = instance.getViewport()
      return { x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom, zoom }
    },
    setCamera: (next) => void instance.setViewport(toViewport(next)),
    // React Flow has no redraw event. Each camera step rewrites this style.
    onRender: (callback) => {
      const observer = new MutationObserver(callback)
      observer.observe(viewport, { attributeFilter: ['style'] })
      return () => observer.disconnect()
    }
  }
})
