import { canonicalLongitude, relationshipSegments } from './relationships.js'
import type { GraphViewSnapshot } from '@graphora/engine'
import {
  createViewport,
  freezeRenderSnapshot,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphora/renderer'
import type { GeoAnchorSnapshot } from './anchors.js'
import {
  GeoAdapterError,
  type GeoOmission,
  type GeoPresentationLimits,
  type MapLibreHost
} from './maplibre-types.js'
export const presentationBudgets = {
  maxNodes: [5000, 20000],
  maxEdges: [20000, 100000],
  maxLabels: [20000, 100000],
  maxIdentityUnits: [1048576, 8388608]
} as const
export interface GeoSurface {
  width: number
  height: number
  pixelRatio: number
}
export function surface(map: MapLibreHost, root: HTMLElement): GeoSurface {
  const win = root.ownerDocument.defaultView
  if (win && typeof win.getComputedStyle === 'function') {
    let element: HTMLElement | null = root,
      depth = 0
    for (; element; element = element.parentElement) {
      if (++depth > 64)
        throw new GeoAdapterError('unsupported', 'surface-ancestry-depth')
      const style = win.getComputedStyle(element)
      if (style.transform !== 'none' && style.transform !== '')
        throw new GeoAdapterError('unsupported', 'surface-transform')
      if (style.zoom && style.zoom !== 'normal' && Number(style.zoom) !== 1)
        throw new GeoAdapterError('unsupported', 'surface-css-zoom')
    }
  }
  const canvas = map.getCanvas(),
    box = canvas.getBoundingClientRect(),
    overlay = root.getBoundingClientRect(),
    width = canvas.clientWidth,
    height = canvas.clientHeight,
    ratio = map.getPixelRatio()
  if (!root.isConnected || width < 1 || height < 1)
    throw new GeoAdapterError('unsupported', 'surface-unavailable')
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 8)
    throw new GeoAdapterError('unsupported', 'pixel-ratio')
  if (
    Math.abs(box.width - width) > 0.01 ||
    Math.abs(box.height - height) > 0.01 ||
    Math.abs(box.left - overlay.left) > 0.01 ||
    Math.abs(box.top - overlay.top) > 0.01 ||
    Math.abs(overlay.width - width) > 0.01 ||
    Math.abs(overlay.height - height) > 0.01 ||
    root.clientWidth !== width ||
    root.clientHeight !== height
  )
    throw new GeoAdapterError('unsupported', 'surface-alignment')
  if (
    Math.abs(canvas.width - Math.round(width * ratio)) > 1 ||
    Math.abs(canvas.height - Math.round(height * ratio)) > 1
  )
    throw new GeoAdapterError('unsupported', 'pixel-ratio-clamped')
  return { width, height, pixelRatio: ratio }
}
export function hostCapability(
  map: MapLibreHost,
  worldPolicy: 'single' | 'nearest' = 'single'
): string | null {
  if (map.version !== '6.19.0') return 'map-version'
  if (map.getProjection()?.type !== 'mercator') return 'projection'
  if (map.getBearing() !== 0) return 'bearing'
  if (map.getPitch() !== 0) return 'pitch'
  if (map.getRoll() !== 0) return 'roll'
  if (map.getTerrain() != null) return 'terrain'
  if (map.getRenderWorldCopies() !== (worldPolicy === 'nearest'))
    return 'world-copies'
  const center = map.getCenter(),
    zoom = map.getZoom()
  if (
    !Number.isFinite(center.lng) ||
    !Number.isFinite(center.lat) ||
    !Number.isFinite(zoom) ||
    Math.abs(center.lng) > (worldPolicy === 'single' ? 180 : 1e6)
  )
    return 'wrapped-camera'
  return null
}
export function createGeoPresentation<N, E>(
  input: RenderSnapshot<N, E>,
  view: GraphViewSnapshot<N, E>,
  anchors: GeoAnchorSnapshot,
  map: MapLibreHost,
  size: GeoSurface,
  limits: Required<GeoPresentationLimits>,
  guard: () => void,
  worldPolicy: 'single' | 'nearest' = 'single'
) {
  guard()
  if (
    input.nodes.length > limits.maxNodes ||
    input.edges.length > limits.maxEdges ||
    input.labels.length > limits.maxLabels
  )
    throw new GeoAdapterError('limit', 'presentation-budget')
  const anchorByKey = new Map(anchors.nodes.map((n) => [n.key, n])),
    nodeSource = new Set(
      view.provenance.nodes
        .filter((p) => p.kind === 'source')
        .map((p) => p.visibleKey)
    ),
    edgeSource = new Set(
      view.provenance.edges
        .filter((p) => p.kind === 'source')
        .map((p) => p.visibleKey)
    ),
    points = new Map<string, ScreenPoint>(),
    omissions: GeoOmission[] = []
  let omittedItems = 0,
    identityUnits = 0
  const reserve = (key: string) => {
    if (
      key.length > 4096 ||
      (identityUnits += key.length) > limits.maxIdentityUnits
    )
      throw new GeoAdapterError('limit', 'presentation-identity-budget')
  }
  const omit = (
    ownerType: GeoOmission['ownerType'],
    id: GeoOmission['id'],
    key: string,
    reason: GeoOmission['reason']
  ) => {
    omittedItems++
    if (omissions.length < 100)
      omissions.push(Object.freeze({ ownerType, id, key, reason }))
  }
  const center = worldPolicy === 'nearest' ? map.getCenter().lng : 0
  const nodes = []
  for (const node of input.nodes) {
    reserve(node.key)
    if (!nodeSource.has(node.key)) {
      omit('node', node.id, node.key, 'synthetic')
      continue
    }
    const anchor = anchorByKey.get(node.key)
    if (anchor?.status !== 'valid') continue // Complete per-ID anchor outcomes remain in controller state.
    guard()
    const p = map.project({
      lng: canonicalLongitude(anchor.longitude, center),
      lat: anchor.latitude
    })
    guard()
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      Math.abs(p.x) > 1e9 ||
      Math.abs(p.y) > 1e9
    )
      throw new GeoAdapterError('unsupported', 'projection-range')
    const position = Object.freeze({ x: p.x, y: p.y })
    points.set(node.key, position)
    nodes.push({ ...node, position, needsLayout: false })
  }
  guard()
  const west = map.project({ lng: center - 180, lat: 0 })
  guard()
  const east = map.project({ lng: center + 180, lat: 0 })
  guard()
  if (![west.x, east.x].every(Number.isFinite))
    throw new GeoAdapterError('unsupported', 'projection-range')
  const segmentKeys = new Set(input.edges.map((edge) => edge.key))
  let segmentSequence = 0
  const extraSegmentKey = () => {
    let key: string
    do {
      key = JSON.stringify(['geo-segment', segmentSequence++])
    } while (segmentKeys.has(key))
    reserve(key)
    segmentKeys.add(key)
    return key
  }
  let cutSequence = 0
  const cutKey = () => {
    let key: string
    do {
      key = JSON.stringify(['geo-cut', cutSequence++])
    } while (points.has(key))
    reserve(key)
    return key
  }
  const edges = [],
    edgePoints = new Map<string, ScreenPoint>(),
    firstSegmentKeys = new Map<string, string>()
  for (const edge of input.edges) {
    reserve(edge.key)
    if (!edgeSource.has(edge.key)) {
      omit('edge', edge.id, edge.key, 'synthetic')
      continue
    }
    if (
      edge.route !== undefined ||
      edge.style.curved ||
      edge.style.shape === 'curve'
    )
      throw new GeoAdapterError('unsupported', 'topology-artifact')
    const sourcePoint = points.get(edge.sourceKey),
      targetPoint = points.get(edge.targetKey)
    if (!sourcePoint || !targetPoint) {
      omit('edge', edge.id, edge.key, 'endpoint-anchor')
      continue
    }
    const a = anchorByKey.get(edge.sourceKey)!,
      b = anchorByKey.get(edge.targetKey)!
    if (a.status !== 'valid' || b.status !== 'valid')
      throw new GeoAdapterError('stale', 'endpoint-anchor')
    const segments = relationshipSegments(
      a.longitude,
      b.longitude,
      sourcePoint,
      targetPoint,
      west.x,
      east.x,
      center
    )
    for (const [index, [start, end]] of segments.entries()) {
      if (edges.length >= limits.maxEdges)
        throw new GeoAdapterError('limit', 'presentation-budget')
      const coincident = start.x === end.x && start.y === end.y,
        loop = coincident && edge.sourceKey !== edge.targetKey,
        route = loop
          ? [
              start,
              { x: start.x + 24, y: start.y - 24 },
              { x: start.x - 24, y: start.y - 24 },
              end
            ]
          : edge.sourceKey === edge.targetKey
            ? undefined
            : [start, end],
        key = index === 0 ? edge.key : extraSegmentKey()
      if (!firstSegmentKeys.has(edge.key)) firstSegmentKeys.set(edge.key, key)
      if (
        ![start, end, ...(route ?? [])].every(
          (p) =>
            Number.isFinite(p.x) &&
            Number.isFinite(p.y) &&
            Math.abs(p.x) <= 1e9 &&
            Math.abs(p.y) <= 1e9
        )
      )
        throw new GeoAdapterError('unsupported', 'projection-range')
      edges.push({
        ...edge,
        key,
        sourcePoint: start,
        targetPoint: end,
        sourceKey:
          start.x === sourcePoint.x && start.y === sourcePoint.y
            ? edge.sourceKey
            : cutKey(),
        targetKey:
          end.x === targetPoint.x && end.y === targetPoint.y
            ? edge.targetKey
            : cutKey(),
        ...(route ? { route } : {}),
        style: {
          ...edge.style,
          ...(start.x !== sourcePoint.x || start.y !== sourcePoint.y
            ? { startMarker: { shape: 'none' as const, size: 0 } }
            : {}),
          ...(end.x !== targetPoint.x || end.y !== targetPoint.y
            ? { endMarker: { shape: 'none' as const, size: 0 } }
            : {}),
          arrow: {
            ...edge.style.arrow,

            end:
              edge.style.arrow.end &&
              end.x === targetPoint.x &&
              end.y === targetPoint.y
          }
        }
      })
    }
    edgePoints.set(
      edge.key,
      Object.freeze({
        x: segments[0][0].x / 2 + segments[0][1].x / 2,
        y: segments[0][0].y / 2 + segments[0][1].y / 2
      })
    )
  }
  const labels = []
  for (const label of input.labels) {
    reserve(String(label.id))
    const position = (label.ownerType === 'node' ? points : edgePoints).get(
      label.ownerKey
    )
    if (!position) {
      omit('label', label.id, String(label.id), 'owner')
      continue
    }
    // Segmented geo edges have no single source-to-target path to measure.
    if (label.layoutCenter !== undefined || label.pathAnchor !== undefined)
      throw new GeoAdapterError('unsupported', 'topology-label-artifact')
    labels.push({
      ...label,
      position,
      ...(label.ownerType === 'edge'
        ? { ownerKey: firstSegmentKeys.get(label.ownerKey)! }
        : {})
    })
  }
  guard()
  const snapshot = freezeRenderSnapshot({
    ...input,
    viewport: createViewport({
      width: size.width,
      height: size.height,
      zoom: 1,
      center: { x: size.width / 2, y: size.height / 2 }
    }),
    nodes,
    edges,
    labels,
    theme: { ...input.theme, backgroundColor: 'rgba(0,0,0,0)' }
  })
  return {
    snapshot,
    omissions: Object.freeze(omissions),
    omittedItems,
    omissionsTruncated: omittedItems > omissions.length
  }
}
