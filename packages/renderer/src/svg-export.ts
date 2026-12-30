import {
  emBoxAnchor,
  type LabelTextLayout,
  type DrawnLabelParts
} from './label-layout.js'
import type { GraphId } from '@graphspotlight/core'
import type {
  GraphBackdrop,
  GraphImageExportOptions,
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import type {
  CanvasVisualRuntime,
  ResolvedCanvasVisuals
} from './custom-visuals.js'
import { traceEdgePath, type EdgePathGeometry } from './edge-geometry.js'
import { groupEdgeFlowDots, traceEdgeCrossingDisplay } from './edge-paths.js'
import type { EdgeFlowReport } from './edge-flow.js'
import type {
  StylePaintSample,
  StyleTransitionReport
} from './style-transitions.js'
import type {
  EdgeCrossingDisplay,
  EdgeCrossingReport
} from './edge-crossings.js'
import {
  resolveEdgeDash,
  resolveEdgeMarkerGeometries,
  strokedEdgeGeometry
} from './edge-decorations.js'
import type { CanvasLayerOrder, CanvasLayerRuntime } from './layers.js'
import type { LabelPlacementReport } from './label-placement.js'
import { resolveLabelHaloWidth } from './label-rendering.js'
import type { NodeImages } from './node-images.js'
import {
  ICON_LINES_GRID,
  ICON_LINE_WIDTH,
  TEXT_BASELINE,
  decorateNode,
  drawNodeImage,
  hasNodeDecorations,
  nodeImageUrl,
  type DecorationTarget
} from './node-decorations.js'
import { ICON_GRID, resolveNodeIcon } from './node-icons.js'
import { showsNodeVisuals } from './display-detail.js'
import {
  inViewport,
  nodeScreenBounds,
  type ScreenBounds
} from './spatial-scene.js'
import { HALO_OPACITY } from './item-painter.js'
import {
  nodeExtent,
  nodeOutlineWidth,
  nodeZoom,
  traceNodeShape
} from './node-shapes.js'
import { createViewport, worldToScreen, type ScreenPoint } from './viewport.js'
import {
  SvgWriter,
  escapeSvg,
  svgNumber,
  svgPaint,
  xmlSafeText,
  type GraphSvgPathCommand
} from './svg-primitives.js'

export interface GraphSvgExportOptions extends Pick<
  GraphImageExportOptions,
  | 'scope'
  | 'nodeIds'
  | 'edgeIds'
  | 'padding'
  | 'backgroundColor'
  | 'layers'
  | 'backdrop'
  | 'maxDimension'
  | 'maxPixels'
> {
  /**
   * World-to-SVG scale for graph and selection exports. Defaults to the current
   * zoom. `'fit'` uses 1, or the largest smaller scale that stays within
   * `maxDimension` and `maxPixels`, so the file does not depend on the camera.
   */
  readonly scale?: number | 'fit'
  readonly unsupportedVisuals?: 'omit' | 'error' | 'raster'
  readonly maxElements?: number
  readonly maxBytes?: number
  readonly maxRasterPixels?: number
  /** Include an omission warning if the final label pass runs out of budget. Defaults to false. */
  readonly includeLabelPlacementBudget?: boolean
  /** Report how many labels are not in the file. Defaults to false. */
  readonly includeOmittedLabelCount?: boolean
}
export interface GraphSvgVisualReference {
  readonly ownerType: 'node' | 'edge'
  readonly ownerId: GraphId
}
export interface GraphSvgExport {
  readonly styleTransitions?: StyleTransitionReport
  readonly edgeFlow?: EdgeFlowReport
  readonly edgeCrossings?: EdgeCrossingReport
  readonly type: 'image/svg+xml'
  readonly svg: string
  readonly dataUrl: string
  readonly width: number
  readonly height: number
  /** Effective world-to-SVG scale, reported by the built-in renderers. */
  readonly scale?: number
  readonly viewBox: readonly [number, number, number, number]
  readonly scope: 'viewport' | 'graph' | 'selection'
  readonly empty: boolean
  readonly omittedLayerIds: readonly string[]
  readonly includedLayerIds: readonly string[]
  readonly unboundedLayerIds: readonly string[]
  readonly omittedVisuals: readonly GraphSvgVisualReference[]
  readonly rasterVisualIds: readonly GraphSvgVisualReference[]
  readonly containsRasterImages: boolean
  readonly fontFamilies: readonly string[]
  /**
   * Present only when requested. Visible labels that are not in the file because they would overlap others or
   * are too small for the label options. A larger `scale` makes room for them.
   */
  readonly omittedLabelCount?: number
  /** Present only when requested and the final SVG placement pass omitted labels due to a budget. */
  readonly labelPlacementBudget?: {
    /** Work is the placement-check limit. Time is the elapsed placement limit. */
    readonly reason: 'time' | 'work'
    readonly omittedCount: number
  }
}
/** Structural contract supplied by the shared measured-label resolver. */
export interface SvgResolvedLabel extends RenderLabel {
  readonly rotation?: number
  readonly screenPoint: ScreenPoint
  readonly haloWidth?: number
  readonly backgroundBorderWidth?: number
  readonly backgroundStrokeWidth?: number
  readonly authoredFontSize?: number
  readonly textLayout: LabelTextLayout
}
export function resolveSvgLimits(options: GraphSvgExportOptions) {
  const maxElements = options.maxElements ?? 100000,
    maxBytes = options.maxBytes ?? 8_000_000,
    maxRasterPixels = options.maxRasterPixels ?? 4_000_000
  for (const [value, limit] of [
    [maxElements, 250000],
    [maxBytes, 16_000_000],
    [maxRasterPixels, 16_000_000]
  ])
    if (!Number.isSafeInteger(value) || value < 1 || value > limit)
      throw new RangeError(
        'SVG budgets must be positive integers within hard limits.'
      )
  const unsupportedVisuals = options.unsupportedVisuals ?? 'omit'
  if (!['omit', 'error', 'raster'].includes(unsupportedVisuals))
    throw new TypeError('Unknown SVG custom visual policy.')
  return { maxElements, maxBytes, maxRasterPixels, unsupportedVisuals }
}

export function svgSnapshotAtScale<N, E>(
  snapshot: RenderSnapshot<N, E>,
  scale: number
): RenderSnapshot<N, E> {
  return {
    ...withFullDetail(snapshot),
    // The crop planner measures in this detached view and centers the result
    // on its measured content. Live viewport bounds and center never enter it.
    viewport: createViewport({ zoom: scale, minZoom: scale, maxZoom: scale })
  }
}

/**
 * Auto detail follows the live camera and motion, but people zoom into an
 * exported graph. It honors the arrow preference, and other modes stay.
 */
export function withFullDetail<N, E>(
  snapshot: RenderSnapshot<N, E>
): RenderSnapshot<N, E> {
  const detail = snapshot.displayDetail
  if (detail?.mode !== 'auto') return snapshot
  return {
    ...snapshot,
    displayDetail: {
      mode: 'off',
      arrows: detail.arrows,
      nodeLabels: 'all',
      edgeLabels: 'all',
      nodeVisuals: 'all',
      edgeVisuals: 'all'
    }
  }
}

export function paintSvgSnapshot<N, E>(input: {
  snapshot: RenderSnapshot<N, E>
  nativeNodes: RenderSnapshot<N, E>['nodes']
  edges: readonly RenderEdge<E>[]
  width: number
  height: number
  offset: number
  labels: readonly SvgResolvedLabel[]
  /** Where Canvas puts the baseline of a label that it anchors by its em box. */
  baselineBelow: (
    label: SvgResolvedLabel,
    anchor: 'top' | 'middle'
  ) => number | undefined
  labelPlacementReport: LabelPlacementReport | null
  geometries: ReadonlyMap<string, EdgePathGeometry>
  crossingDisplays?: ReadonlyMap<string, EdgeCrossingDisplay>
  edgeCrossings?: EdgeCrossingReport
  edgeFlow?: EdgeFlowReport | null
  styleSample?: StylePaintSample | null
  /** The part of the sample's report that is in this export. */
  styleTransitions?: StyleTransitionReport | null
  visuals: ResolvedCanvasVisuals<N, E> | null
  runtime: CanvasVisualRuntime<N, E>
  images: NodeImages
  layers: CanvasLayerRuntime<N, E>
  layerIds: ReadonlySet<string>
  backdrop: GraphBackdrop | null
  options: GraphSvgExportOptions
  detail: RasterDetail
  rasterize: (
    bounds: ScreenBounds,
    draw: (context: CanvasRenderingContext2D) => void,
    pixelsPerUnit?: number
  ) => string
}): GraphSvgExport {
  const {
    snapshot,
    width,
    height,
    offset,
    labels,
    geometries,
    visuals,
    runtime,
    layers,
    layerIds,
    options,
    rasterize
  } = input
  const limits = resolveSvgLimits(options),
    writer = new SvgWriter(
      limits.maxElements,
      limits.maxBytes,
      limits.maxRasterPixels
    )
  const omitted: GraphSvgVisualReference[] = [],
    raster: GraphSvgVisualReference[] = [],
    included: string[] = []
  const flowDots = groupEdgeFlowDots(input.edgeFlow)
  const num = svgNumber,
    view = snapshot.viewport
  writer.append(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" role="img">`
  )
  writer.append(
    `<rect width="${num(width)}" height="${num(height)}" fill="${svgPaint(snapshot.theme.backgroundColor)}"/>`
  )
  // Exports can share one page, so equal ids must mean equal clips.
  const clipId = `graphora-viewport-${num(view.width)}x${num(view.height)}`
  writer.append(
    `<defs><clipPath id="${clipId}"><rect width="${num(view.width)}" height="${num(view.height)}"/></clipPath></defs>`,
    3
  )
  writer.append(
    `<g transform="translate(${num(offset)} ${num(offset)})"><g clip-path="url(#${clipId})">`,
    2
  )
  const layer = (order: CanvasLayerOrder) =>
    included.push(...layers.drawSvg(order, writer, snapshot, layerIds))
  const unavailable = (
    reference: GraphSvgVisualReference,
    bounds: ScreenBounds,
    draw: (context: CanvasRenderingContext2D) => void
  ) => {
    if (limits.unsupportedVisuals === 'error')
      throw new Error(
        `SVG custom ${reference.ownerType} visual ${String(reference.ownerId)} has no declarative hook.`
      )
    if (limits.unsupportedVisuals === 'omit') {
      omitted.push(Object.freeze(reference))
      return
    }
    const href = rasterize(bounds, draw, input.detail.density)
    writer.primitives([
      {
        type: 'image',
        x: bounds.minX - 1,
        y: bounds.minY - 1,
        width: Math.ceil(bounds.maxX - bounds.minX) + 2,
        height: Math.ceil(bounds.maxY - bounds.minY) + 2,
        href
      }
    ])
    raster.push(Object.freeze(reference))
  }
  if (input.backdrop) writer.primitives(input.backdrop.svg(snapshot))
  layer('background')
  for (const edge of input.edges) {
    if (!edge.style.visible || edge.style.opacity <= 0) continue
    const geometry = geometries.get(edge.key)
    if (!geometry) continue
    const custom = visuals?.edges.get(edge.key)
    if (custom) {
      if (!inViewport(custom.bounds, view.width, view.height)) continue
      writer.append(
        `<svg x="${num(custom.bounds.minX)}" y="${num(custom.bounds.minY)}" width="${num(custom.bounds.maxX - custom.bounds.minX)}" height="${num(custom.bounds.maxY - custom.bounds.minY)}" viewBox="${num(custom.bounds.minX)} ${num(custom.bounds.minY)} ${num(custom.bounds.maxX - custom.bounds.minX)} ${num(custom.bounds.maxY - custom.bounds.minY)}" overflow="hidden"><g opacity="${num(custom.definition.svg ? edge.style.opacity : 1)}" stroke="${svgPaint(edge.style.stroke)}" fill="${svgPaint(edge.style.stroke)}" stroke-width="${num(edge.style.strokeWidth)}">`,
        2
      )
      if (custom.definition.svg) {
        const before = writer.rasterCount
        runtime.svgEdge(custom, writer)
        if (writer.rasterCount > before)
          raster.push({ ownerType: 'edge', ownerId: edge.id })
      } else
        unavailable(
          { ownerType: 'edge', ownerId: edge.id },
          custom.bounds,
          (context) => runtime.drawEdge(context, custom)
        )
      writer.append('</g></svg>', 0)
      continue
    }
    const path = new SvgPathBuilder()
    const stroke =
      input.styleSample?.edges.get(edge.key)?.stroke ?? edge.style.stroke
    const markers = resolveEdgeMarkerGeometries(
      edge,
      geometry,
      snapshot.displayDetail?.arrows ?? true
    )
    if (edge.style.strokeWidth <= 0 && markers.length === 0) continue
    const crossing = input.crossingDisplays?.get(edge.key)
    const dots = flowDots.get(edge.key) ?? []
    const separate = crossing !== undefined || dots.length > 0
    if (crossing) traceEdgeCrossingDisplay(path, crossing)
    else
      traceEdgePath(
        path,
        strokedEdgeGeometry(geometry, markers, edge.style.strokeWidth)
      )
    writer.append(
      separate
        ? `<g opacity="1" stroke-linecap="round"><g opacity="${num(edge.style.opacity)}">`
        : `<g opacity="${num(edge.style.opacity)}" stroke-linecap="round">`,
      separate ? 2 : 1
    )
    if (edge.style.strokeWidth > 0 && edge.style.haloWidth! > 0)
      writer.primitives([
        {
          type: 'path',
          commands: path.commands,
          fill: 'none',
          stroke,
          strokeWidth: edge.style.strokeWidth + 2 * edge.style.haloWidth!,
          opacity: HALO_OPACITY
        }
      ])
    if (edge.style.strokeWidth > 0)
      writer.primitives([
        {
          type: 'path',
          commands: path.commands,
          fill: 'none',
          stroke,
          strokeWidth: edge.style.strokeWidth,
          ...(edge.style.strokeDash === undefined
            ? {}
            : { strokeDash: resolveEdgeDash(edge.style).dash }),
          ...(edge.style.strokeDashOffset === undefined
            ? {}
            : { strokeDashOffset: resolveEdgeDash(edge.style).offset })
        }
      ])
    for (const marker of markers) {
      if (marker.kind === 'circle')
        writer.primitives([
          {
            type: 'circle',
            cx: marker.center.x,
            cy: marker.center.y,
            r: marker.radius,
            fill: stroke
          }
        ])
      else if (marker.kind === 'polygon')
        writer.primitives([
          {
            type: 'polygon',
            points: marker.points.map((point) => [point.x, point.y] as const),
            fill: stroke
          }
        ])
      else if (marker.kind === 'path')
        writer.primitives([
          {
            type: 'path',
            commands: marker.lines.flatMap(({ points, closed }) => [
              ...points.map(
                ({ x, y }, index) => [index === 0 ? 'M' : 'L', x, y] as const
              ),
              ...(closed ? [['Z'] as const] : [])
            ]),
            ...(marker.filled
              ? { fill: stroke }
              : {
                  fill: 'none',
                  stroke,
                  strokeWidth: marker.strokeWidth,
                  strokeLineCap: 'butt',
                  strokeLineJoin: 'miter'
                })
          }
        ])
      else
        writer.primitives([
          {
            type: 'line',
            x1: marker.source.x,
            y1: marker.source.y,
            x2: marker.target.x,
            y2: marker.target.y,
            stroke,
            strokeWidth: marker.strokeWidth
          }
        ])
    }
    if (separate) writer.append('</g>', 0)
    if (crossing) {
      // Keep the existing SVG opacity group for base + markers. The clearance
      // checks guarantee that the later opaque backing cannot touch markers.
      for (const bridge of crossing.bridges) {
        const arc = new SvgPathBuilder()
        arc.arc(
          bridge.center.x,
          bridge.center.y,
          bridge.radius,
          bridge.startAngle,
          bridge.endAngle
        )
        writer.primitives([
          {
            type: 'path',
            commands: arc.commands,
            fill: 'none',
            stroke: crossing.haloColor,
            strokeWidth: edge.style.strokeWidth + crossing.haloWidth * 2,
            opacity: 1
          },
          {
            type: 'path',
            commands: arc.commands,
            fill: 'none',
            stroke,
            strokeWidth: edge.style.strokeWidth,
            opacity: Math.min(1, edge.style.opacity)
          }
        ])
      }
    }
    writer.primitives(
      dots.map((dot) => ({
        type: 'circle' as const,
        cx: dot.x,
        cy: dot.y,
        r: dot.radius,
        fill: dot.color,
        opacity: dot.opacity
      }))
    )
    writer.append('</g>', 0)
  }
  const paintCustom = (
    node: RenderNode<N>,
    custom: NonNullable<
      ReturnType<ResolvedCanvasVisuals<N, E>['nodes']['get']>
    >,
    center: ScreenPoint
  ) => {
    if (!custom.definition.svg) {
      unavailable(
        { ownerType: 'node', ownerId: node.id },
        custom.screenBounds,
        (context) => runtime.drawNode(context, custom)
      )
      return
    }
    const managedVector = custom.imageSvgLayers !== undefined
    const bounds = custom.context.bounds
    writer.append(
      `<g transform="translate(${num(center.x)} ${num(center.y)}) scale(${num(view.zoom)})"${managedVector ? '' : ` opacity="${num(node.style.opacity)}"`} fill="${svgPaint(node.style.fill)}" stroke="${svgPaint(node.style.stroke)}" stroke-width="${num(node.style.strokeWidth / view.zoom)}">`
    )
    writer.append(
      `<svg x="${num(bounds.minX)}" y="${num(bounds.minY)}" width="${num(bounds.maxX - bounds.minX)}" height="${num(bounds.maxY - bounds.minY)}" viewBox="${num(bounds.minX)} ${num(bounds.minY)} ${num(bounds.maxX - bounds.minX)} ${num(bounds.maxY - bounds.minY)}" overflow="hidden">`
    )
    const before = writer.rasterCount
    runtime.svgNode(custom, writer)
    if (writer.rasterCount > before)
      raster.push({ ownerType: 'node', ownerId: node.id })
    writer.append('</svg></g>', 0)
  }
  const decorations = new SvgNodeDecorations(
    writer,
    snapshot,
    input.images,
    rasterize,
    input.detail.imagePixels,
    (id, embedded) =>
      (embedded ? raster : omitted).push({ ownerType: 'node', ownerId: id })
  )
  layer('underlay')
  for (const [index, node] of snapshot.nodes.entries()) {
    if (!node.style.visible || node.style.opacity <= 0) continue
    const custom = visuals?.nodes.get(node.key),
      center = worldToScreen(view, node.position)
    const managedVector = custom?.imageSvgLayers !== undefined
    if (!custom?.replacesBody) {
      const paint = custom?.bodyPaint ?? input.styleSample?.nodes.get(node.key)
      const path = new SvgPathBuilder()
      traceNodeShape(
        path as unknown as CanvasRenderingContext2D,
        node,
        center,
        nodeZoom(node, view.zoom)
      )
      const base = {
        type: 'path',
        commands: path.commands,
        fill: paint?.fill ?? node.style.fill,
        stroke: paint?.stroke ?? node.style.stroke,
        strokeWidth: nodeOutlineWidth(input.nativeNodes[index], view.zoom),
        opacity: Math.min(1, node.style.opacity)
      } as const
      if (node.style.haloWidth! > 0)
        writer.primitives([
          {
            ...base,
            fill: 'none',
            strokeWidth:
              Math.max(0, base.strokeWidth) + 2 * node.style.haloWidth!,
            strokeLineJoin: 'round',
            opacity: Math.min(1, node.style.opacity) * HALO_OPACITY
          }
        ])
      if (managedVector && node.style.opacity < 1 && base.strokeWidth > 0) {
        writer.primitives([
          { ...base, stroke: 'none' },
          { ...base, fill: 'none' }
        ])
      } else {
        writer.primitives([base])
      }
    }
    if (custom && inViewport(custom.screenBounds, view.width, view.height))
      paintCustom(node, custom, center)
    if (
      hasNodeDecorations(node.style) &&
      showsNodeVisuals(snapshot, node.id) &&
      inViewport(
        nodeScreenBounds(node, center, view.zoom),
        view.width,
        view.height
      )
    )
      decorations.paint(node, center, custom === undefined)
  }
  layer('decoration')
  const behind = layers.labelBackground(snapshot, layerIds)
  for (const label of labels) {
    const style = label.style as RenderLabel['style'] & {
        backgroundFill?: string
      },
      layout = label.textLayout
    if (!style.visible) continue
    if (
      typeof style.fontFamily !== 'string' ||
      style.fontFamily.length > 512 ||
      String(style.fontWeight).length > 64
    )
      throw new TypeError(
        'SVG font references must be bounded plain family/weight values.'
      )
    writer.fontFamilies.add(style.fontFamily)
    if (label.rotation)
      writer.append(
        `<g transform="rotate(${num((label.rotation * 180) / Math.PI)} ${num(label.screenPoint.x)} ${num(label.screenPoint.y)})">`
      )
    if (style.backgroundFill)
      writer.primitives([
        {
          type: 'rect',
          x: label.screenPoint.x - layout.width / 2,
          y: label.screenPoint.y - layout.height / 2,
          width: layout.width,
          height: layout.height,
          fill: style.backgroundFill
        }
      ])
    const borderWidth =
      label.backgroundBorderWidth ?? label.backgroundStrokeWidth ?? 0
    const inset =
      label.backgroundBorderWidth === undefined ? borderWidth / 2 : 0
    if (borderWidth > 0 && style.backgroundStroke)
      writer.primitives([
        {
          type: 'rect',
          x: label.screenPoint.x - layout.width / 2 + inset,
          y: label.screenPoint.y - layout.height / 2 + inset,
          width: layout.width - 2 * inset,
          height: layout.height - 2 * inset,
          fill: 'none',
          stroke: style.backgroundStroke,
          strokeWidth: borderWidth
        }
      ])
    const fontSize = label.authoredFontSize ?? style.fontSize
    const scale = style.fontSize / fontSize
    const x = num(label.screenPoint.x / scale)
    const transform = scale === 1 ? '' : ` transform="scale(${num(scale)})"`
    writer.append(
      `<text${transform} x="${x}" xml:space="preserve" text-anchor="middle" direction="${layout.direction}" font-family="${escapeSvg(style.fontFamily)}" font-size="${num(fontSize)}" font-weight="${escapeSvg(String(style.fontWeight))}" fill="${svgPaint(style.fill)}" stroke="${svgPaint(style.backgroundFill ?? behind(label))}" stroke-width="${num((label.haloWidth ?? resolveLabelHaloWidth(label)) / scale)}" stroke-linejoin="round" paint-order="stroke fill">`
    )
    const anchor = emBoxAnchor(label)
    let drawn = anchor ? input.baselineBelow(label, anchor) : undefined
    if (drawn !== undefined && anchor === 'top')
      drawn -= layout.nodeAnchorOffset
    for (const line of layout.lines)
      writer.append(
        `<tspan${(style.parts as DrawnLabelParts | undefined)?.svg(line.part!, fontSize) ?? ''} x="${num((label.screenPoint.x + line.x) / scale)}" y="${num((label.screenPoint.y + (drawn ?? line.baseline)) / scale)}">${escapeSvg(xmlSafeText(line.text))}</tspan>`
      )
    writer.append('</text>', 0)
    if (label.rotation) writer.append('</g>', 0)
  }
  layer('overlay')
  writer.append('</g></g>', 0)
  writer.appendRasterDefinitions()
  writer.append('</svg>', 0)
  const svg = writer.toString(),
    info = layers.exportInfo()
  const budget =
    options.includeLabelPlacementBudget === true
      ? input.labelPlacementReport?.exhausted
      : null
  let omittedCount = 0
  if (budget && input.labelPlacementReport) {
    for (const placement of input.labelPlacementReport.placements)
      if (placement.status === 'budget') omittedCount++
  }
  return Object.freeze({
    type: 'image/svg+xml',
    svg,
    dataUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    width,
    height,
    scale: view.zoom,
    viewBox: Object.freeze([0, 0, width, height]) as readonly [
      number,
      number,
      number,
      number
    ],
    scope: options.scope ?? 'viewport',
    empty: !snapshot.nodes.length && !snapshot.edges.length,
    includedLayerIds: Object.freeze(included),
    omittedLayerIds: Object.freeze(
      info
        .filter((entry) => entry.enabled && !included.includes(entry.id))
        .map((entry) => entry.id)
    ),
    unboundedLayerIds: Object.freeze(
      options.scope && options.scope !== 'viewport'
        ? layers.unboundedLayerIds(included)
        : []
    ),
    omittedVisuals: Object.freeze(omitted),
    rasterVisualIds: Object.freeze(raster),
    containsRasterImages: writer.rasterCount > 0,
    ...(input.edgeFlow ? { edgeFlow: input.edgeFlow } : {}),
    ...(input.styleTransitions
      ? { styleTransitions: input.styleTransitions }
      : {}),
    ...(input.edgeCrossings && input.edgeCrossings.status !== 'disabled'
      ? { edgeCrossings: input.edgeCrossings }
      : {}),
    fontFamilies: Object.freeze([...writer.fontFamilies]),
    ...(budget && omittedCount
      ? {
          labelPlacementBudget: Object.freeze({
            reason: budget === 'time' ? 'time' : 'work',
            omittedCount
          })
        }
      : {})
  })
}

/** How many pixels the pictures in an SVG have. */
interface RasterDetail {
  /** Pixels per CSS pixel of a custom visual without an `svg` hook. */
  readonly density: number
  /** Longest side of a node image. */
  readonly imagePixels: number
}

/**
 * From sharp in print to small. The export takes the first one that fits its
 * limits, so that many pictures lose detail instead of making it fail.
 */
export const RASTER_DETAILS: readonly RasterDetail[] = [
  { density: 3, imagePixels: 512 },
  { density: 2, imagePixels: 384 },
  { density: 1, imagePixels: 192 },
  { density: 1, imagePixels: 96 },
  { density: 1, imagePixels: 48 }
]

/** Writes images, icons and badges of nodes. Images become embedded PNGs. */
class SvgNodeDecorations implements DecorationTarget {
  private readonly pictures = new Map<string, string>()

  constructor(
    private readonly writer: SvgWriter,
    private readonly snapshot: RenderSnapshot,
    private readonly images: NodeImages,
    private readonly rasterize: Parameters<
      typeof paintSvgSnapshot
    >[0]['rasterize'],
    private readonly maxPixels: number,
    private readonly report: (id: RenderNode['id'], embedded: boolean) => void
  ) {}

  paint(node: RenderNode, center: ScreenPoint, withBody: boolean): void {
    const { theme, viewport } = this.snapshot
    this.writer.append(
      `<g opacity="${svgNumber(Math.min(1, node.style.opacity))}">`
    )
    const image = withBody && this.image(node, center)
    decorateNode(
      this,
      node,
      center,
      nodeZoom(node, viewport.zoom),
      theme.backgroundColor,
      withBody && !image
    )
    this.writer.append('</g>', 0)
  }

  private image(node: RenderNode, center: ScreenPoint): boolean {
    const { style } = node
    const url = nodeImageUrl(style)
    if (url === null) return false
    const state = this.images.ready(this.images.peek(url))
    if (!state) {
      this.report(node.id, false)
      return false
    }
    const zoom = nodeZoom(node, this.snapshot.viewport.zoom)
    const extent = nodeExtent(node)
    if (!(extent.x > 0 && extent.y > 0)) return true
    const longest = 2 * Math.max(extent.x, extent.y)
    // Three times the drawn size stays sharp on dense screens and in print.
    const scale =
      Math.max(1, Math.min(this.maxPixels, longest * zoom * 3)) / longest
    const width = Math.ceil(2 * extent.x * scale),
      height = Math.ceil(2 * extent.y * scale)
    const key = JSON.stringify([
      url,
      style.imageFit,
      style.shape,
      node.boundary,
      width,
      height
    ])
    let href = this.pictures.get(key)
    if (href === undefined) {
      href = this.rasterize(
        { minX: 0, minY: 0, maxX: width, maxY: height },
        (context) =>
          void drawNodeImage(
            context,
            node,
            { x: width / 2, y: height / 2 },
            scale,
            state
          )
      )
      this.pictures.set(key, href)
    }
    // The bitmap has one more pixel on each side.
    const size = zoom / scale
    this.writer.primitives([
      {
        type: 'image',
        x: center.x - (width / 2 + 1) * size,
        y: center.y - (height / 2 + 1) * size,
        width: (width + 2) * size,
        height: (height + 2) * size,
        href
      }
    ])
    if (style.imageFit !== 'contain' && style.strokeWidth > 0) {
      const outline = new SvgPathBuilder()
      traceNodeShape(
        outline as unknown as CanvasRenderingContext2D,
        node,
        center,
        zoom
      )
      this.writer.primitives([
        {
          type: 'path',
          commands: outline.commands,
          fill: 'none',
          stroke: style.stroke,
          strokeWidth: style.strokeWidth
        }
      ])
    }
    this.report(node.id, true)
    return true
  }

  icon(icon: string, x: number, y: number, size: number, color: string): void {
    const shape = resolveNodeIcon(icon)!
    const lines = shape.kind === 'lines'
    const scale = size / (lines ? ICON_LINES_GRID : ICON_GRID)
    const shift = lines ? 0 : size / 2
    this.writer.append(
      `<g transform="translate(${svgNumber(x - shift)} ${svgNumber(y - shift)}) scale(${svgNumber(scale)})">`
    )
    this.writer.primitives(
      lines
        ? shape.lines.map((points) => ({
            type: 'polyline',
            points,
            fill: 'none',
            stroke: color,
            strokeWidth: ICON_LINE_WIDTH,
            strokeLineCap: 'round',
            strokeLineJoin: 'round'
          }))
        : [{ type: 'path', commands: shape.commands, fill: color }]
    )
    this.writer.append('</g>', 0)
  }

  badge(
    { x, y, width, height }: Parameters<DecorationTarget['badge']>[0],
    color: string,
    ring: string,
    ringWidth: number
  ): void {
    this.writer.primitives([
      {
        type: 'rect',
        x: x - ringWidth,
        y: y - ringWidth,
        width: width + 2 * ringWidth,
        height: height + 2 * ringWidth,
        rx: height / 2 + ringWidth,
        fill: ring
      },
      { type: 'rect', x, y, width, height, rx: height / 2, fill: color }
    ])
  }

  text(
    text: string,
    x: number,
    y: number,
    size: number,
    _maxWidth: number,
    color: string
  ): void {
    const { fontFamily } = this.snapshot.theme.label
    this.writer.fontFamilies.add(fontFamily)
    this.writer.append(
      `<text x="${svgNumber(x)}" y="${svgNumber(y + size * TEXT_BASELINE)}" text-anchor="middle" font-family="${escapeSvg(fontFamily)}" font-size="${svgNumber(size)}" font-weight="600" fill="${svgPaint(color)}">${escapeSvg(xmlSafeText(text))}</text>`
    )
  }
}

/** Canvas tracing adapter, so vector nodes and arcs share the canonical geometry. */
export class SvgPathBuilder {
  readonly commands: GraphSvgPathCommand[] = []
  moveTo(x: number, y: number): void {
    this.commands.push(['M', x, y])
  }
  lineTo(x: number, y: number): void {
    this.commands.push(['L', x, y])
  }
  quadraticCurveTo(x1: number, y1: number, x: number, y: number): void {
    this.commands.push(['Q', x1, y1, x, y])
  }
  closePath(): void {
    this.commands.push(['Z'])
  }
  arc(
    x: number,
    y: number,
    r: number,
    start: number,
    end: number,
    counterclockwise = false
  ): void {
    const startPoint = {
      x: x + Math.cos(start) * r,
      y: y + Math.sin(start) * r
    }
    if (!this.commands.length) this.moveTo(startPoint.x, startPoint.y)
    else this.lineTo(startPoint.x, startPoint.y)
    const full = Math.abs(end - start) >= Math.PI * 2
    let delta = counterclockwise ? start - end : end - start
    if (delta < 0) delta = (delta % (Math.PI * 2)) + Math.PI * 2
    if (full) delta = Math.PI * 2
    const segments = delta >= Math.PI * 2 ? 2 : 1
    for (let i = 1; i <= segments; i++) {
      const angle = start + ((counterclockwise ? -1 : 1) * delta * i) / segments
      this.commands.push([
        'A',
        r,
        r,
        0,
        delta / segments > Math.PI ? 1 : 0,
        counterclockwise ? 0 : 1,
        x + Math.cos(angle) * r,
        y + Math.sin(angle) * r
      ])
    }
  }
}
