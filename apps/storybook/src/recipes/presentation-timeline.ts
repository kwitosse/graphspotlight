import {
  createGraphEngine,
  GraphStyleEvaluationError,
  type NodeAppearance,
  type GraphEngineRenderScheduler
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  exportGraphSvg,
  type EdgeFlowOptions,
  type EdgeFlowSourceContext,
  type EdgeFlowReport,
  type GraphImageExportOptions,
  type GraphRenderer,
  type StyleTransitionReport
} from '@graphspotlight/renderer'

function flowReport(flow: EdgeFlowReport | null) {
  if (!flow) return null
  const {
    revision,
    status,
    pauseReason,
    phase,
    sourceVersion,
    view,
    viewport,
    eligibleEdgeIds,
    dots,
    ownerRecords,
    renderEdges,
    segments,
    omissions,
    crossingStatus
  } = flow
  return {
    revision,
    status,
    pauseReason,
    phase,
    sourceVersion,
    view,
    viewport: {
      width: viewport.width,
      height: viewport.height,
      zoom: viewport.zoom,
      center: viewport.center
    },
    eligibleEdgeIds,
    dots: dots.map(({ x, y, edgeId, edgeKey, radius, color, opacity }) => ({
      x,
      y,
      edgeId,
      edgeKey,
      radius,
      color,
      opacity
    })),
    ownerRecords,
    renderEdges,
    segments,
    omissions,
    crossingStatus
  }
}

function colors(report: StyleTransitionReport | null) {
  if (!report) return null
  const {
    revision,
    sampleTimeMs,
    status,
    activeItems,
    activeChannels,
    inspectedItems,
    sourceVersion,
    view,
    paints,
    diagnostics
  } = report
  return {
    revision,
    sampleTimeMs,
    status,
    activeItems,
    activeChannels,
    inspectedItems,
    sourceVersion,
    view,
    paints: paints.map(
      ({ kind, key, channel, from, target, current, progress }) => ({
        kind,
        key,
        channel,
        from,
        target,
        current,
        progress
      })
    ),
    diagnostics
  }
}

export function mountPresentationTimeline(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  let timeMs = 0
  let ticket = 0
  const pending = new Map<number, (now: number) => void>()
  const scheduler: GraphEngineRenderScheduler = {
    schedule(callback) {
      const serial = ++ticket
      pending.set(serial, callback)
      return serial
    },
    cancel(handle) {
      if (typeof handle === 'number') pending.delete(handle)
    },
    now: () => timeMs
  }
  const renderer = new CanvasGraphRenderer({
    pixelRatio: () => 1,
    crossings: { enabled: true },
    labels: {
      mode: 'automatic',
      pickable: true,
      showEdgeLabels: true,
      minZoom: 0.4,
      edgeMinZoom: 0.6,
      collisionPadding: 8
    },
    edgeFlow: { enabled: false },
    styleTransitions: { enabled: false }
  })
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'ingress', label: 'Ingress', position: { x: -130, y: 0 } },
        { id: 'store', label: 'Store', position: { x: 120, y: 0 } },
        { id: 'audit', label: 'Audit', position: { x: 95, y: 50 } }
      ],
      edges: [
        {
          id: 'traffic',
          label: 'Requests',
          source: 'ingress',
          target: 'store'
        },
        { id: 'archive', label: 'Events', source: 'ingress', target: 'audit' }
      ]
    },
    theme: {
      backgroundColor: '#f5f5fb',
      node: { fill: '#26716b', stroke: '#12413e' },
      edge: { stroke: '#33556b', strokeWidth: 3 },
      label: { fill: '#191d34' }
    },
    viewFilters: [
      { id: 'active-network', kind: 'node-filter', predicate: () => true }
    ],
    renderScheduler: scheduler,
    renderer
  })
  let lastPaint: unknown
  const stopPaint = engine.onLifecycle(
    'render:after',
    ({ type, mode, reasons, snapshotVersion }) => {
      lastPaint = { type, mode, reasons, snapshotVersion }
    }
  )
  engine.mount(host)
  const noteLayer = renderer.addLayer({
    id: 'sample-timestamp',
    type: 'canvas',
    coordinates: 'screen',
    draw(context) {
      context.fillStyle = '#43377f'
      context.font = '12px system-ui'
      context.fillText('Sample at ' + timeMs + ' ms', 14, 19)
    }
  })
  const options: EdgeFlowOptions = {
    enabled: true,
    activeEdgeIds: ['traffic'],
    sourceContext: (): EdgeFlowSourceContext => {
      const current = engine.viewSnapshot()
      return {
        source: engine.snapshot(),
        view: {
          sourceVersion: current.sourceVersion,
          view: current.view,
          provenance: {
            edges: current.provenance.edges.map(
              ({ kind, visibleKey, sourceEdgeKeys }) => {
                const provenance: EdgeFlowSourceContext['view']['provenance']['edges'][number] =
                  {
                    kind,
                    visibleKey,
                    sourceEdgeKeys
                  }
                return provenance
              }
            )
          }
        }
      }
    },
    speed: 72,
    dotRadius: 4,
    spacing: 36,
    dotColor: '#dda031',
    motion: 'auto',
    maxActiveEdges: 4,
    maxOwnerRecords: 32,
    maxRenderEdges: 32,
    maxRoutePointsPerEdge: 64,
    maxSegmentsPerEdge: 36,
    maxSegments: 160,
    maxDotsPerEdge: 8,
    maxDots: 16
  }
  renderer.setEdgeFlow(options)
  renderer.setStyleTransitions({
    enabled: true,
    durationMs: 500,
    easing: 'linear',
    channels: ['node.fill', 'node.stroke', 'edge.stroke'],
    motion: 'auto',
    maxItems: 8,
    maxChannels: 20,
    maxSnapshotItems: 32
  })
  function paint(action: string, result?: unknown) {
    const callbacks = [...pending.values()]
    pending.clear()
    if (callbacks.length) callbacks.forEach((callback) => callback(timeMs))
    else engine.render()
    publish({
      action,
      timeMs,
      frameRequested: renderer.frame?.needsFrame(),
      paint: lastPaint,
      flow: flowReport(renderer.getEdgeFlowReport()),
      colors: colors(renderer.getStyleTransitionReport()),
      result
    })
  }
  function changeStyle() {
    engine.setStyleRules({
      nodes: [
        {
          id: 'incident',
          when: (node) => node.id === 'ingress',
          appearance: {
            node: { fill: '#ad3540', stroke: '#611522' },
            label: { fill: '#611522' }
          } satisfies NodeAppearance
        }
      ],
      edges: [
        {
          id: 'incident-traffic',
          when: (edge) => edge.id === 'traffic',
          appearance: { edge: { stroke: '#a62946' } }
        }
      ]
    })
    paint('maintenance colors')
  }
  function rejectStyle() {
    try {
      engine.setStyleRules({
        nodes: [
          {
            id: 'invalid-metric',
            appearance: () => {
              throw new Error('Missing incident score')
            }
          }
        ]
      })
    } catch (error) {
      if (!(error instanceof GraphStyleEvaluationError)) throw error
      const transfer = structuredClone({
        context: {
          ruleId: error.ruleId,
          itemType: error.itemType,
          itemId: error.itemId
        },
        message: error.message
      })
      const received = new GraphStyleEvaluationError(transfer.message, {
        itemId: transfer.context.itemId,
        itemType: transfer.context.itemType,
        ruleId: transfer.context.ruleId
      })
      paint('rejected color rule', {
        ruleId: received.ruleId,
        itemType: received.itemType,
        itemId: received.itemId,
        message: received.message
      })
    }
  }
  function capture(tightLimit: boolean) {
    const output: GraphRenderer = renderer
    const request: GraphImageExportOptions = {
      type: 'image/png',
      scope: 'selection',
      nodeIds: ['ingress', 'store'],
      edgeIds: ['traffic'],
      layers: 'none',
      backgroundColor: '#f5f5fb',
      padding: 18,
      pixelRatio: 2,
      assets: 'fallback',
      maxDimension: tightLimit ? 32 : 1600,
      maxPixels: 800000
    }
    try {
      const image = output.exportImage?.(request)
      if (!image) throw new Error('A bitmap was not produced.')
      const svg = exportGraphSvg(output, {
        scope: 'selection',
        nodeIds: request.nodeIds,
        edgeIds: request.edgeIds,
        layers: ['sample-timestamp'],
        padding: request.padding,
        scale: 1,
        maxElements: 200,
        maxBytes: 250000,
        unsupportedVisuals: 'omit'
      })
      paint('exported selection', {
        bitmap: {
          type: image.type,
          scope: image.scope,
          empty: image.empty,
          width: image.width,
          height: image.height,
          displayWidth: image.displayWidth,
          displayHeight: image.displayHeight,
          pixelRatio: image.pixelRatio,
          colors: colors(image.styleTransitions ?? null),
          flow: flowReport(image.edgeFlow ?? null),
          included: image.includedLayerIds,
          omitted: image.omittedLayerIds,
          clippedLayers: image.unboundedLayerIds
        },
        svg: {
          type: svg.type,
          viewBox: svg.viewBox,
          scale: svg.scale,
          scope: svg.scope,
          empty: svg.empty,
          flow: flowReport(svg.edgeFlow ?? null),
          colors: colors(svg.styleTransitions ?? null),
          omitted: svg.omittedLayerIds,
          bytes: new TextEncoder().encode(svg.svg).length
        }
      })
    } catch (error) {
      if (!tightLimit) throw error
      paint(
        'rejected export',
        error instanceof Error ? error.message : String(error)
      )
    }
  }
  paint('initial frame')
  return {
    advance() {
      timeMs += 125
      paint('advanced clock')
    },
    changeStyle,
    rejectStyle,
    pauseFlow(paused: boolean) {
      renderer.setEdgeFlowPaused(paused)
      paint(paused ? 'paused flow' : 'resumed flow')
    },
    finish() {
      renderer.finishCurrentStyleTransitions()
      paint('finished colors')
    },
    capture,
    destroy() {
      stopPaint()
      noteLayer.dispose()
      engine.destroy()
    }
  }
}
