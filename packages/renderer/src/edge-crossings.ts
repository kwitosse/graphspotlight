import type { GraphId } from '@graphspotlight/core'
import type {
  RenderEdge,
  RenderSnapshot,
  RenderViewIdentity
} from './contract.js'
import type { EdgePathGeometry } from './edge-geometry.js'
import {
  resolveEdgeMarkerGeometries,
  type EdgeMarkerGeometry
} from './edge-decorations.js'
import { nodeExtent } from './node-shapes.js'
import {
  worldToScreen,
  type ScreenPoint,
  type ViewportState
} from './viewport.js'

export interface EdgeCrossingOptions {
  readonly enabled?: boolean
  readonly minZoom?: number
  readonly radius?: number
  readonly haloWidth?: number
  readonly haloColor?: string
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxInputPointsPerEdge?: number
  readonly maxInputPoints?: number
  readonly maxSegmentsPerEdge?: number
  readonly maxSegments?: number
  readonly maxChecks?: number
  readonly maxBridges?: number
  readonly maxBridgesPerEdge?: number
}
export interface ResolvedEdgeCrossingOptions extends Required<
  Omit<EdgeCrossingOptions, 'haloColor'>
> {
  readonly haloColor?: string
}
export interface EdgeCrossingBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}
export interface EdgeCrossingBridge {
  readonly edgeId: GraphId
  readonly edgeKey: string
  readonly crossedEdgeId: GraphId
  readonly crossedEdgeKey: string
  readonly position: ScreenPoint
  readonly distance: number
  readonly startDistance: number
  readonly endDistance: number
  readonly source: ScreenPoint
  readonly target: ScreenPoint
  readonly center: ScreenPoint
  readonly radius: number
  readonly startAngle: number
  readonly endAngle: number
  readonly bounds: EdgeCrossingBounds
}
export type EdgeCrossingDisplayPart =
  | { readonly kind: 'polyline'; readonly points: readonly ScreenPoint[] }
  | { readonly kind: 'bridge'; readonly bridge: EdgeCrossingBridge }
export interface EdgeCrossingDisplay {
  readonly edgeIndex: number
  readonly edgeId: GraphId
  readonly edgeKey: string
  readonly parts: readonly EdgeCrossingDisplayPart[]
  readonly bridges: readonly EdgeCrossingBridge[]
  readonly bounds: EdgeCrossingBounds
  readonly haloColor: string
  readonly haloWidth: number
}
export type EdgeCrossingOmission =
  | 'nodes'
  | 'edges'
  | 'input-points'
  | 'edge-segments'
  | 'segments'
  | 'checks'
  | 'bridges'
  | 'edge-bridges'
  | 'geometry'
  | 'halo'
  | 'wide-stroke'
  | 'overlap'
  | 'curvature'
export interface EdgeCrossingReport {
  readonly status: 'disabled' | 'below-zoom' | 'complete' | 'partial'
  readonly complete: boolean
  readonly sourceVersion: number | null
  readonly view?: RenderViewIdentity
  readonly viewport: ViewportState
  readonly processedNodes: number
  readonly processedEdges: number
  readonly inputPoints: number
  readonly segments: number
  readonly checks: number
  readonly detectedCrossings: number
  readonly excludedCustomEdges: number
  readonly omissions: Readonly<Partial<Record<EdgeCrossingOmission, number>>>
  readonly ignored: Readonly<{
    endpoints: number
    nodes: number
    markers: number
    duplicates: number
    transparentEdges: number
  }>
  readonly displays: readonly EdgeCrossingDisplay[]
  readonly bridges: readonly EdgeCrossingBridge[]
  readonly approximationError: number
}
export interface EdgeCrossingContext {
  readonly excludedEdgeKeys?: ReadonlySet<string> | ReadonlyMap<string, unknown>
  readonly nodeBounds?: readonly EdgeCrossingBounds[]
  readonly markers?: ReadonlyMap<string, readonly EdgeMarkerGeometry[]>
}
export interface EdgeCrossingPathSink {
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  arc(
    x: number,
    y: number,
    radius: number,
    start: number,
    end: number,
    counterclockwise?: boolean
  ): void
}
const ERROR = 0.5
const normalizedPolicies = new WeakSet<object>()
const limits = {
  maxNodes: [5000, 20000],
  maxEdges: [5000, 20000],
  maxInputPointsPerEdge: [512, 2048],
  maxInputPoints: [50000, 200000],
  maxSegmentsPerEdge: [256, 512],
  maxSegments: [20000, 50000],
  maxChecks: [50000, 500000],
  maxBridges: [2000, 10000],
  maxBridgesPerEdge: [16, 64]
} as const

export function normalizeEdgeCrossingOptions(
  input: EdgeCrossingOptions = {}
): ResolvedEdgeCrossingOptions {
  if (
    input !== null &&
    typeof input === 'object' &&
    normalizedPolicies.has(input)
  )
    return input as ResolvedEdgeCrossingOptions
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    (Object.getPrototypeOf(input) !== Object.prototype &&
      Object.getPrototypeOf(input) !== null) ||
    Object.getOwnPropertySymbols(input).length > 0 ||
    Object.values(Object.getOwnPropertyDescriptors(input)).some(
      (value) => value.get || value.set
    ) ||
    Object.keys(input).some(
      (key) =>
        ![
          'enabled',
          'minZoom',
          'radius',
          'haloWidth',
          'haloColor',
          ...Object.keys(limits)
        ].includes(key)
    )
  )
    throw new TypeError('Invalid edge crossing options.')
  const result = {
    enabled: input.enabled === undefined ? false : input.enabled,
    minZoom: input.minZoom === undefined ? 0.75 : input.minZoom,
    radius: input.radius === undefined ? 6 : input.radius,
    haloWidth: input.haloWidth === undefined ? 2 : input.haloWidth,
    ...(input.haloColor === undefined ? {} : { haloColor: input.haloColor }),
    ...Object.fromEntries(
      Object.entries(limits).map(([key, values]) => [
        key,
        input[key as keyof typeof limits] === undefined
          ? values[0]
          : input[key as keyof typeof limits]
      ])
    )
  } as ResolvedEdgeCrossingOptions
  if (
    typeof result.enabled !== 'boolean' ||
    !Number.isFinite(result.minZoom) ||
    result.minZoom < 0 ||
    !Number.isFinite(result.radius) ||
    result.radius < 1 ||
    result.radius > 32 ||
    !Number.isFinite(result.haloWidth) ||
    result.haloWidth < 1 ||
    result.haloWidth > 8 ||
    (result.haloColor !== undefined &&
      (typeof result.haloColor !== 'string' ||
        !result.haloColor.trim() ||
        result.haloColor.length > 256))
  )
    throw new RangeError('Invalid crossing dimensions or halo paint.')
  for (const [key, [, maximum]] of Object.entries(limits)) {
    const value = result[key as keyof typeof limits]
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum)
      throw new RangeError(`Invalid crossing ${key} limit.`)
  }
  normalizedPolicies.add(result)
  return Object.freeze(result)
}

interface Path {
  edge: RenderEdge
  order: number
  points: ScreenPoint[]
  parameters: number[]
  geometry: EdgePathGeometry
  distances: number[]
  total: number
  bridges: EdgeCrossingBridge[]
}
interface Segment extends EdgeCrossingBounds {
  path: Path
  index: number
  a: ScreenPoint
  b: ScreenPoint
  distance: number
  length: number
}

/** Bounded presentation diagnostics, never an authoritative graph crossing analysis. */
export function resolveEdgeCrossings<N, E>(
  snapshot: RenderSnapshot<N, E>,
  geometries: ReadonlyMap<string, EdgePathGeometry>,
  input: EdgeCrossingOptions = {},
  context: EdgeCrossingContext = {}
): EdgeCrossingReport {
  const options = normalizeEdgeCrossingOptions(input)
  const omissions: Partial<Record<EdgeCrossingOmission, number>> = {}
  const ignored = {
    endpoints: 0,
    nodes: 0,
    markers: 0,
    duplicates: 0,
    transparentEdges: 0
  }
  let processedNodes = 0,
    processedEdges = 0,
    inputPoints = 0,
    checks = 0,
    detectedCrossings = 0,
    excludedCustomEdges = 0
  const segments: Segment[] = [],
    paths: Path[] = [],
    bridges: EdgeCrossingBridge[] = [],
    markerBoxes: EdgeCrossingBounds[] = []
  const omit = (reason: EdgeCrossingOmission, count = 1) => {
    omissions[reason] = (omissions[reason] ?? 0) + count
  }
  const consume = () => {
    if (checks >= options.maxChecks) {
      if (!omissions.checks) omit('checks')
      return false
    }
    checks++
    return true
  }
  const finish = (
    forced?: EdgeCrossingReport['status']
  ): EdgeCrossingReport => {
    const displays = paths
      .filter((path) => path.bridges.length > 0)
      .map((path) => makeDisplay(path, haloColor!, options.haloWidth))
    const status =
      forced ?? (Object.keys(omissions).length ? 'partial' : 'complete')
    return Object.freeze({
      status,
      complete: status === 'complete',
      sourceVersion: snapshot.sourceVersion ?? snapshot.version ?? null,
      ...(snapshot.view === undefined
        ? {}
        : {
            view: Object.freeze({
              id: snapshot.view.id,
              version: snapshot.view.version
            })
          }),
      viewport: Object.freeze({
        ...snapshot.viewport,
        center: freezePoint(snapshot.viewport.center)
      }),
      processedNodes,
      processedEdges,
      inputPoints,
      segments: segments.length,
      checks,
      detectedCrossings,
      excludedCustomEdges,
      omissions: Object.freeze({ ...omissions }),
      ignored: Object.freeze({ ...ignored }),
      displays: Object.freeze(displays),
      bridges: Object.freeze([...bridges]),
      approximationError: ERROR
    })
  }
  let haloColor: string | null = null
  const viewportNumbers = [
    snapshot.viewport.width,
    snapshot.viewport.height,
    snapshot.viewport.zoom,
    snapshot.viewport.minZoom,
    snapshot.viewport.maxZoom,
    snapshot.viewport.center.x,
    snapshot.viewport.center.y
  ]
  if (
    !viewportNumbers.every(Number.isFinite) ||
    snapshot.viewport.width < 0 ||
    snapshot.viewport.height < 0 ||
    snapshot.viewport.zoom <= 0 ||
    (snapshot.sourceVersion !== undefined &&
      !Number.isFinite(snapshot.sourceVersion)) ||
    (snapshot.version !== undefined && !Number.isFinite(snapshot.version)) ||
    (snapshot.view !== undefined &&
      (!Number.isFinite(snapshot.view.version) ||
        typeof snapshot.view.id !== 'string'))
  )
    throw new RangeError(
      'Crossing context needs finite viewport/version values.'
    )
  if (!options.enabled) return finish('disabled')
  if (snapshot.viewport.zoom < options.minZoom) return finish('below-zoom')
  haloColor = opaquePaint(options.haloColor ?? snapshot.theme.backgroundColor)
  if (haloColor === null) {
    omit('halo')
    return finish()
  }
  if (snapshot.nodes.length > options.maxNodes) {
    omit('nodes', snapshot.nodes.length - options.maxNodes)
    return finish()
  }
  const boxes: EdgeCrossingBounds[] = []
  for (let index = 0; index < snapshot.nodes.length; index++) {
    if (!consume()) return finish()
    processedNodes++
    const node = snapshot.nodes[index]
    if (!node.style.visible || node.style.opacity <= 0) continue
    const center = worldToScreen(snapshot.viewport, node.position),
      extent = nodeExtent(node),
      padding = Math.max(0, node.style.strokeWidth / 2)
    const box = context.nodeBounds?.[index] ?? {
      minX: center.x - extent.x * snapshot.viewport.zoom - padding,
      maxX: center.x + extent.x * snapshot.viewport.zoom + padding,
      minY: center.y - extent.y * snapshot.viewport.zoom - padding,
      maxY: center.y + extent.y * snapshot.viewport.zoom + padding
    }
    if (!finiteBounds(box)) {
      omit('geometry')
      return finish()
    }
    boxes.push(box)
  }
  const edgeCount = Math.min(snapshot.edges.length, options.maxEdges)
  if (edgeCount < snapshot.edges.length)
    omit('edges', snapshot.edges.length - edgeCount)
  const keys = new Set<string>()
  for (let order = 0; order < edgeCount; order++) {
    if (!consume()) break
    processedEdges++
    const edge = snapshot.edges[order]
    if (
      typeof edge.key !== 'string' ||
      !(
        typeof edge.id === 'string' ||
        (typeof edge.id === 'number' && Number.isFinite(edge.id))
      ) ||
      !Number.isFinite(edge.style.strokeWidth) ||
      !Number.isFinite(edge.style.opacity)
    ) {
      omit('geometry')
      continue
    }
    if (context.excludedEdgeKeys?.has(edge.key)) {
      excludedCustomEdges++
      continue
    }
    if (!edge.style.visible || edge.style.opacity <= 0) continue
    if (isTransparentEdgePaint(edge.style.stroke)) {
      ignored.transparentEdges++
      continue
    }
    const geometry = geometries.get(edge.key)
    if (geometry === undefined || keys.has(edge.key)) {
      omit('geometry')
      continue
    }
    const count =
      geometry.kind === 'polyline'
        ? geometry.points.length
        : geometry.kind === 'line'
          ? 2
          : 3
    if (count > options.maxInputPointsPerEdge) {
      omit('input-points')
      continue
    }
    if (inputPoints + count > options.maxInputPoints) {
      omit('input-points')
      break
    }
    inputPoints += count
    const rawPoints =
      geometry.kind === 'polyline'
        ? geometry.points
        : geometry.kind === 'quadratic'
          ? [geometry.source, geometry.control, geometry.target]
          : geometry.kind === 'line'
            ? [geometry.source, geometry.target]
            : [geometry.center, geometry.target, geometry.arrowFrom]
    if (!rawPoints.every(finitePoint)) {
      omit('geometry')
      continue
    }
    const markers =
      context.markers?.get(edge.key) ??
      resolveEdgeMarkerGeometries(
        edge,
        geometry,
        snapshot.displayDetail?.arrows ?? true
      )
    if (
      markers.length > 2 ||
      markers.some((marker) => !finiteBounds(marker.bounds))
    ) {
      omit('geometry')
      continue
    }
    markerBoxes.push(...markers.map((marker) => marker.bounds))
    if (edge.style.strokeWidth <= 0) continue
    if (edge.style.strokeWidth / 2 + options.haloWidth >= options.radius) {
      omit('wide-stroke')
      continue
    }
    const flattened = flattenEdgePath(geometry, options.maxSegmentsPerEdge)
    if (flattened === null) {
      omit('edge-segments')
      continue
    }
    const { points, parameters } = flattened
    if (points.length < 2 || !points.every(finitePoint)) {
      omit('geometry')
      continue
    }
    if (segments.length + points.length - 1 > options.maxSegments) {
      omit('segments')
      break
    }
    const path: Path = {
      edge,
      order,
      points,
      parameters,
      geometry,
      distances: [0],
      total: 0,
      bridges: []
    }
    let complete = true
    const own: Segment[] = []
    for (let index = 1; index < points.length; index++) {
      if (!consume()) {
        complete = false
        break
      }
      const a = points[index - 1],
        b = points[index],
        length = Math.hypot(b.x - a.x, b.y - a.y)
      if (length > 0)
        own.push({
          path,
          index,
          a,
          b,
          distance: path.total,
          length,
          minX: Math.min(a.x, b.x),
          maxX: Math.max(a.x, b.x),
          minY: Math.min(a.y, b.y),
          maxY: Math.max(a.y, b.y)
        })
      path.total += length
      path.distances.push(path.total)
    }
    if (!complete) break
    if (path.total === 0) continue
    keys.add(edge.key)
    paths.push(path)
    segments.push(...own)
  }
  segments.sort(
    (a, b) =>
      a.minX - b.minX || a.path.order - b.path.order || a.index - b.index
  )
  let active: Segment[] = []
  detection: for (const segment of segments) {
    const next: Segment[] = []
    for (const previous of active) {
      if (!consume()) break detection
      if (previous.maxX < segment.minX) continue
      next.push(previous)
      if (
        previous.path === segment.path ||
        previous.maxY < segment.minY ||
        previous.minY > segment.maxY
      )
        continue
      const intersection = intersect(previous, segment, consume)
      if (intersection === 'uncertain') {
        omit('geometry')
        continue
      }
      if (intersection === null) continue
      const ownerSegment =
        previous.path.order > segment.path.order ? previous : segment
      const otherSegment = ownerSegment === previous ? segment : previous
      const owner = ownerSegment.path,
        other = otherSegment.path
      const distance =
        ownerSegment === previous ? intersection.a : intersection.b
      const otherDistance =
        otherSegment === previous ? intersection.a : intersection.b
      const clear =
        options.radius +
        options.haloWidth +
        Math.max(owner.edge.style.strokeWidth, other.edge.style.strokeWidth) / 2
      if (
        distance <= clear ||
        owner.total - distance <= clear ||
        otherDistance <= clear ||
        other.total - otherDistance <= clear
      ) {
        ignored.endpoints++
        continue
      }
      if (
        intersection.point.x < 0 ||
        intersection.point.y < 0 ||
        intersection.point.x > snapshot.viewport.width ||
        intersection.point.y > snapshot.viewport.height
      )
        continue
      let duplicate = false,
        overlap = false
      for (const bridge of owner.bridges) {
        if (!consume()) break detection
        if (
          bridge.crossedEdgeKey === other.edge.key &&
          Math.abs(bridge.distance - distance) < 1
        ) {
          duplicate = true
          break
        }
        if (
          Math.abs(bridge.distance - distance) <
          options.radius * 2 + options.haloWidth
        )
          overlap = true
      }
      if (duplicate) {
        ignored.duplicates++
        continue
      }
      const bridge = makeBridge(
        owner,
        other,
        distance,
        intersection.point,
        options
      )
      if (bridge === null) {
        omit('curvature')
        continue
      }
      let blocked = false
      for (const box of boxes) {
        if (!consume()) break detection
        if (overlaps(box, bridge.bounds)) {
          blocked = true
          ignored.nodes++
          break
        }
      }
      if (blocked) continue
      for (const bounds of markerBoxes) {
        if (!consume()) break detection
        if (overlaps(bounds, bridge.bounds)) {
          blocked = true
          ignored.markers++
          break
        }
      }
      if (blocked) continue
      detectedCrossings++
      if (overlap) {
        omit('overlap')
        continue
      }
      if (owner.bridges.length >= options.maxBridgesPerEdge) {
        omit('edge-bridges')
        continue
      }
      if (bridges.length >= options.maxBridges) {
        omit('bridges')
        break detection
      }
      owner.bridges.push(bridge)
      bridges.push(bridge)
    }
    next.push(segment)
    active = next
  }
  return finish()
}

export function flattenEdgePath(
  geometry: EdgePathGeometry,
  maximum: number
): { points: ScreenPoint[]; parameters: number[] } | null {
  if (geometry.kind === 'line')
    return { points: [geometry.source, geometry.target], parameters: [0, 1] }
  if (geometry.kind === 'polyline')
    return geometry.points.length - 1 > maximum
      ? null
      : {
          points: [...geometry.points],
          parameters: geometry.points.map(
            (_, index) => index / Math.max(1, geometry.points.length - 1)
          )
        }
  if (geometry.kind === 'quadratic') {
    const stack = [
        {
          a: geometry.source,
          c: geometry.control,
          b: geometry.target,
          ta: 0,
          tb: 1
        }
      ],
      points = [geometry.source],
      parameters = [0]
    while (stack.length) {
      const { a, c, b, ta, tb } = stack.pop()!
      if (![a, c, b].every(finitePoint)) return null
      if (distanceToSegment(c, a, b) <= ERROR) {
        points.push(b)
        parameters.push(tb)
      } else {
        const ac = middle(a, c),
          cb = middle(c, b),
          center = middle(ac, cb)
        const tm = (ta + tb) / 2
        stack.push(
          { a: center, c: cb, b, ta: tm, tb },
          { a, c: ac, b: center, ta, tb: tm }
        )
      }
      if (points.length + stack.length > maximum + 1) return null
    }
    return { points, parameters }
  }
  if (
    ![geometry.radius, geometry.startAngle, geometry.endAngle].every(
      Number.isFinite
    ) ||
    geometry.radius <= 0 ||
    !finitePoint(geometry.center)
  )
    return null
  const raw = geometry.endAngle - geometry.startAngle
  if (!Number.isFinite(raw)) return null
  let sweep = geometry.counterclockwise
    ? -(((-raw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI))
    : ((raw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  if (Math.abs(raw) >= Math.PI * 2)
    sweep = (geometry.counterclockwise ? -1 : 1) * Math.PI * 2
  const step =
    2 * Math.acos(Math.max(-1, Math.min(1, 1 - ERROR / geometry.radius)))
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / step))
  if (!Number.isFinite(count) || count > maximum) return null
  return {
    parameters: Array.from({ length: count + 1 }, (_, index) => index / count),
    points: Array.from({ length: count + 1 }, (_, index) => ({
      x:
        geometry.center.x +
        Math.cos(geometry.startAngle + (sweep * index) / count) *
          geometry.radius,
      y:
        geometry.center.y +
        Math.sin(geometry.startAngle + (sweep * index) / count) *
          geometry.radius
    }))
  }
}
function intersect(
  a: Segment,
  b: Segment,
  consume: () => boolean
): { point: ScreenPoint; a: number; b: number } | 'uncertain' | null {
  const ax = a.b.x - a.a.x,
    ay = a.b.y - a.a.y,
    bx = b.b.x - b.a.x,
    by = b.b.y - b.a.y
  const denominator = ax * by - ay * bx
  if (Math.abs(denominator) <= 1e-10 * a.length * b.length) return null
  const dx = b.a.x - a.a.x,
    dy = b.a.y - a.a.y
  const ta = (dx * by - dy * bx) / denominator,
    tb = (dx * ay - dy * ax) / denominator
  if (ta < 0 || ta > 1 || tb < 0 || tb > 1) return null
  const a0 = a.path.parameters[a.index - 1],
    a1 = a.path.parameters[a.index],
    b0 = b.path.parameters[b.index - 1],
    b1 = b.path.parameters[b.index]
  let t = a0 + (a1 - a0) * ta,
    u = b0 + (b1 - b0) * tb
  for (let iteration = 0; iteration < 8; iteration++) {
    if (!consume()) return 'uncertain'
    const p = evaluate(a.path.geometry, t),
      q = evaluate(b.path.geometry, u)
    const x = p.point.x - q.point.x,
      y = p.point.y - q.point.y
    const cross =
      p.derivative.x * q.derivative.y - p.derivative.y * q.derivative.x
    const threshold =
      1e-10 *
      Math.hypot(p.derivative.x, p.derivative.y) *
      Math.hypot(q.derivative.x, q.derivative.y)
    const residual = Math.hypot(x, y)
    if (Math.abs(cross) <= threshold)
      return residual <= 1e-7 ? null : 'uncertain'
    if (residual <= 1e-7) {
      const point = middle(p.point, q.point)
      const ap = evaluate(
        a.path.geometry,
        Math.max(0, t - Math.min((a1 - a0) / 8, 1e-4))
      ).point
      const an = evaluate(
        a.path.geometry,
        Math.min(1, t + Math.min((a1 - a0) / 8, 1e-4))
      ).point
      const bp = evaluate(
        b.path.geometry,
        Math.max(0, u - Math.min((b1 - b0) / 8, 1e-4))
      ).point
      const bn = evaluate(
        b.path.geometry,
        Math.min(1, u + Math.min((b1 - b0) / 8, 1e-4))
      ).point
      if (
        !oppositeSides(ap, an, bp, bn, point) ||
        !oppositeSides(bp, bn, ap, an, point)
      )
        return null
      return finitePoint(point)
        ? {
            point,
            a: distanceAtParameter(a.path, t),
            b: distanceAtParameter(b.path, u)
          }
        : 'uncertain'
    }
    t -= (x * q.derivative.y - y * q.derivative.x) / cross
    u -= (x * p.derivative.y - y * p.derivative.x) / cross
    if (
      !Number.isFinite(t) ||
      !Number.isFinite(u) ||
      t < Math.max(0, a0 - (a1 - a0)) ||
      t > Math.min(1, a1 + (a1 - a0)) ||
      u < Math.max(0, b0 - (b1 - b0)) ||
      u > Math.min(1, b1 + (b1 - b0))
    )
      return 'uncertain'
  }
  return 'uncertain'
}
function oppositeSides(
  before: ScreenPoint,
  after: ScreenPoint,
  a: ScreenPoint,
  b: ScreenPoint,
  point: ScreenPoint
): boolean {
  const dx = b.x - a.x,
    dy = b.y - a.y
  return (
    (dx * (before.y - point.y) - dy * (before.x - point.x)) *
      (dx * (after.y - point.y) - dy * (after.x - point.x)) <
    0
  )
}
function evaluate(
  geometry: EdgePathGeometry,
  t: number
): { point: ScreenPoint; derivative: ScreenPoint } {
  if (geometry.kind === 'loop') {
    const raw = geometry.endAngle - geometry.startAngle
    const sweep =
      Math.abs(raw) >= Math.PI * 2
        ? (geometry.counterclockwise ? -1 : 1) * Math.PI * 2
        : geometry.counterclockwise
          ? -(((-raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
          : ((raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    const angle = geometry.startAngle + t * sweep
    return {
      point: {
        x: geometry.center.x + Math.cos(angle) * geometry.radius,
        y: geometry.center.y + Math.sin(angle) * geometry.radius
      },
      derivative: {
        x: -Math.sin(angle) * geometry.radius * sweep,
        y: Math.cos(angle) * geometry.radius * sweep
      }
    }
  }
  if (geometry.kind === 'quadratic') {
    const s = 1 - t
    return {
      point: {
        x:
          s * s * geometry.source.x +
          2 * s * t * geometry.control.x +
          t * t * geometry.target.x,
        y:
          s * s * geometry.source.y +
          2 * s * t * geometry.control.y +
          t * t * geometry.target.y
      },
      derivative: {
        x:
          2 *
          (s * (geometry.control.x - geometry.source.x) +
            t * (geometry.target.x - geometry.control.x)),
        y:
          2 *
          (s * (geometry.control.y - geometry.source.y) +
            t * (geometry.target.y - geometry.control.y))
      }
    }
  }
  const points =
    geometry.kind === 'line'
      ? [geometry.source, geometry.target]
      : geometry.points
  const index = Math.min(
      points.length - 2,
      Math.floor(t * (points.length - 1))
    ),
    a = points[Math.max(0, index)],
    b = points[Math.max(1, index + 1)],
    fraction = t * (points.length - 1) - index
  return {
    point: { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction },
    derivative: {
      x: (b.x - a.x) * (points.length - 1),
      y: (b.y - a.y) * (points.length - 1)
    }
  }
}
function distanceAtParameter(path: Path, t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return path.total
  let low = 1,
    high = path.parameters.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (path.parameters[middle] < t) low = middle + 1
    else high = middle
  }
  return (
    path.distances[low - 1] +
    ((path.distances[low] - path.distances[low - 1]) *
      (t - path.parameters[low - 1])) /
      (path.parameters[low] - path.parameters[low - 1])
  )
}
function makeBridge(
  owner: Path,
  other: Path,
  distance: number,
  position: ScreenPoint,
  options: ResolvedEdgeCrossingOptions
): EdgeCrossingBridge | null {
  const startDistance = distance - options.radius,
    endDistance = distance + options.radius
  const source = pointAt(owner, startDistance),
    target = pointAt(owner, endDistance),
    center = middle(source, target)
  const radius = Math.hypot(target.x - source.x, target.y - source.y) / 2
  if (radius < options.radius * 0.8) return null
  const startAngle = Math.atan2(source.y - center.y, source.x - center.x)
  const pad = radius + owner.edge.style.strokeWidth / 2 + options.haloWidth
  const bounds = {
    minX: center.x - pad,
    maxX: center.x + pad,
    minY: center.y - pad,
    maxY: center.y + pad
  }
  if (!finiteBounds(bounds)) return null
  return Object.freeze({
    edgeId: owner.edge.id,
    edgeKey: owner.edge.key,
    crossedEdgeId: other.edge.id,
    crossedEdgeKey: other.edge.key,
    position: freezePoint(position),
    distance,
    startDistance,
    endDistance,
    source: freezePoint(source),
    target: freezePoint(target),
    center: freezePoint(center),
    radius,
    startAngle,
    endAngle: startAngle + Math.PI,
    bounds: Object.freeze(bounds)
  })
}
function pointAt(path: Path, distance: number): ScreenPoint {
  if (distance <= 0) return path.points[0]
  if (distance >= path.total) return path.points[path.points.length - 1]
  let low = 1,
    high = path.distances.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (path.distances[middle] < distance) low = middle + 1
    else high = middle
  }
  const fraction =
      (distance - path.distances[low - 1]) /
      (path.distances[low] - path.distances[low - 1]),
    a = path.points[low - 1],
    b = path.points[low]
  return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction }
}
function makeDisplay(
  path: Path,
  haloColor: string,
  haloWidth: number
): EdgeCrossingDisplay {
  const bridges = [...path.bridges].sort((a, b) => a.distance - b.distance),
    parts: EdgeCrossingDisplayPart[] = []
  let start = 0
  const polyline = (end: number) => {
    const points = [pointAt(path, start)]
    for (let index = 1; index < path.points.length - 1; index++)
      if (path.distances[index] > start && path.distances[index] < end)
        points.push(path.points[index])
    points.push(pointAt(path, end))
    parts.push(
      Object.freeze({
        kind: 'polyline',
        points: Object.freeze(points.map(freezePoint))
      })
    )
  }
  for (const bridge of bridges) {
    polyline(bridge.startDistance)
    parts.push(Object.freeze({ kind: 'bridge', bridge }))
    start = bridge.endDistance
  }
  polyline(path.total)
  const xs = path.points.map((point) => point.x),
    ys = path.points.map((point) => point.y),
    padding = Math.max(6, path.edge.style.strokeWidth * 5) + 1
  const bounds = {
    minX: Math.min(...xs) - padding,
    maxX: Math.max(...xs) + padding,
    minY: Math.min(...ys) - padding,
    maxY: Math.max(...ys) + padding
  }
  for (const bridge of bridges) {
    bounds.minX = Math.min(bounds.minX, bridge.bounds.minX - 1)
    bounds.maxX = Math.max(bounds.maxX, bridge.bounds.maxX + 1)
    bounds.minY = Math.min(bounds.minY, bridge.bounds.minY - 1)
    bounds.maxY = Math.max(bounds.maxY, bridge.bounds.maxY + 1)
  }
  return Object.freeze({
    edgeId: path.edge.id,
    edgeIndex: path.order,
    edgeKey: path.edge.key,
    parts: Object.freeze(parts),
    bridges: Object.freeze(bridges),
    bounds: Object.freeze(bounds),
    haloColor,
    haloWidth
  })
}
export function traceEdgeCrossingDisplay(
  sink: EdgeCrossingPathSink,
  display: EdgeCrossingDisplay
): void {
  let started = false
  for (const part of display.parts) {
    if (part.kind === 'bridge') {
      const arc = part.bridge
      sink.arc(
        arc.center.x,
        arc.center.y,
        arc.radius,
        arc.startAngle,
        arc.endAngle
      )
      continue
    }
    for (const point of part.points) {
      if (!started) {
        sink.moveTo(point.x, point.y)
        started = true
      } else sink.lineTo(point.x, point.y)
    }
  }
}
export function edgeCrossingContains(
  display: EdgeCrossingDisplay,
  point: ScreenPoint,
  strokeWidth: number
): boolean {
  const tolerance = Math.max(6, strokeWidth / 2)
  return display.bridges.some((bridge) => {
    let angle =
      (Math.atan2(point.y - bridge.center.y, point.x - bridge.center.x) -
        bridge.startAngle) %
      (Math.PI * 2)
    if (angle < 0) angle += Math.PI * 2
    return angle <= Math.PI
      ? Math.abs(
          Math.hypot(point.x - bridge.center.x, point.y - bridge.center.y) -
            bridge.radius
        ) <= tolerance
      : Math.min(
          Math.hypot(point.x - bridge.source.x, point.y - bridge.source.y),
          Math.hypot(point.x - bridge.target.x, point.y - bridge.target.y)
        ) <= tolerance
  })
}
function opaquePaint(value: string): string | null {
  if (value.length > 256) return null
  if (
    /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ||
    /^#(?:[\da-f]{3}f|[\da-f]{6}ff)$/i.test(value) ||
    /^(white|black)$/i.test(value)
  )
    return value
  const match = /^(rgb|rgba)\(([^()]*)\)$/i.exec(value)
  if (!match) return null
  const body = match[2].trim()
  const comma = body.includes(',')
  if (comma && body.includes('/')) return null
  const halves = body.split('/')
  if (halves.length > 2) return null
  const parts = comma
    ? body.split(',').map((part) => part.trim())
    : [
        ...halves[0].trim().split(/\s+/),
        ...(halves[1] === undefined ? [] : [halves[1].trim()])
      ]
  if (
    parts.length < 3 ||
    parts.length > 4 ||
    (!comma &&
      (halves.length === 1 ? parts.length !== 3 : parts.length !== 4)) ||
    (comma &&
      parts
        .slice(0, 3)
        .some((part) => part.endsWith('%') !== parts[0].endsWith('%'))) ||
    parts.some((part) => !/^[+-]?\d+(?:\.\d+)?%?$/.test(part))
  )
    return null
  if (match[1].toLowerCase() === 'rgba' && parts.length !== 4) return null
  const alpha = parts[3]
  return alpha === undefined ||
    Number(alpha.replace('%', '')) === (alpha.endsWith('%') ? 100 : 1)
    ? value
    : null
}
export function isTransparentEdgePaint(value: string): boolean {
  if (value.length > 256) return false
  const paint = value.trim()
  if (
    /^transparent$/i.test(paint) ||
    /^#(?:[\da-f]{3}0|[\da-f]{6}00)$/i.test(paint)
  )
    return true
  const match = /^(?:rgb|rgba|hsl|hsla)\(([^()]*)\)$/i.exec(paint)
  if (!match) return false
  const parts = match[1].includes('/')
    ? match[1].split('/')
    : match[1].split(',')
  if (match[1].includes('/') ? parts.length !== 2 : parts.length !== 4)
    return false
  const alpha = parts[parts.length - 1].trim()
  return /^[+-]?(?:0+(?:\.0*)?|\.0+)%?$/.test(alpha)
}
function finitePoint(point: ScreenPoint): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) <= 1e9 &&
    Math.abs(point.y) <= 1e9
  )
}
function finiteBounds(bounds: EdgeCrossingBounds): boolean {
  return (
    Object.values(bounds).every(Number.isFinite) &&
    bounds.minX <= bounds.maxX &&
    bounds.minY <= bounds.maxY &&
    Number.isFinite(bounds.maxX - bounds.minX) &&
    Number.isFinite(bounds.maxY - bounds.minY)
  )
}
function freezePoint(point: ScreenPoint): ScreenPoint {
  return Object.freeze({ x: point.x, y: point.y })
}
function middle(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
function overlaps(a: EdgeCrossingBounds, b: EdgeCrossingBounds): boolean {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
  )
}
function distanceToSegment(
  point: ScreenPoint,
  a: ScreenPoint,
  b: ScreenPoint
): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    denominator = dx * dx + dy * dy,
    t =
      denominator === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((point.x - a.x) * dx + (point.y - a.y) * dy) / denominator
            )
          )
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
}
