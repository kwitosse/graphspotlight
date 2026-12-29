import { Deck, MapView } from '@deck.gl/core'
import { GeoJsonLayer } from '@deck.gl/layers'
import '../style.css'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapAdapter } from '@graphspotlight/adapter-maplibre/map'
import land from '../land.json'
import { locations, network, type Office } from '../network'
import { connectPage, createOverlay } from '../page'
import { createDeckHost } from './deck-host'

const container = document.querySelector<HTMLDivElement>('#map')!
const { props, connect } = createDeckHost()
const deck = new Deck({
  ...props,
  parent: container,
  views: new MapView({ repeat: true }),
  initialViewState: { longitude: 10, latitude: 35, zoom: 1 },
  // The graph needs a flat map with north at the top. Shift and arrow keys turn it.
  controller: { dragRotate: false, touchRotate: false, keyboard: false },
  layers: [
    new GeoJsonLayer({
      id: 'land',
      data: land as GeoJSON.Feature,
      getFillColor: [246, 247, 244],
      getLineColor: [159, 180, 191],
      lineWidthMinPixels: 1
    })
  ]
})

const overlay = createOverlay(container)
const adapter = createMapAdapter<Office>({ binding: locations })
const engine = createGraphEngine<Office>({
  graph: network,
  renderer: adapter.renderer
})
adapter.attach(engine, connect(deck as Deck, container))
engine.mount(overlay)
connectPage(adapter, engine, overlay)
Object.assign(window, { map: deck })
