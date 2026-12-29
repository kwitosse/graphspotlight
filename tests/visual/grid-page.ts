// Runs in the browser: the same graph with a grid behind it, on both renderers.
import { attachGraphGrid, createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  type GraphImageExportOptions
} from '@graphspotlight/renderer'
import { exportGraphPdf } from '@graphspotlight/renderer/pdf'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

function show(
  kind: 'canvas' | 'webgl',
  pattern: 'dots' | 'lines',
  /** More nodes in the lower half, for the shortcuts of large graphs. */
  more = 0
) {
  document.body.innerHTML =
    '<style>body{margin:0}#graph{width:600px;height:400px}</style><div id="graph"></div>'
  const renderer =
    kind === 'canvas' ? new CanvasGraphRenderer() : new WebGLGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'a', position: { x: -100, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } },
        ...Array.from({ length: more }, (_, index) => ({
          id: index,
          position: { x: (index % 200) * 3 - 300, y: 100 + index / 200 }
        }))
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    theme: { backgroundColor: '#fff7e0' },
    viewport: {
      width: 600,
      height: 400,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 8
    }
  })
  engine.mount(document.querySelector<HTMLElement>('#graph')!)
  engine.render()
  const grid = attachGraphGrid(engine, {
    pattern,
    size: 40,
    color: '#ff0000',
    opacity: 1,
    thickness: 6
  })
  engine.render()
  window.grid = {
    remove: () => {
      grid()
      engine.render()
    },
    move: (x, zoom) => {
      engine.setViewport({ center: { x, y: 0 }, zoom })
      engine.render()
    },
    backend: () =>
      renderer instanceof WebGLGraphRenderer ? renderer.backend : 'canvas',
    png: (options) => renderer.exportImage(options).dataUrl,
    svg: (options) => renderer.exportSvg(options).dataUrl,
    pdf: async () =>
      (await exportGraphPdf(renderer, { scope: 'viewport', backdrop: true }))
        .blob.size
  }
}

declare global {
  interface Window {
    showGrid: typeof show
    grid: {
      remove(): void
      move(x: number, zoom: number): void
      backend(): string
      png(options?: GraphImageExportOptions): string
      svg(options?: { backdrop?: boolean }): string
      pdf(): Promise<number>
    }
  }
}
window.showGrid = show
