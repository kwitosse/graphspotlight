import type { GraphId } from '@graphora/core'
import type {
  GraphEngine,
  GraphExtensionHandle,
  GraphViewPickResult
} from '@graphora/engine'
import type { GraphRenderer, ScreenPoint } from '@graphora/renderer'
import type { CanvasGraphRenderer } from '@graphora/renderer'
import type { GeoInputOptions, GeoInputHandle } from './maplibre-input-types.js'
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
  | 'styledata'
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
}
export interface GeoRendererFactoryContext {
  readonly pixelRatio: () => number
}
export interface MapLibreAdapterOptions<N, E, T extends GraphRenderer<N, E>> {
  readonly worldPolicy?: 'single' | 'nearest'
  readonly binding: GeoAnchorBinding<N>
  readonly anchorLimits?: GeoAnchorLimits
  readonly presentationLimits?: GeoPresentationLimits
  readonly createRenderer?: (context: GeoRendererFactoryContext) => T
  readonly geoLayerIds?: readonly string[]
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
  dispose(): void
}
export class GeoAdapterError extends Error {
  constructor(
    readonly kind:
      'options' | 'state' | 'unsupported' | 'limit' | 'stale' | 'input',
    message: string
  ) {
    super(message)
    this.name = 'GeoAdapterError'
  }
}
