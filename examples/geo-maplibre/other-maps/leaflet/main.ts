import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import '../style.css'
import { createGraphEngine } from '@graphspotlight/engine'
import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'
import land from '../land.json'
import { locations, network, type Office } from '../network'
import { connectPage, createOverlay } from '../page'

const map = L.map('map', { center: [35, 10], zoom: 2 })
// Your app adds its tile layer here. This drawing needs no service. Tiles repeat
// the world on their own, shapes need a copy on each side.
for (const world of [-360, 0, 360])
  L.geoJSON(land as GeoJSON.Feature, {
    interactive: false,
    coordsToLatLng: ([longitude, latitude]) =>
      L.latLng(latitude, longitude + world),
    style: {
      color: '#9fb4bf',
      fillColor: '#f6f7f4',
      fillOpacity: 1,
      weight: 1
    },
    attribution: 'Natural Earth'
  }).addTo(map)

const overlay = createOverlay(map.getContainer())
// Above the tiles, shapes and markers of Leaflet, below its buttons.
overlay.style.zIndex = '700'

const adapter = createLeafletAdapter<Office>({ binding: locations })
const engine = createGraphEngine<Office>({
  graph: network,
  renderer: adapter.renderer
})
adapter.attach(engine, map)
engine.mount(overlay)
connectPage(adapter, engine, overlay)
Object.assign(window, { map })
