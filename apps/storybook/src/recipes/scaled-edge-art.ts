import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createCanvasEdgeStrokeVisual,
  exportGraphImage,
  resolveDisplayDetail,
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
    },
    { type: 'rect', x: -68, y: -12, width: 22, height: 24, rx: 4 },
    { type: 'circle', cx: -36, cy: 0, r: 4 },
    { type: 'ellipse', cx: -18, cy: 0, rx: 7, ry: 3, fill: color },
    { type: 'line', x1: -5, y1: -8, x2: -5, y2: 8, stroke: color },
    {
      type: 'polygon',
      points: [
        [3, -6],
        [11, 0],
        [3, 6]
      ],
      fill: color
    },
    {
      type: 'polyline',
      points: [
        [18, -6],
        [26, 0],
        [18, 6]
      ],
      stroke: color
    },
    {
      type: 'text',
      x: 44,
      y: 13,
      text: 'דרך',
      fontSize: 10,
      fontFamily: 'sans-serif',
      textAnchor: 'end',
      direction: 'rtl'
    },
    {
      type: 'image',
      x: 49,
      y: -9,
      width: 18,
      height: 18,
      href: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
    }
  ]
}

function inspectSvg(source: string) {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml')
  const attr = (selector: string, attribute: string) =>
    svg.querySelector(selector)?.getAttribute(attribute)
  return {
    rectRadius: attr('rect[rx="4"]', 'rx'),
    circleRadius: attr('circle[r="4"]', 'r'),
    ellipseYRadius: attr('ellipse[rx="7"]', 'ry'),
    lineEnd: attr('line[x1="-5"]', 'y2'),
    polygonPoints: attr('polygon[points^="3,"]', 'points'),
    polylinePoints: attr('polyline[points^="18,"]', 'points'),
    pathGeometry: attr('path[stroke-width="10"]', 'd'),
    textDirection: attr('text[text-anchor="end"]', 'direction'),
    embeddedImage: attr('image[href^="data:image/png"]', 'href')?.startsWith(
      'data:image/png;'
    ),
    imageWidth: attr('use[href^="#graphora-raster"]', 'width')
  }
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
    interactionStyles: {
      dimmed: { edge: { opacity: 0.35 } },
      highlight: { edge: { strokeWidth: 4 } }
    },
    displayDetail: {
      mode: 'auto',
      nodeMinZoom: 0.75,
      nodeCountThreshold: 10,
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
    const detail = engine.getDisplayDetail()
    const moving = resolveDisplayDetail(
      { ...detail, reduceDuringMotion: true },
      {
        zoom: viewport.zoom,
        visibleNodeCount: engine.viewSnapshot().nodes.length,
        visibleEdgeCount: engine.viewSnapshot().edges.length,
        moving: true
      }
    )
    publish({
      action,
      zoom: viewport.zoom,
      pickedEdge: picked?.type === 'edge' ? picked.edgeId : null,
      edgeDetail,
      fullPaints,
      reducedPaints,
      accent,
      sourceVersionSeen,
      policy: detail,
      stationaryLabels: moving.stationaryLabels && {
        edgeLabels: moving.stationaryLabels.edgeLabels,
        nodeLabels: moving.stationaryLabels.nodeLabels
      },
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
          engine.setInteractionState({
            highlightedNodeIds: accent === '#c25a36' ? ['frontend'] : [],
            highlightedEdgeIds: accent === '#c25a36' ? ['ship'] : []
          })
          requestRepaint?.()
          break
        case 'fallback':
          fallback = !fallback
          requestRepaint?.()
          break
        case 'capture': {
          const options = { scope: 'graph', padding: 12, scale: 1.6 } as const
          const svg = boundary.exportSvg?.(options)
          const raster = exportGraphImage(renderer, {
            ...options,
            pixelRatio: 1
          })
          const status = full.exportStatus?.()
          render(action, {
            activeStatus: status?.status,
            svgStroke: svg?.svg.includes(fallback ? '#826a43' : accent),
            svgWidth: svg?.width,
            svgScale: svg?.scale,
            svgPrimitives: svg && inspectSvg(svg.svg),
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
