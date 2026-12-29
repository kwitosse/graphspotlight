import type { GraphEngine } from '@graphspotlight/engine'
import type { MapAdapter } from '@graphspotlight/adapter-maplibre/map'
import type { Office } from './network'

/** An element above the map that lets every click and gesture through to it. */
export function createOverlay(map: HTMLElement): HTMLElement {
  const overlay = document.createElement('div')
  overlay.className = 'graph-overlay'
  map.append(overlay)
  return overlay
}

/** Selection, the text below the map and the buttons, the same for every map. */
export function connectPage<Host>(
  adapter: MapAdapter<Host, Office>,
  engine: GraphEngine<Office>,
  overlay: HTMLElement
) {
  const status = document.querySelector<HTMLElement>('#status')!
  adapter.attachInput({
    surface: overlay,
    callbacks: () => ({
      onNodeClick: ({ nodeId }) => {
        status.textContent = `Office: ${nodeId}`
      },
      onEdgeClick: ({ edgeId }) => {
        status.textContent = `Line: ${edgeId}`
      },
      onCanvasClick: () => {
        status.textContent = 'Select an office or a line.'
      }
    })
  })
  const on = (id: string, work: () => void) =>
    document.querySelector(id)!.addEventListener('click', work)
  on('#europe', () =>
    adapter.fitGeoBounds(
      { west: -10, south: 36, east: 15, north: 56 },
      { padding: 40, duration: 400 }
    )
  )
  on('#pacific', () =>
    adapter.fitGeoBounds(
      { west: 139, south: -35, east: -122, north: 40 },
      { padding: 60, duration: 400 }
    )
  )
  let grouped = false
  on('#group', () => {
    grouped = !grouped
    adapter.setClustering(grouped ? { radiusPx: 60 } : null)
  })
  // For the browser tests of this example.
  Object.assign(window, { example: { adapter, engine } })
}
