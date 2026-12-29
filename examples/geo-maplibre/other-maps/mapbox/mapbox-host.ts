import type { Map as MapboxMap, MapMouseEvent } from 'mapbox-gl'
import type { MapHost } from '@graphspotlight/adapter-maplibre/map'

/** Connects a Mapbox GL JS map. Create it with `projection: 'mercator'` from version 2 on. */
export function mapboxHost(map: MapboxMap): MapHost {
  // The types of version 1 do not know these methods of later versions.
  const later = map as MapboxMap & {
    getProjection?(): { name: string }
    getTerrain?(): unknown
  }
  return {
    element: map.getCanvas(),
    unsupported() {
      if (map.getBearing() !== 0) return 'bearing'
      if (map.getPitch() !== 0) return 'pitch'
      if (later.getTerrain?.()) return 'terrain'
      const projection = later.getProjection?.().name ?? 'mercator'
      return projection === 'mercator' ? null : 'projection'
    },
    getCamera() {
      const { lng, lat } = map.getCenter()
      return {
        longitude: lng,
        latitude: lat,
        zoom: map.getZoom(),
        minZoom: map.getMinZoom(),
        maxZoom: map.getMaxZoom()
      }
    },
    project: ({ longitude, latitude }) => map.project([longitude, latitude]),
    unproject({ x, y }) {
      const { lng, lat } = map.unproject([x, y])
      return { longitude: lng, latitude: lat }
    },
    moveTo({ longitude, latitude, zoom, duration }) {
      const camera = { center: [longitude, latitude] as [number, number], zoom }
      if (duration) map.easeTo({ ...camera, duration })
      else map.jumpTo(camera)
    },
    fitBounds({ west, south, east, north }, options) {
      map.fitBounds([west, south, east, north], options)
    },
    stop: () => void map.stop(),
    requestFrame: () => map.triggerRepaint(),
    listen(events) {
      const click = (event: MapMouseEvent) => {
        if (!event.defaultPrevented)
          events.click(event.point, event.originalEvent)
      }
      const hover = (event: MapMouseEvent) =>
        events.hover(event.point, event.originalEvent)
      map.on('move', events.move)
      map.on('resize', events.move)
      map.on('render', events.frame)
      map.on('mouseout', events.leave)
      map.on('remove', events.remove)
      map.on('click', click)
      map.on('mousemove', hover)
      return () => {
        map.off('move', events.move)
        map.off('resize', events.move)
        map.off('render', events.frame)
        map.off('mouseout', events.leave)
        map.off('remove', events.remove)
        map.off('click', click)
        map.off('mousemove', hover)
      }
    }
  }
}
