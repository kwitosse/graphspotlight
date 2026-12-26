/**
 * Helpers that the engine, the input and other renderers share. They can change in any
 * release and are not part of the public API. This package strips declarations
 * tagged as internal, so they carry the tag `hidden` here.
 *
 * @packageDocumentation
 * @hidden
 */

export { normalizeDisplayDetailOptions } from './display-detail.js'
export { createEdgeAutoPan } from './edge-auto-pan.js'
export { warnOnce } from './color-warning.js'
export {
  NodeDecorations,
  hasNodeDecorations,
  normalizeNodeBadges
} from './node-decorations.js'
export { createNodeImageCache } from './node-images.js'
export {
  normalizeEdgeMarker,
  normalizeStrokeDash,
  translucentTrim
} from './edge-decorations.js'
export {
  createEdgeShaper,
  isZoomDependentEdge,
  selfLoopExtents,
  zoomDependentEdges
} from './edge-geometry.js'
export { edgeAnchorInView } from './item-anchor.js'
export { observeFontLoads, usesFont } from './font-loads.js'
export { itemLabels } from './label-picking.js'
export { prepareEdge, prepareLabel, prepareNode } from './immutable-snapshot.js'
export { CARD_ATTRIBUTE, isCardTarget } from './node-card.js'
export {
  DEFAULT_MIN_NODE_SIZE,
  FULL_OUTLINE_SIZE,
  sameNodeBody
} from './node-shapes.js'
export {
  addIncidentEdges,
  areFewChanges,
  edgeEndPlaces,
  raiseRecords,
  recordChanges,
  recordPlaces,
  replaceRecords,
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
export { resolveGraphRegionLimits } from './region-contract.js'
export { focusFromPointer } from './pointer-focus.js'
export { denseEdgeStep } from './styles.js'
export { rememberLabelTokens } from './styles.js'
export { fitSceneExtents, type SceneExtentItem } from './viewport.js'
export { createWorldStrokeScaler } from './world-strokes.js'
export {
  sameNumbers,
  smoothRings,
  traceContours,
  traceSmoothRings,
  type ContourGrid
} from './contours.js'
