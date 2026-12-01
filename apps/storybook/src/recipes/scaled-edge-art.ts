import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasEdgeStrokeVisual,
  traceEdgePath,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasVisualExportStatus,
  type GraphRenderer,
  type GraphSvgPathCommand,
  type GraphSvgPrimitive
} from '@graphspotlight/renderer'

export type EdgeArtAction =
  | 'detail'
  | 'overview'
  | 'threshold'
  | 'recover'
  | 'accent'
  | 'capture'
  | 'fallback'

function safeStroke(
  { geometry }: CanvasEdgeVisualContext,
  color: string
): readonly GraphSvgPrimitive[] {
  if (geometry.kind !== 'line')
    throw new Error('This edge example draws a straight route.')
  const points: readonly GraphSvgPathCommand[] = [
    ['M', geometry.source.x, geometry.source.y],
    ['L', geometry.target.x, geometry.target.y]
  ]
  return [
    {
      type: 'path',
      commands: points,
      stroke: color,
      strokeWidth: 10,
      fill: 'none',
      strokeLineCap: 'round'
    }
  ]
}

export function mountScaledEdgeArt(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  let accent = '#4a75d4'
  let fallback = false
  let fullPaints = 0
  let reducedPaints = 0
  let sourceVersionSeen: number | undefined
  let edgeDetail: string | undefined
  let requestRepaint: (() => void) | undefined
  const simplified = createCanvasEdgeStrokeVisual(
    3,
    (context, { geometry, snapshot }) => {
      reducedPaints++
      edgeDetail = snapshot.displayDetail?.edgeVisuals
      context.strokeStyle = '#495873'
      context.beginPath()
      traceEdgePath(context, geometry)
      context.stroke()
    }
  )
  const full: CanvasEdgeVisual = {
    ...createCanvasEdgeStrokeVisual(
      10,
      (context, { geometry, snapshot, invalidate }) => {
        fullPaints++
        sourceVersionSeen = snapshot.version
        edgeDetail = snapshot.displayDetail?.edgeVisuals
        requestRepaint = invalidate
        context.strokeStyle = fallback ? '#826a43' : accent
        context.lineCap = 'round'
        context.beginPath()
        traceEdgePath(context, geometry)
        context.stroke()
      }
    ),
    simplified,
    svg: (visual) => safeStroke(visual, fallback ? '#826a43' : accent),
    exportStatus() {
      const status: CanvasVisualExportStatus = fallback
        ? {
            status: 'fallback',
            reason: 'The example is using its offline paint.'
          }
        : { status: 'ready' }
      return status
    }
  }
  const renderer = new CanvasGraphRenderer({ visuals: { edge: () => full } })
  const boundary: GraphRenderer = renderer
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'frontend', label: 'Frontend', position: { x: -80, y: 0 } },
        { id: 'warehouse', label: 'Warehouse', position: { x: 80, y: 0 } }
      ],
      edges: [{ id: 'ship', source: 'frontend', target: 'warehouse' }]
    },
    renderer,
    displayDetail: {
      mode: 'auto',
      edgeMinZoom: 0.9,
      edgeCountThreshold: 5,
      zoomHysteresis: 0.2,
      countHysteresis: 0.2,
      reduceDuringMotion: false
    }
  })
  engine.mount(host)
  function render(action: string, details?: unknown) {
    fullPaints = 0
    reducedPaints = 0
    engine.render()
    const viewport = engine.getViewport()
    const picked = renderer.pick({
      x: viewport.width / 2,
      y: viewport.height / 2
    })
    publish({
      action,
      zoom: viewport.zoom,
      pickedEdge: picked?.type === 'edge' ? picked.edgeId : null,
      edgeDetail,
      fullPaints,
      reducedPaints,
      accent,
      sourceVersionSeen,
      policy: engine.getDisplayDetail(),
      details
    })
  }
  render('detail')
  return {
    update(action: EdgeArtAction) {
      switch (action) {
        case 'detail':
        case 'overview':
        case 'threshold':
        case 'recover':
          engine.setViewport({
            zoom: {
              detail: 1.2,
              overview: 0.65,
              threshold: 0.95,
              recover: 1.15
            }[action]
          })
          break
        case 'accent':
          accent = accent === '#4a75d4' ? '#c25a36' : '#4a75d4'
          requestRepaint?.()
          break
        case 'fallback':
          fallback = !fallback
          requestRepaint?.()
          break
        case 'capture': {
          const options = { scope: 'graph', padding: 12, scale: 1.6 } as const
          const svg = boundary.exportSvg?.(options)
          const raster = renderer.exportImage({ ...options, pixelRatio: 1 })
          const status = full.exportStatus?.()
          render(action, {
            activeStatus: status?.status,
            svgStroke: svg?.svg.includes(fallback ? '#826a43' : accent),
            svgWidth: svg?.width,
            svgScale: svg?.scale,
            pngWidth: raster.width,
            pngFallback: raster.assetFallbacks?.find(
              (asset) => asset.ownerId === 'ship'
            )?.reason,
            callerReason: status?.reason
          })
          return
        }
      }
      render(action)
    },
    destroy: () => engine.destroy()
  }
}
