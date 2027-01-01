/**
 * Helpers that the engine, the input and other renderers share. They can change in any
 * release and are not part of the public API. This package strips declarations
 * tagged as internal, so they carry the tag `hidden` here.
 *
 * @packageDocumentation
 * @hidden
 */

export { normalizeDisplayDetailOptions } from './display-detail.js'
export { setCanvasTools, type CanvasTools } from './canvas-tools.js'
export { createEdgeAutoPan } from './edge-auto-pan.js'
export { warnOnce } from './color-warning.js'
export { rejectUnknownKeys, unknownKey } from './unknown-key.js'
export {
  CanvasDecorations,
  NodeDecorations,
  decorateNode,
  hasNodeDecorations,
  iconBox as imageBox,
  nodeImageUrl,
  type DecorationTarget,
  normalizeNodeBadges
} from './node-decorations.js'
export { markerTriangles } from './marker-shapes.js'
export { edgePatternOf } from './edge-pattern.js'
export {
  edgeDrawerOf,
  type EdgeDrawer,
  type EdgeDrawing
} from './edge-drawer.js'
export { resolveEdgeDash } from './edge-decorations.js'
export { PresentationEnvironment } from './presentation-environment.js'
export { NODE_IMAGE_LIMITS } from './node-images.js'
export { readRasterSize } from './raster-size.js'
export { iconReach } from './node-icons.js'
export {
  normalizeEdgeMarker,
  normalizeStrokeDash,
  translucentTrim
} from './edge-decorations.js'
export {
  createEdgeShaper,
  isZoomDependentEdge,
  largestSizeZoom,
  renderNodesByKey,
  selfLoopExtents
} from './edge-geometry.js'
export { edgeAnchorInView } from './item-anchor.js'
export { flattenEdgePath } from './edge-paths.js'
export { edgePathBounds } from './edge-geometry.js'
export { edgePathToSvgPath } from './edge-overlays.js'
export {
  fontVersion,
  observeFontLoads,
  raiseFontVersion,
  usesFont
} from './font-loads.js'
export {
  fitNodeToLabel,
  fittedLabelStyle,
  isFittedSize,
  normalizeLabelFit
} from './fitted-nodes.js'
export {
  isOutside,
  outsideLabelFrame,
  type OutsideLabelFrame
} from './outside-labels.js'
export { drawingView } from './custom-visuals.js'
export type { CardVisual } from './card-contents.js'
export type { SleepingCards } from './sleeping-cards.js'
export type { RuleResults, RuleTools } from './rule-memory.js'
export {
  isCheckedGraph,
  LARGE_GRAPH_ITEMS,
  largeGraphTools,
  loadLargeGraphTools
} from './large-graphs.js'
export { recordedCanvases } from './recorded-canvases.js'
export { itemLabels } from './label-picking.js'
export {
  prepareEdge,
  prepareLabel,
  prepareNode,
  prepareOwnEdges,
  prepareRecords
} from './immutable-snapshot.js'
export { CARD_ATTRIBUTE, PANEL_ATTRIBUTE, isCardTarget } from './node-card.js'
export {
  DEFAULT_MIN_NODE_SIZE,
  drawnNode,
  FULL_OUTLINE_SIZE,
  largestNodeSize,
  nodeZoom,
  sameNodeBody
} from './node-shapes.js'
export {
  addEdgesOf,
  areFewChanges,
  createRecordFilter,
  edgeEndPlaces,
  raiseRecords,
  recordChanges,
  recordPlaces,
  replaceRecords,
  setEdgeEndPlaces,
  type RecordChanges
} from './record-changes.js'
export {
  colorOver,
  interpolateOpaqueColor,
  parseOpaqueColor,
  rgbPaint,
  type FilledArea,
  type OpaqueRgb
} from './opaque-color.js'
export { textDirection } from './label-layout.js'
export { drawLabels } from './label-painter.js'
export { resolveGraphRegionLimits } from './region-contract.js'
export { focusFromPointer } from './pointer-focus.js'
export { denseEdgeStep, OWN_LINE_STROKE } from './styles.js'
export { rememberLabelTokens } from './styles.js'
export { fitText } from './visual-marks.js'
export { fitSceneExtents, type SceneExtentItem } from './viewport.js'
export { createWorldStrokeScaler } from './world-strokes.js'
export {
  sameNumbers,
  smoothRings,
  traceContours,
  traceSmoothRings,
  type ContourGrid
} from './contours.js'

// Also in the root entry. The packages that every graph loads take them from
// here: esbuild and the Angular CLI put each module that the first chunk can
// reach into it, and the root entry reaches the modules that load on demand.
export { graphScreenPoint } from './surface-point.js'
export {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  exportGraphImage,
  resolveGraphItemAnchor,
  exportGraphSvg
} from './contract.js'
export { SlimCanvasGraphRenderer } from './canvas-renderer.js'
export { OnDemandCanvasGraphRenderer } from './on-demand-canvas-renderer.js'
export { createComponentRenderer } from './component-renderer.js'
export {
  GRAPHORA_STYLE_ATTRIBUTE,
  mergeInteractionRenderState,
  resolveEdgeStyle,
  renderColorScheme,
  resolveInteractionStyles,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme
} from './styles.js'
export {
  GRAPHORA_DARK_THEME,
  namesColor,
  resolveThemeOnPage
} from './themes.js'
export {
  DEFAULT_VIEWPORT_STATE,
  createViewport,
  createViewportConstraints,
  constrainViewportToBounds,
  fitWorldRectangle,
  fitBounds,
  panBy,
  screenToWorld,
  setViewport,
  worldToScreen,
  zoomAt
} from './viewport.js'
export {
  NODE_SHAPE_OUTLINES,
  nodeExtent as nodeBodyExtent,
  paintedNodeShape,
  isBuiltInNodeShape,
  isBuiltInEdgeShape
} from './node-shapes.js'
export { freezeRenderSnapshot } from './immutable-snapshot.js'
export { createHtmlNodeLayer } from './html-nodes.js'
export { createEdgeOverlayLayer } from './edge-overlays.js'
export { pickRenderLabel } from './label-picking.js'
export {
  pathAnchorCandidates,
  placeRenderLabels,
  samplePath
} from './label-placement.js'
export {
  MAX_STROKE_DASH_ENTRIES,
  strokedEdgeGeometry,
  trimsEdgeStroke
} from './edge-decorations.js'
export { HALO_OPACITY } from './item-painter.js'
export { resolveDisplayDetail } from './display-detail.js'
export {
  createGraphAnnotations,
  isNote,
  numberNotes,
  parseGraphAnnotations
} from './annotations.js'
export type { GraphPickFilter } from './contract.js'
export { readableInk } from './opaque-color.js'
export { skippedItems, type SkippedItems } from './skipped-items.js'
