import { useEffect, useRef, useState } from 'react'
import { geoJSON, map as createMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Chrome, Source } from './Chrome'
import { mountLeafletGraph } from './recipes/leaflet-graph'
import source from './recipes/leaflet-graph?raw'

export default { title: 'Maps and 3D/Maps', id: 'leaflet-map' }

/** A line every five degrees, so that this story needs no map service. */
const grid = (): GeoJSON.MultiLineString => ({
  type: 'MultiLineString',
  coordinates: [
    ...Array.from({ length: 73 }, (_, index) => [
      [index * 5 - 180, -85],
      [index * 5 - 180, 85]
    ]),
    ...Array.from({ length: 35 }, (_, index) => [
      [-180, index * 5 - 85],
      [180, index * 5 - 85]
    ])
  ]
})

export const DrawOnLeaflet = {
  name: 'Draw a graph on Leaflet',
  render: function LeafletGraph() {
    const stage = useRef<HTMLDivElement>(null)
    const mounted = useRef<ReturnType<typeof mountLeafletGraph>>()
    const [status, setStatus] = useState('Select a harbor or zoom the map.')
    useEffect(() => {
      const map = createMap(stage.current!, { center: [57.5, 17], zoom: 5 })
      // Your app adds its tile layer here.
      geoJSON(grid(), {
        interactive: false,
        style: { color: '#b9cbd1', weight: 1 }
      }).addTo(map)
      mounted.current = mountLeafletGraph(map, setStatus)
      return () => {
        mounted.current?.dispose()
        map.remove()
      }
    }, [])
    return (
      <Chrome>
        <h1>Draw a graph on Leaflet</h1>
        <p>
          The map belongs to Leaflet. The graph follows it while you drag and
          zoom, and answers clicks.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            onClick={() => mounted.current?.showHarbor('Kiel')}
          >
            Go to Kiel
          </button>
        </div>
        <div
          ref={stage}
          className="catalog-preview"
          style={{
            position: 'relative',
            zIndex: 0,
            height: '360px',
            overflow: 'hidden',
            background: '#e8f0f2'
          }}
          role="region"
          aria-label="Map of harbors"
        />
        <p role="status">{status}</p>
        <Source source={source} />
      </Chrome>
    )
  }
}
