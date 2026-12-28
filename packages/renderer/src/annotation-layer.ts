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
import { fontVersion } from './font-loads.js'
import type { GraphSvgPrimitive } from './svg-primitives.js'
import { resolveEdgeGeometries } from './edge-geometry.js'
import { nodeExtent } from './node-shapes.js'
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
  type ViewportState
} from './viewport.js'
import {
  annotationColor,
  annotationRecord,
  type GraphAnnotation,
  type GraphAnnotationAnchor,
  type GraphAnnotations,
  type GraphAnnotationsState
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
  /** Color of boxes and arrows without a color of their own. */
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
/** A box or an arrow in CSS pixels. */
export type ResolvedGraphAnnotationShape =
  | {
      readonly type: 'box'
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
export interface ResolvedGraphAnnotation {
  readonly annotation: GraphAnnotation
  readonly status: GraphAnnotationStatus
  readonly anchor: ScreenPoint | null
  readonly center: ScreenPoint | null
  readonly textLayout: LabelTextLayout | null
  /** Null without a shape, or when the ends of an arrow touch. */
  readonly shape: ResolvedGraphAnnotationShape | null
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
}
const paintOf = (value: unknown) =>
  value === undefined ? undefined : annotationColor(value)
const SHAPE_COLOR = '#b45309'
const SHAPE_WIDTH = 2
const ARROW_LENGTH = 11
const ARROW_HALF_WIDTH = 5
/** Room between an arrow and the node it points at, in CSS pixels. */
const ARROW_GAP = 4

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
  end: { readonly point: ScreenPoint; readonly extent?: ScreenPoint }
): { readonly from: ScreenPoint; readonly to: ScreenPoint } | null {
  const dx = end.point.x - start.point.x
  const dy = end.point.y - start.point.y
  const length = Math.hypot(dx, dy)
  if (length === 0) return null
  /** How far the box of a node reaches along the line. */
  const inset = (extent: ScreenPoint | undefined) =>
    extent === undefined
      ? 0
      : ARROW_GAP +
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
  if (shape?.type === 'box') {
    xs.push(shape.x, shape.x + shape.width)
    ys.push(shape.y, shape.y + shape.height)
  } else if (shape) {
    xs.push(shape.from.x, shape.to.x)
    ys.push(shape.from.y, shape.to.y)
  }
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys)
  }
}

/** The lines of a box or an arrow, for the Canvas and the SVG alike. */
function shapePrimitives(
  shape: ResolvedGraphAnnotationShape,
  color: string
): readonly GraphSvgPrimitive[] {
  if (shape.type === 'box') {
    const { x, y, width, height } = shape
    const box = { type: 'rect', x, y, width, height, rx: 6 } as const
    return [
      { ...box, fill: color, opacity: 0.08 },
      { ...box, fill: 'none', stroke: color, strokeWidth: SHAPE_WIDTH }
    ]
  }
  const { from, to } = shape
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length]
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
  for (const part of shapePrimitives(shape, color)) {
    context.beginPath()
    if (part.type === 'rect')
      context.roundRect(
        part.x,
        part.y,
        part.width,
        part.height,
        Math.min(6, part.width / 2, part.height / 2)
      )
    else if (part.type === 'line') {
      context.lineCap = 'round'
      context.moveTo(part.x1, part.y1)
      context.lineTo(part.x2, part.y2)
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
  const context =
    typeof document === 'undefined'
      ? null
      : document.createElement('canvas').getContext('2d')
  return (text, style) => {
    if (!context) return { width: text.length * style.fontSize * 0.56 }
    context.font = `normal ${style.fontSize}px ${style.fontFamily}`
    context.direction = style.direction ?? 'ltr'
    // As it is drawn: the extents to both sides depend on it.
    context.textAlign = 'center'
    return context.measureText(text)
  }
}

function resolve(
  snapshot: RenderSnapshot,
  context: GraphAnnotationContext,
  state: GraphAnnotationsState,
  layout: (annotation: GraphAnnotation) => LabelTextLayout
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
    /** Half the size of an anchor node in CSS pixels. */
    readonly extent?: ScreenPoint
  } => {
    if (anchor.type === 'world')
      return {
        status: 'visible',
        point: worldToScreen(snapshot.viewport, anchor.position)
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
      const { zoom } = snapshot.viewport
      const extent = nodeExtent(node)
      return {
        status: 'visible',
        point: worldToScreen(snapshot.viewport, node.position),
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
    return { status: point ? 'visible' : 'invalid-geometry', point }
  }
  const annotations = state.annotations.map(
    (annotation): ResolvedGraphAnnotation => {
      const unresolved = (status: GraphAnnotationStatus) =>
        Object.freeze({
          annotation,
          status,
          anchor: null,
          center: null,
          textLayout: null,
          shape: null
        })
      const start = locate(annotation.anchor)
      if (start.status !== 'visible') return unresolved(start.status)
      const { point } = start
      if (point === null || !validPoint(point))
        return unresolved('invalid-geometry')
      const { zoom } = snapshot.viewport
      let shape: ResolvedGraphAnnotationShape | null = null
      let middle = point
      if (annotation.shape?.type === 'box') {
        const width = annotation.shape.size.width * zoom
        const height = annotation.shape.size.height * zoom
        middle = { x: point.x, y: point.y - height / 2 }
        shape = {
          type: 'box',
          x: point.x - width / 2,
          y: middle.y,
          width,
          height
        }
      } else if (annotation.shape?.type === 'arrow') {
        const end = locate(annotation.shape.to)
        if (end.status !== 'visible') return unresolved(end.status)
        if (end.point === null || !validPoint(end.point))
          return unresolved('invalid-geometry')
        const ends = betweenNodes(
          { point, extent: start.extent },
          { point: end.point, extent: end.extent }
        )
        shape = ends && { type: 'arrow', ...ends }
        // An arrow comes out of its text, and between two nodes it carries it.
        if (start.extent) {
          const [from, to] = ends ? [ends.from, ends.to] : [point, end.point]
          middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
        }
      }
      const center = {
        x: middle.x + (annotation.screenOffset?.x ?? 0),
        y: middle.y + (annotation.screenOffset?.y ?? 0)
      }
      if (!validPoint(center)) return unresolved('invalid-geometry')
      const textLayout = layout(annotation)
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
        center: Object.freeze(center),
        textLayout,
        shape: shape && Object.freeze(shape)
      })
    }
  )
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
  options: GraphAnnotationStyle = {}
): GraphAnnotationResolution {
  const style = labelStyle(options)
  return resolve(snapshot, context, state, (annotation) =>
    layoutLabelText(annotation.text, style, (text) => measureText(text, style))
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
   * make room for notes, boxes and arrows. Defaults to false.
   */
  readonly makeRoom?: boolean
}): GraphAnnotationLayer {
  const style = labelStyle(options.style)
  const shapeColor = options.style?.shapeColor ?? SHAPE_COLOR
  if (
    typeof options.id !== 'string' ||
    !options.id.trim() ||
    typeof options.sourceContext !== 'function' ||
    (options.measureText !== undefined &&
      typeof options.measureText !== 'function')
  )
    throw new TypeError(
      'Annotation layers require an ID and a source context. A text measurer must be a function.'
    )
  const { registry, sourceContext, measureText = createTextMeasure() } = options
  let cache = new Map<string, { text: string; layout: LabelTextLayout }>(),
    measuredFonts = fontVersion(),
    disposed = false
  const invalidators = new Set<() => void>()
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
    return resolve(snapshot, context, state, (annotation) => {
      let value = capturedCache.get(annotation.id)
      if (!value || value.text !== annotation.text) {
        value = {
          text: annotation.text,
          layout: layoutLabelText(annotation.text, style, (text) =>
            measureText(text, style)
          )
        }
        capturedCache.set(annotation.id, value)
      }
      return value.layout
    })
  }
  /** Boxes and arrows keep the paper of the layer below their text. */
  const paper = ({ shape, color }: GraphAnnotation) => {
    if (shape || color === undefined)
      return { fill: style.backgroundFill!, ink: style.fill }
    return { fill: color, ink: readableInk(parseOpaqueColor(color)) }
  }
  const hasText = ({ shape, text }: GraphAnnotation) => !shape || text !== ''
  const roomOf = (layer: GraphLayerContext) =>
    resolution(layer.snapshot).annotations.flatMap((item) => {
      if (item.status !== 'visible' && item.status !== 'offscreen') return []
      const { shape, center, textLayout } = item
      const around = annotationExtent(center!, textLayout!, null)
      // The shape zooms, while the text keeps its size on screen.
      const box = shape
        ? annotationExtent(
            shape.type === 'box'
              ? { x: shape.x, y: shape.y }
              : { x: shape.from.x, y: shape.from.y },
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
            top: Math.max(SHAPE_WIDTH, inner.top - around.top),
            right: Math.max(SHAPE_WIDTH, around.right - inner.right),
            bottom: Math.max(SHAPE_WIDTH, around.bottom - inner.bottom),
            left: Math.max(SHAPE_WIDTH, inner.left - around.left)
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
      const report = resolution(layer.snapshot)
      context.font = `normal ${style.fontSize}px ${style.fontFamily}`
      context.textAlign = 'center'
      context.textBaseline = 'alphabetic'
      context.direction = style.direction ?? 'ltr'
      context.globalAlpha = 1
      for (const item of report.annotations) {
        if (item.status !== 'visible') continue
        const center = item.center!,
          block = item.textLayout!
        if (item.shape)
          drawShape(context, item.shape, item.annotation.color ?? shapeColor)
        if (!hasText(item.annotation)) continue
        const { fill, ink } = paper(item.annotation)
        context.fillStyle = fill
        context.fillRect(
          center.x - block.width / 2,
          center.y - block.height / 2,
          block.width,
          block.height
        )
        context.fillStyle = ink
        for (const line of block.lines)
          context.fillText(
            line.text,
            center.x + line.x,
            center.y + line.baseline
          )
      }
    },
    svg(context: GraphLayerContext) {
      const report = resolution(context.snapshot),
        primitives: GraphSvgPrimitive[] = []
      for (const item of report.annotations) {
        if (item.status !== 'visible') continue
        const center = item.center!,
          block = item.textLayout!
        if (item.shape)
          primitives.push(
            ...shapePrimitives(item.shape, item.annotation.color ?? shapeColor)
          )
        if (!hasText(item.annotation)) continue
        const { fill, ink } = paper(item.annotation)
        primitives.push({
          type: 'rect',
          x: center.x - block.width / 2,
          y: center.y - block.height / 2,
          width: block.width,
          height: block.height,
          fill
        })
        for (const line of block.lines)
          primitives.push({
            type: 'text',
            x: center.x + line.x,
            y: center.y + line.baseline,
            text: line.text,
            fill: ink,
            fontSize: style.fontSize,
            fontFamily: style.fontFamily,
            textAnchor: 'middle',
            direction: block.direction
          })
      }
      return Object.freeze(
        primitives.map((primitive) => Object.freeze(primitive))
      )
    },
    invalidateMeasurements() {
      if (disposed) throw new Error('Annotation layer is disposed.')
      cache = new Map()
      const errors: unknown[] = []
      for (const invalidate of [...invalidators])
        try {
          invalidate()
        } catch (error) {
          errors.push(error)
        }
      if (errors.length)
        throw new AggregateError(errors, 'Annotation invalidation failed.')
    },
    dispose() {
      disposed = true
      cache = new Map()
      invalidators.clear()
    }
  })
}
