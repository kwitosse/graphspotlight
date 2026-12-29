import type { Map as LeafletMap } from 'leaflet'
import { createGraphEngine } from '@graphspotlight/engine'
import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'

interface Harbor {
  longitude: number
  latitude: number
}
const harbor = (id: string, longitude: number, latitude: number) => ({
  id,
  label: id,
  data: { longitude, latitude }
})
const route = (source: string, target: string) => ({
  id: `${source} to ${target}`,
  source,
  target
})

/** Draws a graph on `map`, which can be any `L.map(...)` of your app. */
export function mountLeafletGraph(
  map: LeafletMap,
  report: (text: string) => void
) {
  const container = map.getContainer()
  const overlay = container.ownerDocument.createElement('div')
  // Above the tiles and markers of Leaflet, below its buttons.
  overlay.style.cssText =
    'position:absolute;inset:0;z-index:700;pointer-events:none'
  container.append(overlay)

  const adapter = createLeafletAdapter<Harbor>({
    binding: { id: 'harbors', read: (node) => node.data }
  })
  const engine = createGraphEngine<Harbor>({
    renderer: adapter.renderer,
    graph: {
      nodes: [
        harbor('Kiel', 10.14, 54.32),
        harbor('Copenhagen', 12.57, 55.68),
        harbor('Gothenburg', 11.97, 57.71),
        harbor('Stockholm', 18.07, 59.33),
        harbor('Helsinki', 24.94, 60.17),
        harbor('Riga', 24.11, 56.95)
      ],
      edges: [
        route('Kiel', 'Gothenburg'),
        route('Kiel', 'Copenhagen'),
        route('Copenhagen', 'Stockholm'),
        route('Stockholm', 'Helsinki'),
        route('Stockholm', 'Riga')
      ]
    }
  })
  adapter.attach(engine, map)
  engine.mount(overlay)
  adapter.attachInput({
    surface: overlay,
    callbacks: () => ({
      onNodeClick: ({ nodeId }) => report(`Harbor: ${nodeId}`),
      onEdgeClick: ({ edgeId }) => report(`Route: ${edgeId}`)
    })
  })

  return {
    showHarbor: (nodeId: string) =>
      adapter.focusGeo({ nodeId }, { zoom: 6, duration: 400 }),
    dispose() {
      engine.destroy()
      adapter.dispose()
      overlay.remove()
    }
  }
}
