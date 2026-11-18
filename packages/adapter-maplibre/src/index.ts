export const packageName = '@graphora/adapter-maplibre'
export const packageArea = 'adapter'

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
