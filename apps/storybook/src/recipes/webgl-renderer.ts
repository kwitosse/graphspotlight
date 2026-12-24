import { createGraphEngine } from '@graphspotlight/engine'
import {
  fitCanvasPixelRatio,
  warnUndrawableColor
} from '@graphspotlight/renderer'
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
  const nodeFill = '#dbeafe'
  // Prints a console warning when the browser cannot draw the color.
  warnUndrawableColor(nodeFill)
  const renderer = createGraphRenderer({
    renderer: preference,
    // Very large hosts need a lower ratio to be drawn at all.
    pixelRatio: () =>
      fitCanvasPixelRatio(1, {
        width: Math.max(1, host.clientWidth),
        height: Math.max(1, host.clientHeight)
      }),
    labels: { mode: 'automatic', showEdgeLabels: true },
    disableWebGL: forceFallback,
    onBackendChange: (frame) => onFrame(inspectFrame(frame))
  })
  let mounted = true
  const engine = createGraphEngine({
    renderer,
    theme: { node: { fill: nodeFill } },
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
      // Labels measured with a fallback font are measured again.
      void host.ownerDocument.fonts.ready.then(() => {
        if (!mounted) return
        renderer.invalidateLabels()
        engine.render()
      })
    } else {
      onFrame({ backend: 'canvas', direct: true })
    }
  } catch (error) {
    mounted = false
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
    destroy: () => {
      mounted = false
      engine.destroy()
    }
  }
}
