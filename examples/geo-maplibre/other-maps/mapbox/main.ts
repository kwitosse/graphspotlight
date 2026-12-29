import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import '../style.css'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapAdapter } from '@graphspotlight/adapter-maplibre/map'
import land from '../land.json'
import { locations, network, type Office } from '../network'
import { connectPage, createOverlay } from '../page'
import { mapboxHost } from './mapbox-host'

// Version 1 is free software and runs without an account. For version 2 or 3
// also set `mapboxgl.accessToken` and `projection: 'mercator'`.
const map = new mapboxgl.Map({
  container: 'map',
  center: [10, 35],
  zoom: 1,
  // The graph needs a flat map with north at the top.
  dragRotate: false,
  pitchWithRotate: false,
  style: {
    version: 8,
    sources: {
      land: {
        type: 'geojson',
        data: land as GeoJSON.Feature,
        attribution: 'Natural Earth'
      }
    },
    layers: [
      {
        id: 'water',
        type: 'background',
        paint: { 'background-color': '#dce7ed' }
      },
      {
        id: 'land',
        type: 'fill',
        source: 'land',
        paint: { 'fill-color': '#f6f7f4', 'fill-outline-color': '#9fb4bf' }
      }
    ]
  }
})
map.touchZoomRotate.disableRotation()

const overlay = createOverlay(map.getContainer())
const adapter = createMapAdapter<Office>({ binding: locations })
const engine = createGraphEngine<Office>({
  graph: network,
  renderer: adapter.renderer
})
adapter.attach(engine, mapboxHost(map))
engine.mount(overlay)
connectPage(adapter, engine, overlay)
Object.assign(window, { map })
