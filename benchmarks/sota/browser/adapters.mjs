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

export const adapters = {
  graphspotlight: graphspotlight('canvas'),
  'graphspotlight-webgl': graphspotlight('webgl'),
  sigma,
  cytoscape,
  g6
}
