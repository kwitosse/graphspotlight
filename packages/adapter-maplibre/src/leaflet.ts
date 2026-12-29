import type {
  CanvasGraphRenderer,
  GraphRenderer,
  ScreenPoint
} from '@graphspotlight/renderer'
import { createMapAdapter } from './map.js'
import type { MapAdapter, MapAdapterOptions, MapHost } from './map-types.js'

/** The part of a Leaflet map that the adapter uses. It imports no Leaflet itself. */
interface LeafletMap {
  readonly options: { readonly crs?: { readonly code?: string } }
  getContainer(): HTMLElement
  getCenter(): { readonly lat: number; readonly lng: number }
  getZoom(): number
  getMinZoom(): number
  getMaxZoom(): number
  getPixelOrigin(): ScreenPoint
  containerPointToLayerPoint(point: [number, number]): ScreenPoint
  // Leaflet types each event on its own, so its listeners fit only `any`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(type: any, listener: (event: any) => void): unknown
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  off(type: any, listener: (event: any) => void): unknown
  setView(
    center: [number, number],
    zoom: number,
    options: { animate: boolean; reset: boolean }
  ): unknown
  flyTo(
    center: [number, number],
    zoom: number,
    options: { duration: number }
  ): unknown
  fitBounds(
    bounds: [[number, number], [number, number]],
    options: {
      paddingTopLeft: [number, number]
      paddingBottomRight: [number, number]
      maxZoom: number
      animate: boolean
      /** In seconds. */
      duration: number
    }
  ): unknown
  readonly flyToBounds: LeafletMap['fitBounds']
  stop(): unknown
}

/** Draws a graph on a Leaflet map that the app owns. */
export function createLeafletAdapter<
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
>(options: MapAdapterOptions<N, E, T>): MapAdapter<LeafletMap, N, E, T> {
  const adapter = createMapAdapter<N, E, T>(options),
    hosts = new WeakMap<LeafletMap, MapHost>()
  return Object.freeze({
    ...adapter,
    attach(engine, map, settings) {
      let host = hosts.get(map)
      if (!host) hosts.set(map, (host = leafletHost(map)))
      return adapter.attach(engine, host, settings)
    }
  } satisfies MapAdapter<LeafletMap, N, E, T>)
}

/** The world is a square with sides of 1. On screen it is `scale` wide and starts at x, y. */
interface World extends ScreenPoint {
  readonly scale: number
}
const MAX_ZOOM = 24

function leafletHost(map: LeafletMap): MapHost {
  const element = map.getContainer(),
    view = element.ownerDocument.defaultView!
  let zooming: World | null = null
  // Leaflet moves its tiles in whole pixels. Use the same origin as they do.
  const target = (): World => {
    const origin = map.getPixelOrigin(),
      layer = map.containerPointToLayerPoint([0, 0])
    return {
      scale: 256 * 2 ** map.getZoom(),
      x: -origin.x - layer.x,
      y: -origin.y - layer.y
    }
  }
  // Leaflet knows only the end of a zoom animation and leaves the way to CSS.
  // A CSS transition moves every point on a straight line, so this does too.
  const world = (): World => {
    const to = target()
    if (!zooming) return to
    const from = zooming,
      t = progress(element),
      between = (a: number, b: number) => a + (b - a) * t
    return {
      scale: between(from.scale, to.scale),
      x: between(from.x, to.x),
      y: between(from.y, to.y)
    }
  }
  // One frame asks for thousands of points of the same camera.
  let current: World | null = null
  const drawn = () => (current ??= world())
  const unproject = ({ x, y }: ScreenPoint) => {
    const { scale, x: left, y: top } = drawn()
    return {
      longitude: ((x - left) / scale) * 360 - 180,
      latitude:
        (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y - top)) / scale))) * 180) /
        Math.PI
    }
  }
  let request: (() => void) | null = null
  return {
    element,
    unsupported() {
      try {
        map.getCenter()
      } catch {
        return 'view-not-set'
      }
      return (map.options.crs?.code ?? 'EPSG:3857') === 'EPSG:3857'
        ? null
        : 'projection'
    },
    getCamera() {
      const limits = {
        minZoom: map.getMinZoom(),
        // Without tiles Leaflet has no limit.
        maxZoom: Math.min(map.getMaxZoom(), MAX_ZOOM)
      }
      if (zooming)
        return {
          ...unproject({
            x: element.clientWidth / 2,
            y: element.clientHeight / 2
          }),
          zoom: Math.log2(drawn().scale / 256),
          ...limits
        }
      const { lng, lat } = map.getCenter()
      return { longitude: lng, latitude: lat, zoom: map.getZoom(), ...limits }
    },
    project({ longitude, latitude }) {
      const { scale, x, y } = drawn(),
        sine = Math.sin((latitude * Math.PI) / 180)
      return {
        x: x + (longitude / 360 + 0.5) * scale,
        y: y + (0.5 - Math.atanh(sine) / (2 * Math.PI)) * scale
      }
    },
    unproject,
    moveTo({ longitude, latitude, zoom, duration }) {
      const center: [number, number] = [latitude, longitude]
      if (duration) map.flyTo(center, zoom, { duration: duration / 1000 })
      else map.setView(center, zoom, { animate: false, reset: true })
    },
    fitBounds({ west, south, east, north }, { padding, maxZoom, duration }) {
      map[duration ? 'flyToBounds' : 'fitBounds'](
        [
          [south, west],
          [north, east]
        ],
        {
          paddingTopLeft: [padding.left, padding.top],
          paddingBottomRight: [padding.right, padding.bottom],
          maxZoom: maxZoom ?? Infinity,
          animate: duration > 0,
          duration: duration / 1000
        }
      )
    },
    stop: () => void map.stop(),
    requestFrame: () => request?.(),
    listen(events) {
      let frame = 0
      current = null
      const draw = () => {
        current = null
        events.move()
        events.frame()
      }
      const animate = () => {
        frame = 0
        if (!zooming) return events.frame()
        draw()
        request!()
      }
      request = () => {
        frame ||= view.requestAnimationFrame(animate)
      }
      const click = (event: {
        containerPoint: ScreenPoint
        originalEvent: MouseEvent
      }) => {
        const { x, y } = event.containerPoint
        events.click({ x, y }, event.originalEvent)
      }
      // Leaflet 2 has other names for these two events, the browser has not.
      const hover = (event: MouseEvent) => {
        const { left, top } = element.getBoundingClientRect()
        events.hover(
          {
            x: event.clientX - left - element.clientLeft,
            y: event.clientY - top - element.clientTop
          },
          event
        )
      }
      const leave = () => events.leave()
      element.addEventListener('mousemove', hover)
      element.addEventListener('mouseleave', leave)
      const handlers = {
        move() {
          zooming = null
          draw()
        },
        resize: draw,
        zoomanim() {
          zooming = world()
          request!()
        },
        unload: () => events.remove(),
        click
      }
      const entries = Object.entries(handlers)
      for (const [type, handler] of entries) map.on(type, handler)
      return () => {
        view.cancelAnimationFrame(frame)
        request = zooming = current = null
        element.removeEventListener('mousemove', hover)
        element.removeEventListener('mouseleave', leave)
        for (const [type, handler] of entries) map.off(type, handler)
      }
    }
  }
}

/** How far the browser is with the zoom of Leaflet's layers, from 0 to 1. */
function progress(element: HTMLElement): number {
  for (const { effect } of element.getAnimations({ subtree: true })) {
    const { target } = effect as KeyframeEffect
    if (target?.classList.contains('leaflet-zoom-animated'))
      return effect!.getComputedTiming().progress ?? 1
  }
  return 1
}
