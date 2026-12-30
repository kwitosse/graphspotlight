import type { GraphLayerBounds } from './layers.js'
import type { GraphSvgPrimitive } from './svg-primitives.js'
import type { DisplayDetailDecision } from './display-detail.js'
import type { GraphSvgExport, GraphSvgExportOptions } from './svg-export.js'
import type { EdgeCrossingReport } from './edge-crossings.js'
import type { EdgeFlowReport } from './edge-flow.js'
import type { StyleTransitionReport } from './style-transitions.js'
import type {
  GraphAttributes,
  GraphId,
  InternalGraphId
} from '@graphspotlight/core'

import type {
  FitBoundsOptions,
  ScreenPoint,
  ViewportSize,
  ViewportPadding,
  WorldRectangle,
  ViewportState,
  WorldPoint
} from './viewport.js'

export interface RenderedFitOptions extends FitBoundsOptions {
  /** `none` makes no room for what layers fill. Defaults to `all`. */
  readonly layers?: 'all' | 'none'
}

export interface GraphRenderer<NodeData = unknown, EdgeData = unknown> {
  readonly frame?: GraphRendererFrameCapability | undefined
  mount(container: HTMLElement): void
  unmount(): void
  destroy?(): void
  /** Engine-owned redraw scheduling for renderer extensions. */
  setInvalidationHandler?(handler: (() => void) | null): void
  resize(size: ViewportSize): void
  /**
   * Leaves out the background color on the page, so that something behind the
   * graph shows through, and keeps it for exports with `backdrop: true`. `null`
   * brings the color back.
   */
  setBackdrop?(backdrop: GraphBackdrop | null): void
  render(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    frame?: GraphRenderFrame
  ): void
  exportImage?(options?: GraphImageExportOptions): GraphImageExport
  exportSvg?(options?: GraphSvgExportOptions): GraphSvgExport
  /** Measure a fitted camera without painting or changing the current scene. */
  getRenderedFitViewport?(
    snapshot: RenderSnapshot<NodeData, EdgeData>,
    options?: RenderedFitOptions,
    panExtent?: WorldRectangle
  ): ViewportState | undefined
  /** World rectangles that layers fill, such as boxes around groups. */
  getLayerBounds?(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): readonly GraphLayerBounds[]
  /**
   * The topmost item at a point. `skip` leaves items out, to find what lies
   * beneath them. A renderer that ignores it still works, but
   * `engine.pickAll` then finds only the topmost item.
   */
  pick(
    point: ScreenPoint,
    snapshot?: RenderSnapshot<NodeData, EdgeData>,
    skip?: GraphPickFilter
  ): PickResult<NodeData, EdgeData> | null
  /** Visible native item geometry from the latest complete paint, in CSS pixels. */
  getItemAnchor?(
    item: GraphItemRef,
    viewport?: ViewportState
  ): GraphItemAnchor | undefined
  /** Painted anchor or visibility evidence. A snapshot requires the exact frame. Without one, a viewport can require matching camera geometry. */
  getItemAnchorResult?(
    item: GraphItemRef,
    snapshot?: RenderSnapshot<NodeData, EdgeData>,
    viewport?: ViewportState
  ): GraphItemAnchorResult
  /** Custom node footprints in CSS screen space; absent entries use body bounds. */
  getCustomNodeBounds?(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): ReadonlyMap<
    string,
    Readonly<{ minX: number; minY: number; maxX: number; maxY: number }>
  >
  /** Custom region-selection footprints; absent entries use custom drawing bounds. */
  getCustomNodeSelectionBounds?(
    snapshot: RenderSnapshot<NodeData, EdgeData>
  ): ReturnType<
    NonNullable<GraphRenderer<NodeData, EdgeData>['getCustomNodeBounds']>
  >
  /** The labels of an item that the last frame drew, in CSS pixels. */
  getItemLabels?(item: GraphItemRef): readonly GraphItemLabel[]
  pickLabel?(
    point: ScreenPoint,
    snapshot?: RenderSnapshot<NodeData, EdgeData>
  ): LabelPickResult<NodeData, EdgeData> | null
}

/** What lies behind the whole graph, such as a grid. */
export interface GraphBackdrop {
  /** Paints it for an exported bitmap, in CSS pixels of the viewport. */
  draw(context: CanvasRenderingContext2D, snapshot: RenderSnapshot): void
  /** Describes it for an exported SVG or PDF. */
  svg(snapshot: RenderSnapshot): readonly GraphSvgPrimitive[]
}

export interface GraphRenderFrame {
  readonly timeMs: number
}
/** Optional host-scheduled presentation animation. A new configuration may replace this object. */
export interface GraphRendererFrameCapability {
  needsFrame(): boolean
  onError(cause: unknown): void
}

export type GraphImageExportType = 'image/png' | 'image/jpeg' | 'image/webp'

/**
 * Exports the current drawing as SVG. Throws when the renderer does not support
 * it.
 */
export function exportGraphSvg(
  renderer: GraphRenderer,
  options?: GraphSvgExportOptions
): GraphSvgExport {
  if (!renderer.exportSvg)
    throw new Error('Graph SVG export is not supported by this renderer.')
  return renderer.exportSvg(options)
}

export interface GraphImageExportOptions {
  readonly type?: GraphImageExportType
  readonly quality?: number
  readonly scope?: 'viewport' | 'graph' | 'selection'
  readonly nodeIds?: readonly GraphId[]
  readonly edgeIds?: readonly GraphId[]
  /**
   * World-to-CSS scale for cropped graph/selection export; defaults to live
   * zoom. `'fit'` uses 1, or the largest smaller scale that stays within
   * `maxDimension` and `maxPixels`, so a large graph exports without an error.
   */
  readonly scale?: number | 'fit'
  readonly pixelRatio?: number
  readonly padding?: number
  readonly backgroundColor?: string
  readonly layers?: 'all' | 'none' | readonly string[]
  /**
   * Includes what lies behind the graph, such as the grid of `attachGraphGrid`.
   * Defaults to false.
   */
  readonly backdrop?: boolean
  readonly assets?: 'fallback' | 'error'
  readonly maxDimension?: number
  readonly maxPixels?: number
}

export interface GraphImageAssetFallback {
  readonly ownerType: 'node' | 'edge'
  readonly ownerId: GraphId
  readonly reason: string
  readonly assetUrl?: string
}

export interface GraphImageExport {
  readonly styleTransitions?: StyleTransitionReport
  readonly edgeFlow?: EdgeFlowReport
  readonly edgeCrossings?: EdgeCrossingReport
  /** Active layers excluded from this bitmap capture (for example HTML). */
  readonly omittedLayerIds?: readonly string[]
  readonly includedLayerIds?: readonly string[]
  /** Arbitrary Canvas layer painting clips to the graph-derived crop surface. */
  readonly unboundedLayerIds?: readonly string[]
  readonly assetFallbacks?: readonly GraphImageAssetFallback[]
  readonly scope?: 'viewport' | 'graph' | 'selection'
  readonly empty?: boolean
  readonly dataUrl: string
  readonly type: GraphImageExportType
  readonly width: number
  readonly height: number
  readonly displayWidth: number
  readonly displayHeight: number
  readonly pixelRatio: number
  readonly backgroundColor: string
}

export interface RenderSnapshot<NodeData = unknown, EdgeData = unknown> {
  readonly viewport: ViewportState
  readonly displayDetail?: DisplayDetailDecision
  readonly nodes: readonly RenderNode<NodeData>[]
  readonly edges: readonly RenderEdge<EdgeData>[]
  readonly labels: readonly RenderLabel[]
  readonly theme: ResolvedTheme
  readonly interaction: InteractionRenderState
  readonly version?: number
  readonly sourceVersion?: number
  readonly view?: RenderViewIdentity
  /** Other items than before may fade in and out instead of switching. */
  readonly blend?: boolean
}

export interface RenderViewIdentity {
  readonly id: string
  readonly version: number
}

export interface RenderNode<NodeData = unknown> {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly position: WorldPoint
  readonly radius: number
  readonly size: RenderSize
  /** Explicit engine-owned measured body; independent of source style shape. */
  readonly boundary?: 'rectangle'
  readonly label?: string
  readonly data?: NodeData
  readonly attributes: Readonly<GraphAttributes>
  readonly needsLayout: boolean
  readonly style: ResolvedNodeStyle
}

export interface RenderEdge<EdgeData = unknown> {
  /** Original source-edge identity, including grouped aggregate provenance. */
  readonly provenance?: { readonly sourceEdges: readonly RenderEdgeSource[] }
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly sourceId: GraphId
  readonly targetId: GraphId
  readonly sourceKey: InternalGraphId
  readonly targetKey: InternalGraphId
  readonly sourcePoint: WorldPoint
  readonly targetPoint: WorldPoint
  /** Optional world-space center-anchored polyline from a layout stage. */
  readonly route?: readonly WorldPoint[]
  /**
   * Optional explicit world-space attachment point at the source, for example
   * a semantic port. It replaces node-boundary clipping for that end only.
   */
  readonly sourceAnchor?: WorldPoint
  /** Optional explicit world-space attachment point at the target. */
  readonly targetAnchor?: WorldPoint
  readonly label?: string
  readonly data?: EdgeData
  readonly attributes: Readonly<GraphAttributes>
  readonly directed: boolean
  readonly style: ResolvedEdgeStyle
}

export interface RenderEdgeSource {
  readonly id: GraphId
  readonly key: InternalGraphId
}

export interface RenderLabel {
  readonly id: GraphId
  readonly ownerType: RenderItemKind
  readonly ownerId: GraphId
  readonly ownerKey: InternalGraphId
  readonly text: string
  /** Explicit measured world-space label center; visibility policy still applies. */
  readonly layoutCenter?: WorldPoint
  readonly position: WorldPoint
  /**
   * Node labels only: the way out of the picture as an angle in radians,
   * clockwise from the right. The engine takes it from the layout. A label with
   * the placement `'outside'` follows it.
   */
  readonly outward?: number
  /** Presentation offset in screen CSS pixels; explicit layoutCenter wins. */
  readonly screenOffset?: ScreenPoint
  /**
   * The sizes in the style are graph units, so the text keeps its place in a
   * node that was sized for it. Set for nodes with `fitLabel`.
   */
  readonly scalesWithZoom?: boolean
  /**
   * Edge labels only: opt-in preference relative to the rendered path's source
   * or target end. Explicit layoutCenter wins; pathAnchor wins over screenOffset.
   */
  readonly pathAnchor?: EdgeLabelPathAnchor
  readonly style: ResolvedLabelStyle
}

export type EdgeLabelPathPosition = 'source' | 'center' | 'target'
export type EdgeLabelPathSide = 'left' | 'right' | 'auto'

/** Path-relative edge label preference, measured on current rendered geometry. */
export interface EdgeLabelPathAnchor {
  readonly position: EdgeLabelPathPosition
  /**
   * CSS pixels along the rendered path between the visible end and the near
   * edge of the label block. Ignored for `center`. Default 8.
   */
  readonly distance?: number
  /** Side relative to the source-to-target direction. Default `auto`. */
  readonly side?: EdgeLabelPathSide
}

export interface RenderSize {
  readonly width: number
  readonly height: number
}

export type RenderItemKind = 'node' | 'edge'

export interface InteractionRenderState {
  readonly hoveredNodeId: GraphId | null
  readonly hoveredEdgeId: GraphId | null
  readonly selectedNodeIds: readonly GraphId[]
  readonly selectedEdgeIds: readonly GraphId[]
  readonly focusedNodeId: GraphId | null
  readonly focusedEdgeId: GraphId | null
  readonly highlightedNodeIds: readonly GraphId[]
  readonly highlightedEdgeIds: readonly GraphId[]
  readonly draggingNodeId: GraphId | null
}

export interface ResolvedTheme {
  readonly backgroundColor: string
  /**
   * Color around labels when the background is transparent, as on a map.
   * Omitted: `backgroundColor`.
   */
  readonly labelHaloColor?: string
  readonly parallelEdges?: 'offset' | 'symmetric'
  readonly node: ResolvedNodeStyle
  readonly edge: ResolvedEdgeStyle
  readonly label: ResolvedLabelStyle
  /** Labels on edges. Omitted by legacy snapshots: `label`. */
  readonly edgeLabel?: ResolvedLabelStyle
  /** Omitted: edges look the same however many there are. */
  readonly denseEdge?: DenseEdgeStyle
  /** The marker on pinned nodes. `false` or omitted: none. */
  readonly pin?: NodeBadge | false
}

/**
 * What the default edge style turns into as a graph gets more edges. It stays
 * unchanged up to 150 edges and reaches these values at 4,000. Edges with a
 * color, width, opacity, dash or marker of their own keep it, and so do active
 * edges.
 */
export interface DenseEdgeStyle {
  readonly opacity: number
  readonly arrowSize: number
}

/**
 * `ellipse`, `pill`, `triangle`, `pentagon`, `hexagon` and `octagon` stretch to
 * a node's own size, like `rounded-rect`.
 */
export type BuiltInNodeShape =
  | 'circle'
  | 'square'
  | 'diamond'
  | 'rounded-rect'
  | 'ellipse'
  | 'pill'
  | 'triangle'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
/**
 * `curve` bends around the straight line between two nodes.
 * `curve-horizontal` leaves and enters nodes at their left and right sides,
 * `curve-vertical` at their top and bottom.
 */
export type BuiltInEdgeShape =
  'line' | 'curve' | 'curve-horizontal' | 'curve-vertical'

export interface ResolvedNodeStyle {
  /** Omitted by legacy snapshots: circle. */
  readonly shape?: BuiltInNodeShape
  readonly fill: string
  readonly stroke: string
  readonly strokeWidth: number
  readonly radius: number
  readonly opacity: number
  readonly visible: boolean
  /**
   * Soft glow around the body in CSS pixels, in the stroke color. The built-in
   * hover, focus, selection and drag styles use it. Omitted: no glow.
   */
  readonly haloWidth?: number
  /**
   * Smallest width or height, whichever is larger, in CSS pixels when the
   * graph is zoomed out. The outline gets thinner on very small nodes.
   * Omitted: 4. `0` turns both off. WebGL uses less where more than 100,000
   * items would cover everything.
   */
  readonly minSize?: number
  /**
   * Largest width or height, whichever is larger, in CSS pixels when the graph
   * is zoomed in. From there on, zooming in only adds space between nodes.
   * `minSize` wins if it is larger. Nodes with a size of their own keep growing
   * with their content: cards, `fitLabel`, groups and nodes with a width and
   * height. Omitted: twice the size of the node, or no limit with an `image` or
   * a `radius` below 1. `0` means no limit.
   */
  readonly maxSize?: number
  /**
   * Icon on the body: `server`, `document`, `image`, or SVG path data on a
   * 24 x 24 grid, such as an icon of `@mdi/js`. `none` removes an icon that a
   * theme or rule sets.
   */
  readonly icon?: string
  /** Color of the icon. Omitted: black or white, whichever reads better. */
  readonly iconColor?: string
  /**
   * URL of an image on the body. The server has to allow cross-origin use.
   * If the image cannot load, the icon shows. `none` removes the image.
   */
  readonly image?: string
  /**
   * `cover` fills the whole shape, for photos. `contain` shows the complete
   * image with the fill color around it, for logos. Omitted: `cover`.
   */
  readonly imageFit?: 'cover' | 'contain'
  /** Small marks on the corners of the body. An empty list removes them. */
  readonly badges?: readonly NodeBadge[]
  /**
   * Makes the node as large as its label needs and writes the label inside.
   * The text then grows with the node when a person zooms in. `true` uses the
   * defaults of `NodeLabelFit`. A size of your own or a measured one wins.
   * Circles and diamonds become boxes, as with every node that has a size.
   */
  readonly fitLabel?: boolean | NodeLabelFit
}

/** How a node gets its size from its label, in graph units. */
export interface NodeLabelFit {
  /** Room between the text and the sides. Omitted: 12 beside and 8 above and below. */
  readonly padding?: number | { readonly x?: number; readonly y?: number }
  /**
   * Largest width of the text. Longer labels continue on the next line.
   * Omitted: `maxWidth` of the label style, or else 240.
   */
  readonly maxWidth?: number
  /**
   * Most lines of text. The last one ends with an ellipsis if there is more.
   * Omitted: `maxLines` of the label style, or else as many as it takes.
   */
  readonly maxLines?: number
  /** Smallest width of the node, so that short names get equal boxes. */
  readonly minWidth?: number
  /** Smallest height of the node. */
  readonly minHeight?: number
}

export type NodeBadgePosition =
  'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'

/** A mark on the corner of a node, with a short text or an icon or neither. */
export interface NodeBadge {
  /** Omitted: `top-right`. Badges on one corner sit next to each other. */
  readonly position?: NodeBadgePosition
  /** Text of up to eight characters. */
  readonly text?: string | number
  /** Icon as in the node style. Shows when there is no text. */
  readonly icon?: string
  /** Background color. Omitted: red. */
  readonly color?: string
  /** Color of the text or icon. Omitted: black or white. */
  readonly textColor?: string
  /** Height in graph units. Omitted: in proportion to the node, at most 24. */
  readonly size?: number
}

export interface ResolvedEdgeStyle {
  /**
   * Soft glow along both sides in CSS pixels, in the stroke color. The built-in
   * hover, focus and selection styles use it. Omitted: no glow.
   */
  readonly haloWidth?: number
  readonly strokeDash?: readonly number[]
  readonly strokeDashOffset?: number
  readonly startMarker?: ResolvedEdgeMarkerStyle
  readonly endMarker?: ResolvedEdgeMarkerStyle
  /** `curve` is the resolved alias for curved. Legacy snapshots may omit it. */
  readonly shape?: BuiltInEdgeShape
  readonly stroke: string
  readonly strokeWidth: number
  readonly opacity: number
  readonly visible: boolean
  readonly curved: boolean
  /**
   * Rounds the bends of routed edges and of edges with waypoints. The radius is
   * in world units, so it grows with the nodes when a person zooms in. It gets
   * smaller where a bend has little room. `0` draws sharp bends. Default 8.
   * Snapshots without it have sharp bends.
   */
  readonly cornerRadius?: number
  readonly arrow: RenderArrowStyle
}

export interface RenderArrowStyle {
  readonly end: boolean
  /**
   * Arrowheads at both ends, for an edge that leads both ways. This also counts
   * for edges with `directed: false`, whatever `end` says. An `endMarker` shows
   * at both ends then, unless there is a `startMarker`.
   */
  readonly both?: boolean
  /**
   * Length in CSS pixels. By default 8, and on wider lines three times the
   * stroke width, up to 24.
   */
  readonly size: number
}

/**
 * What stands at an end of an edge. The `crow-` shapes say how many rows of a
 * table the edge stands for. A `custom` shape has its own `points`.
 */
export type EdgeMarkerShape =
  | 'none'
  | 'triangle'
  | 'circle'
  | 'diamond'
  | 'bar'
  | 'open-arrow'
  | 'crow-one'
  | 'crow-many'
  | 'crow-zero-or-one'
  | 'crow-zero-or-many'
  | 'crow-one-or-many'
  | 'custom'
export interface ResolvedEdgeMarkerStyle {
  readonly shape: EdgeMarkerShape
  /** CSS pixels, independent of viewport zoom/DPR; new markers are <=4096. */
  readonly size: number
  /**
   * Only the outline, as UML draws inheritance and aggregation. For triangle,
   * circle, diamond and custom.
   */
  readonly hollow?: boolean
  /**
   * The corners of a `custom` shape, 3 to 64. Each has a distance behind the end
   * of the edge and one to the side, in lengths of `size`: `[0, 0]` is the end,
   * `[1, 0.5]` is one length behind it and half a length beside it.
   */
  readonly points?: readonly (readonly [back: number, side: number])[]
}

/** A stretch of a label text with a style of its own. */
export interface LabelPart {
  readonly text: string
  /** Omitted: as the label. */
  readonly fontWeight?: string
  /**
   * Omitted: as the label. It does not apply to faded labels, and while an
   * interaction style gives the label another background.
   */
  readonly color?: string
  /** How many times the font size of the label, from 0.25 to 4. Omitted: 1. */
  readonly size?: number
}

/** The result of `createLabelParts`. */
export interface LabelParts {
  /** The texts of all parts together. */
  readonly text: string
  readonly parts: readonly LabelPart[]
}

export interface ResolvedLabelStyle {
  /**
   * Several weights, colors and sizes in one label, from `createLabelParts`.
   * Their text is drawn instead of the label.
   */
  readonly parts?: LabelParts
  /**
   * Node labels only. `inside` centers the text in the body, cuts what does
   * not fit with an ellipsis and hides the text while the body is too small.
   * `outside` turns the text away from the middle of a circle or tree, and never
   * upside down. It needs a layout that says where outside is: the circular and
   * radial ones and dendrograms do so for the nodes at the border. All other
   * labels stay below. Omitted: `below`.
   */
  readonly placement?: 'below' | 'inside' | 'outside'
  /**
   * Labels with a higher number get their place first when space is short.
   * Omitted: 0. Among equals, larger nodes and then nodes with more edges win.
   */
  readonly priority?: number
  /** Text advance width in CSS pixels; glyph overhang can extend beyond it. */
  readonly maxWidth?: number
  readonly maxLines?: number
  readonly lineHeight?: number
  readonly ellipsis?: string
  /** Omitted: the direction of the first letter in the text. */
  readonly direction?: 'ltr' | 'rtl'
  /** Per-edge orientation. Along-edge uses the midpoint and +90° on vertical paths. */
  readonly rotation?: 'none' | 'along-edge'
  /** Alpha.2 per-label policy for an along-edge label crossing other labels. */
  readonly pathLabelOverlap?: 'avoid' | 'allow'
  /** Color of the backing border. */
  readonly backgroundStroke?: string
  /** Backing border width. A specified width centers a screen-sized border. World-sized labels draw it inside. Zero hides the border. */
  readonly backgroundStrokeWidth?: number
  readonly backgroundFill?: string
  readonly backgroundPadding?: number
  /** Insets for individual sides of the label backing. Omitted sides use backgroundPadding. */
  readonly backgroundInsets?: Partial<ViewportPadding>
  readonly fill: string
  readonly fontFamily: string
  readonly fontSize: number
  readonly fontWeight: string
  readonly visible: boolean
}

export interface GraphItemRef {
  readonly type: RenderItemKind
  readonly id: GraphId
}

/**
 * True for the nodes and edges that a pick leaves out.
 *
 * @inline
 */
export type GraphPickFilter = (type: RenderItemKind, key: string) => boolean

/** A menu or tooltip landmark in visible viewport CSS pixels. */
export type GraphItemAnchor =
  | {
      readonly type: 'node'
      readonly bounds: {
        readonly left: number
        readonly top: number
        readonly right: number
        readonly bottom: number
      }
    }
  | {
      readonly type: 'edge'
      readonly source: ScreenPoint
      readonly target: ScreenPoint
      readonly midpoint: ScreenPoint
    }

/** A label on screen, in visible viewport CSS pixels. */
export interface GraphItemLabel {
  readonly text: string
  /** False when the text is shortened or the edge of the graph cuts it off. */
  readonly complete: boolean
  readonly bounds: {
    readonly left: number
    readonly top: number
    readonly right: number
    readonly bottom: number
  }
}

/** The painted anchor, a proven absence of paint, or an unavailable determination. */
export type GraphItemAnchorResult =
  | { readonly status: 'visible'; readonly anchor: GraphItemAnchor }
  | { readonly status: 'hidden' }
  | { readonly status: 'unknown' }

/** Resolve an item anchor from either renderer capability in CSS viewport pixels. */
export function resolveGraphItemAnchor<NodeData, EdgeData>(
  renderer: Pick<
    GraphRenderer<NodeData, EdgeData>,
    'getItemAnchorResult' | 'getItemAnchor'
  >,
  item: GraphItemRef,
  viewport: ViewportState,
  snapshot?: RenderSnapshot<NodeData, EdgeData>
): GraphItemAnchorResult {
  const result = renderer.getItemAnchorResult?.(item, snapshot, viewport)
  if (
    result?.status === 'hidden' ||
    (result?.status === 'visible' && result.anchor.type === item.type)
  )
    return result
  const anchor = renderer.getItemAnchor?.(item, viewport)
  return anchor?.type === item.type
    ? { status: 'visible', anchor }
    : { status: 'unknown' }
}

export type PickResult<NodeData = unknown, EdgeData = unknown> =
  | NodePickResult<NodeData>
  | EdgePickResult<EdgeData>
  | CanvasPickResult
  | MissPickResult

export interface PickResultBase {
  readonly screenPoint: ScreenPoint
  readonly worldPoint: WorldPoint
  readonly distance?: number
}

export interface NodePickResult<NodeData = unknown> extends PickResultBase {
  readonly label?: LabelHit
  readonly type: 'node'
  readonly nodeId: GraphId
  readonly node: RenderNode<NodeData>
}

export interface EdgePickResult<EdgeData = unknown> extends PickResultBase {
  readonly label?: LabelHit
  readonly type: 'edge'
  readonly edgeId: GraphId
  readonly edge: RenderEdge<EdgeData>
}

export interface CanvasPickResult extends PickResultBase {
  readonly type: 'canvas'
}

export interface MissPickResult extends PickResultBase {
  readonly type: 'miss'
}

export interface LabelHit extends RenderLabel {
  readonly bounds: {
    readonly left: number
    readonly right: number
    readonly top: number
    readonly bottom: number
  }
  readonly screenCenter: ScreenPoint
}
export type LabelPickResult<NodeData = unknown, EdgeData = unknown> = (
  NodePickResult<NodeData> | EdgePickResult<EdgeData>
) & { readonly label: LabelHit }

/**
 * Exports the current drawing as a bitmap image. Throws when the renderer does
 * not support it.
 */
export function exportGraphImage(
  renderer: Pick<GraphRenderer, 'exportImage'>,
  options?: GraphImageExportOptions
): GraphImageExport {
  if (typeof renderer.exportImage !== 'function') {
    throw new Error('Graph image export is not supported by this renderer.')
  }

  return renderer.exportImage(options)
}

/** The light theme that renderers use when you pass none. */
export const DEFAULT_RENDER_THEME: ResolvedTheme = Object.freeze({
  backgroundColor: '#ffffff',
  node: Object.freeze({
    shape: 'circle',
    fill: '#3f63f2',
    // The background color, so that nodes on top of each other stay apart.
    stroke: '#ffffff',
    strokeWidth: 1.5,
    radius: 16,
    opacity: 1,
    visible: true
  }),
  edge: Object.freeze({
    shape: 'line',
    stroke: '#7b879a',
    strokeWidth: 1.25,
    opacity: 1,
    visible: true,
    curved: false,
    cornerRadius: 8,
    arrow: Object.freeze({
      end: true,
      size: 8
    })
  }),
  label: Object.freeze({
    fill: '#1e293b',
    fontFamily: 'system-ui, sans-serif',
    fontSize: 12,
    fontWeight: '500',
    visible: true
  }),
  edgeLabel: Object.freeze({
    fill: '#526077',
    fontFamily: 'system-ui, sans-serif',
    fontSize: 11,
    fontWeight: '500',
    visible: true
  }),
  denseEdge: Object.freeze({ opacity: 0.2, arrowSize: 4 }),
  pin: Object.freeze({
    position: 'top-left',
    icon: 'M8 2h8v2l-1.5 1.5v5L18 14v2h-5v5l-1 2-1-2v-5H6v-2l3.5-3.5v-5L8 4z',
    color: '#1e293b',
    size: 16
  })
})

/**
 * Interaction state with nothing hovered, selected, focused, highlighted or
 * dragged.
 */
export const DEFAULT_INTERACTION_RENDER_STATE: InteractionRenderState =
  Object.freeze({
    hoveredNodeId: null,
    hoveredEdgeId: null,
    selectedNodeIds: Object.freeze([]),
    selectedEdgeIds: Object.freeze([]),
    focusedNodeId: null,
    focusedEdgeId: null,
    highlightedNodeIds: Object.freeze([]),
    highlightedEdgeIds: Object.freeze([]),
    draggingNodeId: null
  })
