import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE,
  type WorldStrokeOptions
} from '@graphspotlight/renderer'
import { createWorldStrokeScaler } from '@graphspotlight/renderer/internal'
import {
  createGraphRenderer,
  WebGLGraphRenderer,
  type WebGLGraphRendererOptions
} from '@graphspotlight/renderer-webgl'

const edgeWidth = 7

export function mountNativeWorldStrokes(
  surface: HTMLElement,
  backend: 'canvas' | 'webgl',
  worldSized: boolean
) {
  const edgeSizing: WorldStrokeOptions | undefined = worldSized
    ? { minPixels: 5 }
    : undefined
  const webgl: WebGLGraphRendererOptions = { worldEdgeStroke: edgeSizing }
  const renderer =
    backend === 'canvas'
      ? new CanvasGraphRenderer({
          worldEdgeStroke: edgeSizing,
          worldInteractionNodeStroke: worldSized ? { minPixels: 3 } : undefined
        })
      : createGraphRenderer({ ...webgl, renderer: 'webgl' })
  const toCss = createWorldStrokeScaler(edgeSizing)
  const authoredEdges = [{ style: { strokeWidth: edgeWidth } }]
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'start', position: { x: -80, y: 0 } },
        { id: 'end', position: { x: 80, y: 0 } },
        { id: 'idle', position: { x: 0, y: -45 } }
      ],
      edges: [{ id: 'connection', source: 'start', target: 'end' }]
    },
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    }),
    theme: {
      backgroundColor: '#ffffff',
      node: { fill: '#f8fafc', stroke: '#334155', strokeWidth: 3 },
      edge: { stroke: '#a21caf', strokeWidth: edgeWidth, arrow: { end: false } }
    },
    interaction: { selectedNodeIds: ['start'] },
    interactionStyles: {
      selection: { node: { strokeWidth: 5, stroke: '#0369a1' } }
    },
    renderer
  })
  engine.mount(surface)
  engine.render()
  return {
    engine,
    renderer,
    edgeCssWidth() {
      return (toCss?.(authoredEdges, engine.getViewport().zoom) ??
        authoredEdges)[0].style.strokeWidth
    },
    activeBackend() {
      return renderer instanceof WebGLGraphRenderer
        ? renderer.backend
        : 'canvas'
    },
    setDashed(dashed: boolean) {
      engine.store.updateEdgeAttributes(
        'connection',
        dashed ? { [GRAPHORA_STYLE_ATTRIBUTE]: { strokeDash: [9, 4] } } : {},
        'replace'
      )
      engine.render()
    },
    setZoom(zoom: number) {
      engine.setViewport({ zoom })
      engine.render()
    },
    destroy() {
      engine.destroy()
    }
  }
}
