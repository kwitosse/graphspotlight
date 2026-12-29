---
title: Draw a Graph on Leaflet, Mapbox, deck.gl or Any Web Map
description: Put a GraphSpotlight graph on the Leaflet map your app already has, or connect Mapbox GL JS, deck.gl or your own map with one small interface.
---

# Draw a graph on Leaflet, Mapbox, deck.gl or another map

Your app already has a map and you want your graph on it. The map stays yours, and
the graph follows each movement in the same frame.

- For Leaflet, use `createLeafletAdapter` as shown below.
- For MapLibre, use its [own adapter](maplibre-overlay.md).
- For Mapbox and deck.gl, [copy a file](#mapbox-and-deck-gl) from the examples.
- For any other map, [write one small object](#write-the-connection-for-your-own-map).

## Leaflet

```ts
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { createGraphEngine } from '@graphspotlight/engine'
import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'

interface Office {
  longitude: number
  latitude: number
}

// Add the tile layer of your app to this map.
const map = L.map('map', { center: [51, 8], zoom: 5 })

// Above the tiles and markers of Leaflet, below its buttons. Clicks go through.
const overlay = document.createElement('div')
overlay.style.cssText =
  'position:absolute;inset:0;z-index:700;pointer-events:none'
map.getContainer().append(overlay)

const adapter = createLeafletAdapter<Office>({
  binding: { id: 'offices', read: (node) => node.data }
})
const engine = createGraphEngine<Office>({
  renderer: adapter.renderer,
  graph: {
    nodes: [
      {
        id: 'hamburg',
        label: 'Hamburg',
        data: { longitude: 10, latitude: 53.55 }
      },
      {
        id: 'paris',
        label: 'Paris',
        data: { longitude: 2.35, latitude: 48.86 }
      }
    ],
    edges: [{ id: 'line', source: 'hamburg', target: 'paris' }]
  }
})
adapter.attach(engine, map)
engine.mount(overlay)

adapter.attachInput({
  surface: overlay,
  callbacks: () => ({
    onNodeClick: ({ nodeId }) => console.log('Selected', nodeId)
  })
})
```

The graph stays on its place during Leaflet's zoom animation too. When you remove
the map, call `engine.destroy()` and `adapter.dispose()` first.

In React, create the adapter in an effect with the map that `useMap()` of
react-leaflet returns. The [Storybook example](https://graphspotlight.dev/storybook/?path=/story/leaflet-map--draw-on-leaflet)
shows the graph on a Leaflet map.

## Mapbox and deck.gl

Copy the file for your library into your app:

- [mapbox-host.ts](https://github.com/kwitosse/graphspotlight/blob/main/examples/geo-maplibre/other-maps/mapbox/mapbox-host.ts)
  for Mapbox GL JS
- [deck-host.ts](https://github.com/kwitosse/graphspotlight/blob/main/examples/geo-maplibre/other-maps/deckgl/deck-host.ts)
  for deck.gl with one `MapView`

Then connect the graph:

```ts
import mapboxgl from 'mapbox-gl'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapAdapter } from '@graphspotlight/adapter-maplibre/map'
import { mapboxHost } from './mapbox-host'

interface Office {
  longitude: number
  latitude: number
}

const map = new mapboxgl.Map({
  container: 'map',
  center: [8, 51],
  zoom: 4,
  projection: 'mercator', // From version 2 on. Later versions start with a globe.
  dragRotate: false
})

// An element above the map that lets every click and gesture through.
const overlay = document.createElement('div')
overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none'
map.getContainer().append(overlay)

const adapter = createMapAdapter<Office>({
  binding: { id: 'offices', read: (node) => node.data }
})
const engine = createGraphEngine<Office>({
  renderer: adapter.renderer,
  graph: {
    nodes: [
      {
        id: 'hamburg',
        label: 'Hamburg',
        data: { longitude: 10, latitude: 53.55 }
      },
      {
        id: 'paris',
        label: 'Paris',
        data: { longitude: 2.35, latitude: 48.86 }
      }
    ],
    edges: [{ id: 'line', source: 'hamburg', target: 'paris' }]
  }
})
adapter.attach(engine, mapboxHost(map))
engine.mount(overlay)

adapter.attachInput({
  surface: overlay,
  callbacks: () => ({
    onNodeClick: ({ nodeId }) => console.log('Selected', nodeId)
  })
})
```

Every adapter on this page does the rest like on MapLibre: selection, hover, groups of near
places with `clustering`, `fitGeoBounds`, `focusGeo`, and lines that take the
short way across the date line.

## Write the connection for your own map

Implement `MapHost`. All points are CSS pixels from the top left corner of
`element`.

| Member                 | What it does                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `element`              | The element that shows the map and receives its pointer events.                                                |
| `getCamera`            | Longitude, latitude and zoom of the center, and the smallest and largest zoom.                                 |
| `project`, `unproject` | From coordinates to a point and back. Accept longitudes past 180.                                              |
| `moveTo`, `fitBounds`  | Move the camera. A `duration` of 0 moves at once.                                                              |
| `listen`               | Start to report `move`, `frame`, `click`, `hover`, `leave` and `remove`. Return a function that stops it.      |
| `requestFrame`         | Draw once more, or call `frame` in the next animation frame.                                                   |
| `unsupported`          | Optional. A short reason while the graph cannot be drawn, for example `'bearing'`. The graph hides until then. |
| `stop`                 | Optional. Ends a running movement. Saved map views need it, and a `moveTo` that moves at once.                 |

The order of two reports matters. Call `move` as soon as the camera or the size
changed, and `frame` right after the map drew that camera. The graph draws inside
`frame`, so both change on screen together. Between the two calls the graph is
hidden and answers no clicks.

The [Storybook example](https://graphspotlight.dev/storybook/?path=/story/own-map--connect-any-map)
connects a small map that has no library behind it.

## Limits

- The map must be flat, with north at the top, in Web Mercator. Turned, tilted
  and globe views hide the graph, and `adapter.getState().reason` says why.
- Exporting one image of map and graph works only with MapLibre.
- The graph is above the whole map. It cannot go between two layers of the map.
- By default each place is drawn once, in the copy of the world nearest to the
  center. Set `worldPolicy: 'single'` for a map that shows the world only once.
- The Leaflet map needs its normal projection, `EPSG:3857`.
- The browser tests run with Leaflet 1.9, with Mapbox GL JS 1.13, the last free
  version, and with deck.gl 10. Leaflet 2 is still in beta. We tried
  2.0.0-beta.6 by hand and it worked. The Mapbox file also passes the type check of Mapbox GL JS 3.37.
  It has not been run there, because that version needs an access token.
- Mapbox and its tile services have their own terms. GraphSpotlight contains no
  part of them.
