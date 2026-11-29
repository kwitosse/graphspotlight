import { createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds
} from '@graphspotlight/renderer'
import {
  GRAPH_EXPORT_LIMITS as L,
  type NormalizedExportRequest,
  type ExportPageResult
} from './types.js'

async function render(
  request: NormalizedExportRequest
): Promise<ExportPageResult> {
  const container = document.createElement('div')
  container.style.cssText = 'width:1200px;height:800px;position:relative'
  document.body.append(container)
  const renderer = new CanvasGraphRenderer({ labels: { mode: 'all' } })
  const engine = createGraphEngine({
    graph: request.graph,
    renderer,
    layout: request.layout === 'circular' ? createCircularLayout() : undefined,
    viewport: createViewport({ width: 1200, height: 800 }),
    resizeObserverFactory: null,
    renderScheduler: { schedule: () => 0, cancel() {} },
    displayDetail: { mode: 'off' },
    theme: {
      backgroundColor: request.style.backgroundColor,
      node: { radius: request.style.nodeRadius, fill: request.style.nodeFill },
      edge: { stroke: request.style.edgeStroke },
      label: {
        fontFamily: 'Arial',
        fontSize: request.style.fontSize,
        maxWidth: 240,
        maxLines: 3
      }
    }
  })
  try {
    engine.mount(container)
    if (request.layout === 'circular') await engine.runLayout()
    engine.setViewport(
      fitBounds(engine.getViewport(), engine.snapshot().bounds, { padding: 40 })
    )
    await document.fonts.ready
    engine.render()
    const common = {
      scope: request.scope,
      nodeIds: request.nodeIds,
      edgeIds: request.edgeIds,
      padding: request.padding,
      backgroundColor: request.style.backgroundColor,
      maxDimension: L.dimension,
      maxPixels: L.pixels
    }
    const image = request.formats.includes('png')
      ? renderer.exportImage({
          ...common,
          type: 'image/png',
          pixelRatio: request.pixelRatio,
          assets: 'error'
        })
      : null
    if (image && image.dataUrl.length * 0.75 > L.fileBytes + 100)
      throw new Error('PNG exceeds encoded-byte budget')
    const svg = request.formats.some((format) => format !== 'png')
      ? renderer.exportSvg({
          ...common,
          maxBytes: L.svgBytes,
          maxElements: L.svgElements,
          unsupportedVisuals: 'error'
        })
      : null
    return {
      pngDataUrl: image?.dataUrl ?? null,
      svgMarkup: svg?.svg ?? null,
      png: image
        ? {
            width: image.width,
            height: image.height,
            pixelRatio: image.pixelRatio,
            scope: image.scope ?? request.scope,
            empty: image.empty ?? false
          }
        : null,
      svg: svg
        ? {
            width: svg.width,
            height: svg.height,
            viewBox: [...svg.viewBox],
            scope: svg.scope,
            empty: svg.empty,
            omittedLayerIds: [...svg.omittedLayerIds],
            containsRasterImages: svg.containsRasterImages
          }
        : null,
      fontFamilies: svg?.fontFamilies ?? ['Arial']
    }
  } finally {
    engine.destroy()
    container.remove()
  }
}

Object.defineProperty(globalThis, '__graphoraExportScene', { value: render })
