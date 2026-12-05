// Copy this entry and the displayed companion files into a Vite ESM consumer. Install the public Graphora
// packages used below and exact maplibre-gl@6.19.0. Supply your own graph.json.
import { Map, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { parseRawGraphJson } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'
import {
  bindRecipeMapExport,
  localRecipeStyle,
  observeMapSources
} from './map-source-readiness'

interface Data {
  location?: { longitude?: number; latitude?: number }
}
async function start() {
  const response = await fetch(new URL('./graph.json', location.href))
  if (!response.ok)
    throw Error('Supply your validated graph.json next to this page.')
  const graph = parseRawGraphJson<Data>(await response.text())
  const host = document.querySelector<HTMLElement>('#map')!
  setWorkerUrl(workerUrl)
  const map = new Map({
    container: host,
    center: [8, 51],
    zoom: 3.25,
    renderWorldCopies: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false
  })
  const sources = observeMapSources(map)
  let disposed = false
  let retire: (() => void) | undefined
  const dispose = () => {
    if (disposed) return
    disposed = true
    retire?.()
    sources.dispose()
    map.remove()
    window.removeEventListener('pagehide', dispose)
  }
  window.addEventListener('pagehide', dispose, { once: true })
  try {
    sources.loadStyle(localRecipeStyle)
    await sources.initial
    if (disposed) return
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    const overlay = document.createElement('div')
    Object.assign(overlay.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none'
    })
    host.append(overlay)
    const geo = createMapLibreAdapter<Data>({
      binding: {
        id: 'nested-location-v1',
        read: (node) => node.data?.location
      },
      getCompositeSourceReadiness: sources.read
    })
    const engine = createGraphEngine({ graph, renderer: geo.renderer })
    const attachment = geo.attach(engine, map)
    engine.mount(overlay)
    const input = geo.attachInput({
      surface: overlay,
      callbacks: () => ({
        onActivate: (target) => {
          document.querySelector('#picked')!.textContent =
            `Selected ${target.type}: ${target.type === 'node' ? target.nodeId : target.edgeId}`
        }
      })
    })
    const off = geo.subscribe((state) => {
      document.querySelector('#status')!.textContent =
        `${state.status}: ${state.anchors?.nodes.filter((node) => node.status === 'valid').length ?? 0} usable source locations`
    })
    const stopExport = bindRecipeMapExport(geo)
    retire = () => {
      stopExport()
      off()
      input.dispose()
      attachment.dispose()
      engine.destroy()
      geo.dispose()
    }
  } catch (error) {
    dispose()
    throw error
  }
}
void start().catch(() => {
  document.querySelector('#status')!.textContent =
    'Consumer initialization unavailable. Check local input files and setup.'
})
