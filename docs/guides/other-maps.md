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

## Edges along their real route

Give an edge the route of its cable, pipe, ship or train, and it follows that
route at every zoom. Names, arrows, clicks, hover, highlights, moving dots and
exports follow it too. This works with every adapter, also on MapLibre.

```ts
import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'

interface Port {
  longitude: number
  latitude: number
}
interface Lane {
  /** `[longitude, latitude]` pairs, like the coordinates of a GeoJSON line. */
  way?: [number, number][]
}

const adapter = createLeafletAdapter<Port, Lane>({
  binding: { id: 'ports', read: (node) => node.data },
  edgeRoute: (edge) => edge.data?.way
})
```

- Leave the two nodes out of the list or keep them in, both work. The points may
  run from the target to the source.
- An edge without a route is drawn as before.
- Routes can have many thousands of points. Each zoom draws only the points that
  make a difference on screen, so moving the map stays smooth. All routes
  together may have 1,000,000 points. `presentationLimits: { maxRoutePoints }`
  raises that to at most 5,000,000. Past the limit the graph is hidden and
  `getState().reason` is `'route-point-budget'`.
- A route with a mistake is drawn as a straight line. `getState().routeIssues`
  names the edge and what is wrong.
- A route is read once per edge. If you change the list in place, call
  `adapter.refresh()`.
- Several edges with the same route lie on top of each other.

The [Storybook example](https://graphspotlight.dev/storybook/?path=/story/map-routes--follow-a-route)
shows shipping lanes, one of them across the date line.

## Mark an event on the map

`attachEventRings` draws a ring around a node or a place, and a second ring
spreads from it. For people who prefer less motion only the first ring is there.

```ts
import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'
import { attachEventRings } from '@graphspotlight/renderer'

interface Port {
  longitude: number
  latitude: number
}

const adapter = createLeafletAdapter<Port>({
  binding: { id: 'ports', read: (node) => node.data }
})

const rings = attachEventRings<Port>(adapter.renderer, {
  marks: [
    { nodeId: 'singapore' },
    { at: { longitude: -45, latitude: 43.4 }, color: '#b45309', spread: 36 }
  ],
  project: adapter.projectGeo
})

// Later:
rings.update({ marks: [] })
rings.dispose()
```

Offer a pause button when the rings move for longer than five seconds:
`rings.update({ motion: 'static' })`. The rings say nothing to a screen reader, so
name the events in your page too. Without `project` they work in a graph that is
not on a map, and `at` is then a position in the graph.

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
- Moving dots skip an edge that the edge of the world cuts in two.
- A ring around a node disappears while the node is inside a group of near places.
  Mark its place instead to keep the ring.
- The Leaflet map needs its normal projection, `EPSG:3857`.
- The browser tests run with Leaflet 1.9, with Mapbox GL JS 1.13, the last free
  version, and with deck.gl 10. Leaflet 2 is still in beta. We tried
  2.0.0-beta.6 by hand and it worked. The Mapbox file also passes the type check of Mapbox GL JS 3.37.
  It has not been run there, because that version needs an access token.
- Mapbox and its tile services have their own terms. GraphSpotlight contains no
  part of them.
