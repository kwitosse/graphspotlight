import type { GraphEngine, GraphExtensionHandle } from '@graphspotlight/engine'
import type {
  CanvasGraphRenderer,
  GraphRenderer,
  ScreenPoint
} from '@graphspotlight/renderer'
import type {
  GeoCoordinate,
  MapLibreAdapter,
  MapLibreAdapterOptions
} from './maplibre-types.js'

/** Where a map looks. The longitude goes past 180 after the map moved around the world. */
export interface MapHostCamera extends GeoCoordinate {
  readonly zoom: number
  readonly minZoom: number
  readonly maxZoom: number
}

/** What a map reports. Call `move` first and `frame` once the map shows that camera. */
export interface MapHostEvents {
  /** The camera or the size of the map changed. */
  move(): void
  /** The map drew. The graph follows in the same call, so both appear together. */
  frame(): void
  click(point: ScreenPoint, event: MouseEvent): void
  hover(point: ScreenPoint, event: MouseEvent): void
  leave(): void
  /** The app removed the map. */
  remove(): void
}

/**
 * What the adapter needs from a map: flat, north up and in Web Mercator.
 * Points are CSS pixels from the top left corner inside `element`.
 */
export interface MapHost {
  /** Shows the map and receives its pointer events. */
  readonly element: HTMLElement
  getCamera(): MapHostCamera
  project(coordinate: GeoCoordinate): ScreenPoint
  unproject(point: ScreenPoint): GeoCoordinate
  /** `duration` is in milliseconds, 0 moves at once. */
  moveTo(
    camera: GeoCoordinate & {
      readonly zoom: number
      readonly duration: number
    }
  ): void
  fitBounds(
    bounds: {
      readonly west: number
      readonly south: number
      readonly east: number
      readonly north: number
    },
    options: {
      readonly padding: {
        readonly top: number
        readonly right: number
        readonly bottom: number
        readonly left: number
      }
      readonly maxZoom?: number
      readonly duration: number
    }
  ): void
  /** Starts reporting and returns a function that stops it. */
  listen(events: MapHostEvents): () => void
  /** Asks for one `frame`, also when nothing moved. Never call `frame` from inside it. */
  requestFrame(): void
  /** Why the graph cannot be drawn now, for example because the map is rotated. */
  unsupported?(): string | null
  /** Ends a running camera movement. Saved map views need it. */
  stop?(): void
}

export type MapAdapterOptions<
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
> = Omit<MapLibreAdapterOptions<N, E, T>, 'getCompositeSourceReadiness'>

/** The MapLibre adapter without its image of map and graph. */
export interface MapAdapter<
  Host = MapHost,
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
> extends Omit<
  MapLibreAdapter<N, E, T>,
  'attach' | 'exportComposite' | 'getCompositeExportCapability'
> {
  attach(
    engine: GraphEngine<N, E>,
    map: Host,
    options?: { readonly enabled?: boolean }
  ): GraphExtensionHandle
}
