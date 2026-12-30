import { canonicalLongitude, relationshipSegments } from './relationships.js'
import { placeRoute, type EdgeRoute, type RouteFrame } from './edge-routes.js'
import type { GraphViewSnapshot } from '@graphspotlight/engine'
import type { GraphId } from '@graphspotlight/core'
import {
  createViewport,
  freezeRenderSnapshot,
  nodeBodyExtent,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'
import type { GeoAnchorSnapshot } from './anchors.js'
import {
  planClusters,
  clusterRadius,
  type ClusterConfig,
  type GeoCluster
} from './maplibre-cluster.js'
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
  maxIdentityUnits: [1048576, 8388608],
  maxRoutePoints: [1000000, 5000000]
} as const
export interface GeoSurface {
  width: number
  height: number
  pixelRatio: number
}
/** A map behind the general `MapHost` interface. It answers for itself what it cannot do. */
export interface BridgedHost extends MapLibreHost {
  unsupported(): string | null
}
export const isBridged = (map: MapLibreHost): map is BridgedHost =>
  'unsupported' in map
export const versionMismatch = (map: MapLibreHost) =>
  !isBridged(map) && map.version !== '6.19.0'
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
    ratio = map.getPixelRatio(),
    bridged = isBridged(map),
    // Other maps measure whole pixels in an element with a fractional size or a border.
    tolerance = bridged ? 1 : 0.01,
    [left, top] = bridged ? [canvas.clientLeft, canvas.clientTop] : [0, 0]
  if (!root.isConnected || width < 1 || height < 1)
    throw new GeoAdapterError('unsupported', 'surface-unavailable')
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 8)
    throw new GeoAdapterError('unsupported', 'pixel-ratio')
  if (
    (!bridged &&
      (Math.abs(box.width - width) > 0.01 ||
        Math.abs(box.height - height) > 0.01)) ||
    Math.abs(box.left + left - overlay.left) > tolerance ||
    Math.abs(box.top + top - overlay.top) > tolerance ||
    // MapLibre sizes its canvas to the rounded size of a fractional container.
    Math.abs(overlay.width - width) >= 1 ||
    Math.abs(overlay.height - height) >= 1 ||
    root.clientWidth !== width ||
    root.clientHeight !== height
  )
    throw new GeoAdapterError('unsupported', 'surface-alignment')
  if (
    !bridged &&
    (Math.abs(canvas.width - Math.round(width * ratio)) > 1 ||
      Math.abs(canvas.height - Math.round(height * ratio)) > 1)
  )
    throw new GeoAdapterError('unsupported', 'pixel-ratio-clamped')
  return { width, height, pixelRatio: ratio }
}
export function hostCapability(
  map: MapLibreHost,
  worldPolicy: 'single' | 'nearest' = 'single'
): string | null {
  if (isBridged(map)) {
    const reason = map.unsupported()
    if (reason) return reason
  } else {
    if (versionMismatch(map)) return 'map-version'
    // MapLibre reports no projection when the style declares none and draws Mercator.
    if ((map.getProjection()?.type ?? 'mercator') !== 'mercator')
      return 'projection'
    if (map.getBearing() !== 0) return 'bearing'
    if (map.getPitch() !== 0) return 'pitch'
    if (map.getRoll() !== 0) return 'roll'
    if (map.getTerrain() != null) return 'terrain'
    if (map.getRenderWorldCopies() !== (worldPolicy === 'nearest'))
      return 'world-copies'
  }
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
const NO_MARKER = Object.freeze({ shape: 'none' as const, size: 0 })

const pathLength = (points: readonly ScreenPoint[]) => {
  let length = 0
  for (let at = 1; at < points.length; at++)
    length += Math.hypot(
      points[at]!.x - points[at - 1]!.x,
      points[at]!.y - points[at - 1]!.y
    )
  return length
}
export function createGeoPresentation<N, E>(
  input: RenderSnapshot<N, E>,
  view: GraphViewSnapshot<N, E>,
  anchors: GeoAnchorSnapshot,
  map: MapLibreHost,
  size: GeoSurface,
  limits: Required<GeoPresentationLimits>,
  guard: () => void,
  worldPolicy: 'single' | 'nearest' = 'single',
  clustering: { config: ClusterConfig; zoom: number } | null = null,
  routes: ReadonlyMap<string, EdgeRoute> = new Map()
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
  // Optional presentation clustering: members collapse into synthetic markers
  // or fan out around identical locations. Anchors and source stay unchanged.
  let clusters: readonly GeoCluster[] = []
  const collapsed = new Map<string, string>(),
    clusterAnchors = new Map<string, { longitude: number; latitude: number }>(),
    clusterMembers = new Map<string, readonly GraphId[]>()
  if (clustering) {
    const plan = planClusters(
      nodes.map((node) => {
        const anchor = anchorByKey.get(node.key) as {
          longitude: number
          latitude: number
        }
        return {
          key: node.key,
          id: node.id,
          longitude: anchor.longitude,
          latitude: anchor.latitude,
          position: node.position
        }
      }),
      clustering.config,
      clustering.zoom,
      map.getZoom(),
      map.getMaxZoom(),
      center,
      (key) => points.has(key) || anchorByKey.has(key),
      guard
    )
    clusters = plan.clusters.map((cluster) =>
      Object.freeze({
        id: cluster.id,
        count: cluster.count,
        members: cluster.members,
        memberKeys: cluster.memberKeys,
        anchor: cluster.anchor,
        spiderfied: cluster.spiderfied,
        bounds: cluster.bounds
      })
    )
    for (const [key, value] of plan.collapsed) collapsed.set(key, value)
    const kept = [],
      nodeByKey = new Map(nodes.map((node) => [node.key, node]))
    for (const node of nodes) {
      if (collapsed.has(node.key)) continue
      const offset = plan.offsets.get(node.key)
      if (offset) {
        points.set(node.key, offset)
        kept.push({ ...node, position: offset })
      } else kept.push(node)
    }
    for (const cluster of plan.clusters) {
      const point = plan.anchors.get(cluster.key)!,
        seed = nodeByKey.get(cluster.memberKeys[0]!)!
      reserve(cluster.key)
      clusterAnchors.set(cluster.key, cluster.anchor)
      if (!cluster.spiderfied) clusterMembers.set(cluster.key, cluster.members)
      points.set(cluster.key, point)
      const radius = cluster.spiderfied
        ? 3
        : clusterRadius(seed.radius, cluster.count)
      kept.push({
        ...seed,
        id: cluster.key,
        key: cluster.key,
        position: point,
        radius,
        size: { width: radius * 2, height: radius * 2 },
        label: cluster.spiderfied ? undefined : `${cluster.count} locations`,
        data: undefined,
        attributes: Object.freeze({}),
        style: {
          ...seed.style,
          shape: 'circle' as const,
          radius,
          strokeWidth: Math.max(2, seed.style.strokeWidth)
        }
      })
    }
    nodes.splice(0, nodes.length, ...kept)
  }
  const representative = (key: string) => collapsed.get(key) ?? key
  const west = map.project({ lng: center - 180, lat: 0 })
  guard()
  const east = map.project({ lng: center + 180, lat: 0 })
  guard()
  if (![west.x, east.x].every(Number.isFinite))
    throw new GeoAdapterError('unsupported', 'projection-range')
  // The map is flat, north up and in Web Mercator. Two points say where all are.
  const worldSize = east.x - west.x,
    routeFrame: RouteFrame = {
      left: west.x - (center / 360) * worldSize,
      top: west.y - worldSize / 2,
      scale: worldSize,
      west: west.x,
      width: size.width,
      height: size.height
    },
    nodeSizes = routes.size
      ? new Map(nodes.map((node) => [node.key, nodeBodyExtent(node)]))
      : null,
    routeEnd = (key: string, point: ScreenPoint) => {
      const { x, y } = nodeSizes!.get(key)!
      return { point, halfWidth: x, halfHeight: y }
    }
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
  const aggregatedPairs = new Set<string>()
  const edges = [],
    edgePoints = new Map<string, ScreenPoint>(),
    labelSegmentKeys = new Map<string, string>()
  for (const edge of input.edges) {
    reserve(edge.key)
    if (!edgeSource.has(edge.key)) {
      omit('edge', edge.id, edge.key, 'synthetic')
      continue
    }
    if (
      edge.route !== undefined ||
      edge.style.curved ||
      (edge.style.shape ?? 'line') !== 'line'
    )
      throw new GeoAdapterError('unsupported', 'topology-artifact')
    const sourceRep = representative(edge.sourceKey),
      targetRep = representative(edge.targetKey),
      sourcePoint = points.get(sourceRep),
      targetPoint = points.get(targetRep)
    if (!sourcePoint || !targetPoint) {
      omit('edge', edge.id, edge.key, 'endpoint-anchor')
      continue
    }
    if (sourceRep !== edge.sourceKey || targetRep !== edge.targetKey) {
      if (sourceRep === targetRep) {
        omit('edge', edge.id, edge.key, 'cluster-internal')
        continue
      }
      const pair = JSON.stringify([sourceRep, targetRep])
      if (aggregatedPairs.has(pair)) {
        omit('edge', edge.id, edge.key, 'cluster-aggregate')
        continue
      }
      aggregatedPairs.add(pair)
    }
    const endpoint = (original: string, rep: string) => {
      const cluster = clusterAnchors.get(rep)
      if (cluster) return { status: 'valid' as const, ...cluster }
      return anchorByKey.get(original)!
    }
    const a = endpoint(edge.sourceKey, sourceRep),
      b = endpoint(edge.targetKey, targetRep)
    if (a.status !== 'valid' || b.status !== 'valid')
      throw new GeoAdapterError('stale', 'endpoint-anchor')
    const route = routes.get(edge.key),
      routed =
        route &&
        placeRoute(
          route,
          routeFrame,
          routeEnd(sourceRep, sourcePoint),
          routeEnd(targetRep, targetPoint)
        ),
      segments: readonly (readonly ScreenPoint[])[] =
        routed ??
        relationshipSegments(
          a.longitude,
          b.longitude,
          sourcePoint,
          targetPoint,
          west.x,
          east.x,
          center
        )
    let longest = 0
    for (const [index, segment] of segments.entries()) {
      const start = segment[0]!,
        end = segment.at(-1)!
      if (edges.length >= limits.maxEdges)
        throw new GeoAdapterError('limit', 'presentation-budget')
      const coincident = start.x === end.x && start.y === end.y,
        loop = coincident && edge.sourceKey !== edge.targetKey,
        route = routed
          ? segment
          : loop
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
      // A long route can begin with a few pixels before the date line. Its name
      // belongs on the longest part.
      const length = routed ? pathLength(segment) : 0
      if (index === 0 || length > longest) {
        labelSegmentKeys.set(edge.key, key)
        longest = length
      }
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
      const startsHere = start.x === sourcePoint.x && start.y === sourcePoint.y
      const endsHere = end.x === targetPoint.x && end.y === targetPoint.y
      // Each part has only one of the two arrowheads.
      const cutBoth =
        edge.style.arrow.both &&
        !(startsHere && endsHere) &&
        (edge.style.endMarker ?? {
          shape: 'triangle' as const,
          size: edge.style.arrow.size
        })
      edges.push({
        ...edge,
        key,
        sourcePoint: start,
        targetPoint: end,
        sourceKey: startsHere ? sourceRep : cutKey(),
        targetKey: endsHere ? targetRep : cutKey(),
        ...(route ? { route } : {}),
        style: {
          ...edge.style,
          // Round corners would leave the route.
          ...(routed && edge.style.cornerRadius ? { cornerRadius: 0 } : {}),
          ...(startsHere
            ? cutBoth && { startMarker: edge.style.startMarker ?? cutBoth }
            : { startMarker: NO_MARKER }),
          ...(endsHere
            ? cutBoth && { endMarker: cutBoth }
            : { endMarker: NO_MARKER }),
          arrow: {
            ...edge.style.arrow,
            end: edge.style.arrow.end && endsHere,
            ...(cutBoth && { both: false })
          }
        }
      })
    }
    edgePoints.set(
      edge.key,
      Object.freeze({
        x: segments[0]![0]!.x / 2 + segments[0]!.at(-1)!.x / 2,
        y: segments[0]![0]!.y / 2 + segments[0]!.at(-1)!.y / 2
      })
    )
  }
  const labels = []
  for (const label of input.labels) {
    reserve(String(label.id))
    if (label.ownerType === 'node' && collapsed.has(label.ownerKey)) continue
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
        ? { ownerKey: labelSegmentKeys.get(label.ownerKey)! }
        : {})
    })
  }
  for (const key of clusterMembers.keys()) {
    const node = nodes.find((item) => item.key === key)
    if (!node?.label) continue
    labels.push({
      id: key,
      ownerType: 'node' as const,
      ownerId: key,
      ownerKey: key,
      text: node.label,
      position: points.get(key)!,
      style: input.theme.label
    })
  }
  const lift = (ids: readonly GraphId[]) => {
    if (!clusterMembers.size) return ids
    const set = new Set(ids.map(String)),
      extra: GraphId[] = []
    for (const [key, members] of clusterMembers)
      if (members.some((id) => set.has(String(id)))) extra.push(key)
    return extra.length ? Object.freeze([...ids, ...extra]) : ids
  }
  const interaction = clusterMembers.size
    ? {
        ...input.interaction,
        selectedNodeIds: lift(input.interaction.selectedNodeIds),
        highlightedNodeIds: lift(input.interaction.highlightedNodeIds)
      }
    : input.interaction
  guard()
  const snapshot = freezeRenderSnapshot({
    ...input,
    interaction,
    viewport: createViewport({
      width: size.width,
      height: size.height,
      zoom: 1,
      center: { x: size.width / 2, y: size.height / 2 }
    }),
    nodes,
    edges,
    labels,
    theme: {
      ...input.theme,
      // The map shows through, so names need a color of their own around them.
      labelHaloColor: input.theme.labelHaloColor ?? input.theme.backgroundColor,
      backgroundColor: 'rgba(0,0,0,0)'
    }
  })
  return {
    snapshot,
    clusters: Object.freeze(clusters),
    omissions: Object.freeze(omissions),
    omittedItems,
    omissionsTruncated: omittedItems > omissions.length
  }
}
