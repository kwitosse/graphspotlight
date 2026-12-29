import { useEffect, useRef, useState } from 'react'
import { geoJSON, latLng, map as createMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'
// Made from Natural Earth, which is in the public domain.
import land from '../../../examples/geo-maplibre/other-maps/land.json'
import { Chrome, Source } from './Chrome'
import { mountShippingRoutes } from './recipes/shipping-routes'
import source from './recipes/shipping-routes?raw'

export default { title: 'Maps and 3D/Maps', id: 'map-routes' }

export const FollowARoute = {
  name: 'Draw edges along their real route',
  render: function ShippingRoutes() {
    const stage = useRef<HTMLDivElement>(null)
    const mounted = useRef<ReturnType<typeof mountShippingRoutes>>()
    const [moving, setMoving] = useState(true)
    const [status, setStatus] = useState('Select a lane or zoom the map.')
    useEffect(() => {
      const map = createMap(stage.current!, {
        center: [18, 20],
        zoom: 1.5,
        zoomSnap: 0.25
      })
      // Your app adds its tile layer here. Tiles repeat the world on their own.
      for (const world of [-360, 0, 360])
        geoJSON(land as GeoJSON.Feature, {
          interactive: false,
          coordsToLatLng: ([longitude, latitude]) =>
            latLng(latitude, longitude + world),
          style: {
            color: '#c3ced1',
            fillColor: '#f7f7f3',
            fillOpacity: 1,
            weight: 1
          }
        }).addTo(map)
      mounted.current = mountShippingRoutes(map, setStatus)
      return () => {
        mounted.current?.dispose()
        map.remove()
      }
    }, [])
    return (
      <Chrome>
        <h1>Draw edges along their real route</h1>
        <p>
          Each lane is one edge with a list of coordinates. Names, arrows and
          clicks follow it at every zoom. The rings mark events.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => mounted.current?.showSuez()}>
            Go to the Suez Canal
          </button>
          <button
            type="button"
            aria-pressed={!moving}
            onClick={() => {
              mounted.current?.setMoving(!moving)
              setMoving(!moving)
            }}
          >
            Pause the rings
          </button>
        </div>
        <div
          ref={stage}
          className="catalog-preview"
          style={{
            marginTop: '12px',
            position: 'relative',
            zIndex: 0,
            height: '440px',
            overflow: 'hidden',
            background: '#dfeaee'
          }}
          role="region"
          aria-label="Map of shipping lanes"
        />
        <p role="status">{status}</p>
        <ul>
          <li>Singapore: ships wait two days for a berth.</li>
          <li>Atlantic lane: storm at 43° north, 45° west.</li>
        </ul>
        <Source source={source} />
      </Chrome>
    )
  }
}
