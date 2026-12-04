import type { GraphId } from '@graphspotlight/core'
import type {
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot,
  RenderSize
} from './contract.js'
import { legacyLabelBorderWidth } from './label-box.js'
import { displayDetailAllowsLabel } from './display-detail.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import {
  createLabelPriority,
  edgeLabelFrame,
  labelCollisionBox,
  labelBoxesOverlap,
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
  type LabelTextLayout,
  type LabelTextMetrics
} from './label-layout.js'
import { nodeExtent } from './node-shapes.js'
import { worldToScreen, screenToWorld, type ScreenPoint } from './viewport.js'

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
   * Total width in CSS pixels of the background-colored text halo that keeps
   * edges and outlines from running through glyphs. `0` disables it. Defaults
   * to `max(2, fontSize / 5)` on node labels and `max(3, fontSize / 3)` on edge labels.
   */
  readonly haloWidth?: number
  /**
   * CSS-pixel gap between a node's outer stroke edge and its default
   * below-node label in `all`/`automatic` modes. Reserve room here for
   * application selection/focus rings. `placement` mode uses `placementGap`.
   * Default: `max(5, fontSize * 0.4)`.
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

const NODE_LABEL_HALO = { minimum: 2, divisor: 5 }
const EDGE_LABEL_HALO = { minimum: 3, divisor: 3 }
const NODE_LABEL_GAP = { minimum: 5, fontScale: 0.4 }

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

/** Halo stroke width for a label; explicit option wins over the size default. */
export function resolveLabelHaloWidth(
  label: Pick<RenderLabel, 'style' | 'ownerType'>,
  haloWidth?: number
): number {
  if (haloWidth !== undefined) {
    if (!Number.isFinite(haloWidth) || haloWidth < 0)
      throw new RangeError('Label halo width must be finite and nonnegative.')
    return haloWidth
  }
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

function sizeNodeLabels<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  options: Required<NodeLabelSizeOptions>
): RenderSnapshot<NodeData, EdgeData> {
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  let changed = false
  const labels = snapshot.labels.map((label) => {
    if (label.ownerType !== 'node') return label
    const node = nodes.get(label.ownerKey)
    if (node === undefined) return label
    const extent = nodeExtent(node)
    const scale = Math.min(
      options.max,
      Math.max(
        options.min,
        (2 *
          Math.min(extent.x, extent.y) *
          (options.basis === 'screen' ? snapshot.viewport.zoom : 1)) /
          options.reference
      )
    )
    if (scale === 1) return label
    changed = true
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
  })
  return changed ? { ...snapshot, labels } : snapshot
}

function worldSizedLabels<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  options: WorldLabelSizeOptions
): RenderSnapshot<NodeData, EdgeData> {
  const { minPixels, maxPixels, minBackgroundStrokePixels } = options
  for (const value of [minPixels, maxPixels, minBackgroundStrokePixels])
    if (value !== undefined && (!Number.isFinite(value) || value < 0))
      throw new RangeError(
        'Label world size limits must be finite and nonnegative.'
      )
  if (
    maxPixels !== undefined &&
    (maxPixels <= 0 || maxPixels < (minPixels ?? 0))
  )
    throw new RangeError(
      'Label world size requires a positive maximum at least as large as the minimum.'
    )
  const zoom = snapshot.viewport.zoom
  if (
    zoom === 1 &&
    minPixels === undefined &&
    maxPixels === undefined &&
    minBackgroundStrokePixels === undefined
  )
    return snapshot
  const minimum = minPixels ?? 0
  const maximum = maxPixels ?? Infinity
  const minimumBorder = minBackgroundStrokePixels ?? 0
  const styles = new Map<RenderLabel['style'], RenderLabel['style']>()
  return {
    ...snapshot,
    labels: snapshot.labels.map((label) => {
      const style = label.style
      if (!style.visible || !label.text) return label
      let resolved = styles.get(style)
      if (resolved === undefined) {
        const fontSize = Math.min(
          maximum,
          Math.max(minimum, style.fontSize * zoom)
        )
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
      }
    })
  }
}
export interface RenderLabelLayouts {
  readonly labels: readonly PositionedRenderLabel[]
  readonly placementReport: LabelPlacementReport | null
}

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
  const mode = options.mode ?? 'automatic'
  if (mode !== 'placement' && snapshot.labels.length === 0)
    return EMPTY_LABEL_LAYOUTS
  if (options.worldSize !== undefined)
    snapshot = worldSizedLabels(snapshot, options.worldSize)
  else {
    const nodeSize = resolveNodeLabelSize(options.sizeToNode)
    if (nodeSize !== null) snapshot = sizeNodeLabels(snapshot, nodeSize)
  }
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
  const haloWidth = (label: RenderLabel) =>
    resolveLabelHaloWidth(label, options.haloWidth)
  if (
    options.nodeGap !== undefined &&
    (!Number.isFinite(options.nodeGap) || options.nodeGap < 0)
  )
    throw new RangeError('Node label gap must be finite and nonnegative.')
  let nodes: Map<string, RenderNode<NodeData>> | undefined
  let edges: Map<string, RenderEdge<EdgeData>> | undefined
  const nodeOwner = (key: string) => {
    if (!nodes) {
      nodes = new Map()
      for (const node of snapshot.nodes) nodes.set(node.key, node)
    }
    return nodes.get(key)
  }
  const edgeOwner = (key: string) => {
    if (!edges) {
      edges = new Map()
      for (const edge of snapshot.edges) edges.set(edge.key, edge)
    }
    return edges.get(key)
  }
  const priorityOf = createLabelPriority(snapshot.interaction)
  // Keep authored detail labels in the default mode. Explicitly choosing the
  // automatic policy still applies the host's configured zoom and collision rules.
  const isAuthored = (label: RenderLabel) =>
    options.mode === undefined &&
    (label.screenOffset !== undefined ||
      label.pathAnchor !== undefined ||
      label.layoutCenter !== undefined)
  const layouts =
    mode === 'placement' ? new Map<RenderLabel, LabelTextLayout>() : undefined
  const layout = (label: WorldSizedRenderLabel) => {
    let result = layouts?.get(label)
    if (!result) {
      const authored = label[AUTHORED_LABEL] ?? label
      const scale = label.style.fontSize / authored.style.fontSize
      result = layoutScaledLabelText(
        label.text,
        label.style,
        (text) => measure(text, authored),
        scale
      )
      layouts?.set(label, result)
    }
    return result
  }
  if (mode === 'placement') {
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
  function eligible(label: RenderLabel, zoom: boolean): boolean {
    const owner =
      label.ownerType === 'node'
        ? nodeOwner(label.ownerKey)
        : edgeOwner(label.ownerKey)
    if (
      !displayDetailAllowsLabel(snapshot, label) ||
      !isVisibleLabel(label, owner, options)
    )
      return false
    return (
      !zoom ||
      snapshot.viewport.zoom >=
        (label.ownerType === 'edge'
          ? (options.edgeMinZoom ?? 1)
          : (options.minZoom ?? 0.65)) ||
      priorityOf(label) > 0 ||
      isAuthored(label)
    )
  }
  function anchor(label: RenderLabel, block: LabelTextLayout): ScreenPoint {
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
    let point =
      label.layoutCenter !== undefined
        ? worldToScreen(snapshot.viewport, label.layoutCenter)
        : label.ownerType === 'edge'
          ? (geometries.get(label.ownerKey)?.label ??
            worldToScreen(snapshot.viewport, label.position))
          : worldToScreen(snapshot.viewport, label.position)
    if (label.ownerType === 'node' && label.layoutCenter === undefined) {
      const node = nodeOwner(label.ownerKey)
      point = {
        x: point.x,
        y:
          point.y +
          (node
            ? nodeExtent(node).y * snapshot.viewport.zoom +
              Math.max(0, node.style.strokeWidth) / 2
            : 0) +
          (options.nodeGap ??
            Math.max(
              NODE_LABEL_GAP.minimum,
              label.style.fontSize * NODE_LABEL_GAP.fontScale
            )) +
          block.nodeAnchorOffset
      }
    }
    if (label.layoutCenter === undefined && label.screenOffset !== undefined)
      point = {
        x: point.x + label.screenOffset.x,
        y: point.y + label.screenOffset.y
      }
    return point
  }
  const position = (label: RenderLabel) => {
    const block = layout(label)
    const frame = edgeLabelFrame(label, options, geometries)
    const point = frame?.point ?? anchor(label, block)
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
    rotation,
    screenExtent,
    backgroundStrokeWidth,
    backgroundBorderWidth
  }: ReturnType<typeof position>): PositionedRenderLabel =>
    Object.freeze({
      ...label,
      ...(rotation === undefined ? {} : { rotation }),
      ...(screenExtent === undefined ? {} : { screenExtent }),
      backgroundStrokeWidth,
      ...(backgroundBorderWidth === undefined ? {} : { backgroundBorderWidth }),
      screenPoint: Object.freeze(point),
      textLayout: block,
      haloWidth: halo
    })
  if (mode !== 'automatic')
    return Object.freeze({
      labels: Object.freeze(
        snapshot.labels
          .filter((label) => eligible(label, false))
          .map((label) => positioned(position(label)))
      ),
      placementReport: null
    })

  const { width, height } = snapshot.viewport
  const candidates: (ReturnType<typeof position> & { priority: number })[] = []
  for (const label of snapshot.labels) {
    if (!eligible(label, true)) continue
    const candidate = position(label)
    const extent = candidate.screenExtent ?? candidate.block
    const { x, y } = candidate.point
    if (
      x + extent.width / 2 < 0 ||
      x - extent.width / 2 > width ||
      y + extent.height / 2 < 0 ||
      y - extent.height / 2 > height
    )
      continue
    candidates.push({ ...candidate, priority: priorityOf(label) })
  }
  candidates.sort((a, b) => b.priority - a.priority)
  const rowHeight = 32
  const occupied = new Map<number, LabelRectangle[]>()
  const pathBoxes =
    options.pathLabelOverlap === 'allow' && new Set<LabelRectangle>()
  const padding = options.collisionPadding ?? 3
  const labels: PositionedRenderLabel[] = []
  candidate: for (const entry of candidates) {
    const { label, rotation, backgroundBorderWidth } = entry
    const bounds = labelCollisionBox(
      entry.point,
      entry.block,
      rotation ?? 0,
      padding + (backgroundBorderWidth ?? 0) / 2
    )
    const allowLegacyOverlap =
      rotation !== undefined &&
      label.style.rotation === 'along-edge' &&
      label.style.pathLabelOverlap === 'allow'
    const allowPathOverlap =
      pathBoxes !== false &&
      rotation !== undefined &&
      label.style.rotation !== 'along-edge' &&
      label.style.pathLabelOverlap === undefined
    const firstRow = Math.floor(Math.max(0, bounds.top) / rowHeight)
    const lastRow = Math.floor(Math.min(height, bounds.bottom) / rowHeight)
    // Only compare labels within overlapping viewport rows.
    if (!allowLegacyOverlap && entry.priority === 0 && !isAuthored(label)) {
      for (let row = firstRow; row <= lastRow; row++) {
        if (
          occupied
            .get(row)
            ?.some(
              (other) =>
                !(allowPathOverlap && pathBoxes.has(other)) &&
                labelBoxesOverlap(bounds, other)
            )
        )
          continue candidate
      }
    }
    if (allowPathOverlap) pathBoxes.add(bounds)
    for (let row = firstRow; row <= lastRow; row++) {
      const entries = occupied.get(row)
      if (entries) entries.push(bounds)
      else occupied.set(row, [bounds])
    }
    labels.push(positioned(entry))
  }
  return Object.freeze({ labels: Object.freeze(labels), placementReport: null })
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
