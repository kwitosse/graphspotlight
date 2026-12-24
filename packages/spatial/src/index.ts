/**
 * 3D views for graphs with XYZ coordinates or named layers.
 *
 * @packageDocumentation
 * @experimental
 */
export type { Vec3 } from './vector.js'
export {
  attributeCoordinates,
  createSpatialScene,
  validateSpatialBinding
} from './scene.js'
export type {
  LayerSpatialBinding,
  SpatialAxes,
  SpatialAxis,
  SpatialBinding,
  SpatialBounds,
  SpatialCoordinateProvenance,
  SpatialExclusion,
  SpatialExclusionReason,
  SpatialLayerDefinition,
  SpatialScene,
  SpatialSceneEdge,
  SpatialSceneLayer,
  SpatialSceneNode,
  XyzSpatialBinding
} from './scene.js'
export { createSpatialSceneSource } from './scene-source.js'
export type { SpatialGraphSource, SpatialSceneSource } from './scene-source.js'
export {
  cameraFrame,
  defaultSpatialCamera,
  fitCamera,
  normalizeCamera,
  orbitCamera,
  panCamera,
  presetCamera,
  projectPoint,
  screenRay,
  zoomCamera
} from './camera.js'
export type {
  CameraFrame,
  ScreenProjection,
  SpatialCamera,
  SpatialProjection,
  SpatialRay,
  SpatialViewPreset,
  SpatialViewport
} from './camera.js'
export {
  pickSpatialNode,
  pickSpatialNodes,
  projectScene
} from './projection.js'
export type {
  ProjectedSpatialNode,
  ProjectedSpatialScene,
  ProjectSceneOptions,
  SpatialHit
} from './projection.js'
export {
  createSpatialRenderer,
  darkSpatialTheme,
  describeSpatialNode,
  lightSpatialTheme
} from './renderer.js'
export type {
  SpatialCapabilities,
  SpatialExportMetadata,
  SpatialWheelMode,
  SpatialFrameStats,
  SpatialLabelMode,
  SpatialRenderer,
  SpatialRendererOptions,
  SpatialTheme
} from './renderer.js'
export {
  applySpatialViewState,
  captureSpatialViewState,
  MAX_SPATIAL_VIEW_STATE_LENGTH,
  parseSpatialViewState,
  serializeSpatialViewState
} from './view-state.js'
export type {
  ApplySpatialViewStateResult,
  SpatialViewState,
  SpatialViewStateResult
} from './view-state.js'
