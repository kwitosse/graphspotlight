// The changes of `updates.mjs` in other libraries: one node gets another color,
// or 5 nodes with a name and an edge are new. React Flow gets them as props, the
// others through the calls that their guides show. All of them show the names.
import * as React from 'react'
import { createRoot } from 'react-dom/client'

export const COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626']
const EDGE_COLOR = '#94a3b8'
const RADIUS = 10

const host = document.querySelector('#graph')
/** The camera of the engine in `updates.mjs`, with everything in view. */
const camera = ({ nodes }) => {
  const side = Math.sqrt(nodes.length) * 40
  return { x: side / 2, y: side / 2, zoom: 760 / side }
}

export function throughProps({ nodes, edges }, show) {
  show({ nodes, edges })
  return {
    setData(place, data) {
      nodes = [...nodes]
      nodes[place] = { ...nodes[place], data }
      show({ nodes, edges })
    },
    /** The oldest nodes go, as in a graph that shows the last minutes. */
    replace(amount, newNodes, newEdges) {
      if (amount > 0) {
        const gone = new Set(nodes.slice(0, amount).map(({ id }) => id))
        edges = edges.filter(
          ({ source, target }) => !gone.has(source) && !gone.has(target)
        )
      }
      nodes = [...nodes.slice(amount), ...newNodes]
      edges = [...edges, ...newEdges]
      show({ nodes, edges })
    }
  }
}

async function reactFlow(graph) {
  const [{ ReactFlow, Handle, Position }, { default: css }] = await Promise.all(
    [import('@xyflow/react'), import('@xyflow/react/dist/base.css')]
  )
  const h = React.createElement
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const Service = React.memo(({ data }) =>
    h(
      'div',
      {
        style: {
          width: 2 * RADIUS,
          height: 2 * RADIUS,
          borderRadius: RADIUS,
          background: COLORS[data.state]
        }
      },
      h(Handle, { type: 'target', position: Position.Top }),
      h(Handle, { type: 'source', position: Position.Bottom }),
      h(
        'span',
        {
          style: {
            position: 'absolute',
            top: '100%',
            font: '12px sans-serif',
            whiteSpace: 'nowrap'
          }
        },
        data.label
      )
    )
  )
  const nodeTypes = { service: Service }
  const { x, y, zoom } = camera(graph)
  const props = {
    nodeTypes,
    nodeOrigin: [0.5, 0.5],
    minZoom: 0.001,
    defaultViewport: { x: 640 - x * zoom, y: 400 - y * zoom, zoom }
  }
  const toNode = ({ id, label, position, data }) => ({
    id,
    type: 'service',
    position,
    data: { ...data, label }
  })
  const toEdge = (edge) => ({ ...edge, type: 'straight' })
  const root = createRoot(host)
  const app = throughProps(
    { nodes: graph.nodes.map(toNode), edges: graph.edges.map(toEdge) },
    ({ nodes, edges }) => root.render(h(ReactFlow, { ...props, nodes, edges }))
  )
  return {
    setData: (place, data) =>
      app.setData(place, { ...data, label: graph.nodes[place].label }),
    add: (nodes, edges) => app.replace(0, nodes.map(toNode), edges.map(toEdge))
  }
}

async function sigma(graph) {
  const [{ default: Graph }, { default: Sigma }] = await Promise.all([
    import('graphology'),
    import('sigma')
  ])
  const data = new Graph({ multi: true })
  const addNode = ({ id, label, position: { x, y }, data: { state } }) =>
    data.addNode(id, { x, y: -y, size: 3, color: COLORS[state], label })
  const addEdge = ({ id, source, target }) =>
    data.addEdgeWithKey(id, source, target, { size: 1, color: EDGE_COLOR })
  graph.nodes.forEach(addNode)
  graph.edges.forEach(addEdge)
  new Sigma(data, host)
  return {
    setData: (place, { state }) =>
      data.setNodeAttribute(graph.nodes[place].id, 'color', COLORS[state]),
    add(nodes, edges) {
      nodes.forEach(addNode)
      edges.forEach(addEdge)
    }
  }
}

async function cytoscape(graph) {
  const { default: create } = await import('cytoscape')
  const { x, y, zoom } = camera(graph)
  const toElements = (nodes, edges) => [
    ...nodes.map(({ id, label, position, data: { state } }) => ({
      data: { id, label, color: COLORS[state] },
      position: { ...position }
    })),
    ...edges.map(({ id, source, target }) => ({ data: { id, source, target } }))
  ]
  const cy = create({
    container: host,
    elements: toElements(graph.nodes, graph.edges),
    layout: { name: 'preset', fit: false },
    minZoom: 0.001,
    zoom,
    pan: { x: 640 - x * zoom, y: 400 - y * zoom },
    style: [
      {
        selector: 'node',
        style: {
          width: 2 * RADIUS,
          height: 2 * RADIUS,
          label: 'data(label)',
          'font-size': 12,
          'background-color': 'data(color)'
        }
      },
      {
        selector: 'edge',
        style: { width: 1, 'line-color': EDGE_COLOR, 'curve-style': 'haystack' }
      }
    ]
  })
  return {
    setData: (place, { state }) =>
      cy.$id(graph.nodes[place].id).data('color', COLORS[state]),
    add: (nodes, edges) => cy.add(toElements(nodes, edges))
  }
}

async function g6(graph) {
  const { Graph } = await import('@antv/g6')
  const toNode = ({ id, label, position: { x, y }, data: { state } }) => ({
    id,
    style: { x, y, fill: COLORS[state], labelText: label }
  })
  const chart = new Graph({
    container: host,
    width: host.clientWidth,
    height: host.clientHeight,
    animation: false,
    autoFit: 'view',
    zoomRange: [0.001, 10],
    data: {
      nodes: graph.nodes.map(toNode),
      edges: graph.edges.map((edge) => ({ ...edge }))
    },
    node: { style: { size: 2 * RADIUS } },
    edge: { style: { stroke: EDGE_COLOR } }
  })
  await chart.render()
  return {
    setData(place, { state }) {
      chart.updateNodeData([
        { id: graph.nodes[place].id, style: { fill: COLORS[state] } }
      ])
      return chart.draw()
    },
    add(nodes, edges) {
      chart.addData({ nodes: nodes.map(toNode), edges })
      return chart.draw()
    }
  }
}

async function visNetwork(graph) {
  const [{ Network }, { DataSet }] = await Promise.all([
    import('vis-network'),
    import('vis-data')
  ])
  const toNode = ({ id, label, position: { x, y }, data: { state } }) => ({
    id,
    label,
    x,
    y,
    color: COLORS[state]
  })
  const toEdge = ({ id, source, target }) => ({ id, from: source, to: target })
  const nodes = new DataSet(graph.nodes.map(toNode))
  const edges = new DataSet(graph.edges.map(toEdge))
  const { zoom: scale, ...position } = camera(graph)
  new Network(
    host,
    { nodes, edges },
    {
      physics: false,
      layout: { improvedLayout: false },
      nodes: { shape: 'dot', size: RADIUS },
      edges: { smooth: false, color: EDGE_COLOR }
    }
  ).moveTo({ position, scale, animation: false })
  return {
    setData: (place, { state }) =>
      nodes.update({ id: graph.nodes[place].id, color: COLORS[state] }),
    add(newNodes, newEdges) {
      nodes.add(newNodes.map(toNode))
      edges.add(newEdges.map(toEdge))
    }
  }
}

/** It has no names on the canvas, so an own drawing shows them. */
async function forceGraph(graph) {
  const { default: ForceGraph } = await import('force-graph')
  const toNode = ({ id, label, position: { x, y }, data }) => ({
    ...{ id, label, x, y, fx: x, fy: y },
    color: COLORS[data.state]
  })
  let nodes = graph.nodes.map(toNode)
  let links = graph.edges.map((edge) => ({ ...edge }))
  const { x, y, zoom } = camera(graph)
  const chart = new ForceGraph(host)
    .width(host.clientWidth)
    .height(host.clientHeight)
    .minZoom(0.001)
    .nodeRelSize(RADIUS)
    .nodeColor('color')
    .linkColor(() => EDGE_COLOR)
    .nodeCanvasObjectMode(() => 'after')
    .nodeCanvasObject(({ label, x, y }, context) => {
      context.font = '12px sans-serif'
      context.textAlign = 'center'
      context.fillStyle = '#0f172a'
      context.fillText(label, x, y + RADIUS + 12)
    })
    .cooldownTicks(0)
    // Without this it paints only a few of the frames in which nodes arrive.
    .autoPauseRedraw(false)
    .graphData({ nodes, links })
    .zoom(zoom)
    .centerAt(x, y)
  return {
    setData(place, { state }) {
      nodes[place].color = COLORS[state]
      chart.nodeColor('color')
    },
    add(newNodes, newEdges) {
      nodes = [...nodes, ...newNodes.map(toNode)]
      links = [...links, ...newEdges.map((edge) => ({ ...edge }))]
      chart.graphData({ nodes, links })
    }
  }
}

export const others = {
  'react-flow': reactFlow,
  sigma,
  cytoscape,
  g6,
  'vis-network': visNetwork,
  'force-graph': forceGraph
}
