import { createGraphEngine } from '@graphspotlight/engine'
import {
  WebGLGraphRenderer,
  WEBGL_RENDERER_CAPABILITIES,
  isWebGL2Available,
  type WebGLFrameReport
} from '@graphspotlight/renderer-webgl'

export function mountRenderer(
  host: HTMLDivElement,
  forceFallback: boolean,
  onFrame: (report: WebGLFrameReport) => void
) {
  const renderer = new WebGLGraphRenderer({
    disableWebGL: forceFallback,
    onBackendChange: onFrame
  })
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'api', label: 'API', position: { x: -85, y: -20 } },
        { id: 'store', label: 'Store', position: { x: 85, y: 20 } }
      ],
      edges: [{ id: 'api-store', source: 'api', target: 'store' }]
    }
  })
  try {
    engine.mount(host)
    engine.fitToView({ padding: 24 })
    engine.render()
    const report = renderer.getFrameReport()
    if (report) onFrame(report)
  } catch (error) {
    engine.destroy()
    throw error
  }
  return {
    capabilities: WEBGL_RENDERER_CAPABILITIES,
    webglAvailable: isWebGL2Available(),
    destroy: () => engine.destroy()
  }
}
