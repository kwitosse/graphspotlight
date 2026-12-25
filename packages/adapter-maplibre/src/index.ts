/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const packageName = '@graphspotlight/adapter-maplibre'
/**
 * @deprecated Read the `package.json` of the package instead.
 * @internal
 */
export const packageArea = 'adapter'
export {
  parseGeoSavedState,
  parseGeoSavedCamera,
  GeoSavedStateError
} from './saved-state.js'
export type { GeoSavedState, GeoSavedCamera } from './saved-state.js'

export {
  resolveGeoAnchors,
  GeoAnchorError,
  MERCATOR_LATITUDE_LIMIT
} from './anchors.js'
export type {
  GeoAnchorBinding,
  GeoAnchorLimits,
  GeoAnchorOptions,
  GeoAnchorOutcome,
  GeoAnchorDiagnostic,
  GeoAnchorSnapshot,
  GeoAnchorReason
} from './anchors.js'
