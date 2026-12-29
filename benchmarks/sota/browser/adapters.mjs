// One adapter per library, all with the same picture: circles of radius 5,
// thin straight edges without arrows, the same camera. An adapter can move the
// camera, mark a node and move a node. `flush` draws what is pending.

const NODE_COLOR = '#2563eb'
const EDGE_COLOR = '#94a3b8'

const graphspotlight = (backend) => async (host, graph, camera, options) => {
  const { createGraphEngine } = await import('@graphspotlight/engine')
  const { createGraphRenderer } = await import('@graphspotlight/renderer-webgl')
  const { GRAPHORA_STYLE_ATTRIBUTE: STYLE } =
    await import('@graphspotlight/renderer')
  const node = { [STYLE]: { fill: NODE_COLOR, radius: 5, strokeWidth: 0 } }
  const edge = {
    [STYLE]: { stroke: EDGE_COLOR, strokeWidth: 0.6, arrow: { end: false } }
  }
  const data = {
    nodes: graph.nodes.map(({ id, x, y }) => ({
      id,
      position: { x, y },
      attributes: node,
      ...(options.labels
        ? { label: options.labels === 'all' ? id : `Node ${id}` }
        : {})
    })),
    edges: graph.edges.map(({ id, source, target }) => ({
      id,
      source,
      target,
      attributes: edge
    }))
  }
  const renderer = createGraphRenderer({
    renderer: backend,
    ...(options.labels === 'all' ? { labels: { mode: 'all' } } : {})
  })
  const engine = createGraphEngine({
    graph: data,
    renderer,
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: camera.x, y: camera.y },
      zoom: camera.zoom,
      minZoom: 1e-4,
      maxZoom: 100
    }
  })
  engine.mount(host)
  return {
    setCamera: ({ x, y, zoom }) =>
      engine.setViewport({ center: { x, y }, zoom }),
    hover: (id) => engine.setInteractionState({ hoveredNodeId: id }),
    drag: (id, x, y) => engine.updateNodePosition(id, { x, y }),
    pick: (x, y) => engine.pick({ x, y }),
    labels: () =>
      graph.nodes.flatMap(({ id }) =>
        renderer.getItemLabels({ type: 'node', id }).map(({ bounds }) => bounds)
      ),
    labelIds: () =>
      new Set(
        graph.nodes.flatMap(({ id }) =>
          renderer.getItemLabels({ type: 'node', id }).length ? [id] : []
        )
      ),
    destroy: () => engine.destroy()
  }
}

async function sigma(host, graph, camera, options) {
  const [{ default: Graph }, { default: Sigma }] = await Promise.all([
    import('graphology'),
    import('sigma')
  ])
  const data = new Graph({ multi: true })
  for (const { id, x, y } of graph.nodes)
    data.addNode(id, {
      x,
      y: -y,
      size: 5,
      color: NODE_COLOR,
      ...(options.labels ? { label: `Node ${id}` } : {})
    })
  for (const { id, source, target } of graph.edges)
    data.addEdgeWithKey(id, source, target, { size: 0.6, color: EDGE_COLOR })
  const renderer = new Sigma(data, host, {
    settings: {
      stagePadding: 0,
      itemSizesReference: 'positions',
      zoomToSizeRatioFunction: (ratio) => ratio,
      minEdgeThickness: 0,
      minNodeSize: 0
    }
  })
  const view = renderer.getCamera()
  const a = renderer.graphToViewport({ x: 0, y: 0 })
  const b = renderer.graphToViewport({ x: 100, y: 0 })
  const unitZoom = (Math.hypot(b.x - a.x, b.y - a.y) / 100) * view.ratio
  const setCamera = ({ x, y, zoom }) =>
    view.setState({
      ...renderer.graphToFramedGraph({ x, y: -y }),
      ratio: unitZoom / zoom
    })
  setCamera(camera)
  let marked
  return {
    setCamera,
    hover(id) {
      // The way of Sigma itself. A changed attribute would process all items.
      if (marked) renderer.setNodeState(marked, { isHovered: false })
      renderer.setNodeState(id, { isHovered: true })
      marked = id
    },
    // Sigma's own dragging changes the attributes, too.
    drag: (id, x, y) => data.mergeNodeAttributes(id, { x, y: -y }),
    destroy: () => renderer.kill()
  }
}

async function cytoscape(host, graph, camera, options) {
  const { default: create } = await import('cytoscape')
  const viewport = ({ x, y, zoom }) => ({
    zoom,
    pan: {
      x: host.clientWidth / 2 - x * zoom,
      y: host.clientHeight / 2 - y * zoom
    }
  })
  const cy = create({
    container: host,
    elements: [
      ...graph.nodes.map(({ id, x, y }) => ({
        data: { id, label: `Node ${id}` },
        position: { x, y }
      })),
      ...graph.edges.map(({ id, source, target }) => ({
        data: { id, source, target }
      }))
    ],
    layout: { name: 'preset', fit: false },
    minZoom: 1e-4,
    maxZoom: 100,
    ...viewport(camera),
    style: [
      {
        selector: 'node',
        style: {
          width: 10,
          height: 10,
          'background-color': NODE_COLOR,
          ...(options.labels ? { label: 'data(label)', 'font-size': 12 } : {})
        }
      },
      { selector: '.hover', style: { 'background-color': '#f97316' } },
      {
        selector: 'edge',
        style: {
          width: 0.6,
          'line-color': EDGE_COLOR,
          'curve-style': 'haystack'
        }
      }
    ]
  })
  let marked
  return {
    setCamera: (next) => cy.viewport(viewport(next)),
    hover(id) {
      marked?.removeClass('hover')
      marked = cy.$id(id).addClass('hover')
    },
    drag: (id, x, y) => cy.$id(id).position({ x, y }),
    destroy: () => cy.destroy()
  }
}

async function g6(host, graph, camera, options) {
  const { Graph } = await import('@antv/g6')
  const chart = new Graph({
    container: host,
    width: host.clientWidth,
    height: host.clientHeight,
    animation: false,
    zoomRange: [1e-4, 100],
    data: {
      nodes: graph.nodes.map(({ id, x, y }) => ({ id, style: { x, y } })),
      edges: graph.edges.map((edge) => ({ ...edge }))
    },
    node: {
      style: {
        size: 10,
        fill: NODE_COLOR,
        ...(options.labels ? { labelText: ({ id }) => `Node ${id}` } : {})
      },
      state: { hover: { fill: '#f97316' } }
    },
    edge: { style: { stroke: EDGE_COLOR, lineWidth: 0.6 } }
  })
  await chart.render()
  const setCamera = async ({ x, y, zoom }) => {
    await chart.zoomTo(zoom, false)
    const [px, py] = chart.getViewportByCanvas([x, y])
    await chart.translateBy(
      [host.clientWidth / 2 - px, host.clientHeight / 2 - py],
      false
    )
  }
  await setCamera(camera)
  let marked
  return {
    setCamera,
    async hover(id) {
      await chart.setElementState({
        ...(marked ? { [marked]: [] } : {}),
        [id]: ['hover']
      })
      marked = id
    },
    drag: (id, x, y) => chart.translateElementTo({ [id]: [x, y] }, false),
    destroy: () => chart.destroy()
  }
}

/** Nodes and edges as props, as its guides show. Dragging replaces a node, too. */
async function reactFlow(host, graph, camera) {
  const [
    { default: React },
    { default: ReactDOM },
    { ReactFlow, Handle, Position },
    { default: css }
  ] = await Promise.all([
    import('react'),
    import('react-dom/client'),
    import('@xyflow/react'),
    import('@xyflow/react/dist/base.css')
  ])
  const h = React.createElement
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const center = {
    opacity: 0,
    top: '50%',
    left: '50%',
    minWidth: 0,
    minHeight: 0,
    width: 0,
    height: 0,
    border: 0
  }
  const Dot = React.memo(() =>
    h(
      'div',
      {
        style: {
          width: 10,
          height: 10,
          borderRadius: 5,
          background: NODE_COLOR
        }
      },
      h(Handle, { type: 'target', position: Position.Top, style: center }),
      h(Handle, { type: 'source', position: Position.Bottom, style: center })
    )
  )
  const nodeTypes = { dot: Dot }
  const viewport = ({ x, y, zoom }) => ({
    x: host.clientWidth / 2 - x * zoom,
    y: host.clientHeight / 2 - y * zoom,
    zoom
  })
  let nodes = graph.nodes.map(({ id, x, y }) => ({
    id,
    type: 'dot',
    position: { x, y },
    data: {}
  }))
  const edges = graph.edges.map((edge) => ({
    ...edge,
    type: 'straight',
    style: { stroke: EDGE_COLOR, strokeWidth: 0.6 }
  }))
  const places = new Map(nodes.map(({ id }, index) => [id, index]))
  const root = ReactDOM.createRoot(host)
  let flow
  const props = {
    edges,
    nodeTypes,
    nodeOrigin: [0.5, 0.5],
    defaultViewport: viewport(camera),
    minZoom: 1e-4,
    maxZoom: 100,
    onInit: (instance) => (flow = instance)
  }
  const show = () => root.render(h(ReactFlow, { ...props, nodes }))
  show()
  // It draws the edges once it has measured the nodes.
  while (edges.length > 0 && !(flow && host.querySelector('.react-flow__edge')))
    await new Promise((resolve) => requestAnimationFrame(resolve))
  return {
    setCamera: (next) => flow.setViewport(viewport(next)),
    drag(id, x, y) {
      const place = places.get(id)
      nodes = [...nodes]
      nodes[place] = { ...nodes[place], position: { x, y } }
      show()
    },
    destroy() {
      root.unmount()
      style.remove()
    }
  }
}

async function visNetwork(host, graph, camera) {
  const [{ Network }, { DataSet }] = await Promise.all([
    import('vis-network'),
    import('vis-data')
  ])
  const network = new Network(
    host,
    {
      nodes: new DataSet(graph.nodes.map(({ id, x, y }) => ({ id, x, y }))),
      edges: new DataSet(
        graph.edges.map(({ id, source, target }) => ({
          id,
          from: source,
          to: target
        }))
      )
    },
    {
      physics: false,
      layout: { improvedLayout: false },
      nodes: {
        shape: 'dot',
        size: 5,
        borderWidth: 0,
        color: { background: NODE_COLOR, highlight: '#f97316' }
      },
      edges: { smooth: false, width: 0.6, color: EDGE_COLOR }
    }
  )
  const setCamera = ({ x, y, zoom }) =>
    network.moveTo({ position: { x, y }, scale: zoom, animation: false })
  setCamera(camera)
  return {
    setCamera,
    // It offers no call that marks a node as the pointer does.
    hover: (id) => network.selectNodes([id], false),
    drag: (id, x, y) => network.moveNode(id, x, y),
    destroy: () => network.destroy()
  }
}

/** The same drawing code as in `react-force-graph`, without its simulation. */
async function forceGraph(host, graph, camera) {
  const { default: ForceGraph } = await import('force-graph')
  const nodes = graph.nodes.map(({ id, x, y }) => ({ id, x, y, fx: x, fy: y }))
  const links = graph.edges.map((edge) => ({ ...edge }))
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let marked
  const color = (node) => (node.id === marked ? '#f97316' : NODE_COLOR)
  const chart = new ForceGraph(host)
    .width(host.clientWidth)
    .height(host.clientHeight)
    .minZoom(1e-4)
    .maxZoom(100)
    .nodeRelSize(5)
    .nodeColor(color)
    .linkColor(() => EDGE_COLOR)
    .linkWidth(0.6)
    .cooldownTicks(0)
    .graphData({ nodes, links })
  const setCamera = ({ x, y, zoom }) => chart.zoom(zoom).centerAt(x, y)
  setCamera(camera)
  // Its first frame often has no edges yet, from 1,000 nodes on. They come once
  // it has replaced the ids at their ends by nodes.
  const complete = new Promise((resolve) =>
    chart.onRenderFramePost(() => {
      if (typeof links.at(-1)?.source !== 'string') resolve()
    })
  )
  return {
    complete,
    setCamera,
    hover(id) {
      marked = id
      // Setting an accessor again draws again.
      chart.nodeColor(color)
    },
    drag(id, x, y) {
      Object.assign(byId.get(id), { x, y, fx: x, fy: y })
      chart.nodeColor(color)
    },
    destroy: () => chart._destructor()
  }
}

/** Draws the given places, so its simulation on the graphics card is off. */
async function cosmos(host, graph, camera) {
  const { Graph } = await import('@cosmos.gl/graph')
  let moved
  const chart = new Graph(host, {
    enableSimulation: false,
    enableDrag: false,
    fitViewOnInit: false,
    rescalePositions: false,
    transitionDuration: 0,
    scalePointsOnZoom: true,
    scaleLinksOnZoom: true,
    curvedLinks: false,
    linkVisibilityMinTransparency: 1,
    backgroundColor: '#ffffff',
    pointDefaultColor: NODE_COLOR,
    pointDefaultSize: 10,
    linkDefaultColor: EDGE_COLOR,
    linkDefaultWidth: 0.6,
    onZoom: () => moved?.()
  })
  await chart.ready
  const places = new Map(graph.nodes.map(({ id }, index) => [id, index]))
  chart.setPointPositions(
    new Float32Array(graph.nodes.flatMap(({ x, y }) => [x, -y]))
  )
  chart.setLinks(
    new Float32Array(
      graph.edges.flatMap(({ source, target }) => [
        places.get(source),
        places.get(target)
      ])
    )
  )
  chart.render()
  const a = chart.spaceToScreenPosition([0, 0])
  const b = chart.spaceToScreenPosition([100, 0])
  const unitZoom = Math.abs(b[0] - a[0]) / 100 / chart.getZoomLevel()
  const setCamera = ({ x, y, zoom }) =>
    chart.setZoomTransformByPointPositions(
      new Float32Array([x, -y]),
      0,
      zoom / unitZoom,
      0,
      false
    )
  setCamera(camera)
  // It takes the camera over only after its first frame, which is empty. The
  // next frame shows the graph.
  const complete = new Promise((resolve) => (moved = resolve)).then(
    () => new Promise(requestAnimationFrame)
  )
  return {
    complete,
    setCamera,
    hover: (id) => chart.setHostHoveredPoint(places.get(id)),
    drag: (id, x, y) => chart.setPointPosition(places.get(id), x, -y),
    destroy: () => chart.destroy()
  }
}

export const adapters = {
  graphspotlight: graphspotlight('canvas'),
  'graphspotlight-webgl': graphspotlight('webgl'),
  sigma,
  cytoscape,
  g6,
  'react-flow': reactFlow,
  'vis-network': visNetwork,
  'force-graph': forceGraph,
  cosmos
}
