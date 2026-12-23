// Copy this entry and the displayed companion files into a Vite React18 ESM consumer. Install the public
// packages below and exact maplibre-gl@6.19.0. Supply nodes.csv and edges.csv.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { Map, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { parseCsvGraph } from '@graphspotlight/adapter-csv'
import { parseRawGraphJson } from '@graphspotlight/core'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  createMapLibreAdapter,
  type MapLibreAdapter
} from '@graphspotlight/adapter-maplibre/maplibre'
import {
  bindRecipeMapExport,
  localRecipeStyle,
  observeMapSources
} from './map-source-readiness'

interface Data {
  location?: { longitude?: number; latitude?: number }
}
async function ownedFile(name: string) {
  const response = await fetch(new URL(name, location.href))
  if (!response.ok) throw Error(`Supply ${name} next to this page.`)
  return response.text()
}
async function start() {
  const parsed = parseCsvGraph(
    {
      nodes: {
        text: await ownedFile('./nodes.csv'),
        columns: { id: 'id', label: 'title' }
      },
      edges: {
        text: await ownedFile('./edges.csv'),
        columns: { id: 'id', source: 'from', target: 'to', label: 'title' }
      }
    },
    { maxCharacters: 100000, maxRows: 200, maxIssues: 8 }
  )
  if (!parsed.ok)
    throw Error(
      'CSV graph validation failed; inspect parser diagnostics before publishing.'
    )
  const graph = parseRawGraphJson<Data>(
    JSON.stringify({
      ...parsed.graph,
      nodes: parsed.graph.nodes.map((node) => {
        const location: NonNullable<Data['location']> = {}
        for (const field of ['longitude', 'latitude'] as const) {
          const cell = node.data?.[field]?.trim() ?? ''
          if (!cell) continue
          if (
            !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cell) ||
            !Number.isFinite(Number(cell))
          )
            throw Error(`Invalid ${field}; candidate not published.`)
          location[field] = Number(cell)
        }
        return { ...node, data: { ...node.data, location } }
      })
    })
  )
  setWorkerUrl(workerUrl)
  const host = document.querySelector<HTMLElement>('#map')!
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
  let owner: ReturnType<typeof createRoot> | undefined
  const dispose = () => {
    if (disposed) return
    disposed = true
    retire?.()
    owner?.unmount()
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
    function Example() {
      const pending = React.useRef<MapLibreAdapter<Data> | null>(null)
      const factory = React.useCallback(() => {
        const geo = createMapLibreAdapter<Data>({
          binding: {
            id: 'nested-location-v1',
            read: (node) => node.data?.location
          },
          getCompositeSourceReadiness: sources.read
        })
        pending.current = geo
        return geo.renderer
      }, [])
      const onReady = React.useCallback((api: GraphRef<Data>) => {
        retire?.()
        const engine = api.getEngine(),
          geo = pending.current,
          surface = overlay.querySelector<HTMLElement>('.graph')
        if (!engine || !geo || !surface)
          throw Error('Missing actual Graph owner')
        const attachment = geo.attach(engine, map)
        const input = geo.attachInput({
          surface,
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
          geo.dispose()
        }
      }, [])
      return (
        <Graph<Data>
          graph={graph}
          rendererFactory={factory}
          interactive={false}
          itemList={false}
          onReady={onReady}
          className="graph"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        />
      )
    }
    owner = createRoot(overlay)
    owner.render(
      <React.StrictMode>
        <Example />
      </React.StrictMode>
    )
  } catch (error) {
    dispose()
    throw error
  }
}
void start().catch(() => {
  document.querySelector('#status')!.textContent =
    'Consumer initialization unavailable. Check local input files and setup.'
})
