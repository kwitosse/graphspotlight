import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer,
  type GraphLayerBounds,
  type GraphRenderer,
  type RenderSnapshot
} from '@graphspotlight/renderer'

// The title keeps its size while the area grows with the zoom.
const area: GraphLayerBounds = {
  x: -160,
  y: -110,
  width: 320,
  height: 220,
  margin: { top: 28, right: 0, bottom: 0, left: 0 }
}

function areaLayer(reserveRoom: boolean): CanvasGraphLayer {
  return {
    id: 'area',
    type: 'canvas',
    order: 'background',
    coordinates: 'world',
    ...(reserveRoom && { bounds: () => [area] }),
    draw(context, { snapshot }) {
      const { zoom } = snapshot.viewport
      const { x, y, width, height } = area
      context.fillStyle = '#dbeafe'
      context.fillRect(x, y, width, height)
      context.fillStyle = '#1e3a8a'
      context.font = `600 ${16 / zoom}px sans-serif`
      context.fillText('Europe', x, y - 10 / zoom)
    }
  }
}

class ReportingCanvas extends CanvasGraphRenderer {
  latest?: RenderSnapshot
  override render(snapshot: RenderSnapshot) {
    this.latest = snapshot
    super.render(snapshot)
  }
}

/** Fits a graph with an area that is larger than its nodes. */
export function mountArea(host: HTMLElement, report: (text: string) => void) {
  const renderer = new ReportingCanvas()
  const surface: GraphRenderer = renderer
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'berlin', label: 'Berlin', position: { x: -50, y: 0 } },
        { id: 'paris', label: 'Paris', position: { x: 50, y: 0 } }
      ],
      edges: [{ source: 'berlin', target: 'paris' }]
    }
  })
  engine.mount(host)
  let layer = renderer.addLayer(areaLayer(true))

  function show() {
    engine.fitToView({ padding: 16, extent: 'rendered' })
    engine.render()
    const { latest } = renderer
    const boxes =
      latest && surface.getLayerBounds ? renderer.getLayerBounds(latest) : []
    report(
      boxes.length === 0
        ? 'The view only makes room for the nodes.'
        : boxes
            .map(({ x, y, width, height, margin }) => {
              const { top = 0, right = 0, bottom = 0, left = 0 } = margin ?? {}
              return (
                `The view makes room for ${width} by ${height} from ${x}, ${y} ` +
                `and ${top + right + bottom + left} pixels for the title.`
              )
            })
            .join(' ')
    )
  }
  show()

  return {
    reserveRoom(reserve: boolean) {
      layer.dispose()
      layer = renderer.addLayer(areaLayer(reserve))
      show()
    },
    dispose: () => engine.destroy()
  }
}
