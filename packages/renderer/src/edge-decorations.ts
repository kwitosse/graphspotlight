import type {
  EdgeMarkerShape,
  RenderEdge,
  ResolvedEdgeMarkerStyle,
  ResolvedEdgeStyle
} from './contract.js'
import type { EdgePathGeometry } from './edge-geometry.js'
import { markerDrawing } from './marker-shapes.js'
import type { ScreenPoint } from './viewport.js'

export const MAX_EDGE_MARKER_SIZE = 4096
export const MAX_STROKE_DASH_ENTRIES = 32
export const MIN_STROKE_DASH_CYCLE = 0.5
const validDashes = new WeakSet<object>()
const EMPTY_DASH: readonly number[] = Object.freeze([])
validDashes.add(EMPTY_DASH)

/**
 * Defensive numeric dash validation, shared by themes/rules/attributes/SVG.
 *
 * @hidden
 */
export function normalizeStrokeDash(
  input: readonly number[]
): readonly number[] {
  if (validDashes.has(input)) return input
  if (!Array.isArray(input) || input.length > MAX_STROKE_DASH_ENTRIES)
    throw new RangeError('strokeDash must contain at most 32 numeric entries.')
  let sum = 0
  const copy: number[] = []
  for (let index = 0; index < input.length; index++) {
    const value = input[index]
    if (!Number.isFinite(value) || value < 0)
      throw new RangeError('strokeDash entries must be finite and nonnegative.')
    sum += value
    copy.push(value)
  }
  const cycle = sum * (copy.length % 2 === 0 ? 1 : 2)
  if (
    copy.length > 0 &&
    (!Number.isFinite(cycle) || cycle < MIN_STROKE_DASH_CYCLE)
  )
    throw new RangeError(
      'strokeDash repetition cycle must be finite and at least 0.5 CSS pixels.'
    )
  const result = Object.freeze(copy)
  validDashes.add(result)
  return result
}

const MARKER_SHAPES: readonly EdgeMarkerShape[] = [
  'none',
  'triangle',
  'circle',
  'diamond',
  'bar',
  'open-arrow',
  'crow-one',
  'crow-many',
  'crow-zero-or-one',
  'crow-zero-or-many',
  'crow-one-or-many',
  'custom'
]
const MARKER_FIELDS = ['shape', 'size', 'hollow', 'points']
const MAX_MARKER_POINTS = 64
/** Lengths of a marker that a corner can be away from its tip. */
const MAX_MARKER_REACH = 4
const validPoints = new WeakSet<object>()

function normalizeMarkerPoints(
  input: NonNullable<ResolvedEdgeMarkerStyle['points']>
): NonNullable<ResolvedEdgeMarkerStyle['points']> {
  if (validPoints.has(input)) return input
  if (
    !Array.isArray(input) ||
    input.length < 3 ||
    input.length > MAX_MARKER_POINTS ||
    !input.every(
      (point: unknown) =>
        Array.isArray(point) &&
        point.length === 2 &&
        point.every((value) => Math.abs(value) <= MAX_MARKER_REACH)
    )
  )
    throw new RangeError(
      'The points of an edge marker are 3 to 64 pairs of numbers from -4 to 4, for example [[0, 0], [1, 0.4], [0.7, 0], [1, -0.4]].'
    )
  const points = input as NonNullable<ResolvedEdgeMarkerStyle['points']>
  const result = Object.freeze(
    points.map(([back, side]) => Object.freeze([back, side] as const))
  )
  validPoints.add(result)
  return result
}

/**
 * Validates a marker and fills missing parts from `base`.
 *
 * @hidden
 */
export function normalizeEdgeMarker(
  input: Partial<ResolvedEdgeMarkerStyle>,
  base?: Partial<ResolvedEdgeMarkerStyle>
): ResolvedEdgeMarkerStyle {
  for (const value of [base, input]) {
    if (value === undefined) continue
    if (
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).some((key) => !MARKER_FIELDS.includes(key))
    )
      throw new TypeError(
        'Edge marker configuration requires shape/size fields, and accepts hollow and points.'
      )
    if (
      (value.shape !== undefined && !MARKER_SHAPES.includes(value.shape)) ||
      (value.size !== undefined &&
        (!Number.isFinite(value.size) ||
          value.size < 0 ||
          value.size > MAX_EDGE_MARKER_SIZE))
    )
      throw new RangeError(
        `Edge markers require a supported shape and size in [0,4096]. Shapes: ${MARKER_SHAPES.join(', ')}.`
      )
    if (value.hollow !== undefined && typeof value.hollow !== 'boolean')
      throw new TypeError('hollow of an edge marker must be true or false.')
  }
  const shape =
    input.shape ?? (input.points ? 'custom' : (base?.shape ?? 'triangle'))
  const hollow = input.hollow ?? base?.hollow
  const size =
    input.size ??
    base?.size ??
    (shape.startsWith('crow-')
      ? 16
      : hollow
        ? 12
        : shape === 'open-arrow'
          ? 10
          : 8)
  const points = shape === 'custom' ? (input.points ?? base?.points) : undefined
  if (shape === 'custom' && points === undefined)
    throw new TypeError(
      'An edge marker with the shape custom needs points, for example [[0, 0], [1, 0.4], [0.7, 0], [1, -0.4]].'
    )
  return Object.freeze({
    shape,
    size,
    ...(hollow && { hollow }),
    ...(points && { points: normalizeMarkerPoints(points) })
  })
}

export function resolveEdgeDash(
  style: Pick<ResolvedEdgeStyle, 'strokeDash' | 'strokeDashOffset'>
): {
  readonly dash: readonly number[]
  readonly offset: number
} {
  const dash =
    style.strokeDash === undefined
      ? EMPTY_DASH
      : normalizeStrokeDash(style.strokeDash)
  const offset = style.strokeDashOffset ?? 0
  if (!Number.isFinite(offset))
    throw new RangeError('strokeDashOffset must be finite.')
  const cycle =
    dash.reduce((sum, value) => sum + value, 0) *
    (dash.length % 2 === 0 ? 1 : 2)
  const remainder = cycle === 0 ? 0 : offset % cycle
  return { dash, offset: remainder < 0 ? remainder + cycle : remainder }
}

/** In CSS pixels. Larger ones are checked for numbers that are too large. */
const MAX_PLAIN_ARROW = 1_000

/** Strokes up to this width end inside the tip of an arrow without showing. */
export const MAX_UNTRIMMED_STROKE = 1.5
/** Far enough behind a tip that a round line end fits inside the arrow. */
const TRIM_PER_STROKE = 1.2

/** Whether a stroke has to end before the tip of its arrow to keep it sharp. */
export function trimsEdgeStroke(
  strokeWidth: number,
  marker: EdgeMarkerGeometry
): boolean {
  if (strokeWidth <= MAX_UNTRIMMED_STROKE || marker.kind !== 'polygon')
    return false
  // A line this wide would no longer reach the arrow after the cut.
  const [tip, side] = marker.points
  return strokeWidth < Math.hypot(side.x - tip.x, side.y - tip.y) * 1.2
}

/** Overlap of a line with its arrow that closes the seam between them. */
const SEAM_OVERLAP = 0.5

/**
 * How far in front of the tip a see-through line has to end, in CSS pixels.
 * It would otherwise show through its arrow as a darker streak.
 *
 * @hidden
 */
export function translucentTrim(
  strokeWidth: number,
  marker: EdgeMarkerGeometry
): number {
  if (marker.kind === 'segment') return 0
  if (marker.kind === 'path') return pathTrim(strokeWidth, marker)
  let depth: number
  let width: number
  if (marker.kind === 'circle') depth = width = marker.radius * 2
  else {
    const { points } = marker
    const [tip, side] = points
    const back =
      points.length === 3
        ? { x: (side.x + points[2].x) / 2, y: (side.y + points[2].y) / 2 }
        : points[2]
    const other = points[points.length - 1]
    depth = Math.hypot(back.x - tip.x, back.y - tip.y)
    width = Math.hypot(side.x - other.x, side.y - other.y)
  }
  return strokeWidth < width
    ? Math.max(0, depth + strokeWidth / 2 - SEAM_OVERLAP)
    : 0
}

/** A line would show inside a hollow marker, whatever its opacity is. */
function pathTrim(
  strokeWidth: number,
  { depth }: EdgeMarkerPrimitive & { readonly kind: 'path' }
): number {
  return depth > 0 ? Math.max(0, depth + strokeWidth / 2 - SEAM_OVERLAP) : 0
}

/**
 * The path to stroke below the markers. A wide line would otherwise blunt the
 * tip of its arrow, and a see-through one would darken it. `strokeWidth` uses
 * the units of the geometry.
 */
export function strokedEdgeGeometry(
  geometry: EdgePathGeometry,
  markers: readonly EdgeMarkerGeometry[],
  strokeWidth: number,
  scale = 1,
  opacity = 1
): EdgePathGeometry {
  let result = geometry
  for (const marker of markers) {
    const hollow = marker.kind === 'path'
    const trim =
      hollow || opacity < 1 ? translucentTrim(strokeWidth, marker) : 0
    if (trim > 0)
      result = trimEdge(result, marker.endpoint, trim / scale, hollow ? 1 : 0.5)
    else if (trimsEdgeStroke(strokeWidth, marker))
      result = trimEdge(
        result,
        marker.endpoint,
        (strokeWidth / scale) * TRIM_PER_STROKE
      )
  }
  return result
}

function trimEdge(
  geometry: EdgePathGeometry,
  endpoint: 'start' | 'end',
  distance: number,
  /** The share of a short edge that may go. */
  most = 0.5
): EdgePathGeometry {
  if (geometry.kind === 'loop') {
    const angle =
      (distance / geometry.radius) *
      (geometry.counterclockwise === (endpoint === 'end') ? 1 : -1)
    return endpoint === 'end'
      ? { ...geometry, endAngle: geometry.endAngle + angle }
      : { ...geometry, startAngle: geometry.startAngle + angle }
  }
  const end = endpoint === 'end'
  const tip = end ? geometry.target : geometry.source
  const towards = (from: ScreenPoint, to: ScreenPoint, t: number) => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t
  })
  if (geometry.kind === 'quadratic') {
    // Near its end a curve covers twice the way to its control point.
    const t =
      distance /
      (2 * Math.hypot(geometry.control.x - tip.x, geometry.control.y - tip.y))
    if (!(t < most)) return geometry
    const far = end ? geometry.source : geometry.target
    const control = towards(geometry.control, far, t)
    const cut = towards(towards(tip, geometry.control, t), control, t)
    return end
      ? { ...geometry, control, target: cut }
      : { ...geometry, control, source: cut }
  }
  if (geometry.kind === 'line') {
    const far = end ? geometry.source : geometry.target
    const t = distance / Math.hypot(far.x - tip.x, far.y - tip.y)
    if (!(t < most)) return geometry
    const cut = towards(tip, far, t)
    return end ? { ...geometry, target: cut } : { ...geometry, source: cut }
  }
  const points = end ? [...geometry.points].reverse() : [...geometry.points]
  let rest = distance
  while (points.length > 1) {
    const length = Math.hypot(
      points[1].x - points[0].x,
      points[1].y - points[0].y
    )
    if (length > rest) {
      points[0] = towards(points[0], points[1], rest / length)
      if (end) points.reverse()
      return {
        ...geometry,
        points,
        source: points[0],
        target: points[points.length - 1]
      }
    }
    rest -= length
    points.shift()
  }
  return geometry
}

export interface EdgeMarkerBounds {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}
export interface EdgeMarkerBase {
  readonly endpoint: 'start' | 'end'
  readonly shape: Exclude<EdgeMarkerShape, 'none'>
  readonly tip: ScreenPoint
  readonly bounds: EdgeMarkerBounds
}
export type EdgeMarkerPrimitive =
  | { readonly kind: 'polygon'; readonly points: readonly ScreenPoint[] }
  | {
      readonly kind: 'circle'
      readonly center: ScreenPoint
      readonly radius: number
    }
  | {
      readonly kind: 'segment'
      readonly source: ScreenPoint
      readonly target: ScreenPoint
      readonly strokeWidth: number
    }
  | {
      /** Hollow, open and custom shapes: closed areas or lines. */
      readonly kind: 'path'
      readonly filled: boolean
      readonly lines: readonly {
        readonly points: readonly ScreenPoint[]
        readonly closed: boolean
      }[]
      readonly strokeWidth: number
      /** A unit vector along the edge, towards the tip. */
      readonly direction: ScreenPoint
      /** The line of the edge ends this far behind the tip. */
      readonly depth: number
    }
export type EdgeMarkerGeometry = EdgeMarkerBase & EdgeMarkerPrimitive
const EMPTY_MARKERS: readonly EdgeMarkerGeometry[] = Object.freeze([])

/** The two corners behind the tip of an arrowhead. */
function triangleBack(
  tip: ScreenPoint,
  direction: ScreenPoint,
  size: number
): readonly [ScreenPoint, ScreenPoint] {
  const angle = Math.atan2(direction.y, direction.x)
  return [
    {
      x: tip.x - Math.cos(angle - Math.PI / 7) * size,
      y: tip.y - Math.sin(angle - Math.PI / 7) * size
    },
    {
      x: tip.x - Math.cos(angle + Math.PI / 7) * size,
      y: tip.y - Math.sin(angle + Math.PI / 7) * size
    }
  ]
}

/**
 * The corners behind the tip of the one arrowhead that most edges have, or null
 * for edges that need `resolveEdgeMarkerGeometries`.
 */
export function plainArrowhead(
  { style }: RenderEdge,
  from: ScreenPoint,
  tip: ScreenPoint
): readonly [ScreenPoint, ScreenPoint] | null {
  const { size } = style.arrow
  if (
    style.startMarker !== undefined ||
    style.endMarker !== undefined ||
    style.arrow.both ||
    !(size > 0 && size < MAX_PLAIN_ARROW)
  )
    return null
  const direction = unitDirection(from, tip)
  return direction && triangleBack(tip, direction, size)
}

/** Whether the style asks for the usual arrowhead at the end of the edge. */
export const hasArrowhead = ({
  style,
  directed
}: Pick<RenderEdge, 'style' | 'directed'>): boolean =>
  style.arrow.both === true || (directed && style.arrow.end)

/** Whether an edge can have markers at all, before anything is computed. */
export function hasEdgeMarkers(
  { style, directed }: RenderEdge,
  arrows: boolean
): boolean {
  return (
    arrows &&
    style.visible &&
    style.opacity > 0 &&
    (style.startMarker !== undefined ||
      style.endMarker !== undefined ||
      (style.strokeWidth > 0 &&
        hasArrowhead({ style, directed }) &&
        style.arrow.size !== 0))
  )
}

/** At most two finite endpoint primitives from the same clipped path as drawing. */
export function resolveEdgeMarkerGeometries(
  edge: RenderEdge,
  geometry: EdgePathGeometry,
  arrows = true
): readonly EdgeMarkerGeometry[] {
  if (!hasEdgeMarkers(edge, arrows)) return EMPTY_MARKERS
  const result: EdgeMarkerGeometry[] = []
  const definitions: {
    endpoint: 'start' | 'end'
    marker: ResolvedEdgeMarkerStyle
    legacy: boolean
  }[] = []
  const { arrow, strokeWidth } = edge.style
  const startMarker =
    edge.style.startMarker ??
    (arrow.both
      ? (edge.style.endMarker ??
        (strokeWidth > 0
          ? ({ shape: 'triangle', size: arrow.size } as const)
          : undefined))
      : undefined)
  if (startMarker !== undefined)
    definitions.push({
      endpoint: 'start',
      marker: normalizeEdgeMarker(startMarker),
      legacy: false
    })
  if (edge.style.endMarker !== undefined)
    definitions.push({
      endpoint: 'end',
      marker: normalizeEdgeMarker(edge.style.endMarker),
      legacy: false
    })
  else if (strokeWidth > 0 && hasArrowhead(edge)) {
    const { size } = arrow
    if (!Number.isFinite(size) || size < 0)
      throw new RangeError('Legacy arrow size must be finite and nonnegative.')
    definitions.push({
      endpoint: 'end',
      marker: { shape: 'triangle', size },
      legacy: true
    })
  }
  for (const { endpoint, marker, legacy } of definitions) {
    if (marker.shape === 'none' || marker.size === 0) continue
    const frame = endpointFrame(geometry, endpoint, legacy)
    if (!frame) continue
    const { tip, direction } = frame
    const size = marker.size
    const behind = (length: number, side = 0): ScreenPoint => ({
      x: tip.x - direction.x * length - direction.y * side,
      y: tip.y - direction.y * length + direction.x * side
    })
    let value: Omit<EdgeMarkerBase, 'bounds'> & EdgeMarkerPrimitive
    const common = {
      endpoint,
      shape: marker.shape,
      tip: Object.freeze({ ...tip })
    }
    const drawing = markerDrawing(marker, edge.style.strokeWidth)
    if (drawing) {
      const { filled, strokeWidth, depth } = drawing
      value = {
        ...common,
        filled,
        strokeWidth,
        depth,
        kind: 'path',
        direction: Object.freeze({ ...direction }),
        lines: Object.freeze(
          drawing.lines.map(({ points, closed }) =>
            Object.freeze({
              closed,
              points: Object.freeze(
                points.map(([back, side]) => Object.freeze(behind(back, side)))
              )
            })
          )
        )
      }
    } else if (marker.shape === 'circle') {
      value = {
        ...common,
        kind: 'circle',
        center: Object.freeze(behind(size / 2)),
        radius: size / 2
      }
    } else if (marker.shape === 'bar') {
      value = {
        ...common,
        kind: 'segment',
        source: Object.freeze(behind(0, size / 2)),
        target: Object.freeze(behind(0, -size / 2)),
        strokeWidth: Math.max(1, edge.style.strokeWidth)
      }
    } else {
      const points =
        marker.shape === 'triangle'
          ? [tip, ...triangleBack(tip, direction, size)]
          : [
              tip,
              behind(size / 2, size / 2),
              behind(size),
              behind(size / 2, -size / 2)
            ]
      value = {
        ...common,
        kind: 'polygon',
        points: Object.freeze(
          points.map((point) => Object.freeze({ ...point }))
        )
      }
    }
    const bounds = markerBounds(
      value,
      drawing?.corners?.map(([back, side]) => behind(back, side))
    )
    result.push(
      Object.freeze({
        ...value,
        bounds: Object.freeze(bounds)
      }) as EdgeMarkerGeometry
    )
  }
  return Object.freeze(result)
}

function endpointFrame(
  geometry: EdgePathGeometry,
  endpoint: 'start' | 'end',
  legacy: boolean
): { tip: ScreenPoint; direction: ScreenPoint } | null {
  if (geometry.kind === 'loop') {
    const angle = endpoint === 'start' ? geometry.startAngle : geometry.endAngle
    const tip =
      endpoint === 'end'
        ? geometry.target
        : {
            x: geometry.center.x + Math.cos(angle) * geometry.radius,
            y: geometry.center.y + Math.sin(angle) * geometry.radius
          }
    if (
      ![tip.x, tip.y, geometry.radius, angle].every(Number.isFinite) ||
      geometry.radius <= 0
    )
      return null
    if (legacy) {
      const direction = unitDirection(geometry.arrowFrom, tip)
      return direction ? { tip, direction } : null
    }
    const sign =
      (geometry.counterclockwise ? -1 : 1) * (endpoint === 'start' ? -1 : 1)
    return {
      tip,
      direction: { x: -Math.sin(angle) * sign, y: Math.cos(angle) * sign }
    }
  }
  const tip = endpoint === 'start' ? geometry.source : geometry.target
  if (legacy) {
    const direction = unitDirection(geometry.arrowFrom, tip)
    return direction ? { tip, direction } : null
  }
  const from =
    geometry.kind === 'quadratic'
      ? [
          geometry.control,
          endpoint === 'start' ? geometry.target : geometry.source
        ]
      : geometry.kind === 'polyline'
        ? endpoint === 'start'
          ? geometry.points
          : [...geometry.points].reverse()
        : [endpoint === 'start' ? geometry.target : geometry.source]
  for (const point of from) {
    const direction = unitDirection(point, tip)
    if (direction) return { tip, direction }
  }
  return null
}

function unitDirection(
  from: ScreenPoint,
  tip: ScreenPoint
): ScreenPoint | null {
  if (
    !Number.isFinite(from.x) ||
    !Number.isFinite(from.y) ||
    !Number.isFinite(tip.x) ||
    !Number.isFinite(tip.y)
  )
    return null
  let dx = tip.x - from.x,
    dy = tip.y - from.y
  let scale = Math.max(Math.abs(dx), Math.abs(dy))
  if (!Number.isFinite(scale)) {
    const coordinates = Math.max(
      Math.abs(from.x),
      Math.abs(from.y),
      Math.abs(tip.x),
      Math.abs(tip.y)
    )
    dx = tip.x / coordinates - from.x / coordinates
    dy = tip.y / coordinates - from.y / coordinates
    scale = Math.max(Math.abs(dx), Math.abs(dy))
  }
  if (scale === 0) return null
  const x = dx / scale
  const y = dy / scale
  const length = Math.hypot(x, y)
  return length === 0 ? null : { x: x / length, y: y / length }
}

function markerBounds(
  marker: Omit<EdgeMarkerBase, 'bounds'> & EdgeMarkerPrimitive,
  corners?: readonly ScreenPoint[]
): EdgeMarkerBounds {
  let bounds: EdgeMarkerBounds
  if ('center' in marker)
    bounds = {
      minX: marker.center.x - marker.radius,
      maxX: marker.center.x + marker.radius,
      minY: marker.center.y - marker.radius,
      maxY: marker.center.y + marker.radius
    }
  else if ('points' in marker || 'lines' in marker) {
    const pad = 'points' in marker || corners ? 0 : marker.strokeWidth
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const point of 'points' in marker
      ? marker.points
      : (corners ?? marker.lines.flatMap(({ points }) => points))) {
      minX = Math.min(minX, point.x)
      minY = Math.min(minY, point.y)
      maxX = Math.max(maxX, point.x)
      maxY = Math.max(maxY, point.y)
    }
    bounds = {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad
    }
  } else {
    const pad = marker.strokeWidth / 2
    bounds = {
      minX: Math.min(marker.source.x, marker.target.x) - pad,
      maxX: Math.max(marker.source.x, marker.target.x) + pad,
      minY: Math.min(marker.source.y, marker.target.y) - pad,
      maxY: Math.max(marker.source.y, marker.target.y) + pad
    }
  }
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.minY) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.maxY) ||
    !Number.isFinite(bounds.maxX - bounds.minX) ||
    !Number.isFinite(bounds.maxY - bounds.minY)
  )
    throw new RangeError('Edge marker geometry cannot be represented finitely.')
  return bounds
}

export function edgeMarkerContains(
  marker: EdgeMarkerGeometry,
  point: ScreenPoint
): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false
  if (
    point.x < marker.bounds.minX ||
    point.x > marker.bounds.maxX ||
    point.y < marker.bounds.minY ||
    point.y > marker.bounds.maxY
  )
    return false
  if (marker.kind === 'circle')
    return (
      Math.hypot(point.x - marker.center.x, point.y - marker.center.y) <=
      marker.radius
    )
  if (marker.kind === 'segment') {
    const dx = marker.target.x - marker.source.x,
      dy = marker.target.y - marker.source.y
    const length = Math.hypot(dx, dy)
    const projection =
      length === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              length,
              ((point.x - marker.source.x) * dx +
                (point.y - marker.source.y) * dy) /
                length
            )
          )
    return (
      Math.hypot(
        point.x -
          marker.source.x -
          (length === 0 ? 0 : (dx / length) * projection),
        point.y -
          marker.source.y -
          (length === 0 ? 0 : (dy / length) * projection)
      ) <=
      marker.strokeWidth / 2
    )
  }
  // The inside of a hollow marker and the gaps between toes belong to it.
  if (marker.kind === 'path')
    return (
      !marker.filled || marker.lines.some(({ points }) => inside(points, point))
    )
  let sign = 0
  const scale = Math.max(
    Math.abs(point.x),
    Math.abs(point.y),
    ...marker.points.flatMap((item) => [Math.abs(item.x), Math.abs(item.y)])
  )
  if (scale === 0) return false
  for (let index = 0; index < marker.points.length; index++) {
    const a = marker.points[index],
      b = marker.points[(index + 1) % marker.points.length]
    const ax = a.x / scale,
      ay = a.y / scale
    const cross =
      (b.x / scale - ax) * (point.y / scale - ay) -
      (b.y / scale - ay) * (point.x / scale - ax)
    if (cross !== 0) {
      if (sign !== 0 && Math.sign(cross) !== sign) return false
      sign = Math.sign(cross)
    }
  }
  return true
}

function inside(points: readonly ScreenPoint[], { x, y }: ScreenPoint) {
  let within = false
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length]
    if (
      a.y > y !== b.y > y &&
      x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)
    )
      within = !within
  })
  return within
}
