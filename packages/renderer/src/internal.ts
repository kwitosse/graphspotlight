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
export { normalizeEdgeMarker, normalizeStrokeDash } from './edge-decorations.js'
export { zoomDependentEdges } from './edge-geometry.js'
export { resolveGraphRegionLimits } from './region-contract.js'
export { fitSceneExtents, type SceneExtentItem } from './viewport.js'
export { createWorldStrokeScaler } from './world-strokes.js'
