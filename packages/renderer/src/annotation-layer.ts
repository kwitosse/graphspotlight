import type { GraphSnapshot } from '@graphspotlight/core'
import type {
  RenderSnapshot,
  ResolvedLabelStyle,
  RenderViewIdentity
} from './contract.js'
import type {
  CanvasGraphLayer,
  GraphLayerContext,
  GraphLayerMountContext
} from './layers.js'
import { textRuler } from './canvas-tools.js'
import { fontVersion } from './font-loads.js'
import type {
  GraphSvgPathCommand,
  GraphSvgPrimitive
} from './svg-primitives.js'
import { resolveEdgeGeometries } from './edge-geometry.js'
import { nodeExtent, nodeZoom } from './node-shapes.js'
import { parseOpaqueColor, readableInk } from './opaque-color.js'
import {
  layoutLabelText,
  type LabelTextLayout,
  type LabelTextMetrics
} from './label-layout.js'
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type ViewportState,
  type WorldPoint
} from './viewport.js'
import {
  annotationColor,
  annotationRecord,
  isNote,
  noteTypes,
  numberNotes,
  type GraphAnnotation,
  type GraphAnnotationAnchor,
  type GraphAnnotations,
  type GraphAnnotationsState,
  type GraphNoteType
} from './annotations.js'

/** Structural public-view provenance, compatible with engine.viewSnapshot(). */
export interface GraphAnnotationView {
  readonly sourceVersion: number
  readonly view?: RenderViewIdentity
  readonly provenance: {
    readonly nodes: readonly GraphAnnotationProvenance[]
    readonly edges: readonly GraphAnnotationProvenance[]
  }
}
export interface GraphAnnotationProvenance {
  readonly kind: string
  readonly visibleKey: string
  readonly sourceNodeKeys: readonly string[]
  readonly sourceEdgeKeys: readonly string[]
}
export interface GraphAnnotationContext {
  readonly source: GraphSnapshot
  readonly view: GraphAnnotationView
}
export interface GraphAnnotationStyle {
  readonly fontFamily?: string
  readonly fontSize?: number
  readonly color?: string
  readonly backgroundColor?: string
  readonly maxWidth?: number
  readonly maxLines?: number
  readonly padding?: number
  readonly direction?: 'ltr' | 'rtl'
  /** Color of shapes without a color of their own. */
  readonly shapeColor?: string
}
export type GraphAnnotationMeasure = (
  text: string,
  style: ResolvedLabelStyle
) => LabelTextMetrics
export type GraphAnnotationStatus =
  | 'visible'
  | 'owner-missing'
  | 'owner-hidden'
  | 'stale-source'
  | 'invalid-geometry'
  | 'offscreen'
/** The shape of an annotation in CSS pixels. */
export type ResolvedGraphAnnotationShape =
  | {
      readonly type: 'box'
      readonly x: number
      readonly y: number
      readonly width: number
      readonly height: number
    }
  /** The box around the ellipse. */
  | {
      readonly type: 'ellipse'
      readonly x: number
      readonly y: number
      readonly width: number
      readonly height: number
    }
  | {
      readonly type: 'arrow'
      readonly from: ScreenPoint
      readonly to: ScreenPoint
    }
  | { readonly type: 'freehand'; readonly points: readonly ScreenPoint[] }
  | { readonly type: 'polygon'; readonly points: readonly ScreenPoint[] }
  | {
      readonly type: 'distance'
      readonly from: ScreenPoint
      readonly to: ScreenPoint
      /** In graph units, whatever the zoom. */
      readonly length: number
    }
/** What a distance on the graph measures. */
export interface GraphAnnotationDistance {
  /** In graph units. */
  readonly length: number
  /** The places in the graph. The center of a node counts. */
  readonly from: WorldPoint
  readonly to: WorldPoint
  readonly annotation: GraphAnnotation
}
/** Turns a distance into text, for example in meters or kilometers. */
export type GraphAnnotationDistanceFormat = (
  distance: GraphAnnotationDistance
) => string
export interface ResolvedGraphAnnotation {
  readonly annotation: GraphAnnotation
  readonly status: GraphAnnotationStatus
  readonly anchor: ScreenPoint | null
  /** Half the size of an anchor node in CSS pixels. Null for other anchors. */
  readonly anchorExtent: ScreenPoint | null
  readonly center: ScreenPoint | null
  readonly textLayout: LabelTextLayout | null
  /** Null without a shape, or when the ends of an arrow touch. */
  readonly shape: ResolvedGraphAnnotationShape | null
  /** Whether `center` and `textLayout` are those of a badge. */
  readonly isBadge: boolean
}
export interface GraphAnnotationResolution {
  readonly revision: number
  readonly sourceVersion: number
  readonly view?: RenderViewIdentity
  readonly viewport: ViewportState
  readonly annotations: readonly ResolvedGraphAnnotation[]
}
export interface GraphAnnotationLayer extends CanvasGraphLayer {
  /** Call after application-owned fonts are ready or their metrics change. */
  invalidateMeasurements(): void
  /**
   * Where everything was in the last picture, for example to find the drawing
   * under the pointer. Null before the first picture.
   */
  getResolution(): GraphAnnotationResolution | null
  /** The size of the paper that a note gets, in CSS pixels. */
  measure(annotation: GraphAnnotation): {
    readonly width: number
    readonly height: number
  }
  /** Shows only some annotations, also in exports. Null shows all of them. */
  setFilter(filter: ((annotation: GraphAnnotation) => boolean) | null): void
  /** Puts a frame around one annotation. Null removes it. */
  setCurrent(id: string | null): void
}
const paintOf = (value: unknown) =>
  value === undefined ? undefined : annotationColor(value)
const SHAPE_COLOR = '#b45309'
const SHAPE_WIDTH = 2
const ARROW_LENGTH = 11
const ARROW_HALF_WIDTH = 5
/** Room between an arrow and the node it points at, in CSS pixels. */
const ARROW_GAP = 4
/** Badges are large enough for a finger, together with the gap. */
const BADGE_SIZE = 24
const BADGE_GAP = 4
const LEADER_WIDTH = 1.5
/** Room between an annotation and the frame that marks it. */
const FRAME_GAP = 3
/** Half the length of the line across each end of a distance. */
const DISTANCE_END = 6

const formatLength: GraphAnnotationDistanceFormat = ({ length }) =>
  String(Math.round(length * 10) / 10)

function labelStyle(input: GraphAnnotationStyle = {}): ResolvedLabelStyle {
  const data = annotationRecord(
    input,
    [
      'fontFamily',
      'fontSize',
      'color',
      'backgroundColor',
      'maxWidth',
      'maxLines',
      'padding',
      'direction',
      'shapeColor'
    ],
    'The annotation style'
  )
  paintOf(data.shapeColor)
  const bounded = (
    key: string,
    fallback: number,
    low: number,
    high: number,
    integer = false
  ) => {
    const value = data[key] === undefined ? fallback : data[key]
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < low ||
      value > high ||
      (integer && !Number.isInteger(value))
    )
      throw new RangeError(`Invalid annotation style ${key}.`)
    return value
  }
  const paint = (key: string, fallback: string) =>
    paintOf(data[key]) ?? fallback
  const fontFamily = data.fontFamily ?? 'sans-serif',
    direction = data.direction ?? 'ltr'
  if (
    typeof fontFamily !== 'string' ||
    !fontFamily.trim() ||
    fontFamily.length > 512 ||
    (direction !== 'ltr' && direction !== 'rtl')
  )
    throw new TypeError('Invalid annotation font family/direction.')
  const fontSize = bounded('fontSize', 14, 8, 96)
  return Object.freeze({
    fontFamily,
    fontSize,
    fontWeight: 'normal',
    fill: paint('color', '#332b00'),
    visible: true,
    maxWidth: bounded('maxWidth', 240, 32, 1024),
    maxLines: bounded('maxLines', 8, 1, 32, true),
    backgroundFill: paint('backgroundColor', '#fff5b3'),
    backgroundPadding: bounded('padding', 8, 0, 32),
    lineHeight: fontSize * 1.2,
    direction
  })
}
const SCREEN_LIMIT = 1e8
function validPoint(point: ScreenPoint): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) <= SCREEN_LIMIT &&
    Math.abs(point.y) <= SCREEN_LIMIT
  )
}
function identity(
  a: RenderViewIdentity | undefined,
  b: RenderViewIdentity | undefined
): boolean {
  return a === undefined
    ? b === undefined
    : b !== undefined && a.id === b.id && a.version === b.version
}
/** The part of a line between two nodes, or null when they touch. */
function betweenNodes(
  start: { readonly point: ScreenPoint; readonly extent?: ScreenPoint },
  end: { readonly point: ScreenPoint; readonly extent?: ScreenPoint },
  gap = ARROW_GAP
): { readonly from: ScreenPoint; readonly to: ScreenPoint } | null {
  const dx = end.point.x - start.point.x
  const dy = end.point.y - start.point.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return null
  /** How far the box of a node reaches along the line. */
  const inset = (extent: ScreenPoint | undefined) =>
    extent === undefined
      ? 0
      : gap +
        Math.min(
          (extent.x * length) / Math.abs(dx),
          (extent.y * length) / Math.abs(dy),
          Math.hypot(extent.x, extent.y)
        )
  const first = inset(start.extent) / length
  const last = 1 - inset(end.extent) / length
  if (!((last - first) * length > 1)) return null
  const at = (part: number) =>
    Object.freeze({
      x: start.point.x + dx * part,
      y: start.point.y + dy * part
    })
  return { from: at(first), to: at(last) }
}

function annotationExtent(
  center: ScreenPoint,
  { width, height }: LabelTextLayout,
  shape: ResolvedGraphAnnotationShape | null
) {
  const xs = [center.x - width / 2, center.x + width / 2]
  const ys = [center.y - height / 2, center.y + height / 2]
  if (shape && 'width' in shape) {
    xs.push(shape.x, shape.x + shape.width)
    ys.push(shape.y, shape.y + shape.height)
  } else if (shape) {
    const points = 'points' in shape ? shape.points : [shape.from, shape.to]
    for (const { x, y } of points) {
      xs.push(x)
      ys.push(y)
    }
  }
  // A long drawing has too many points for the arguments of Math.min.
  const least = (values: readonly number[]) =>
    values.reduce((a, b) => Math.min(a, b))
  const most = (values: readonly number[]) =>
    values.reduce((a, b) => Math.max(a, b))
  return { left: least(xs), right: most(xs), top: least(ys), bottom: most(ys) }
}

/**
 * Where the text of a drawing stands: on the line, at its highest place above
 * the middle of the whole drawing.
 */
function topOf(points: readonly ScreenPoint[], isClosed: boolean): ScreenPoint {
  let left = Infinity
  let right = -Infinity
  for (const { x } of points) {
    left = Math.min(left, x)
    right = Math.max(right, x)
  }
  const middle = (left + right) / 2
  let top = Infinity
  points.forEach((to, index) => {
    const from = points[index - 1] ?? (isClosed ? points.at(-1)! : to)
    if (Math.min(from.x, to.x) > middle || Math.max(from.x, to.x) < middle)
      return
    top = Math.min(
      top,
      from.x === to.x
        ? Math.min(from.y, to.y)
        : from.y + ((to.y - from.y) * (middle - from.x)) / (to.x - from.x)
    )
  })
  return { x: middle, y: top }
}

/** Smooth, although a pointer only reports points: they pull at the curve. */
function freehandPath(
  points: readonly ScreenPoint[]
): readonly GraphSvgPathCommand[] {
  const commands: GraphSvgPathCommand[] = [['M', points[0]!.x, points[0]!.y]]
  for (let index = 1; index < points.length - 1; index += 1) {
    const { x, y } = points[index]!
    const next = points[index + 1]!
    commands.push(['Q', x, y, (x + next.x) / 2, (y + next.y) / 2])
  }
  const last = points.at(-1)!
  commands.push(['L', last.x, last.y])
  return commands
}

/** The lines of a shape, for the Canvas and the SVG alike. */
function shapePrimitives(
  shape: ResolvedGraphAnnotationShape,
  color: string
): readonly GraphSvgPrimitive[] {
  const area = { fill: color, opacity: 0.08 } as const
  const border = {
    fill: 'none',
    stroke: color,
    strokeWidth: SHAPE_WIDTH,
    strokeLineCap: 'round',
    strokeLineJoin: 'round'
  } as const
  if ('width' in shape) {
    const { x, y, width, height } = shape
    if (shape.type === 'box') {
      const box = { type: 'rect', x, y, width, height, rx: 6 } as const
      return [
        { ...box, ...area },
        { ...box, fill: 'none', stroke: color, strokeWidth: SHAPE_WIDTH }
      ]
    }
    const [rx, ry] = [width / 2, height / 2]
    const ellipse = {
      type: 'ellipse',
      cx: x + rx,
      cy: y + ry,
      rx,
      ry
    } as const
    return [
      { ...ellipse, ...area },
      { ...ellipse, ...border }
    ]
  }
  if ('points' in shape) {
    if (shape.type === 'freehand')
      return [{ type: 'path', commands: freehandPath(shape.points), ...border }]
    const polygon = {
      type: 'polygon',
      points: shape.points.map(({ x, y }) => [x, y] as const)
    } as const
    return [
      { ...polygon, ...area },
      { ...polygon, ...border }
    ]
  }
  const { from, to } = shape
  // Two ends in one place have no direction.
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length]
  if (shape.type === 'distance') {
    const across = ({ x, y }: ScreenPoint): GraphSvgPathCommand[] => [
      ['M', x - dy * DISTANCE_END, y + dx * DISTANCE_END],
      ['L', x + dy * DISTANCE_END, y - dx * DISTANCE_END]
    ]
    return [
      {
        type: 'path',
        commands: [
          ['M', from.x, from.y],
          ['L', to.x, to.y],
          ...across(from),
          ...across(to)
        ],
        ...border
      }
    ]
  }
  const head = Math.min(ARROW_LENGTH, length)
  const half = (ARROW_HALF_WIDTH * head) / ARROW_LENGTH
  const base = { x: to.x - dx * head, y: to.y - dy * head }
  return [
    {
      type: 'line',
      x1: from.x,
      y1: from.y,
      x2: base.x,
      y2: base.y,
      stroke: color,
      strokeWidth: SHAPE_WIDTH,
      strokeLineCap: 'round'
    },
    {
      type: 'polygon',
      points: [
        [to.x, to.y],
        [base.x - dy * half, base.y + dx * half],
        [base.x + dy * half, base.y - dx * half]
      ],
      fill: color
    }
  ]
}

function drawShape(
  context: CanvasRenderingContext2D,
  shape: ResolvedGraphAnnotationShape,
  color: string
): void {
  context.fillStyle = color
  context.strokeStyle = color
  context.lineWidth = SHAPE_WIDTH
  context.lineCap = 'round'
  for (const part of shapePrimitives(shape, color)) {
    context.lineJoin = part.strokeLineJoin ?? 'miter'
    context.beginPath()
    if (part.type === 'rect')
      context.roundRect(
        part.x,
        part.y,
        part.width,
        part.height,
        Math.min(6, part.width / 2, part.height / 2)
      )
    else if (part.type === 'ellipse')
      context.ellipse(part.cx, part.cy, part.rx, part.ry, 0, 0, 2 * Math.PI)
    else if (part.type === 'line') {
      context.moveTo(part.x1, part.y1)
      context.lineTo(part.x2, part.y2)
    } else if (part.type === 'path') {
      for (const command of part.commands)
        if (command[0] === 'M') context.moveTo(command[1], command[2])
        else if (command[0] === 'L') context.lineTo(command[1], command[2])
        else if (command[0] === 'Q')
          context.quadraticCurveTo(
            command[1],
            command[2],
            command[3],
            command[4]
          )
    } else if (part.type === 'polygon') {
      for (const [x, y] of part.points) context.lineTo(x, y)
      context.closePath()
    }
    context.globalAlpha = part.opacity ?? 1
    if (part.fill === color) context.fill()
    if (part.stroke) context.stroke()
  }
  context.globalAlpha = 1
}

/** Measures text without a function of the app. */
function createTextMeasure(): GraphAnnotationMeasure {
  return (text, style) => {
    const context = textRuler()
    if (!context) return { width: text.length * style.fontSize * 0.56 }
    context.font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`
    context.direction = style.direction ?? 'ltr'
    // As it is drawn: the extents to both sides depend on it.
    context.textAlign = 'center'
    return context.measureText(text)
  }
}

/** The bold line above the text. It has no word that would need translating. */
const headingOf = (
  { state }: GraphAnnotation,
  number?: number,
  name?: string
) =>
  [
    ...(number === undefined ? [] : [String(number)]),
    ...(name === undefined ? [] : [name]),
    ...(state === 'done' ? ['✓'] : [])
  ].join(' · ')

function layoutPaper(
  text: string,
  heading: string,
  style: ResolvedLabelStyle,
  measure: GraphAnnotationMeasure
): LabelTextLayout {
  const body = layoutLabelText(text, style, (line) => measure(line, style))
  if (!heading) return body
  const bold = { ...style, fontWeight: 'bold', maxLines: 1 } as const
  const top = layoutLabelText(heading, bold, (line) => measure(line, bold))
  if (text === '') return top
  // Both blocks have their own padding, and the paper has it only once.
  const height = top.height + body.height - 2 * (style.backgroundPadding ?? 0)
  const move = (block: LabelTextLayout, by: number) =>
    block.lines.map((line) =>
      Object.freeze({ ...line, baseline: line.baseline + by })
    )
  return Object.freeze({
    ...body,
    lines: Object.freeze([
      ...move(top, (top.height - height) / 2),
      ...move(body, (height - body.height) / 2)
    ]),
    width: Math.max(top.width, body.width),
    height
  })
}

function layoutBadge(
  text: string,
  style: ResolvedLabelStyle,
  measure: GraphAnnotationMeasure
): LabelTextLayout {
  const bold = {
    ...style,
    fontWeight: 'bold',
    maxLines: 1,
    backgroundPadding: 0
  } as const
  const block = layoutLabelText(text, bold, (line) => measure(line, bold))
  const height = Math.max(BADGE_SIZE, block.height + 4)
  return Object.freeze({
    ...block,
    width: Math.max(height, block.width + 12),
    height
  })
}

function resolve(
  snapshot: RenderSnapshot,
  context: GraphAnnotationContext,
  state: GraphAnnotationsState,
  layoutPaper: (annotation: GraphAnnotation, text: string) => LabelTextLayout,
  layoutBadge: (annotation: GraphAnnotation, text: string) => LabelTextLayout,
  formatDistance: GraphAnnotationDistanceFormat,
  filter: ((annotation: GraphAnnotation) => boolean) | null = null
): GraphAnnotationResolution {
  const sourceNodes = new Set(context.source.nodes.map((node) => node.key)),
    sourceEdges = new Set(context.source.edges.map((edge) => edge.key))
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node])),
    edges = new Map(snapshot.edges.map((edge) => [edge.key, edge]))
  const sourceNodeOwners = new Map<string, string>(),
    sourceEdgeOwners = new Map<string, string>()
  for (const item of context.view.provenance.nodes)
    if (
      item.kind === 'source' &&
      item.sourceNodeKeys.length === 1 &&
      item.sourceEdgeKeys.length === 0
    )
      sourceNodeOwners.set(item.sourceNodeKeys[0], item.visibleKey)
  for (const item of context.view.provenance.edges)
    if (
      item.kind === 'source' &&
      item.sourceEdgeKeys.length === 1 &&
      item.sourceNodeKeys.length === 0
    )
      sourceEdgeOwners.set(item.sourceEdgeKeys[0], item.visibleKey)
  const stale =
    (snapshot.sourceVersion ?? snapshot.version) !== context.source.version ||
    context.view.sourceVersion !== context.source.version ||
    !identity(snapshot.view, context.view.view)
  let geometries: ReturnType<typeof resolveEdgeGeometries> | undefined
  const locate = (
    anchor: GraphAnnotationAnchor
  ): {
    readonly status: GraphAnnotationStatus
    readonly point: ScreenPoint | null
    /** The same place in the graph. */
    readonly place?: WorldPoint
    /** Half the size of an anchor node in CSS pixels. */
    readonly extent?: ScreenPoint
  } => {
    if (anchor.type === 'world')
      return {
        status: 'visible',
        point: worldToScreen(snapshot.viewport, anchor.position),
        place: anchor.position
      }
    const key = String(anchor.id),
      isNode = anchor.type === 'node'
    if (!(isNode ? sourceNodes : sourceEdges).has(key))
      return { status: 'owner-missing', point: null }
    if (stale) return { status: 'stale-source', point: null }
    const visibleKey = (isNode ? sourceNodeOwners : sourceEdgeOwners).get(key)
    const node = isNode ? nodes.get(visibleKey ?? '') : undefined
    const owner = isNode ? node : edges.get(visibleKey ?? '')
    if (
      visibleKey === undefined ||
      !owner ||
      !owner.style.visible ||
      owner.style.opacity <= 0
    )
      return { status: 'owner-hidden', point: null }
    if (node) {
      const zoom = nodeZoom(node, snapshot.viewport.zoom)
      const extent = nodeExtent(node)
      return {
        status: 'visible',
        point: worldToScreen(snapshot.viewport, node.position),
        place: node.position,
        extent: { x: extent.x * zoom, y: extent.y * zoom }
      }
    }
    let point: ScreenPoint | null = null
    try {
      geometries ??= resolveEdgeGeometries(snapshot)
      point = geometries.get(visibleKey)?.label ?? null
    } catch {
      // The status below reports it.
    }
    return point
      ? {
          status: 'visible',
          point,
          place: screenToWorld(snapshot.viewport, point)
        }
      : { status: 'invalid-geometry', point }
  }
  const numbers = numberNotes(state.annotations)
  /** Where the next badge at the same place goes. */
  const nextBadges = new Map<string, number>()
  const shown = filter ? state.annotations.filter(filter) : state.annotations
  const annotations = shown.map((annotation): ResolvedGraphAnnotation => {
    const unresolved = (status: GraphAnnotationStatus) =>
      Object.freeze({
        annotation,
        status,
        anchor: null,
        anchorExtent: null,
        center: null,
        textLayout: null,
        shape: null,
        isBadge: false
      })
    const start = locate(annotation.anchor)
    if (start.status !== 'visible') return unresolved(start.status)
    const { point } = start
    if (point === null || !validPoint(point))
      return unresolved('invalid-geometry')
    const { zoom } = snapshot.viewport
    let shape: ResolvedGraphAnnotationShape | null = null
    let middle = point
    let { text } = annotation
    const drawing = annotation.shape
    if (drawing?.type === 'box' || drawing?.type === 'ellipse') {
      const width = drawing.size.width * zoom
      const height = drawing.size.height * zoom
      middle = { x: point.x, y: point.y - height / 2 }
      shape = {
        type: drawing.type,
        x: point.x - width / 2,
        y: middle.y,
        width,
        height
      }
    } else if (drawing && 'points' in drawing) {
      const points = drawing.points.map(({ x, y }) =>
        Object.freeze({ x: point.x + x * zoom, y: point.y + y * zoom })
      )
      if (!points.every(validPoint)) return unresolved('invalid-geometry')
      shape = { type: drawing.type, points: Object.freeze(points) }
      middle = topOf(points, drawing.type === 'polygon')
    } else if (drawing) {
      const end = locate(drawing.to)
      if (end.status !== 'visible') return unresolved(end.status)
      if (end.point === null || !validPoint(end.point))
        return unresolved('invalid-geometry')
      const isDistance = drawing.type === 'distance'
      // A distance goes from center to center, because that is what it measures.
      const ends = isDistance
        ? { from: Object.freeze(point), to: Object.freeze(end.point) }
        : betweenNodes(
            { point, extent: start.extent },
            { point: end.point, extent: end.extent }
          )
      if (isDistance) {
        const [from, to] = [start.place!, end.place!]
        const length = Math.hypot(to.x - from.x, to.y - from.y)
        shape = { type: 'distance', ...ends!, length }
        const measured = formatDistance({ length, from, to, annotation })
        text = text ? `${text}\n${measured}` : measured
      } else shape = ends && { type: 'arrow', ...ends }
      // An arrow comes out of its text, and between two nodes it carries it.
      if (start.extent || isDistance) {
        const [from, to] = ends ? [ends.from, ends.to] : [point, end.point]
        middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
      }
    }
    const isBadge = annotation.collapsed === true && isNote(annotation)
    const textLayout = isBadge
      ? layoutBadge(
          annotation,
          `${numbers.get(annotation.id)}${annotation.state === 'done' ? ' ✓' : ''}`
        )
      : layoutPaper(annotation, text)
    let center: ScreenPoint
    if (isBadge && !drawing) {
      // The badges of a node sit side by side at its corner.
      const place = JSON.stringify(annotation.anchor)
      const before = nextBadges.get(place)
      const left = before ?? -textLayout.width / 2
      nextBadges.set(place, left + textLayout.width + BADGE_GAP)
      center = {
        x: point.x + (start.extent?.x ?? 0) + left + textLayout.width / 2,
        y: point.y - (start.extent?.y ?? 0)
      }
    } else
      center = {
        x: middle.x + (isBadge ? 0 : (annotation.screenOffset?.x ?? 0)),
        y: middle.y + (isBadge ? 0 : (annotation.screenOffset?.y ?? 0))
      }
    if (!validPoint(center)) return unresolved('invalid-geometry')
    if (
      !Number.isFinite(textLayout.width) ||
      !Number.isFinite(textLayout.height) ||
      textLayout.width > 1e6 ||
      textLayout.height > 1e6
    )
      return unresolved('invalid-geometry')
    const { left, top, right, bottom } = annotationExtent(
      center,
      textLayout,
      shape
    )
    const status =
      right < 0 ||
      bottom < 0 ||
      left > snapshot.viewport.width ||
      top > snapshot.viewport.height
        ? 'offscreen'
        : 'visible'
    return Object.freeze({
      annotation,
      status,
      anchor: Object.freeze({ ...point }),
      anchorExtent: start.extent ? Object.freeze(start.extent) : null,
      center: Object.freeze(center),
      textLayout,
      shape: shape && Object.freeze(shape),
      isBadge
    })
  })
  return Object.freeze({
    revision: state.revision,
    sourceVersion: context.source.version,
    viewport: Object.freeze({
      ...snapshot.viewport,
      center: Object.freeze({ ...snapshot.viewport.center })
    }),
    ...(snapshot.view === undefined
      ? {}
      : { view: Object.freeze({ ...snapshot.view }) }),
    annotations: Object.freeze(annotations)
  })
}
export function resolveGraphAnnotations(
  snapshot: RenderSnapshot,
  context: GraphAnnotationContext,
  state: GraphAnnotationsState,
  measureText: GraphAnnotationMeasure,
  options: GraphAnnotationStyle = {},
  formatDistance: GraphAnnotationDistanceFormat = formatLength
): GraphAnnotationResolution {
  const style = labelStyle(options)
  return resolve(
    snapshot,
    context,
    state,
    (annotation, text) =>
      layoutPaper(text, headingOf(annotation), style, measureText),
    (_, text) => layoutBadge(text, style, measureText),
    formatDistance
  )
}

/**
 * Creates a Canvas layer that draws the notes of an annotation registry. Add it
 * with `renderer.addLayer`.
 */
export function createGraphAnnotationLayer(options: {
  readonly id: string
  readonly registry: GraphAnnotations
  readonly sourceContext: () => GraphAnnotationContext
  /** Defaults to measuring with a Canvas. */
  readonly measureText?: GraphAnnotationMeasure
  readonly style?: GraphAnnotationStyle
  /**
   * Whether `fitToView({ extent: 'rendered' })` and the export of a whole graph
   * make room for all annotations. Defaults to false.
   */
  readonly makeRoom?: boolean
  /**
   * The text of a distance. Without it, the length in graph units appears. On a
   * map, calculate the distance from both places.
   */
  readonly formatDistance?: GraphAnnotationDistanceFormat
  /** The types that annotations name in `type`. */
  readonly types?: readonly GraphNoteType[]
  /**
   * Shows the number of each note above its text, as in the list of `GraphNotes`.
   * Badges always show it. Defaults to false.
   */
  readonly numbers?: boolean
  /**
   * Draws a line from each note to its node, edge or place. Defaults to false.
   */
  readonly leaders?: boolean
}): GraphAnnotationLayer {
  const style = labelStyle(options.style)
  const shapeColor = options.style?.shapeColor ?? SHAPE_COLOR
  if (
    typeof options.id !== 'string' ||
    !options.id.trim() ||
    typeof options.sourceContext !== 'function' ||
    (options.measureText !== undefined &&
      typeof options.measureText !== 'function') ||
    (options.formatDistance !== undefined &&
      typeof options.formatDistance !== 'function')
  )
    throw new TypeError(
      'Annotation layers require an ID and a source context. measureText and formatDistance must be functions.'
    )
  const { registry, sourceContext, measureText = createTextMeasure() } = options
  const { formatDistance = formatLength } = options
  const types = noteTypes(options.types)
  const colorOf = ({ color, type }: GraphAnnotation) =>
    color ?? types.get(type ?? '')?.color
  let filter: ((annotation: GraphAnnotation) => boolean) | null = null
  let current: string | null = null
  let cache = new Map<string, { text: string; layout: LabelTextLayout }>(),
    measuredFonts = fontVersion(),
    drawn: GraphAnnotationResolution | null = null,
    disposed = false
  const invalidators = new Set<() => void>()
  const fullHeading = (annotation: GraphAnnotation, number?: number) =>
    isNote(annotation)
      ? headingOf(annotation, number, types.get(annotation.type ?? '')?.name)
      : ''
  const resolution = (snapshot: RenderSnapshot) => {
    if (disposed) throw new Error('Annotation layer is disposed.')
    if (measuredFonts !== fontVersion()) {
      measuredFonts = fontVersion()
      cache = new Map()
    }
    const state = registry.getState(),
      capturedCache = cache,
      context = sourceContext()
    const ids = new Set(state.annotations.map((annotation) => annotation.id))
    for (const id of capturedCache.keys())
      if (!ids.has(id)) capturedCache.delete(id)
    const numbers = options.numbers ? numberNotes(state.annotations) : undefined
    const keep = (id: string, text: string, layout: () => LabelTextLayout) => {
      let value = capturedCache.get(id)
      if (!value || value.text !== text) {
        value = { text, layout: layout() }
        capturedCache.set(id, value)
      }
      return value.layout
    }
    return resolve(
      snapshot,
      context,
      state,
      (annotation, text) => {
        const heading = fullHeading(annotation, numbers?.get(annotation.id))
        return keep(annotation.id, `${heading}\0${text}`, () =>
          layoutPaper(text, heading, style, measureText)
        )
      },
      (annotation, text) =>
        keep(annotation.id, `badge\0${text}`, () =>
          layoutBadge(text, style, measureText)
        ),
      formatDistance,
      filter
    )
  }
  /** Shapes keep the paper of the layer below their text. */
  const paper = (annotation: GraphAnnotation, isBadge: boolean) => {
    const color = colorOf(annotation)
    if ((annotation.shape && !isBadge) || color === undefined)
      return { fill: style.backgroundFill!, ink: style.fill }
    return { fill: color, ink: readableInk(parseOpaqueColor(color)) }
  }
  /** From a paper to its owner, or nothing when they touch. */
  const leader = (item: ResolvedGraphAnnotation, { theme }: RenderSnapshot) => {
    const { anchor: point, anchorExtent, center, textLayout, annotation } = item
    if (!options.leaders || item.isBadge || annotation.shape) return null
    const line = betweenNodes(
      {
        point: center!,
        extent: { x: textLayout!.width / 2, y: textLayout!.height / 2 }
      },
      {
        point: point!,
        ...(anchorExtent && { extent: anchorExtent })
      },
      0
    )
    return line && { ...line, color: colorOf(annotation) ?? theme.edge.stroke }
  }
  /** Everything of an annotation but its text, for the Canvas and the SVG alike. */
  const boxes = (item: ResolvedGraphAnnotation, frameColor: string) => {
    const { x, y } = item.center!
    const { width, height } = item.textLayout!
    const { fill, ink } = paper(item.annotation, item.isBadge)
    const around = (gap: number) => ({
      type: 'rect' as const,
      x: x - width / 2 - gap,
      y: y - height / 2 - gap,
      width: width + 2 * gap,
      height: height + 2 * gap,
      ...(item.isBadge && { rx: height / 2 + gap })
    })
    return [
      { ...around(0), fill },
      // A badge often lies on a node of the same color.
      ...(item.isBadge
        ? [{ ...around(0), fill: 'none', stroke: ink, strokeWidth: 1.5 }]
        : []),
      ...(item.annotation.id === current
        ? [
            {
              ...around(FRAME_GAP),
              fill: 'none',
              stroke: frameColor,
              strokeWidth: SHAPE_WIDTH
            }
          ]
        : [])
    ]
  }
  /** The first line is bold when it is the heading. */
  const isBold = (item: ResolvedGraphAnnotation, index: number) =>
    item.isBadge || (index === 0 && hasHeading(item.annotation))
  const hasHeading = (annotation: GraphAnnotation) =>
    isNote(annotation) &&
    (options.numbers === true ||
      annotation.state === 'done' ||
      types.has(annotation.type ?? ''))
  /** Nothing covers the current one. */
  const currentLast = ({ annotations }: GraphAnnotationResolution) => {
    const own = annotations.filter(
      ({ annotation }) => annotation.id === current
    )
    return own.length === 0
      ? annotations
      : [...annotations.filter((item) => !own.includes(item)), ...own]
  }
  const hasText = (annotation: GraphAnnotation) =>
    isNote(annotation) || annotation.shape!.type === 'distance'
  const invalidateAll = (message: string) => {
    const errors: unknown[] = []
    for (const invalidate of [...invalidators])
      try {
        invalidate()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length) throw new AggregateError(errors, message)
  }
  const roomOf = (layer: GraphLayerContext) =>
    resolution(layer.snapshot).annotations.flatMap((item) => {
      if (item.status !== 'visible' && item.status !== 'offscreen') return []
      const { shape, center, textLayout } = item
      const around = annotationExtent(center!, textLayout!, null)
      // The shape zooms, while the text keeps its size on screen.
      const box = shape
        ? annotationExtent(
            'width' in shape
              ? { x: shape.x, y: shape.y }
              : 'points' in shape
                ? shape.points[0]!
                : shape.from,
            { ...textLayout!, width: 0, height: 0 },
            shape
          )
        : null
      const inner = box ?? {
        left: item.anchor!.x,
        right: item.anchor!.x,
        top: item.anchor!.y,
        bottom: item.anchor!.y
      }
      const line = shape?.type === 'distance' ? DISTANCE_END : SHAPE_WIDTH
      const from = screenToWorld(layer.viewport, {
        x: inner.left,
        y: inner.top
      })
      const to = screenToWorld(layer.viewport, {
        x: inner.right,
        y: inner.bottom
      })
      return [
        {
          x: from.x,
          y: from.y,
          width: to.x - from.x,
          height: to.y - from.y,
          margin: {
            top: Math.max(line, inner.top - around.top),
            right: Math.max(line, around.right - inner.right),
            bottom: Math.max(line, around.bottom - inner.bottom),
            left: Math.max(line, inner.left - around.left)
          }
        }
      ]
    })
  return Object.freeze({
    ...(options.makeRoom && { bounds: roomOf }),
    id: options.id,
    type: 'canvas' as const,
    order: 'overlay' as const,
    coordinates: 'screen' as const,
    mount(context: GraphLayerMountContext) {
      if (disposed) throw new Error('Annotation layer is disposed.')
      const invalidate = () => context.invalidate()
      invalidators.add(invalidate)
      context.onCleanup(() => invalidators.delete(invalidate))
      context.onCleanup(registry.subscribe(invalidate))
    },
    draw(context: CanvasRenderingContext2D, layer: GraphLayerContext) {
      const report = (drawn = resolution(layer.snapshot))
      const fontOf = (weight: string) =>
        `${weight} ${style.fontSize}px ${style.fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      context.direction = style.direction ?? 'ltr'
      context.globalAlpha = 1
      for (const item of currentLast(report)) {
        if (item.status !== 'visible') continue
        const center = item.center!,
          block = item.textLayout!
        if (item.shape)
          drawShape(context, item.shape, colorOf(item.annotation) ?? shapeColor)
        if (!hasText(item.annotation)) continue
        const line = leader(item, layer.snapshot)
        if (line) {
          context.beginPath()
          context.moveTo(line.from.x, line.from.y)
          context.lineTo(line.to.x, line.to.y)
          context.strokeStyle = line.color
          context.lineWidth = LEADER_WIDTH
          context.stroke()
        }
        for (const box of boxes(item, layer.snapshot.theme.label.fill)) {
          context.fillStyle = box.fill
          if (!('stroke' in box) && !box.rx) {
            context.fillRect(box.x, box.y, box.width, box.height)
            continue
          }
          context.beginPath()
          context.roundRect(box.x, box.y, box.width, box.height, box.rx ?? 0)
          if ('stroke' in box) {
            context.strokeStyle = box.stroke
            context.lineWidth = box.strokeWidth
            context.stroke()
          } else context.fill()
        }
        context.fillStyle = paper(item.annotation, item.isBadge).ink
        block.lines.forEach((line, index) => {
          context.font = fontOf(isBold(item, index) ? 'bold' : 'normal')
          context.fillText(
            line.text,
            center.x + line.x,
            center.y + line.baseline
          )
        })
      }
    },
    svg(context: GraphLayerContext) {
      const report = resolution(context.snapshot),
        primitives: GraphSvgPrimitive[] = []
      for (const item of currentLast(report)) {
        if (item.status !== 'visible') continue
        const center = item.center!,
          block = item.textLayout!
        if (item.shape)
          primitives.push(
            ...shapePrimitives(
              item.shape,
              colorOf(item.annotation) ?? shapeColor
            )
          )
        if (!hasText(item.annotation)) continue
        const line = leader(item, context.snapshot)
        if (line)
          primitives.push({
            type: 'line',
            x1: line.from.x,
            y1: line.from.y,
            x2: line.to.x,
            y2: line.to.y,
            stroke: line.color,
            strokeWidth: LEADER_WIDTH
          })
        primitives.push(...boxes(item, context.snapshot.theme.label.fill))
        const { ink } = paper(item.annotation, item.isBadge)
        block.lines.forEach((line, index) => {
          primitives.push({
            type: 'text',
            x: center.x + line.x,
            y: center.y + line.baseline,
            text: line.text,
            fill: ink,
            fontSize: style.fontSize,
            fontFamily: style.fontFamily,
            ...(isBold(item, index) && { fontWeight: 700 }),
            textAnchor: 'middle',
            direction: block.direction
          })
        })
      }
      return Object.freeze(
        primitives.map((primitive) => Object.freeze(primitive))
      )
    },
    invalidateMeasurements() {
      if (disposed) throw new Error('Annotation layer is disposed.')
      cache = new Map()
      invalidateAll('Annotation invalidation failed.')
    },
    setFilter(next: ((annotation: GraphAnnotation) => boolean) | null) {
      if (next === filter) return
      filter = next
      invalidateAll('The annotations could not be drawn again.')
    },
    setCurrent(id: string | null) {
      if (id === current) return
      current = id
      invalidateAll('The annotations could not be drawn again.')
    },
    getResolution: () => drawn,
    measure(annotation: GraphAnnotation) {
      // Its number is not known yet.
      const number = options.numbers ? 88 : undefined
      const { width, height } = layoutPaper(
        annotation.text,
        fullHeading(annotation, number),
        style,
        measureText
      )
      return { width, height }
    },
    dispose() {
      disposed = true
      drawn = null
      cache = new Map()
      invalidators.clear()
    }
  })
}
