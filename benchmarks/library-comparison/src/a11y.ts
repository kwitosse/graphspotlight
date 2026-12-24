import '@xyflow/react/dist/style.css'

import { Graph as SpotlightGraph, type GraphRef } from '@graphspotlight/react'
import { ReactFlow, type ReactFlowInstance } from '@xyflow/react'
import cytoscape from 'cytoscape'
import Graph from 'graphology'
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import Sigma from 'sigma'

/** What a key press can change, read through each library's own API. */
interface Snapshot {
  camera: string
  selection: string
  positions: string
}

declare global {
  interface Window {
    snapshot?: () => Snapshot
  }
}

const nodes = [
  { id: 'gateway', label: 'Gateway', x: 0, y: 0 },
  { id: 'orders', label: 'Orders', x: 220, y: 0 },
  { id: 'database', label: 'Database', x: 440, y: 0 }
]
const edges = [
  { id: 'gateway-orders', source: 'gateway', target: 'orders' },
  { id: 'orders-database', source: 'orders', target: 'database' }
]
const host = document.querySelector<HTMLDivElement>('#graph')!
const json = JSON.stringify

const spotlight = (): void => {
  createRoot(host).render(
    h(SpotlightGraph, {
      graph: {
        nodes: nodes.map(({ id, label, x, y }) => ({
          id,
          label,
          position: { x, y }
        })),
        edges
      },
      defaultViewport: { center: { x: 220, y: 0 }, zoom: 1 },
      style: { width: '100%', height: '100%' },
      onReady: (api: GraphRef) => {
        const engine = api.getEngine()!
        window.snapshot = () => {
          const { center, zoom } = engine.getViewport()
          return {
            camera: json([center, zoom]),
            selection: json(engine.getInteractionState()),
            positions: json(engine.snapshot().nodes.map((n) => n.position))
          }
        }
      }
    })
  )
}

const libraries: Record<string, () => void> = {
  graphspotlight: spotlight,
  'react-flow': () =>
    createRoot(host).render(
      h(ReactFlow, {
        defaultNodes: nodes.map(({ id, label, x, y }) => ({
          id,
          position: { x, y },
          data: { label }
        })),
        defaultEdges: edges,
        fitView: true,
        onInit: (flow: ReactFlowInstance) => {
          window.snapshot = () => ({
            camera: json(flow.getViewport()),
            selection: json([
              flow.getNodes().filter((n) => n.selected).length,
              flow.getEdges().filter((e) => e.selected).length
            ]),
            positions: json(flow.getNodes().map((n) => n.position))
          })
        }
      })
    ),
  cytoscape: () => {
    const cy = cytoscape({
      container: host,
      elements: [
        ...nodes.map(({ id, label, x, y }) => ({
          data: { id, label },
          position: { x, y }
        })),
        ...edges.map((data) => ({ data }))
      ],
      layout: { name: 'preset' },
      style: [{ selector: 'node', style: { label: 'data(label)' } }]
    })
    window.snapshot = () => ({
      camera: json([cy.pan(), cy.zoom()]),
      selection: json(cy.$(':selected').map((element) => element.id())),
      positions: json(cy.nodes().map((node) => node.position()))
    })
  },
  sigma: () => {
    const graph = new Graph()
    for (const { id, ...attributes } of nodes)
      graph.addNode(id, { ...attributes, size: 10 })
    for (const { source, target } of edges) graph.addEdge(source, target)
    const renderer = new Sigma(graph, host)
    window.snapshot = () => ({
      camera: json(renderer.getCamera().getState()),
      selection: 'none built in',
      positions: json(graph.mapNodes((_, { x, y }) => [x, y]))
    })
  }
}

libraries[new URLSearchParams(location.search).get('library')!]()
