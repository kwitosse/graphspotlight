import type { GraphEdge, GraphId } from '@graphspotlight/core'
import type {
  GraphEngine,
  GraphExtensionHandle,
  GraphViewPickResult
} from '@graphspotlight/engine'
import type { GraphRenderer, ScreenPoint } from '@graphspotlight/renderer'
import type { CanvasGraphRenderer } from '@graphspotlight/renderer'
import type { GeoInputOptions, GeoInputHandle } from './maplibre-input-types.js'
import type { GeoCluster, GeoClusteringOptions } from './maplibre-cluster.js'
import type {
  GeoCompositeExport,
  GeoCompositeExportCapability,
  GeoCompositeExportOptions,
  GeoCompositeSourceReadiness
} from './maplibre-export-types.js'
import type {
  GeoSavedModeOptions,
  GeoSavedModeHandle
} from './maplibre-saved-mode-types.js'
import type {
  GeoAnchorBinding,
  GeoAnchorLimits,
  GeoAnchorSnapshot
} from './anchors.js'

/** Public Map6.19 subset. No provider class import appears in this declaration graph. */
export interface MapLibreHost {
  readonly version: string
  on(type: GeoMapEvent, listener: () => void): unknown
  off(type: GeoMapEvent, listener: () => void): unknown
  getContainer(): HTMLElement
  getCanvas(): HTMLCanvasElement
  getCanvasContainer(): HTMLElement
  getCenter(): { readonly lng: number; readonly lat: number }
  getZoom(): number
  getMinZoom(): number
  getMaxZoom(): number
  getPitch(): number
  getBearing(): number
  getRoll(): number
  getProjection(): { readonly type?: unknown }
  getTerrain(): unknown
  getRenderWorldCopies(): boolean
  getPixelRatio(): number
  getPadding(): {
    readonly top?: number
    readonly right?: number
    readonly bottom?: number
    readonly left?: number
  }
  triggerRepaint(): void
  stop?(): unknown
  jumpTo?(
    options: {
      center: [number, number]
      zoom: number
      padding: { top: number; right: number; bottom: number; left: number }
    },
    eventData?: { readonly graphoraGeoModeIntent: object }
  ): unknown
  isStyleLoaded(): boolean | void
  /** Optional readiness signals used by composite export. */
  areTilesLoaded?(): boolean
  isMoving?(): boolean
  getStyle?(): unknown
  project(point: { lng: number; lat: number }): {
    readonly x: number
    readonly y: number
  }
  unproject(point: [number, number]): {
    readonly lng: number
    readonly lat: number
  }
  fitBounds(
    bounds: [[number, number], [number, number]],
    options?: GeoCameraOptions
  ): unknown
  easeTo(options: {
    center: [number, number]
    zoom?: number
    duration?: number
  }): unknown
}
export type GeoMapEvent =
  | 'click'
  | 'mousemove'
  | 'mouseout'
  | 'touchcancel'
  | 'move'
  | 'movestart'
  | 'moveend'
  | 'resize'
  | 'render'
  | 'idle'
  | 'styledata'
  | 'sourcedata'
  | 'styledataloading'
  | 'style.load'
  | 'webglcontextlost'
  | 'webglcontextrestored'
  | 'projectiontransition'
  | 'terrain'
  | 'remove'
  | 'error'
export interface GeoCoordinate {
  readonly longitude: number
  readonly latitude: number
}
export interface GeoCameraOptions {
  readonly padding?:
    number | { top: number; right: number; bottom: number; left: number }
  readonly maxZoom?: number
  readonly duration?: number
}
export interface GeoPresentationLimits {
  readonly maxNodes?: number
  readonly maxEdges?: number
  readonly maxLabels?: number
  readonly maxIdentityUnits?: number
  /** Points of all routes together. */
  readonly maxRoutePoints?: number
}
export interface GeoPresentationRevision {
  readonly sequence: number
  readonly activation: number
  readonly sourceVersion: number
  readonly viewId?: string
  readonly viewVersion?: number
  readonly binding: number
  readonly input: number
  readonly map: number
  readonly style: number
  readonly context: number
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
}
export interface GeoOmission {
  readonly ownerType: 'node' | 'edge' | 'label'
  readonly id: GraphId
  readonly key: string
  readonly reason:
    | 'synthetic'
    | 'endpoint-anchor'
    | 'dateline'
    | 'relationship-shape'
    | 'owner'
    | 'cluster-internal'
    | 'cluster-aggregate'
}
/** A route that cannot be used. Its edge is drawn as a straight line. */
export interface GeoRouteIssue {
  /** The edge. */
  readonly id: GraphId
  /** What is wrong and how to correct it. */
  readonly message: string
}
export interface GeoAdapterState {
  readonly status:
    | 'detached'
    | 'disabled'
    | 'waiting'
    | 'ready'
    | 'suspended'
    | 'error'
    | 'disposed'
  readonly reason: string
  readonly revision: GeoPresentationRevision | null
  readonly anchors: GeoAnchorSnapshot | null
  readonly omissions: readonly GeoOmission[]
  readonly omittedItems: number
  readonly omissionsTruncated: boolean
  /** The first 100 routes from `edgeRoute` that cannot be used. */
  readonly routeIssues: readonly GeoRouteIssue[]
  /** Presentation clusters of the published frame; empty when clustering is off. */
  readonly clusters: readonly GeoCluster[]
  readonly paintedFrames: number
  readonly initialRepaints: number
  readonly resources: Readonly<{
    mapListeners: number
    engineListeners: number
    domListeners: number
    observers: number
    roots: number
    pendingFrames: 0
  }>
}
export interface GeoPickResult<N = unknown, E = unknown> {
  readonly revision: GeoPresentationRevision
  readonly hit: GraphViewPickResult<N, E>
  readonly screenPoint: ScreenPoint
  readonly lngLat: GeoCoordinate
  readonly anchor?: GeoCoordinate
  readonly endpoints?: readonly [GeoCoordinate, GeoCoordinate]
  /** Set when a presentation cluster (or a fanned-out cluster's anchor) was hit; `hit` is then a canvas hit. */
  readonly cluster?: GeoCluster
}
export interface GeoRendererFactoryContext {
  readonly pixelRatio: () => number
}
export interface MapLibreAdapterOptions<N, E, T extends GraphRenderer<N, E>> {
  /**
   * `nearest` for a map that repeats the world to the left and right, `single`
   * for a map that shows it once. Defaults to what the map does when you attach
   * the graph.
   */
  readonly worldPolicy?: 'single' | 'nearest'
  readonly binding: GeoAnchorBinding<N>
  /**
   * The way of an edge on the map, as a list of `[longitude, latitude]` pairs
   * like the `coordinates` of a GeoJSON line. The line runs from node to node
   * along it, whichever way the list points. Nothing draws a straight line. It
   * runs once per changed edge. Call `refresh()` when its answer changes
   * without a change of the graph.
   */
  readonly edgeRoute?: (
    edge: GraphEdge<E>
  ) => readonly (readonly number[])[] | null | undefined
  readonly anchorLimits?: GeoAnchorLimits
  readonly presentationLimits?: GeoPresentationLimits
  readonly createRenderer?: (context: GeoRendererFactoryContext) => T
  readonly geoLayerIds?: readonly string[]
  /** Optional presentation clustering of nearby/identical anchors. Off by default. */
  readonly clustering?: GeoClusteringOptions
  /**
   * Optional synchronous check of the host's source readiness for composite PNG
   * export. Read evidence from the exact map and active style without changing
   * the map. Only `ready` permits capture. MapLibre's load flags alone cannot
   * establish readiness after a source error.
   */
  readonly getCompositeSourceReadiness?: (
    map: MapLibreHost
  ) => GeoCompositeSourceReadiness
}
export interface MapLibreAdapter<
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
> {
  readonly renderer: T & GraphRenderer<N, E>
  attach(
    engine: GraphEngine<N, E>,
    map: MapLibreHost,
    options?: { readonly enabled?: boolean }
  ): GraphExtensionHandle
  getState(): GeoAdapterState
  attachInput(options: GeoInputOptions<N, E>): GeoInputHandle<N, E>
  attachSavedMode(options: GeoSavedModeOptions): GeoSavedModeHandle<N, E>
  subscribe(listener: (state: GeoAdapterState) => void): () => void
  setBinding(binding: GeoAnchorBinding<N>): void
  refresh(): void
  projectGeo(coordinate: GeoCoordinate): ScreenPoint
  unprojectGeo(point: ScreenPoint): GeoCoordinate
  pickGeo(point: ScreenPoint): GeoPickResult<N, E> | null
  fitGeoBounds(
    bounds: { west: number; south: number; east: number; north: number },
    options?: GeoCameraOptions
  ): void
  focusGeo(
    target: GeoCoordinate | { nodeId: GraphId },
    options?: { zoom?: number; duration?: number }
  ): void
  /** Replace or remove (null) presentation clustering. Never moves the camera. */
  setClustering(options: GeoClusteringOptions | null): void
  /** Fit the camera to a current cluster's members (explicit user action). */
  fitGeoCluster(clusterId: string, options?: GeoCameraOptions): void
  /** Whether a composite map+graph PNG can be captured now, with the reason if not. */
  getCompositeExportCapability(): GeoCompositeExportCapability
  /**
   * Capture basemap, graph overlay and attribution of one current frame as PNG.
   * Rejects with a GeoAdapterError naming the reason; never falls back silently
   * to a graph-only image and never changes the host camera.
   */
  exportComposite(
    options?: GeoCompositeExportOptions
  ): Promise<GeoCompositeExport>
  dispose(): void
}
export class GeoAdapterError extends Error {
  constructor(
    readonly kind:
      'options' | 'state' | 'unsupported' | 'limit' | 'stale' | 'input',
    message: string,
    options?: { readonly cause?: unknown }
  ) {
    super(message, options)
    this.name = 'GeoAdapterError'
  }
}
