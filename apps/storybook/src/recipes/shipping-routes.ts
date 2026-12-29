import type { Map as LeafletMap } from 'leaflet'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachEventRings } from '@graphspotlight/renderer'
import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'

interface Port {
  longitude: number
  latitude: number
}
interface Lane {
  /** `[longitude, latitude]` pairs, like the coordinates of a GeoJSON line. */
  way: [number, number][]
}
const port = (id: string, longitude: number, latitude: number) => ({
  id,
  label: id,
  data: { longitude, latitude }
})
const lane = (
  source: string,
  target: string,
  label: string,
  way: Lane['way']
) => ({ id: label, source, target, label, directed: true, data: { way } })

// Simplified by hand. Your app would load routes with many more points.
const channel: Lane['way'] = [
  [3.2, 51.8],
  [1.5, 51],
  [-1.5, 50],
  [-5.8, 48.9]
]
const malacca: Lane['way'] = [
  [102.3, 1.8],
  [100.6, 3],
  [98, 5.4],
  [95, 6.2]
]

/** Draws shipping lanes on `map`, which can be any `L.map(...)` of your app. */
export function mountShippingRoutes(
  map: LeafletMap,
  report: (text: string) => void
) {
  const container = map.getContainer()
  const overlay = container.ownerDocument.createElement('div')
  // Above the tiles and markers of Leaflet, below its buttons.
  overlay.style.cssText =
    'position:absolute;inset:0;z-index:700;pointer-events:none'
  container.append(overlay)

  const adapter = createLeafletAdapter<Port, Lane>({
    binding: { id: 'ports', read: (node) => node.data },
    // Each edge follows its own list of coordinates.
    edgeRoute: (edge) => edge.data?.way,
    // This page has short routes. The default allows a million points.
    presentationLimits: { maxRoutePoints: 100_000 }
  })
  // A route with a mistake is drawn as a straight line. Say so.
  const unsubscribe = adapter.subscribe(({ routeIssues }) => {
    for (const { id, message } of routeIssues) report(`${id}: ${message}`)
  })
  const engine = createGraphEngine<Port, Lane>({
    renderer: adapter.renderer,
    theme: {
      node: { radius: 7 },
      edge: { stroke: '#2f6f8f', strokeWidth: 2 }
    },
    graph: {
      nodes: [
        port('Rotterdam', 4.1, 51.95),
        port('New York', -74, 40.5),
        port('Los Angeles', -118.3, 33.7),
        port('Santos', -46.3, -24),
        port('Singapore', 103.8, 1.2),
        port('Shanghai', 122, 31.2)
      ],
      edges: [
        lane('Rotterdam', 'Singapore', 'Suez lane', [
          ...channel,
          [-9.9, 43.8],
          [-9.9, 38.4],
          [-8.8, 36.6],
          [-5.6, 35.95],
          [-1.8, 36.3],
          [4, 37.7],
          [10.7, 37.8],
          [12, 36.8],
          [16, 35.5],
          [24, 34.2],
          [29, 32.6],
          [32.4, 31.4],
          [32.6, 29.7],
          [34.2, 27.3],
          [37, 22.5],
          [39.5, 18.5],
          [42.4, 14],
          [43.3, 12.5],
          [45, 12],
          [51.5, 12.8],
          [60, 11],
          [72, 7.5],
          [80.5, 5.6],
          [88, 5.9],
          ...[...malacca].reverse()
        ]),
        lane('Singapore', 'Shanghai', 'China Sea lane', [
          [104.6, 1.6],
          [107, 5],
          [110, 9],
          [112.3, 13],
          [114.8, 18],
          [117.8, 21.8],
          [119.9, 24.4],
          [122.3, 27.8],
          [123, 30.3]
        ]),
        lane('Shanghai', 'Los Angeles', 'Pacific lane', [
          [126, 30.8],
          [130.4, 30.2],
          [136, 32.5],
          [142, 35],
          [155, 40],
          [168, 43.2],
          // On from here past the date line.
          [-178, 44.6],
          [-160, 44.4],
          [-145, 42],
          [-130, 37.4],
          [-121, 34]
        ]),
        lane('Rotterdam', 'New York', 'Atlantic lane', [
          ...channel,
          [-15, 48.8],
          [-30, 46.8],
          [-45, 43.4],
          [-58, 41.2],
          [-69, 40.3]
        ]),
        lane('New York', 'Los Angeles', 'Panama lane', [
          [-73.4, 37],
          [-73.6, 30],
          [-74.2, 24.5],
          [-74, 20.2],
          [-75.4, 17],
          [-78.6, 11.5],
          [-79.8, 9.4],
          [-79.5, 8.6],
          [-80, 6.9],
          [-84, 7],
          [-93, 12.5],
          [-101, 16],
          [-106.5, 19.5],
          [-111, 23],
          [-115.5, 28.5],
          [-117.8, 32.5]
        ]),
        lane('Santos', 'Rotterdam', 'Brazil lane', [
          [-41, -23.6],
          [-38, -18],
          [-34, -8],
          [-31, 0],
          [-25, 10],
          [-19, 19],
          [-15.5, 28],
          [-11.5, 38],
          [-9.9, 43.8],
          ...[...channel].reverse()
        ]),
        lane('Singapore', 'Santos', 'Cape lane', [
          ...malacca,
          [90, 2],
          [72, -12],
          [56, -24.5],
          [40, -32],
          [28, -34.6],
          [18, -35.4],
          [2, -33],
          [-20, -29.5],
          [-38, -26]
        ])
      ]
    }
  })
  adapter.attach(engine, map)
  engine.mount(overlay)
  adapter.attachInput({
    surface: overlay,
    callbacks: () => ({
      onNodeClick: ({ nodeId }) => report(`Port: ${nodeId}`),
      onEdgeClick: ({ edgeId }) => report(`Lane: ${edgeId}`)
    })
  })

  // Say in words what they mark, as in the list below the map.
  const rings = attachEventRings<Port>(adapter.renderer, {
    marks: [
      { nodeId: 'Singapore' },
      { at: { longitude: -45, latitude: 43.4 }, color: '#b45309', spread: 36 }
    ],
    project: adapter.projectGeo
  })

  return {
    /** For everyone who wants the rings to rest. */
    setMoving: (moving: boolean) =>
      rings.update({ motion: moving ? 'auto' : 'static' }),
    showSuez: () =>
      adapter.fitGeoBounds(
        { west: 24, south: 8, east: 56, north: 36 },
        { duration: 600 }
      ),
    dispose() {
      unsubscribe()
      rings.dispose()
      engine.destroy()
      adapter.dispose()
      overlay.remove()
    }
  }
}
