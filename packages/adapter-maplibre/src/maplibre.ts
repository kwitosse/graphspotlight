import type {
  CanvasGraphRenderer,
  GraphRenderer
} from '@graphspotlight/renderer'
import { createGeoAdapter } from './geo-adapter.js'
import { captureComposite, compositeOptions } from './maplibre-export.js'
import type {
  MapLibreAdapter,
  MapLibreAdapterOptions
} from './maplibre-types.js'
export * from './maplibre-types.js'
export * from './maplibre-input-types.js'
export * from './maplibre-saved-mode-types.js'
export * from './maplibre-export-types.js'
export type { GeoClusteringOptions, GeoCluster } from './maplibre-cluster.js'
export { attachGeoClusterList } from './maplibre-cluster-list.js'
export type {
  GeoClusterListHandle,
  GeoClusterListOptions
} from './maplibre-cluster-list.js'

/** One optional renderer facade, borrowing one app-owned map. No MapLibre runtime import. */
export function createMapLibreAdapter<
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
>(configuration: MapLibreAdapterOptions<N, E, T>): MapLibreAdapter<N, E, T> {
  return createGeoAdapter(configuration, { captureComposite, compositeOptions })
}
