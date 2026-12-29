import {
  BUILT_IN_EDGE_SHAPES,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  MAX_EDGE_MARKER_SIZE,
  MAX_STROKE_DASH_ENTRIES,
  MIN_STROKE_DASH_CYCLE,
  createViewport,
  edgeCrossingContains,
  edgeMarkerContains,
  edgePathToSvgPath,
  estimateLabelTextMetrics,
  isBuiltInEdgeShape,
  isBuiltInNodeShape,
  normalizeEdgeCrossingOptions,
  pathAnchorOnPathCandidates,
  resolveEdgeCrossings,
  resolveEdgeDash,
  resolveEdgeGeometries,
  resolveEdgeMarkerGeometries,
  traceEdgeCrossingDisplay,
  type EdgeCrossingBounds,
  type EdgeCrossingBridge,
  type EdgeCrossingContext,
  type EdgeCrossingDisplay,
  type EdgeCrossingDisplayPart,
  type EdgeCrossingPathSink,
  type EdgeCrossingOptions,
  type EdgeCrossingReport,
  type EdgeMarkerGeometry,
  type EdgeMarkerPrimitive,
  type EdgePathGeometry,
  type EdgeStyleInput,
  type RenderEdge,
  type RenderLabel,
  type RenderNode,
  type RenderSnapshot,
  type ResolvedEdgeCrossingOptions,
  type ScreenPoint
} from '@graphspotlight/renderer'
import {
  normalizeEdgeMarker,
  normalizeStrokeDash
} from '@graphspotlight/renderer/internal'

const viewport = createViewport({ width: 400, height: 300 })
const coordinates = {
  api: { x: -150, y: 0 },
  db: { x: 150, y: 0 },
  worker: { x: 0, y: -110 },
  cache: { x: 0, y: 110 }
}
type Service = keyof typeof coordinates

function buildNode(id: Service, input: unknown): RenderNode {
  const shape = isBuiltInNodeShape(input) ? input : 'circle'
  return {
    id,
    key: id,
    position: coordinates[id],
    size: { width: 24, height: 24 },
    radius: 12,
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, shape }
  }
}

function buildLink(
  id: string,
  from: Service,
  to: Service,
  input: unknown,
  gap: boolean
): RenderEdge {
  const shape = isBuiltInEdgeShape(input) ? input : 'line'
  const dash = normalizeStrokeDash(gap ? [10, 4] : [])
  return {
    id,
    key: id,
    sourceId: from,
    sourceKey: from,
    targetId: to,
    targetKey: to,
    sourcePoint: coordinates[from],
    targetPoint: coordinates[to],
    directed: true,
    attributes: {},
    style: {
      ...DEFAULT_RENDER_THEME.edge,
      shape,
      strokeWidth: 2,
      strokeDash: dash,
      strokeDashOffset: -2,
      endMarker: normalizeEdgeMarker({
        shape: gap ? 'diamond' : 'triangle',
        size: 11
      })
    }
  }
}

function limitsLabel() {
  let invalidDash = ''
  try {
    normalizeStrokeDash(
      Array.from({ length: MAX_STROKE_DASH_ENTRIES + 1 }, () => 1)
    )
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    invalidDash = error.message
  }
  return {
    supportedShapes: BUILT_IN_EDGE_SHAPES,
    maxMarkerSize: MAX_EDGE_MARKER_SIZE,
    minDashCycle: MIN_STROKE_DASH_CYCLE,
    invalidDash
  }
}

function inspectBounds({ minX, minY, maxX, maxY }: EdgeCrossingBounds) {
  return { minX, minY, maxX, maxY }
}

function inspectBridge(bridge: EdgeCrossingBridge) {
  const {
    edgeId,
    edgeKey,
    crossedEdgeId,
    crossedEdgeKey,
    position,
    distance,
    startDistance,
    endDistance,
    source,
    target,
    center,
    radius,
    startAngle,
    endAngle,
    bounds
  } = bridge
  return {
    edgeId,
    edgeKey,
    crossedEdgeId,
    crossedEdgeKey,
    position,
    distance,
    startDistance,
    endDistance,
    source,
    target,
    center,
    radius,
    startAngle,
    endAngle,
    bounds: inspectBounds(bounds)
  }
}

function inspectPart(part: EdgeCrossingDisplayPart) {
  return part.kind === 'bridge'
    ? { kind: part.kind, bridge: inspectBridge(part.bridge) }
    : { kind: part.kind, points: part.points }
}

function inspectDisplay({
  edgeIndex,
  edgeId,
  edgeKey,
  parts,
  bridges,
  bounds,
  haloColor,
  haloWidth
}: EdgeCrossingDisplay) {
  return {
    edgeIndex,
    edgeId,
    edgeKey,
    parts: parts.map(inspectPart),
    bridges: bridges.length,
    bounds: inspectBounds(bounds),
    haloColor,
    haloWidth
  }
}

function inspectCrossings(report: EdgeCrossingReport) {
  const {
    status,
    complete,
    sourceVersion,
    view,
    viewport,
    processedNodes,
    processedEdges,
    inputPoints,
    segments,
    checks,
    detectedCrossings,
    excludedCustomEdges,
    omissions,
    ignored,
    displays,
    bridges,
    approximationError
  } = report
  return {
    status,
    complete,
    sourceVersion,
    view,
    zoom: viewport.zoom,
    processedNodes,
    processedEdges,
    inputPoints,
    segments,
    checks,
    detectedCrossings,
    excludedCustomEdges,
    omissions,
    ignored: {
      endpoints: ignored.endpoints,
      nodes: ignored.nodes,
      markers: ignored.markers,
      duplicates: ignored.duplicates,
      transparentEdges: ignored.transparentEdges
    },
    displays: displays.map(inspectDisplay),
    bridges: bridges.map(inspectBridge),
    approximationError
  }
}

function inspectMarker(marker: EdgeMarkerGeometry) {
  const { endpoint, shape, tip, bounds } = marker
  const common = {
    endpoint,
    shape,
    tip,
    bounds,
    tipHit: edgeMarkerContains(marker, tip)
  }
  switch (marker.kind) {
    case 'circle':
      return { ...common, kind: marker.kind, radius: marker.radius }
    case 'segment':
      return { ...common, kind: marker.kind, width: marker.strokeWidth }
    case 'polygon':
      return { ...common, kind: marker.kind, sides: marker.points.length }
    case 'path':
      return {
        ...common,
        kind: marker.kind,
        filled: marker.filled,
        width: marker.strokeWidth,
        lineEndsAt: marker.depth,
        direction: marker.direction,
        lines: marker.lines.map(({ points, closed }) => ({
          corners: points.length,
          closed
        }))
      }
  }
}

function inspectGeometry(path: EdgePathGeometry) {
  switch (path.kind) {
    case 'line':
      return { kind: path.kind, arrowFrom: path.arrowFrom }
    case 'quadratic':
      return { kind: path.kind, arrowFrom: path.arrowFrom, label: path.label }
    case 'polyline':
      return {
        kind: path.kind,
        source: path.source,
        target: path.target,
        arrowFrom: path.arrowFrom,
        label: path.label
      }
    case 'loop':
      return {
        kind: path.kind,
        arrowFrom: path.arrowFrom,
        label: path.label,
        target: path.target,
        counterclockwise: path.counterclockwise
      }
  }
}

function compareRoutes(snapshot: RenderSnapshot, original: RenderEdge) {
  const examples: RenderEdge[] = [
    original,
    {
      ...original,
      key: 'curve',
      sourceId: 'db',
      sourceKey: 'db',
      sourcePoint: coordinates.db,
      targetId: 'worker',
      targetKey: 'worker',
      targetPoint: coordinates.worker,
      style: { ...original.style, shape: 'curve' }
    },
    {
      ...original,
      key: 'routed',
      targetId: 'cache',
      targetKey: 'cache',
      targetPoint: coordinates.cache,
      sourceAnchor: { x: -138, y: 4 },
      targetAnchor: { x: -4, y: 98 },
      route: [
        { x: -138, y: 4 },
        { x: -90, y: 90 },
        { x: -4, y: 98 }
      ]
    },
    {
      ...original,
      key: 'loop',
      targetId: 'api',
      targetKey: 'api',
      targetPoint: coordinates.api
    }
  ]
  const routes = resolveEdgeGeometries({ ...snapshot, edges: examples })
  return examples.flatMap((edge) => {
    const path = routes.get(edge.key)
    return path
      ? [
          {
            path: inspectGeometry(path),
            assignedAnchors: [edge.sourceAnchor, edge.targetAnchor],
            svg: edgePathToSvgPath(path)
          }
        ]
      : []
  })
}

function compareMarkers(edge: RenderEdge, geometry: EdgePathGeometry) {
  const circle = {
    endMarker: { shape: 'circle', size: 12 }
  } satisfies EdgeStyleInput
  const bar = { endMarker: { shape: 'bar', size: 12 } } satisfies EdgeStyleInput
  const hollow = {
    endMarker: { shape: 'triangle', hollow: true }
  } satisfies EdgeStyleInput
  const own = {
    endMarker: {
      points: [
        [0, 0],
        [1, 0.4],
        [0.7, 0],
        [1, -0.4]
      ]
    }
  } satisfies EdgeStyleInput
  return [circle, bar, hollow, own].flatMap(({ endMarker }) =>
    resolveEdgeMarkerGeometries(
      {
        ...edge,
        style: { ...edge.style, endMarker: normalizeEdgeMarker(endMarker) }
      },
      geometry
    ).map(inspectMarker)
  )
}

export type CrossingCase = 'bridged' | 'limited' | 'minimum zoom' | 'off'

export function preparePresentation(mode: CrossingCase, dashed: boolean) {
  const nodes = [
    buildNode('api', 'rounded-rect'),
    buildNode('db', 'circle'),
    buildNode('worker', 'diamond'),
    buildNode('cache', 'unknown host value')
  ]
  const edges = [
    buildLink('horizontal', 'api', 'db', 'line', dashed),
    buildLink('vertical', 'worker', 'cache', 'line', dashed)
  ]
  const snapshot: RenderSnapshot = {
    nodes,
    edges,
    labels: [],
    viewport,
    sourceVersion: 1,
    view: { id: 'services', version: 1 },
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE
  }
  const geometry = resolveEdgeGeometries(snapshot)
  const markers = new Map(
    edges.map((edge) => [
      edge.key,
      resolveEdgeMarkerGeometries(edge, geometry.get(edge.key)!)
    ])
  )
  const policy: EdgeCrossingOptions = {
    enabled: mode !== 'off',
    radius: 12,
    haloWidth: 2,
    haloColor: '#ffffff',
    minZoom: mode === 'minimum zoom' ? 2 : 0.5,
    maxNodes: 4,
    maxEdges: mode === 'limited' ? 1 : 2,
    maxInputPointsPerEdge: 32,
    maxInputPoints: 64,
    maxSegmentsPerEdge: 32,
    maxSegments: 64,
    maxChecks: 24,
    maxBridges: 2,
    maxBridgesPerEdge: 1
  }
  const normalized: ResolvedEdgeCrossingOptions =
    normalizeEdgeCrossingOptions(policy)
  const crossingContext: EdgeCrossingContext = {
    markers,
    excludedEdgeKeys: new Set(),
    nodeBounds: []
  }
  const crossings = resolveEdgeCrossings(
    snapshot,
    geometry,
    normalized,
    crossingContext
  )
  const paths = edges.map((edge) => {
    const path = geometry.get(edge.key)!
    const points = path.kind === 'line' ? [path.source, path.target] : []
    const label: RenderLabel = {
      id: 'request',
      ownerType: 'edge',
      ownerId: edge.id,
      ownerKey: edge.key,
      text: 'request',
      position: { x: 0, y: 0 },
      style: DEFAULT_RENDER_THEME.label
    }
    const estimated = estimateLabelTextMetrics(label.text, label)
    return {
      id: edge.id,
      svg: edgePathToSvgPath(path),
      dash: resolveEdgeDash(edge.style),
      anchors: pathAnchorOnPathCandidates(
        points,
        { width: estimated.width, height: label.style.fontSize },
        { position: 'source', distance: 14 }
      ),
      markers: (markers.get(edge.key) ?? []).map(inspectMarker)
    }
  })
  return {
    snapshot,
    geometry,
    crossings,
    summaries: {
      nodeShapes: nodes.map((node) => node.style.shape),
      paths,
      routeVariants: compareRoutes(snapshot, edges[0]),
      markerVariants: compareMarkers(edges[0], geometry.get(edges[0].key)!),
      policy: normalized,
      bridgePaint: normalized.haloColor,
      bounds: limitsLabel(),
      crossings: inspectCrossings(crossings)
    }
  }
}

function traceGeometry(
  context: CanvasRenderingContext2D,
  path: EdgePathGeometry
) {
  context.stroke(new Path2D(edgePathToSvgPath(path)))
}

function paintMarker(
  context: CanvasRenderingContext2D,
  marker: EdgeMarkerPrimitive
) {
  context.setLineDash([])
  context.beginPath()
  switch (marker.kind) {
    case 'circle':
      context.arc(
        marker.center.x,
        marker.center.y,
        marker.radius,
        0,
        Math.PI * 2
      )
      context.fill()
      return
    case 'segment':
      context.moveTo(marker.source.x, marker.source.y)
      context.lineTo(marker.target.x, marker.target.y)
      context.lineWidth = marker.strokeWidth
      context.stroke()
      return
    case 'polygon':
      for (const [index, point] of marker.points.entries())
        if (index === 0) context.moveTo(point.x, point.y)
        else context.lineTo(point.x, point.y)
      context.closePath()
      context.fill()
  }
}

export function paintPresentation(
  canvas: HTMLCanvasElement,
  result: ReturnType<typeof preparePresentation>
) {
  const context = canvas.getContext('2d')
  if (!context) return
  const trace = { moves: 0, lines: 0, arcs: 0 }
  const canvasSink: EdgeCrossingPathSink = context
  const monitored: EdgeCrossingPathSink = {
    moveTo(x, y) {
      trace.moves++
      canvasSink.moveTo(x, y)
    },
    lineTo(x, y) {
      trace.lines++
      canvasSink.lineTo(x, y)
    },
    arc(x, y, radius, start, end, backwards) {
      trace.arcs++
      canvasSink.arc(x, y, radius, start, end, backwards)
    }
  }
  context.clearRect(0, 0, canvas.width, canvas.height)
  for (const edge of result.snapshot.edges) {
    const path = result.geometry.get(edge.key)!
    const display = result.crossings.displays.find(
      (value) => value.edgeKey === edge.key
    )
    const { dash, offset } = resolveEdgeDash(edge.style)
    context.setLineDash([...dash])
    context.lineDashOffset = offset
    context.lineWidth = edge.style.strokeWidth
    context.strokeStyle = '#176e62'
    if (display) {
      context.beginPath()
      traceEdgeCrossingDisplay(monitored, display)
      context.stroke()
    } else traceGeometry(context, path)
    context.fillStyle = context.strokeStyle
    for (const marker of resolveEdgeMarkerGeometries(edge, path))
      paintMarker(context, marker)
  }
  return trace
}

export function presentationHit(
  result: ReturnType<typeof preparePresentation>,
  point: ScreenPoint
) {
  return result.crossings.displays.some((display) =>
    edgeCrossingContains(display, point, 2)
  )
}
