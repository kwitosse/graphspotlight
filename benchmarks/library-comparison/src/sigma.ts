import Graph from 'graphology'
import Sigma from 'sigma'

import { runPage } from './page'

runPage(async ({ host, graph, camera }) => {
  const data = new Graph()
  // Sigma's y axis points up.
  for (const node of graph.nodes)
    data.addNode(node.id, {
      x: node.x,
      y: -node.y,
      size: node.radius,
      color: node.color
    })
  for (const edge of graph.edges)
    data.addEdgeWithKey(edge.id, edge.source, edge.target, {
      size: edge.width,
      color: edge.color
    })
  const renderer = new Sigma(data, host, {
    settings: {
      stagePadding: 48,
      // Sizes scale with zoom, as in the other libraries.
      itemSizesReference: 'positions',
      zoomToSizeRatioFunction: (ratio) => ratio,
      // Otherwise edges stay thick when zoomed out and hide the nodes.
      minEdgeThickness: 0,
      minNodeSize: 0
    }
  })
  const view = renderer.getCamera()
  const centre = { x: host.clientWidth / 2, y: host.clientHeight / 2 }
  const zoomNow = (): number => {
    const a = renderer.graphToViewport({ x: 0, y: 0 })
    const b = renderer.graphToViewport({ x: 100, y: 0 })
    return Math.hypot(b.x - a.x, b.y - a.y) / 100
  }
  const unitZoom = zoomNow() * view.ratio
  const getCamera = () => {
    const { x, y } = renderer.viewportToGraph(centre)
    return { x, y: -y, zoom: zoomNow() }
  }
  const setCamera = (next: typeof camera): void => {
    const { x, y } = renderer.graphToFramedGraph({ x: next.x, y: -next.y })
    view.setState({ x, y, ratio: unitZoom / next.zoom })
  }
  const initial = getCamera()
  if (
    Math.abs(initial.zoom / camera.zoom - 1) > 0.02 ||
    Math.hypot(initial.x - camera.x, initial.y - camera.y) * camera.zoom > 4
  )
    throw new Error(
      `Sigma starts elsewhere: ${JSON.stringify({ initial, camera })}`
    )
  return {
    getCamera,
    setCamera,
    onRender: (callback) => {
      renderer.on('afterRender', callback)
      return () => void renderer.off('afterRender', callback)
    }
  }
})
