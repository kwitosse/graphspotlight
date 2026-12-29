import type {
  CanvasGraphRenderer,
  GraphRenderer
} from '@graphspotlight/renderer'
import { createGeoAdapter } from './geo-adapter.js'
import type { BridgedHost } from './maplibre-presentation.js'
import type { GeoMapEvent } from './maplibre-types.js'
import type { MapAdapter, MapAdapterOptions, MapHost } from './map-types.js'
export type * from './map-types.js'
export { GeoAdapterError } from './maplibre-types.js'
export { attachGeoClusterList } from './maplibre-cluster-list.js'

/** Draws a graph on any flat Web Mercator map that implements `MapHost`. */
export function createMapAdapter<
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
>(options: MapAdapterOptions<N, E, T>): MapAdapter<MapHost, N, E, T> {
  // Most maps repeat the world, so follow it unless the app decides otherwise.
  const { exportComposite, getCompositeExportCapability, ...adapter } =
      createGeoAdapter<N, E, T>({ worldPolicy: 'nearest', ...options }),
    bridges = new WeakMap<MapHost, BridgedHost>()
  void exportComposite
  void getCompositeExportCapability
  return Object.freeze({
    ...adapter,
    attach(engine, host, settings) {
      let bridge = bridges.get(host)
      if (!bridge) bridges.set(host, (bridge = bridgeHost(host)))
      return adapter.attach(engine, bridge, settings)
    }
  } satisfies MapAdapter<MapHost, N, E, T>)
}

/** Speaks the part of MapLibre's interface that the shared code uses. */
function bridgeHost(host: MapHost): BridgedHost {
  const { element } = host,
    listeners = new Map<GeoMapEvent, Set<(payload?: unknown) => void>>()
  let stop: (() => void) | null = null,
    intent: object | undefined,
    size = ''
  const emit = (type: GeoMapEvent, payload?: unknown) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(payload)
  }
  const pointer = (type: 'click' | 'mousemove') =>
    ((point, originalEvent) =>
      emit(type, { point, originalEvent })) satisfies Parameters<
      MapHost['listen']
    >[0]['click']
  const measure = () => `${element.clientWidth} ${element.clientHeight}`
  const camera = () => host.getCamera()
  const flat = () => 0
  return {
    version: '',
    unsupported: () => host.unsupported?.() ?? null,
    on(type, listener) {
      const set = listeners.get(type) ?? new Set()
      listeners.set(type, set.add(listener))
      if (stop) return
      size = measure()
      stop = host.listen({
        move() {
          const resized = size !== (size = measure())
          emit('move', intent)
          if (resized) emit('resize')
        },
        frame: () => emit('render'),
        click: pointer('click'),
        hover: pointer('mousemove'),
        leave: () => emit('mouseout'),
        remove: () => emit('remove')
      })
    },
    off(type, listener) {
      const set = listeners.get(type)
      set?.delete(listener)
      if (!set?.size) listeners.delete(type)
      if (listeners.size) return
      stop?.()
      stop = null
    },
    getContainer: () => element,
    getCanvas: () => element as HTMLCanvasElement,
    getCanvasContainer: () => element,
    getCenter: () => ({ lng: camera().longitude, lat: camera().latitude }),
    getZoom: () => camera().zoom,
    getMinZoom: () => camera().minZoom,
    getMaxZoom: () => camera().maxZoom,
    getPitch: flat,
    getBearing: flat,
    getRoll: flat,
    getProjection: () => ({}),
    getTerrain: () => null,
    getRenderWorldCopies: () => true,
    getPixelRatio: () =>
      element.ownerDocument.defaultView?.devicePixelRatio ?? 1,
    getPadding: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    isStyleLoaded: () => true,
    triggerRepaint: () => host.requestFrame(),
    project: ({ lng, lat }) => host.project({ longitude: lng, latitude: lat }),
    unproject([x, y]) {
      const { longitude, latitude } = host.unproject({ x, y })
      return { lng: longitude, lat: latitude }
    },
    fitBounds([[west, south], [east, north]], options) {
      // The shared code has checked and completed them.
      host.fitBounds(
        { west, south, east, north },
        options as Parameters<MapHost['fitBounds']>[1]
      )
    },
    easeTo({ center: [longitude, latitude], zoom, duration = 0 }) {
      host.moveTo({
        longitude,
        latitude,
        zoom: zoom ?? camera().zoom,
        duration
      })
    },
    ...(host.stop && {
      stop: () => host.stop!(),
      jumpTo({ center: [longitude, latitude], zoom }, event) {
        intent = event
        try {
          host.moveTo({ longitude, latitude, zoom, duration: 0 })
        } finally {
          intent = undefined
        }
      }
    })
  }
}
