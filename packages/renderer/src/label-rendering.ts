import type { GraphId } from '@graphspotlight/core'
import type {
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot,
  RenderSize
} from './contract.js'
import { legacyLabelBorderWidth } from './label-box.js'
import { arePreparedRecords } from './immutable-snapshot.js'
import { displayDetailAllowsLabel } from './display-detail.js'
import {
  edgeLane,
  renderNodesByKey,
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import {
  createLabelPriority,
  edgeHasLabelRoom,
  edgeLabelFrame,
  isMergedEdge,
  labelCollisionBox,
  labelMinZoom,
  pathFrame,
  pathLengths,
  rotatedLabelSize,
  loopCenter,
  pathAnchorCandidates,
  placeLabelsWithGeometry,
  samplePath,
  type LabelRectangle,
  type LabelPlacementOptions,
  type LabelPlacementContext,
  type LabelPlacementReport
} from './label-placement.js'
import {
  layoutScaledLabelText,
  normalizeLabelInsets,
  type LabelMeasure,
  type LabelTextLayout,
  type LabelTextMetrics
} from './label-layout.js'
import {
  drawnNode,
  nodeContains,
  nodeExtent,
  nodeOutlineWidth,
  nodeScreenReach,
  nodeZoom,
  paintedNodeShape
} from './node-shapes.js'
import { isOutside, outsideLabelPoint } from './outside-labels.js'
import { reachBelow } from './node-decorations.js'
import {
  contrastRatio,
  interpolateOpaqueColor,
  parseOpaqueColor,
  readableInk
} from './opaque-color.js'
import { CROWDED, parallelLabelPoint } from './parallel-labels.js'
import {
  createScreenProjector,
  worldToScreen,
  screenToWorld,
  type ScreenPoint
} from './viewport.js'
import { isPlainNodeLabel, readLabelFields } from './label-fields.js'
import { labelRanges } from './label-ranges.js'
import { LARGE_GRAPH_ITEMS, largeGraphTools } from './large-graphs.js'
import {
  createLabelWeights,
  nodeLabelSize,
  SmallNodeNames,
  sortByWeight
} from './label-order.js'
import {
  LABEL_FIELDS,
  LabelCollisions,
  LabelView,
  fieldZoom,
  SIZE_FIELD
} from './label-scan.js'
import { recordChanges } from './record-changes.js'

/**
 * Opt-in scaling of node label font sizes with node size.
 *
 * The resolved font size is `fontSize * clamp(nodeSize / reference, min, max)`,
 * where `nodeSize` is the smaller node extent (diameter for circles). With the
 * default `basis: 'world'` the extent ignores zoom, so text stays screen-sized
 * while large and small nodes get proportionate labels. `basis: 'screen'`
 * measures the drawn size, so labels also follow zoom within the clamp.
 */
export interface NodeLabelSizeOptions {
  /** Node size measurement: zoom-independent `world` (default) or `screen`. */
  readonly basis?: 'world' | 'screen'
  /** Node size (in `basis` units) that keeps the authored font size. Default 32. */
  readonly reference?: number
  /** Smallest font scale. Default 0.85. */
  readonly min?: number
  /** Largest font scale. Default 1.6. */
  readonly max?: number
}
/** CSS-pixel limits on labels authored in world units. */
export interface WorldLabelSizeOptions {
  /** Minimum font size. By default it follows zoom without a minimum. */
  readonly minPixels?: number
  /** Maximum font size. By default it follows zoom without a maximum. */
  readonly maxPixels?: number
  /** Minimum background border width, limited by the measured label box. */
  readonly minBackgroundStrokePixels?: number
}
/** Readability of node labels against edges, node outlines and rings. */
export interface NodeLabelPresentationOptions {
  /**
   * In automatic mode, omit clipped labels and reserve visible node bodies
   * before placing ordinary labels. Active labels can cover a nearby body.
   * By default only edge labels avoid nodes: they move along their edge to a
   * free place, or hide if there is none. `false` lets them cover nodes. Authored anchors
   * retain their default precedence.
   */
  readonly avoidNodeOverlap?: boolean
  /**
   * Gap in CSS pixels from the centerline to the nearest edge of a horizontal
   * caption on an unrouted line or quadratic. Omit to center text on the path.
   * Authored offsets, rotations, anchors and placement mode take precedence.
   */
  readonly edgeLabelGap?: number
  /**
   * Total width in CSS pixels of the background-colored text halo that keeps
   * edges and outlines from running through glyphs. `0` disables it. Defaults
   * to `max(4, fontSize / 2.4)` on node labels and `max(3, fontSize / 3)` on edge labels,
   * and to more on edges wider than 2.
   */
  readonly haloWidth?: number
  /**
   * CSS-pixel gap between a node's outer stroke edge and its default
   * below-node label in `all`/`automatic` modes. Reserve room here for
   * application selection/focus rings. `placement` mode uses `placementGap`.
   * Default: `max(6, fontSize * 0.75)`.
   */
  readonly nodeGap?: number
  /** Scale node label font sizes with node size; `true` uses the defaults. */
  readonly sizeToNode?: boolean | NodeLabelSizeOptions
}
export interface RenderLabelLayoutOptions
  extends LabelPlacementOptions, NodeLabelPresentationOptions {
  readonly mode?: 'all' | 'automatic' | 'placement'
  readonly pickable?: boolean
  /** Scale native node and edge labels with zoom. Takes precedence over sizeToNode. */
  readonly worldSize?: WorldLabelSizeOptions
}
export interface PositionedRenderLabel extends RenderLabel {
  /** Center of the complete measured block, including halo/backing padding. */
  readonly screenPoint: ScreenPoint
  /** Upright rotation in radians in screen coordinates. */
  readonly rotation?: number
  /** Axis-aligned extent of the rotated block, when it has a rotation. */
  readonly screenExtent?: RenderSize
  readonly textLayout: LabelTextLayout
  /** Resolved halo stroke width in CSS pixels shared by Canvas and SVG. */
  readonly haloWidth?: number
  /** Centered Alpha.2 backing border width in CSS pixels. */
  readonly backgroundBorderWidth?: number
  /** Width of the painted background border in CSS pixels. */
  readonly backgroundStrokeWidth?: number
  /** Font size before the drawing transform for a world-sized label. */
  readonly authoredFontSize?: number
}

// Keep authored font metrics reusable while the CSS-pixel geometry varies.
const AUTHORED_LABEL = Symbol('authoredLabel')
type WorldSizedRenderLabel = RenderLabel & {
  readonly [AUTHORED_LABEL]?: RenderLabel
}

function backgroundStrokeWidth(
  label: RenderLabel,
  layout: LabelTextLayout
): number {
  if (!label.style.backgroundStroke) return 0
  const width = label.style.backgroundStrokeWidth ?? 1
  const limit = Math.min(layout.width, layout.height)
  if (label.style.backgroundStrokeWidth === undefined && limit < width) return 0
  return Math.min(width, limit)
}

/**
 * Zoom below which ordinary node labels hide. Without an explicit mode the
 * collision check alone keeps labels sparse, so they stay readable in a graph
 * that was zoomed out to fit.
 */
export function defaultNodeLabelMinZoom(
  mode: RenderLabelLayoutOptions['mode']
): number {
  return mode === undefined ? 0.35 : 0.65
}

// Wide enough to close word gaps, so an edge behind a label never shows
// between its letters.
const NODE_LABEL_HALO = { minimum: 4, divisor: 2.4 }
const EDGE_LABEL_HALO = { minimum: 3, divisor: 3 }
/** Where an edge label goes, the middle of its edge first. */
const EDGE_LABEL_SHARES = [
  0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.45, 0.55, 0.35, 0.65, 0.25, 0.75
]
// Leaves an arrowhead visible between its node and the label below.
const NODE_LABEL_GAP = { minimum: 6, fontScale: 0.75 }

function isVisibleLabel(
  label: RenderLabel,
  owner: RenderNode | RenderEdge | undefined,
  options: RenderLabelLayoutOptions
): boolean {
  return (
    label.style.visible &&
    Boolean(label.text) &&
    !(
      owner !== undefined &&
      (!owner.style.visible || owner.style.opacity <= 0)
    ) &&
    (label.ownerType !== 'edge' || options.showEdgeLabels !== false)
  )
}

export function addWorldLabelFitZoomBreaks(
  snapshot: RenderSnapshot,
  options: RenderLabelLayoutOptions,
  breaks: Set<number>
): void {
  const { worldSize, haloWidth, nodeGap } = options
  if (!worldSize || !snapshot.labels.length) return
  const { minPixels: floor = 0, maxPixels: cap = Infinity } = worldSize
  if (floor === cap) return
  const owners = {
    node: new Map(snapshot.nodes.map((node) => [node.key, node])),
    edge: new Map(snapshot.edges.map((edge) => [edge.key, edge]))
  }
  // Fit uses all visible labels regardless of live LOD, zoom or collisions.
  for (const label of snapshot.labels) {
    if (
      !isVisibleLabel(
        label,
        owners[label.ownerType].get(label.ownerKey),
        options
      )
    )
      continue
    const { fontSize } = label.style
    if (floor > 0) breaks.add(floor / fontSize)
    if (Number.isFinite(cap)) breaks.add(cap / fontSize)
    const addInsideFontClamp = (pixels: number) => {
      if (floor < pixels && pixels < cap) breaks.add(pixels / fontSize)
    }
    if (haloWidth === undefined) {
      const halo =
        label.ownerType === 'node' ? NODE_LABEL_HALO : EDGE_LABEL_HALO
      addInsideFontClamp(halo.minimum * halo.divisor)
    }
    if (
      nodeGap === undefined &&
      label.ownerType === 'node' &&
      label.layoutCenter === undefined
    )
      addInsideFontClamp(NODE_LABEL_GAP.minimum / NODE_LABEL_GAP.fontScale)
  }
}

/** Checks a length that an app can leave out. */
export function optionalNonNegative(
  value: number | undefined,
  name: string
): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError(`${name} must be finite and nonnegative.`)
  return value
}

/** Halo stroke width for a label; explicit option wins over the size default. */
export function resolveLabelHaloWidth(
  label: Pick<RenderLabel, 'style' | 'ownerType'>,
  haloWidth?: number
): number {
  if (optionalNonNegative(haloWidth, 'labels.haloWidth') !== undefined)
    return haloWidth!
  const halo = label.ownerType === 'node' ? NODE_LABEL_HALO : EDGE_LABEL_HALO
  return Math.max(halo.minimum, label.style.fontSize / halo.divisor)
}

/** Validated `sizeToNode` options, or null when disabled. */
export function resolveNodeLabelSize(
  input: boolean | NodeLabelSizeOptions | undefined
): Required<NodeLabelSizeOptions> | null {
  if (input === undefined || input === false) return null
  const options = input === true ? {} : input
  const basis = options.basis ?? 'world'
  if (basis !== 'world' && basis !== 'screen')
    throw new RangeError("sizeToNode basis must be 'world' or 'screen'.")
  const reference = options.reference ?? 32,
    min = options.min ?? 0.85,
    max = options.max ?? 1.6
  if (
    ![reference, min, max].every(Number.isFinite) ||
    reference <= 0 ||
    min <= 0 ||
    max < min
  )
    throw new RangeError(
      'sizeToNode needs a positive reference and 0 < min <= max scales.'
    )
  return { basis, reference, min, max }
}

/** Resolves the drawn size of a label. Returns the label itself if it fits. */
type LabelSizer = (label: RenderLabel) => RenderLabel

function nodeLabelSizer(
  options: Required<NodeLabelSizeOptions>,
  zoom: number,
  nodeOwner: (key: string) => RenderNode | undefined
): LabelSizer {
  return (label) => {
    if (label.ownerType !== 'node') return label
    const node = nodeOwner(label.ownerKey)
    if (node === undefined) return label
    const extent = nodeExtent(
      options.basis === 'screen' ? drawnNode(node, zoom) : node
    )
    const scale = Math.min(
      options.max,
      Math.max(
        options.min,
        (2 *
          Math.min(extent.x, extent.y) *
          (options.basis === 'screen' ? zoom : 1)) /
          options.reference
      )
    )
    if (scale === 1) return label
    return {
      ...label,
      style: {
        ...label.style,
        fontSize: label.style.fontSize * scale,
        ...(label.style.lineHeight !== undefined
          ? { lineHeight: label.style.lineHeight * scale }
          : {})
      }
    }
  }
}

function worldFontSize(
  fontSize: number,
  zoom: number,
  { minPixels = 0, maxPixels = Infinity }: WorldLabelSizeOptions
): number {
  return Math.min(maxPixels, Math.max(minPixels, fontSize * zoom))
}

function worldLabelSizer(
  options: WorldLabelSizeOptions,
  zoom: number
): LabelSizer | null {
  const { minPixels, maxPixels, minBackgroundStrokePixels } = options
  for (const value of [minPixels, maxPixels, minBackgroundStrokePixels])
    optionalNonNegative(value, 'labels.worldSize')
  if (
    maxPixels !== undefined &&
    (maxPixels <= 0 || maxPixels < (minPixels ?? 0))
  )
    throw new RangeError(
      'labels.worldSize needs maxPixels above 0 and minPixels.'
    )
  if (
    zoom === 1 &&
    minPixels === undefined &&
    maxPixels === undefined &&
    minBackgroundStrokePixels === undefined
  )
    return null
  const minimumBorder = minBackgroundStrokePixels ?? 0
  const styles = new Map<RenderLabel['style'], RenderLabel['style']>()
  return (label) => {
    const style = label.style
    if (!style.visible || !label.text) return label
    let resolved = styles.get(style)
    if (resolved === undefined) {
      const fontSize = worldFontSize(style.fontSize, zoom, options)
      const scale = fontSize / style.fontSize
      const border = style.backgroundStrokeWidth ?? 1
      const scaledBorder =
        border > 0 ? Math.max(minimumBorder, border * scale) : border
      resolved =
        scale === 1 && scaledBorder === border
          ? style
          : {
              ...style,
              fontSize,
              lineHeight:
                style.lineHeight === undefined
                  ? undefined
                  : style.lineHeight * scale,
              maxWidth:
                style.maxWidth === undefined
                  ? undefined
                  : style.maxWidth * scale,
              backgroundPadding:
                style.backgroundPadding === undefined
                  ? undefined
                  : style.backgroundPadding * scale,
              backgroundInsets:
                style.backgroundInsets &&
                Object.fromEntries(
                  Object.entries(
                    normalizeLabelInsets(style.backgroundInsets)
                  ).map(([side, inset]) => [side, inset * scale])
                ),
              backgroundStrokeWidth: scaledBorder
            }
      styles.set(style, resolved)
    }
    if (resolved === style) return label
    return {
      ...label,
      [AUTHORED_LABEL]: label,
      authoredFontSize: style.fontSize,
      style: resolved
    } as WorldSizedRenderLabel
  }
}
/** Whether the label goes into its node, unless it has its own place. */
function isInsideNode(label: RenderLabel): boolean {
  return (
    label.style.placement === 'inside' &&
    label.ownerType === 'node' &&
    label.screenOffset === undefined
  )
}

const insideLabels = new WeakMap<
  RenderLabel,
  { readonly key: string; readonly label: RenderLabel }
>()

/** CSS pixels between the text and the outline of its node. */
const INSIDE_PADDING = 4

/**
 * Limits a label to the body of its node at this zoom. The result is invisible
 * if not even a few letters fit.
 */
function fitInsideNode(
  label: RenderLabel,
  node: RenderNode,
  zoom: number,
  backgroundColor: string
): RenderLabel {
  const { style } = label
  const drawn = drawnNode(node, zoom)
  const extent = nodeExtent(drawn)
  const key = [
    zoom,
    extent.x,
    extent.y,
    paintedNodeShape(node),
    node.position.x,
    node.position.y,
    node.style.fill,
    node.style.opacity,
    backgroundColor
  ].join()
  const cached = insideLabels.get(label)
  if (cached?.key === key) return cached.label
  const lineHeight = style.lineHeight ?? style.fontSize * 1.2
  const lines = Math.min(
    style.maxLines ?? 1,
    Math.floor((2 * extent.y * zoom - 2) / lineHeight)
  )
  const width =
    lines < 1
      ? 0
      : 2 * bodyHalfWidth(drawn, (lines * lineHeight) / 2 / zoom) * zoom -
        2 * INSIDE_PADDING
  const fits = width >= style.fontSize * 2
  const result: RenderLabel = Object.freeze({
    ...label,
    layoutCenter: label.layoutCenter ?? node.position,
    style: Object.freeze({
      ...style,
      ...(fits
        ? {
            maxLines: lines,
            maxWidth: Math.min(width, style.maxWidth ?? Infinity),
            ...(style.backgroundFill === undefined
              ? { fill: insideTextColor(style.fill, node, backgroundColor) }
              : {})
          }
        : { visible: false })
    })
  })
  insideLabels.set(label, { key, label: result })
  return result
}

/** Below this many CSS pixels nobody can read the letters. */
const MIN_LETTER_PIXELS = 4

/** Draws a label in the node that was sized for it. */
function growWithNode(
  label: RenderLabel,
  node: RenderNode,
  zoom: number,
  backgroundColor: string,
  sizer: LabelSizer | null
): RenderLabel {
  const { x, y } = node.position
  const { fill, opacity } = node.style
  const key = [zoom, x, y, fill, opacity, backgroundColor].join()
  const cached = insideLabels.get(label)
  if (cached?.key === key) return cached.label
  const { style } = label
  const color =
    style.backgroundFill === undefined
      ? insideTextColor(style.fill, node, backgroundColor)
      : style.fill
  const scaled = sizer ? sizer(label) : label
  const visible = style.fontSize * zoom >= MIN_LETTER_PIXELS
  const result: RenderLabel = Object.freeze({
    ...scaled,
    layoutCenter: node.position,
    style: Object.freeze({
      ...scaled.style,
      fill: color,
      visible: style.visible && visible
    })
  })
  insideLabels.set(label, { key, label: result })
  return result
}

/** Half the width of a body over a band of this half height at its center. */
function bodyHalfWidth(node: RenderNode, halfHeight: number): number {
  const contains = (x: number) =>
    nodeContains(node, { x, y: halfHeight }) &&
    nodeContains(node, { x, y: -halfHeight })
  let low = 0,
    high = nodeExtent(node).x
  if (!contains(0)) return 0
  if (contains(high)) return high
  for (let step = 0; step < 12; step++) {
    const middle = (low + high) / 2
    if (contains(middle)) low = middle
    else high = middle
  }
  return low
}

/** Keeps a color that reads well on the node, or else takes black or white. */
function insideTextColor(
  color: string,
  node: RenderNode,
  backgroundColor: string
): string {
  const fill = parseOpaqueColor(node.style.fill)
  const text = parseOpaqueColor(color)
  if (!fill || !text) return color
  const opacity = Math.min(1, node.style.opacity)
  const behind = parseOpaqueColor(backgroundColor)
  const seen =
    opacity < 1 && behind ? interpolateOpaqueColor(behind, fill, opacity) : fill
  // Text of a dimmed node is meant to be faint.
  return contrastRatio(text, seen) >= (opacity < 1 ? 3 : 4.5)
    ? color
    : readableInk(seen)
}

export interface RenderLabelLayouts {
  readonly labels: readonly PositionedRenderLabel[]
  readonly placementReport: LabelPlacementReport | null
}

const edgeMaps = new WeakMap<object, ReadonlyMap<string, RenderEdge>>()

function renderEdgesByKey<EdgeData>(
  edges: readonly RenderEdge<EdgeData>[]
): ReadonlyMap<string, RenderEdge<EdgeData>> {
  const cached = edgeMaps.get(edges)
  if (cached) return cached as ReadonlyMap<string, RenderEdge<EdgeData>>
  const result = new Map(edges.map((edge) => [edge.key, edge]))
  if (arePreparedRecords(edges)) edgeMaps.set(edges, result)
  return result
}

const edgeLabelPresence = new WeakMap<object, boolean>()

/** Tells what is known about frozen labels, so that nobody looks at them all. */
export function rememberEdgeLabels(
  labels: readonly RenderLabel[],
  present: boolean
): void {
  edgeLabelPresence.set(labels, present)
}

/** Whether laying out these labels reads edge shapes. Node labels never do. */
export function labelsUseEdges(
  labels: readonly RenderLabel[],
  options: Pick<RenderLabelLayoutOptions, 'mode'>
): boolean {
  if (options.mode === 'placement') return true
  let present = edgeLabelPresence.get(labels)
  if (present === undefined) {
    present = labels.some((label) => label.ownerType === 'edge')
    if (arePreparedRecords(labels)) edgeLabelPresence.set(labels, present)
  }
  return present
}

/** The last result of `nameRanges` for these labels, and what it came from. */
const knownRanges = new WeakMap<
  object,
  { readonly from: readonly unknown[]; readonly zooms: Float64Array }
>()
/**
 * How far along its edge each label sits that had to leave the middle. It stays
 * there while it can, instead of jumping back and forth with every zoom.
 */
const edgeLabelShares = new WeakMap<object, Map<GraphId, number>>()
/** With more names, comparing each with every other would hold up a frame. */
const MAX_COMPARED_LABELS = 2_000
/** With more names than this, measuring all of them would do so, too. */
const MAX_RANGED_LABELS = 10_000

const EMPTY_LABEL_LAYOUTS: RenderLabelLayouts = Object.freeze({
  labels: Object.freeze([]),
  placementReport: null
})

/**
 * One measured label pipeline for drawing, collision policy and vector export.
 * For world-sized labels, measure the supplied authored font. Layout scales its
 * advances and extents to CSS pixels before computing the label bounds.
 */
export function resolveRenderLabelLayouts<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  measure: (text: string, label: RenderLabel) => LabelTextMetrics,
  options: RenderLabelLayoutOptions = {},
  geometries: ReadonlyMap<string, EdgePathGeometry> = resolveEdgeGeometries(
    snapshot
  ),
  context: LabelPlacementContext = {}
): RenderLabelLayouts {
  const gap = optionalNonNegative(options.edgeLabelGap, 'labels.edgeLabelGap')
  const mode = options.mode ?? 'automatic'
  if (mode !== 'placement' && snapshot.labels.length === 0)
    return EMPTY_LABEL_LAYOUTS
  const { width, height, zoom } = snapshot.viewport
  const { worldSize } = options
  const nodeSize =
    worldSize === undefined ? resolveNodeLabelSize(options.sizeToNode) : null
  const centeredBorderWidth = (style: RenderLabel['style']) =>
    options.worldSize === undefined ? legacyLabelBorderWidth(style) : undefined
  function orientationAndBorder(
    label: RenderLabel,
    block: LabelTextLayout,
    angle: number | undefined
  ): Pick<
    PositionedRenderLabel,
    | 'rotation'
    | 'screenExtent'
    | 'backgroundStrokeWidth'
    | 'backgroundBorderWidth'
  > {
    const centeredWidth = centeredBorderWidth(label.style)
    return {
      ...(angle === undefined ? {} : { rotation: angle }),
      backgroundStrokeWidth:
        centeredWidth ?? backgroundStrokeWidth(label, block),
      ...(centeredWidth === undefined
        ? {}
        : { backgroundBorderWidth: centeredWidth }),
      ...(angle === undefined && !centeredWidth
        ? {}
        : {
            screenExtent: rotatedLabelSize(
              {
                width: block.width + (centeredWidth ?? 0),
                height: block.height + (centeredWidth ?? 0)
              },
              angle ?? 0
            )
          })
    }
  }
  const haloWidth = (label: RenderLabel) => {
    const width = resolveLabelHaloWidth(label, options.haloWidth)
    if (options.haloWidth !== undefined) return width
    if (isInsideNode(label)) return 0
    // A thick line would show between two words, as if they were struck out.
    const line =
      label.ownerType === 'edge'
        ? edgeOwner(label.ownerKey)?.style.strokeWidth
        : 0
    return line! > 2 ? Math.max(width, Math.min(line! + 3, 8)) : width
  }
  optionalNonNegative(options.nodeGap, 'labels.nodeGap')
  let edges: ReadonlyMap<string, RenderEdge<EdgeData>> | undefined
  let nodes: ReturnType<typeof renderNodesByKey<NodeData>> | undefined
  const nodeOwner = (key: string) =>
    (nodes ??= renderNodesByKey(snapshot.nodes)).get(key)
  const edgeOwner = (key: string) =>
    (edges ??= renderEdgesByKey(snapshot.edges)).get(key)
  const sizer = worldSize
    ? worldLabelSizer(worldSize, zoom)
    : nodeSize && nodeLabelSizer(nodeSize, zoom, nodeOwner)
  let bodySizer: LabelSizer | null | undefined
  const sized = (label: RenderLabel): RenderLabel => {
    const node = isInsideNode(label) ? nodeOwner(label.ownerKey) : undefined
    if (node && label.scalesWithZoom) {
      if (bodySizer === undefined) bodySizer = worldLabelSizer({}, zoom)
      return growWithNode(
        label,
        node,
        zoom,
        snapshot.theme.backgroundColor,
        bodySizer
      )
    }
    const result = sizer ? sizer(label) : label
    return node
      ? fitInsideNode(result, node, zoom, snapshot.theme.backgroundColor)
      : result
  }
  const priorityOf = createLabelPriority(snapshot.interaction)
  // Keep authored detail labels in the default mode. Explicitly choosing the
  // automatic policy still applies the host's configured zoom and collision rules.
  const isAuthored = (label: RenderLabel) =>
    options.mode === undefined &&
    !isInsideNode(label) &&
    (label.screenOffset !== undefined ||
      label.pathAnchor !== undefined ||
      label.layoutCenter !== undefined)
  const layouts =
    mode === 'placement' ? new Map<RenderLabel, LabelTextLayout>() : undefined
  const layoutCache = (measure as LabelMeasure).layouts
  const layout = (label: WorldSizedRenderLabel) => {
    const shared = Object.isFrozen(label) ? layoutCache : undefined
    let result = layouts?.get(label) ?? shared?.get(label)
    if (!result) {
      const authored = label[AUTHORED_LABEL] ?? label
      const scale = label.style.fontSize / authored.style.fontSize
      result = layoutScaledLabelText(
        label.text,
        label.style,
        (text, style) =>
          measure(text, style ? { ...authored, style } : authored),
        scale
      )
      layouts?.set(label, result)
      shared?.set(label, result)
    }
    return result
  }
  const nodeMinZoom = options.minZoom ?? defaultNodeLabelMinZoom(options.mode)
  // Below the default limit, some names still show. An app that sets a limit
  // gets exactly that one.
  const names =
    options.minZoom === undefined && zoom < nodeMinZoom
      ? new SmallNodeNames(snapshot.viewport)
      : undefined
  // Only a view merges edges. The lookup costs time in large graphs.
  const mergedEdges = snapshot.view !== undefined && zoom < 1
  if (mode === 'placement') {
    if (sizer || snapshot.labels.some(isInsideNode))
      snapshot = { ...snapshot, labels: snapshot.labels.map(sized) }
    const byId = new Map(snapshot.labels.map((label) => [label.id, label]))
    const fixedOffset = (label: RenderLabel) =>
      label.screenOffset !== undefined &&
      label.layoutCenter === undefined &&
      !(label.ownerType === 'edge' && label.pathAnchor !== undefined)
    const placementSnapshot = snapshot.labels.some(fixedOffset)
      ? {
          ...snapshot,
          labels: snapshot.labels.map((label) => {
            if (!fixedOffset(label) || !eligible(label, true)) return label
            return {
              ...label,
              layoutCenter: screenToWorld(
                snapshot.viewport,
                anchor(label, layout(label))
              )
            }
          })
        }
      : snapshot
    const report = withOwnerFallback(
      placementSnapshot,
      byId,
      placeLabelsWithGeometry(
        placementSnapshot,
        geometries,
        (label) => layout(byId.get(label.id) ?? label),
        options,
        context,
        centeredBorderWidth
      ),
      (input, obstacles) =>
        placeLabelsWithGeometry(
          input,
          geometries,
          (label) => layout(byId.get(label.id) ?? label),
          options,
          {
            ...context,
            obstacles: [...(context.obstacles ?? []), ...obstacles]
          },
          centeredBorderWidth
        )
    )
    return Object.freeze({
      labels: Object.freeze(
        report.placements
          .filter((item) => item.status === 'placed')
          .map((item) => {
            const label = byId.get(item.id)!
            const placedLabel =
              item.fallback === 'owner'
                ? { ...label, layoutCenter: undefined }
                : label
            const block = layout(label)
            return Object.freeze({
              ...label,
              screenPoint: item.screenCenter!,
              layoutCenter: item.worldCenter!,
              ...orientationAndBorder(
                label,
                block,
                item.rotation ??
                  edgeLabelFrame(placedLabel, options, geometries)?.angle
              ),
              textLayout: block,
              haloWidth: haloWidth(label)
            })
          })
      ),
      placementReport: report
    })
  }
  function minZoomOf(label: RenderLabel): number {
    if (names && label.ownerType === 'node') return 0
    const owner =
      mergedEdges && label.ownerType === 'edge'
        ? edgeOwner(label.ownerKey)
        : undefined
    return labelMinZoom(
      label,
      owner,
      nodeMinZoom,
      options.edgeMinZoom,
      snapshot.edges.length
    )
  }
  function eligible(label: RenderLabel, zoomed: boolean): boolean {
    // The owner lookup is the slow part on large graphs, so it comes last.
    return (
      displayDetailAllowsLabel(snapshot, label) &&
      (!zoomed ||
        zoom >= minZoomOf(label) ||
        priorityOf(label) > 0 ||
        isAuthored(label)) &&
      isVisibleLabel(
        label,
        label.ownerType === 'node'
          ? nodeOwner(label.ownerKey)
          : edgeOwner(label.ownerKey),
        options
      )
    )
  }
  function nodeLabelGap(fontSize: number): number {
    return (
      options.nodeGap ??
      Math.max(NODE_LABEL_GAP.minimum, fontSize * NODE_LABEL_GAP.fontScale)
    )
  }
  function anchor(
    label: RenderLabel,
    block: LabelTextLayout,
    node?: RenderNode
  ): ScreenPoint {
    if (
      label.screenOffset !== undefined &&
      (!Number.isFinite(label.screenOffset.x) ||
        !Number.isFinite(label.screenOffset.y))
    )
      throw new RangeError('Label screen offsets must be finite.')
    if (
      label.layoutCenter === undefined &&
      label.ownerType === 'edge' &&
      label.pathAnchor !== undefined
    ) {
      const geometry = geometries.get(label.ownerKey)
      const edge = edgeOwner(label.ownerKey)
      if (geometry !== undefined && edge !== undefined) {
        const preferred = pathAnchorCandidates(
          samplePath(geometry),
          block,
          (options.placementGap ?? 4) +
            (options.collisionPadding ?? 3) +
            edge.style.strokeWidth * 5,
          label.pathAnchor,
          undefined,
          loopCenter(geometry)
        )[0]
        if (preferred !== undefined) return preferred
      }
    }
    const shape =
      label.ownerType === 'edge' && label.layoutCenter === undefined
        ? geometries.get(label.ownerKey)
        : undefined
    // Authored offsets and edgeLabelGap count from the middle of the edge.
    let point =
      shape === undefined
        ? worldToScreen(snapshot.viewport, label.layoutCenter ?? label.position)
        : gap === undefined && label.screenOffset === undefined
          ? parallelLabelPoint(shape, block, centeredBorderWidth(label.style))
          : shape.label
    if (label.ownerType === 'node' && label.layoutCenter === undefined) {
      node ??= nodeOwner(label.ownerKey)
      point = {
        x: point.x,
        y:
          point.y +
          (node
            ? reachBelow(node) * nodeZoom(node, zoom) +
              Math.max(0, nodeOutlineWidth(node, zoom)) / 2
            : 0) +
          nodeLabelGap(label.style.fontSize) +
          block.nodeAnchorOffset
      }
    }
    if (
      gap !== undefined &&
      label.ownerType === 'edge' &&
      mode !== 'placement' &&
      !label.layoutCenter &&
      !label.screenOffset &&
      !label.pathAnchor &&
      !label.style.rotation
    ) {
      const geometry = geometries.get(label.ownerKey)
      if (geometry?.kind === 'line' || geometry?.kind === 'quadratic') {
        const { source, target } = geometry
        const dx = target.x - source.x,
          dy = target.y - source.y
        const length = Math.hypot(dx, dy)
        if (length > 0) {
          // Use the outward normal at t = 1/2 for parallel curves, independent
          // of edge direction. Keep straight captions above or to the right.
          const nx = dy / length,
            ny = -dx / length
          const side =
            geometry.kind === 'quadratic'
              ? Math.sign(
                  (geometry.control.x - point.x) * nx +
                    (geometry.control.y - point.y) * ny
                ) || 1
              : ny > 0 || (ny === 0 && nx < 0)
                ? -1
                : 1
          const distance =
            gap + (Math.abs(nx) * block.width + Math.abs(ny) * block.height) / 2
          point = {
            x: point.x + nx * side * distance,
            y: point.y + ny * side * distance
          }
        }
      }
    }
    if (label.layoutCenter === undefined && label.screenOffset !== undefined)
      point = {
        x: point.x + label.screenOffset.x,
        y: point.y + label.screenOffset.y
      }
    return point
  }
  const position = (label: RenderLabel, node?: RenderNode) => {
    const block = layout(label)
    const frame =
      (isOutside(label)
        ? outsideLabelPoint(
            snapshot.viewport,
            label,
            nodeOwner(label.ownerKey),
            block,
            nodeLabelGap(label.style.fontSize)
          )
        : undefined) ?? edgeLabelFrame(label, options, geometries)
    const point = frame?.point ?? anchor(label, block, node)
    return {
      label,
      block,
      point,
      halo: haloWidth(label),
      ...orientationAndBorder(label, block, frame?.angle)
    }
  }
  const positioned = ({
    label,
    block,
    point,
    halo,
    ...frame
  }: ReturnType<typeof position>): PositionedRenderLabel =>
    Object.freeze({
      ...label,
      ...frame,
      screenPoint: Object.freeze(point),
      textLayout: block,
      haloWidth: halo
    })
  const onScreen = (
    { point: { x, y }, screenExtent, block }: ReturnType<typeof position>,
    orBelow?: boolean
  ) => {
    const extent = screenExtent ?? block
    return !(
      x + extent.width / 2 < 0 ||
      x - extent.width / 2 > width ||
      y + extent.height / 2 < 0 ||
      (y - extent.height / 2 > height && !orBelow)
    )
  }
  // Only renderers skip labels by an estimated size. Other callers may measure
  // anything, and expect every label to be measured.
  const estimate = layoutCache !== undefined
  const view = new LabelView(snapshot.viewport, {
    small: worldSize ? zoom : Math.min(1, nodeSize?.min ?? 1),
    large: worldSize ? zoom : Math.max(1, nodeSize?.max ?? 1),
    minPixels: worldSize?.minPixels ?? 0,
    maxPixels: worldSize?.maxPixels ?? Infinity,
    gap: options.nodeGap,
    minGap: NODE_LABEL_GAP.minimum,
    gapScale: NODE_LABEL_GAP.fontScale,
    inset: 4 + (worldSize?.minBackgroundStrokePixels ?? 0)
  })
  const { labels: source } = snapshot
  const visibleOnly = (measure as LabelMeasure).visibleOnly === true
  const manyLabels =
    source.length >= LARGE_GRAPH_ITEMS ? largeGraphTools() : undefined
  const sortLabels = manyLabels?.sortManyByWeight ?? sortByWeight
  const index =
    estimate && (mode === 'automatic' || visibleOnly)
      ? (manyLabels?.labelIndexOf(source, snapshot.nodes) ?? null)
      : null
  const nodeDetail = snapshot.displayDetail?.nodeLabels ?? 'all'
  const ordinaryNodes =
    nodeDetail === 'all' &&
    (mode === 'all' || names !== undefined || zoom >= nodeMinZoom)
  const active = index?.activeLabels(snapshot.interaction) ?? []

  if (mode !== 'automatic') {
    const labels: PositionedRenderLabel[] = []
    const add = (label: RenderLabel) => {
      if (!eligible(label, false)) return
      const resolved = sized(label)
      if (!resolved.style.visible) return
      const entry = position(resolved)
      if (!visibleOnly || onScreen(entry)) labels.push(positioned(entry))
    }
    if (index)
      for (const at of index.select(
        view,
        ordinaryNodes,
        [],
        [...index.rest, ...active]
      ))
        add(source[at])
    else source.forEach(add)
    return Object.freeze({
      labels: Object.freeze(labels),
      placementReport: null
    })
  }

  const clear = options.avoidNodeOverlap
  const candidates: {
    entry: ReturnType<typeof position>
    priority: number
    at: number
  }[] = []
  const plain: number[] = []
  const sort = (label: RenderLabel, at: number) => {
    if (!eligible(label, true)) return
    const priority = priorityOf(label)
    if (priority === 0) {
      plain.push(at)
      return
    }
    const resolved = sized(label)
    if (!resolved.style.visible) return
    const entry = position(resolved)
    // An active label below the viewport can still move above its node.
    if (onScreen(entry, clear && label.ownerType === 'node'))
      candidates.push({ entry, priority, at })
  }
  if (index) {
    for (const at of index.rest) sort(source[at], at)
    for (const at of active) sort(source[at], at)
  } else source.forEach(sort)
  let queue: ArrayLike<number> = plain
  if (index) queue = index.select(view, ordinaryNodes, active, plain)
  const padding = options.collisionPadding ?? 3
  const ranges = queue.length ? nameRanges() : undefined
  if (queue.length > 1) {
    const known = manyLabels?.knownLabelOrder(source, ranges, queue)
    if (known) queue = known
    else if (index)
      queue = index.byWeight(queue, source, snapshot.nodes, snapshot.edges)
    else {
      const weigh = createLabelWeights(snapshot.nodes, snapshot.edges)
      queue = sortLabels(plain, (at) => weigh(source[at]))
    }
  }
  candidates.sort((a, b) => b.priority - a.priority || a.at - b.at)
  const pathBoxes =
    options.pathLabelOverlap === 'allow' && new Set<LabelRectangle>()
  const labels: PositionedRenderLabel[] = []
  const project = createScreenProjector(snapshot.viewport)
  const collisions = new LabelCollisions(
    width,
    height,
    clear === true,
    queue.length > 500
  )
  const forEachBody = (
    visit: (box: LabelRectangle, node: RenderNode) => void
  ) => {
    for (const node of snapshot.nodes) {
      if (!node.style.visible || node.style.opacity <= 0) continue
      const point = project(node.position)
      const size = nodeExtent(node)
      // The exact stroke reach is slow, and never above the miter limit.
      const farthest =
        Math.max(size.x, size.y) * nodeZoom(node, zoom) +
        node.style.strokeWidth * 5
      if (
        point.x + farthest < 0 ||
        point.x - farthest > width ||
        point.y + farthest < 0 ||
        point.y - farthest > height
      )
        continue
      const { x, y } = nodeScreenReach(node, zoom)
      if (
        point.x + x < 0 ||
        point.x - x > width ||
        point.y + y < 0 ||
        point.y - y > height
      )
        continue
      visit(
        {
          left: point.x - x,
          right: point.x + x,
          top: point.y - y,
          bottom: point.y + y
        },
        node
      )
    }
  }
  let bodies: LabelCollisions | undefined
  const bodyBoxes = new Map<string, LabelRectangle>()
  const nodeBodies = () => {
    if (bodies) return bodies
    const boxes = (bodies = new LabelCollisions(width, height, true, false))
    forEachBody((box, node) => {
      boxes.add(box, true)
      bodyBoxes.set(node.key, box)
    })
    return boxes
  }
  // An export reads where the labels are on screen, but does not move them.
  const { base: baseLabels } = recordChanges(source)
  let shares = layoutCache && edgeLabelShares.get(baseLabels)
  if (!shares && visibleOnly && arePreparedRecords(baseLabels))
    edgeLabelShares.set(baseLabels, (shares = new Map()))
  /** The first point along its edge where a label covers no node or label. */
  const openEdgePoint = (
    entry: ReturnType<typeof position>
  ): ScreenPoint | null => {
    const { ownerKey } = entry.label
    const border = (entry.backgroundBorderWidth ?? 0) / 2
    const nodesNear = nodeBodies()
    const open = (point: ScreenPoint, own?: ReadonlySet<LabelRectangle>) =>
      !nodesNear.hits(labelCollisionBox(point, entry.block, 0, border), own) &&
      !collisions.hits(
        labelCollisionBox(point, entry.block, 0, padding + border)
      )
    const geometry = geometries.get(ownerKey)
    if (geometry === undefined) return entry.point
    const { id } = entry.label
    const kept = shares?.get(id)
    if (kept === undefined && open(entry.point)) return entry.point
    const path = samplePath(geometry)
    const lengths = pathLengths(path)
    const total = lengths[lengths.length - 1]
    // In a crowded fan the label is no longer at the middle of its edge.
    const lane = edgeLane(geometry)
    const middle =
      lane && lane.last > CROWDED
        ? entry.point
        : pathFrame(path, lengths, total / 2)
    for (const share of [kept ?? 0.5, ...EDGE_LABEL_SHARES]) {
      const { x, y } = pathFrame(path, lengths, total * share)
      const point = {
        x: entry.point.x + x - middle.x,
        y: entry.point.y + y - middle.y
      }
      if (open(point)) {
        if (visibleOnly) shares?.set(id, share)
        return point
      }
    }
    // Between close nodes the label may touch the two that it belongs to.
    const edge = edgeOwner(ownerKey)
    const own = new Set<LabelRectangle>()
    for (const key of [edge?.sourceKey, edge?.targetKey]) {
      const box = key === undefined ? undefined : bodyBoxes.get(key)
      if (box) own.add(box)
    }
    return open(entry.point, own) ? entry.point : null
  }
  /** Whether an ordinary label waits for a larger zoom, as its edge is short. */
  const lacksRoom = (label: RenderLabel): boolean => {
    if (
      zoom >= 1 ||
      label.ownerType !== 'edge' ||
      options.edgeMinZoom !== undefined ||
      priorityOf(label) > 0 ||
      isAuthored(label) ||
      (mergedEdges && isMergedEdge(edgeOwner(label.ownerKey)))
    )
      return false
    const geometry = geometries.get(label.ownerKey)
    return geometry !== undefined && !edgeHasLabelRoom(geometry, layout(label))
  }
  const boundsOf = ({
    point,
    block,
    rotation = 0,
    backgroundBorderWidth = 0
  }: ReturnType<typeof position>) =>
    labelCollisionBox(
      point,
      block,
      rotation,
      padding + backgroundBorderWidth / 2
    )
  /** Returns whether the label got a place. */
  const place = (
    entry: ReturnType<typeof position>,
    priority: number
  ): boolean => {
    const { label, rotation } = entry
    if (
      clear === undefined &&
      label.ownerType === 'edge' &&
      rotation === undefined &&
      label.layoutCenter === undefined &&
      label.screenOffset === undefined &&
      label.pathAnchor === undefined
    ) {
      const point = openEdgePoint(entry)
      if (point !== null) entry.point = point
      else if (priority <= 1) return false
    }
    let bounds = boundsOf(entry)
    const allowLegacyOverlap =
      rotation !== undefined &&
      label.style.rotation === 'along-edge' &&
      label.style.pathLabelOverlap === 'allow'
    const allowPathOverlap =
      pathBoxes !== false &&
      rotation !== undefined &&
      label.style.rotation !== 'along-edge' &&
      label.style.pathLabelOverlap === undefined
    const taken = () =>
      (clear &&
        context.clipToViewport !== false &&
        (bounds.left < 0 ||
          bounds.top < 0 ||
          bounds.right > width ||
          bounds.bottom > height)) ||
      (!allowLegacyOverlap &&
        collisions.hits(bounds, allowPathOverlap ? pathBoxes : undefined))
    const accept = () => {
      if (allowPathOverlap) pathBoxes.add(bounds)
      collisions.add(bounds, !entry.rotation)
      labels.push(positioned(entry))
      return true
    }
    // The body that `clear` keeps free is the place of an inside label.
    // A node that was sized for its label always has room for it.
    const own = isInsideNode(label) && (clear === true || label.scalesWithZoom)
    // Neighbors of an active item come in crowds, so they need free space, too.
    if (!own && !isAuthored(label) && (clear || priority <= 1) && taken()) {
      // Try the opposite side of the same active node before suppressing it.
      if (
        !clear ||
        priority === 0 ||
        label.ownerType !== 'node' ||
        label.screenOffset ||
        label.layoutCenter
      )
        return false
      if (isOutside(label)) {
        // Better below the node than not at all.
        entry = position({ ...label, outward: undefined })
        bounds = boundsOf(entry)
        if (!taken()) return accept()
      }
      const center = worldToScreen(snapshot.viewport, label.position)
      if (center.x < 0 || center.x > width || center.y < 0 || center.y > height)
        return false
      const margin = (bounds.right - bounds.left) / 2
      const x = Math.min(width - margin, Math.max(margin, entry.point.x))
      const y =
        bounds.left < 0 || bounds.right > width
          ? entry.point.y
          : 2 * center.y - entry.point.y
      entry.point = { x, y }
      bounds = boundsOf(entry)
      if (taken()) return false
    }
    return accept()
  }
  // Active labels go first, so dense bodies can never evict the selection.
  for (const { entry, priority } of candidates) place(entry, priority)
  if (clear && queue.length) forEachBody((box) => collisions.add(box, true))
  const sizes =
    layoutCache &&
    index?.measured(
      layoutCache,
      JSON.stringify([
        options.nodeGap,
        worldSize,
        nodeSize,
        (worldSize || nodeSize?.basis === 'screen') && zoom
      ])
    )
  /**
   * From which zoom on each name below its node shows, see `labelRanges`. Names
   * that grow with the zoom do not gain room by it, so they have none.
   */
  function nameRanges(): Float64Array | undefined {
    if (
      worldSize ||
      nodeSize?.basis === 'screen' ||
      source.length > MAX_RANGED_LABELS
    )
      return
    const from = [snapshot.nodes, snapshot.edges, layoutCache, options]
    const known = knownRanges.get(source)
    if (known?.from.every((value, i) => value === from[i])) return known.zooms
    const compare =
      manyLabels?.manyLabelRanges ??
      (source.length > MAX_COMPARED_LABELS ? undefined : labelRanges)
    const zooms = compare?.(
      source,
      snapshot.nodes,
      snapshot.edges,
      (label, owner) => {
        if (!isPlainNodeLabel(label) || !isVisibleLabel(label, owner, options))
          return
        const resolved = sizer ? sizer(label) : label
        const block = layout(resolved)
        const room = padding + (centeredBorderWidth(label.style) ?? 0) / 2
        return [
          label.position.x,
          label.position.y + reachBelow(owner),
          nodeLabelGap(resolved.style.fontSize) +
            block.nodeAnchorOffset +
            Math.max(0, owner.style.strokeWidth) / 2,
          block.width / 2 + room,
          block.height / 2 + room
        ]
      },
      [layoutCache, options]
    )
    if (zooms && arePreparedRecords(source))
      knownRanges.set(source, { from, zooms })
    return zooms
  }
  const fields = { values: new Float64Array(LABEL_FIELDS), from: 0 }
  const fieldsOf = (at: number) => {
    const label = source[at]
    const owner =
      estimate && isPlainNodeLabel(label)
        ? nodeOwner(label.ownerKey)
        : undefined
    return owner && readLabelFields(label, owner, fields.values, 0)
      ? fields
      : null
  }
  /** Size of the drawn node, or endless for the label of an edge. */
  const sizeAt = (at: number): number => {
    const from = at * LABEL_FIELDS
    const known = index?.values
    if (known?.[from + 2])
      return known[from + SIZE_FIELD] * fieldZoom(known, from, zoom)
    const label = source[at]
    const owner =
      label.ownerType === 'node' ? nodeOwner(label.ownerKey) : undefined
    return owner ? nodeLabelSize(owner) * nodeZoom(owner, zoom) : Infinity
  }
  const next = (from: number) =>
    collisions.nextOpen(
      view,
      queue,
      from,
      padding,
      fieldsOf,
      index?.values,
      sizes,
      (at) =>
        !(ranges && ranges[at] > zoom) &&
        (!names ||
          isAuthored(source[at]) ||
          // Next to a circle there is room for many.
          isOutside(source[at]) ||
          names.allows(sizeAt(at)))
    )
  for (let i = next(0); i < queue.length; i = next(i + 1)) {
    const at = queue[i]
    const resolved = sized(source[at])
    if (!resolved.style.visible) continue
    if (lacksRoom(resolved)) continue
    const entry = position(resolved, index?.owners[at])
    if (sizes) {
      const extent = entry.screenExtent ?? entry.block
      sizes[at * 3] = extent.width
      sizes[at * 3 + 1] = extent.height
      sizes[at * 3 + 2] =
        nodeLabelGap(entry.label.style.fontSize) + entry.block.nodeAnchorOffset
    }
    if (
      onScreen(entry) &&
      place(entry, 0) &&
      !isAuthored(source[at]) &&
      !isOutside(source[at])
    )
      names?.add(sizeAt(at))
  }
  if (clear === undefined && context.clipToViewport !== false)
    slideIntoView(labels, width)
  return Object.freeze({ labels: Object.freeze(labels), placementReport: null })
}

/** Between a name and the side of the view or its neighbor, in CSS pixels. */
const SIDE_ROOM = 4

/**
 * Moves names that the left or right side of the view would cut as far inward
 * as their neighbors allow. Which names show stays the same. A name leaves the
 * view together with its node, so it never jumps while the camera moves.
 */
function slideIntoView(labels: PositionedRenderLabel[], width: number): void {
  labels.forEach((label, i) => {
    const { x, y } = label.screenPoint
    const side = x < width / 2 ? 1 : -1
    const half = label.textLayout.width / 2 + SIDE_ROOM
    let shift = half - Math.abs(side > 0 ? x : width - x)
    if (shift <= 0 || !isPlainNodeLabel(label)) return
    for (const { screenPoint, textLayout, screenExtent } of labels) {
      const size = screenExtent ?? textLayout
      const away = (screenPoint.x - x) * side
      if (
        away > 0 &&
        Math.abs(screenPoint.y - y) <
          (size.height + label.textLayout.height) / 2 + SIDE_ROOM
      )
        shift = Math.min(shift, away - half - size.width / 2)
    }
    if (shift > 0)
      labels[i] = Object.freeze({
        ...label,
        screenPoint: Object.freeze({ x: x + shift * side, y })
      })
  })
}

/**
 * Artifact label centers (`layoutCenter`, e.g. accepted by layout repair at a
 * reference zoom) are tried first. When one is blocked at the current camera,
 * the label gets a second pass with its owner's own candidates around the
 * labels already accepted, instead of disappearing. Application screen offsets
 * stay fixed candidates.
 */
function withOwnerFallback<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  original: ReadonlyMap<GraphId, RenderLabel>,
  report: LabelPlacementReport,
  place: (
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    obstacles: readonly LabelRectangle[]
  ) => LabelPlacementReport
): LabelPlacementReport {
  const retry = new Set(
    report.placements
      .filter(
        (item) =>
          item.status === 'conflict' &&
          original.get(item.id)?.layoutCenter !== undefined
      )
      .map((item) => item.id)
  )
  if (retry.size === 0 || report.exhausted !== null) return report
  const second = place(
    {
      ...snapshot,
      labels: snapshot.labels
        .filter((label) => retry.has(label.id))
        .map((label) => ({ ...label, layoutCenter: undefined }))
    },
    report.placements.flatMap((item) =>
      item.status === 'placed' && item.bounds !== null ? [item.bounds] : []
    )
  )
  const replaced = new Map(
    second.placements.map((item) => [
      item.id,
      item.status === 'placed'
        ? Object.freeze({ ...item, fallback: 'owner' as const })
        : item
    ])
  )
  return Object.freeze({
    placements: Object.freeze(
      report.placements.map((item) => replaced.get(item.id) ?? item)
    ),
    checks: report.checks + second.checks,
    exhausted: second.exhausted
  })
}

/** Conservative non-Canvas inspection provider; not exact font metrics. */
export function estimateLabelTextMetrics(
  text: string,
  label: RenderLabel
): LabelTextMetrics {
  const units = Array.from(text).reduce(
    (total, character) =>
      total + ((character.codePointAt(0) ?? 0) <= 0xff ? 0.65 : 1),
    0
  )
  return { width: units * label.style.fontSize }
}
