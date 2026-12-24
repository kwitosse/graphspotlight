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
import type { GraphSvgPrimitive } from './svg-primitives.js'
import { resolveEdgeGeometries } from './edge-geometry.js'
import {
  layoutLabelText,
  type LabelTextLayout,
  type LabelTextMetrics
} from './label-layout.js'
import {
  worldToScreen,
  type ScreenPoint,
  type ViewportState
} from './viewport.js'
import {
  annotationRecord,
  type GraphAnnotation,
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
export interface ResolvedGraphAnnotation {
  readonly annotation: GraphAnnotation
  readonly status: GraphAnnotationStatus
  readonly anchor: ScreenPoint | null
  readonly center: ScreenPoint | null
  readonly textLayout: LabelTextLayout | null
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
function labelStyle(input: GraphAnnotationStyle = {}): ResolvedLabelStyle {
  const data = annotationRecord(input, [
    'fontFamily',
    'fontSize',
    'color',
    'backgroundColor',
    'maxWidth',
    'maxLines',
    'padding',
    'direction'
  ])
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
  const paint = (key: string, fallback: string) => {
    const value = data[key] === undefined ? fallback : data[key]
    if (
      typeof value !== 'string' ||
      !/^(?:#[\da-f]{3}|#[\da-f]{4}|#[\da-f]{6}|#[\da-f]{8}|black|white)$/i.test(
        value
      )
    )
      throw new TypeError(
        'Annotation paints must be hex colors, black or white.'
      )
    return value
  }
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
  const annotations = state.annotations.map(
    (annotation): ResolvedGraphAnnotation => {
      let point: ScreenPoint | null = null,
        status: GraphAnnotationStatus = 'visible'
      const anchor = annotation.anchor
      if (anchor.type === 'world')
        point = worldToScreen(snapshot.viewport, anchor.position)
      else {
        const key = String(anchor.id),
          isNode = anchor.type === 'node'
        if (!(isNode ? sourceNodes : sourceEdges).has(key))
          status = 'owner-missing'
        else if (stale) status = 'stale-source'
        else {
          const visibleKey = (isNode ? sourceNodeOwners : sourceEdgeOwners).get(
            key
          )
          const owner =
            visibleKey === undefined
              ? undefined
              : isNode
                ? nodes.get(visibleKey)
                : edges.get(visibleKey)
          if (!owner || !owner.style.visible || owner.style.opacity <= 0)
            status = 'owner-hidden'
          else if (isNode)
            point = worldToScreen(
              snapshot.viewport,
              nodes.get(visibleKey!)!.position
            )
          else {
            try {
              geometries ??= resolveEdgeGeometries(snapshot)
              point = geometries.get(visibleKey!)?.label ?? null
            } catch {
              point = null
            }
            if (point === null) status = 'invalid-geometry'
          }
        }
      }
      if (status !== 'visible')
        return Object.freeze({
          annotation,
          status,
          anchor: null,
          center: null,
          textLayout: null
        })
      if (point === null || !validPoint(point))
        return Object.freeze({
          annotation,
          status: 'invalid-geometry',
          anchor: null,
          center: null,
          textLayout: null
        })
      const center = {
        x: point.x + (annotation.screenOffset?.x ?? 0),
        y: point.y + (annotation.screenOffset?.y ?? 0)
      }
      if (!validPoint(center))
        return Object.freeze({
          annotation,
          status: 'invalid-geometry',
          anchor: null,
          center: null,
          textLayout: null
        })
      const textLayout = layout(annotation)
      if (
        !Number.isFinite(textLayout.width) ||
        !Number.isFinite(textLayout.height) ||
        textLayout.width > 1e6 ||
        textLayout.height > 1e6
      )
        return Object.freeze({
          annotation,
          status: 'invalid-geometry',
          anchor: null,
          center: null,
          textLayout: null
        })
      if (
        center.x + textLayout.width / 2 < 0 ||
        center.y + textLayout.height / 2 < 0 ||
        center.x - textLayout.width / 2 > snapshot.viewport.width ||
        center.y - textLayout.height / 2 > snapshot.viewport.height
      )
        status = 'offscreen'
      return Object.freeze({
        annotation,
        status,
        anchor: Object.freeze({ ...point }),
        center: Object.freeze(center),
        textLayout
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
  readonly measureText: GraphAnnotationMeasure
  readonly style?: GraphAnnotationStyle
}): GraphAnnotationLayer {
  const style = labelStyle(options.style)
  if (
    typeof options.id !== 'string' ||
    !options.id.trim() ||
    typeof options.sourceContext !== 'function' ||
    typeof options.measureText !== 'function'
  )
    throw new TypeError(
      'Annotation layers require an ID, source context and text measurer.'
    )
  const { registry, sourceContext, measureText } = options
  let cache = new Map<string, { text: string; layout: LabelTextLayout }>(),
    disposed = false
  const invalidators = new Set<() => void>()
  const resolution = (snapshot: RenderSnapshot) => {
    if (disposed) throw new Error('Annotation layer is disposed.')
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
  return Object.freeze({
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
        context.fillStyle = style.backgroundFill!
        context.fillRect(
          center.x - block.width / 2,
          center.y - block.height / 2,
          block.width,
          block.height
        )
        context.fillStyle = style.fill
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
        primitives.push({
          type: 'rect',
          x: center.x - block.width / 2,
          y: center.y - block.height / 2,
          width: block.width,
          height: block.height,
          fill: style.backgroundFill
        })
        for (const line of block.lines)
          primitives.push({
            type: 'text',
            x: center.x + line.x,
            y: center.y + line.baseline,
            text: line.text,
            fill: style.fill,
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
