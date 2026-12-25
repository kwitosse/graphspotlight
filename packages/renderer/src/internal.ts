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
export { normalizeEdgeMarker, normalizeStrokeDash } from './edge-decorations.js'
export {
  createEdgeShaper,
  isZoomDependentEdge,
  zoomDependentEdges
} from './edge-geometry.js'
export { prepareEdge, prepareLabel, prepareNode } from './immutable-snapshot.js'
export { sameNodeBody } from './node-shapes.js'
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
export { resolveGraphRegionLimits } from './region-contract.js'
export { rememberLabelTokens } from './styles.js'
export { fitSceneExtents, type SceneExtentItem } from './viewport.js'
export { createWorldStrokeScaler } from './world-strokes.js'
