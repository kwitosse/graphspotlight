import { createGraphEngine } from '@graphspotlight/engine'
import {
  createGraphRenderer,
  WebGLGraphRenderer,
  WEBGL_RENDERER_CAPABILITIES,
  isWebGL2Available,
  rendererWebGLPackageDependencies,
  rendererWebGLPackageInfo,
  rendererWebGLPackageName,
  type GraphRendererPreference,
  type WebGLFrameReport
} from '@graphspotlight/renderer-webgl'

export type RendererReadout =
  WebGLFrameReport | { backend: 'canvas'; direct: true }

function inspectFrame({
  backend,
  fallbackReason,
  nodeInstances,
  edgeVertices,
  labels,
  reusedBuffers
}: WebGLFrameReport): WebGLFrameReport {
  return {
    backend,
    fallbackReason,
    nodeInstances,
    edgeVertices,
    labels,
    reusedBuffers
  }
}

export function mountRenderer(
  host: HTMLDivElement,
  preference: GraphRendererPreference,
  forceFallback: boolean,
  onFrame: (report: RendererReadout) => void
) {
  const renderer = createGraphRenderer({
    renderer: preference,
    pixelRatio: () => 1,
    labels: { mode: 'automatic', showEdgeLabels: true },
    disableWebGL: forceFallback,
    onBackendChange: (frame) => onFrame(inspectFrame(frame))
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
    if (renderer instanceof WebGLGraphRenderer) {
      const report = renderer.getFrameReport()
      if (report) onFrame(inspectFrame(report))
    } else {
      onFrame({ backend: 'canvas', direct: true })
    }
  } catch (error) {
    engine.destroy()
    throw error
  }
  return {
    capabilities: WEBGL_RENDERER_CAPABILITIES.map(
      ({ feature, support, note }) => ({ feature, support, note })
    ),
    webglAvailable: isWebGL2Available(host.ownerDocument),
    module: {
      importPath: rendererWebGLPackageName,
      category: rendererWebGLPackageInfo.area,
      dependencies: rendererWebGLPackageDependencies
    },
    destroy: () => engine.destroy()
  }
}
