import {
  createMapLibreAdapter,
  GeoAdapterError
} from '@graphspotlight/adapter-maplibre/maplibre'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  AttributionControl,
  Map as MapLibreMap,
  setWorkerUrl
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  isMapSourceError,
  observeMapSources
} from '../recipes/map-source-readiness'
import { surveyPalette, surveyStyle } from './survey-style'
import './style.css'

interface Site {
  location: { longitude: number; latitude: number }
}

const nodes = [
  {
    id: 'gateway',
    label: 'Harbor gateway',
    data: { location: { longitude: -1.1, latitude: -0.3 } }
  },
  {
    id: 'relay',
    label: 'Signal relay',
    data: { location: { longitude: 0, latitude: 0 } }
  },
  {
    id: 'depot',
    label: 'East depot',
    data: { location: { longitude: 1.1, latitude: -0.35 } }
  }
]
const graph: RawGraph<Site> = {
  nodes,
  edges: [
    { id: 'inbound', source: 'gateway', target: 'relay' },
    { id: 'outbound', source: 'relay', target: 'depot' }
  ]
}

function startSurvey() {
  const surface = document.querySelector<HTMLElement>('#map')!
  const variant = document.querySelector<HTMLSelectElement>('#variant')!
  const status = document.querySelector('#survey-status')!
  const selection = document.querySelector('#selection')!
  const focus = document.querySelector<HTMLButtonElement>('#focus')!
  const exportButton = document.querySelector<HTMLButtonElement>('#export-map')!
  const exportResult = document.querySelector<HTMLElement>('#export-result')!
  const lifetime = new AbortController()
  const signal = lifetime.signal
  const buttons = new globalThis.Map<GraphId, HTMLButtonElement>()
  let selected: GraphId | undefined
  let attached = false
  let exporting = false
  let otherMapError = false
  let detach = () => {}
  let stopInput = () => {}

  setWorkerUrl(workerUrl)
  const map = new MapLibreMap({
    container: surface,
    center: [0, 0],
    zoom: 5,
    minZoom: 3,
    renderWorldCopies: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false
  })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  map.addControl(new AttributionControl({ compact: false }), 'bottom-left')
  const overlay = document.createElement('div')
  overlay.className = 'graph-overlay'
  surface.append(overlay)

  // Register the same observer used by the geographic example before setStyle.
  const evidence = observeMapSources(map, update)
  const geo = createMapLibreAdapter<Site>({
    binding: { id: 'harbor-site-v1', read: (node) => node.data?.location },
    getCompositeSourceReadiness: (host) =>
      otherMapError ? 'failed' : evidence.read(host)
  })
  const engine = createGraphEngine({ graph, renderer: geo.renderer })
  const unsubscribe = geo.subscribe(update)

  function onMapError(event: object) {
    if (isMapSourceError(event)) return
    otherMapError = true
    update()
  }
  map.on('error', onMapError)

  function update() {
    const readiness = otherMapError ? 'failed' : evidence.read(map)
    status.textContent =
      readiness === 'failed'
        ? 'Local vector survey unavailable. PNG export is blocked.'
        : readiness === 'ready'
          ? 'Local vector survey ready.'
          : 'Loading local vector survey…'
    const current = attached && geo.getState().status === 'ready'
    focus.disabled = !current || selected === undefined
    const capability = attached ? geo.getCompositeExportCapability() : undefined
    // Capture waits for a current frame. A transient hover repaint must not
    // remove the native click as the pointer moves from the map to the button.
    exportButton.disabled =
      !attached ||
      readiness !== 'ready' ||
      exporting ||
      (capability?.status === 'unavailable' &&
        capability.reason !== 'not-ready')
  }

  function choose(id: GraphId) {
    const node = nodes.find((item) => item.id === id)
    if (!node) return
    selected = id
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: [id]
    })
    for (const [key, button] of buttons)
      button.setAttribute('aria-pressed', String(key === id))
    selection.textContent = node.label + ' (' + node.id + ')'
    update()
  }

  const list = document.querySelector('#nodes')!
  for (const node of nodes) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = node.label
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => choose(node.id), { signal })
    const row = document.createElement('li')
    row.append(button)
    list.append(row)
    buttons.set(node.id, button)
  }

  function load() {
    const unavailable = variant.value === 'unavailable'
    const url = new URL(
      unavailable ? 'unavailable-survey.txt' : 'survey.geojson',
      document.baseURI
    )
    exportResult.textContent = ''
    delete exportResult.dataset.code
    otherMapError = false
    const palette = variant.value === 'night' ? 'night' : 'day'
    engine.setStyleRules({
      nodes: [
        {
          id: 'survey-label-ink',
          appearance: { label: { fill: surveyPalette[palette].label } }
        }
      ]
    })
    evidence.loadStyle(surveyStyle(url.href, palette))
    update()
  }
  variant.addEventListener('change', load, { signal })
  focus.addEventListener(
    'click',
    () => {
      if (!focus.disabled && selected !== undefined)
        geo.focusGeo({ nodeId: selected }, { duration: 0 })
    },
    { signal }
  )
  exportButton.addEventListener(
    'click',
    async () => {
      if (exporting) return
      exporting = true
      delete exportResult.dataset.code
      update()
      try {
        const result = await geo.exportComposite({ signal })
        if (signal.aborted) return
        const link = document.createElement('a')
        link.href = result.dataUrl
        link.download = 'harbor-survey.png'
        link.click()
        exportResult.textContent =
          'Exported map and graph (' + result.attribution.join(' · ') + ').'
      } catch (error) {
        if (!signal.aborted) {
          if (
            error instanceof GeoAdapterError &&
            /^geo-export-[a-z-]+$/.test(error.message)
          )
            exportResult.dataset.code = error.message
          exportResult.textContent = 'Map and graph PNG unavailable.'
        }
      } finally {
        exporting = false
        if (!signal.aborted) update()
      }
    },
    { signal }
  )

  function dispose() {
    if (signal.aborted) return
    lifetime.abort()
    unsubscribe()
    evidence.dispose()
    map.off('error', onMapError)
    stopInput()
    detach()
    engine.destroy()
    geo.dispose()
    overlay.remove()
    map.remove()
    variant.disabled = focus.disabled = exportButton.disabled = true
  }

  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) dispose()
    },
    { signal }
  )

  void (async () => {
    try {
      load()
      await evidence.initial
      if (signal.aborted) return
      detach = geo.attach(engine, map).dispose
      engine.mount(overlay)
      stopInput = geo.attachInput({
        surface: overlay,
        callbacks: () => ({
          onActivate: (target) => {
            if (target.type === 'node') choose(target.nodeId)
          }
        })
      }).dispose
      attached = true
      variant.disabled = false
      update()
    } catch {
      if (signal.aborted) return
      dispose()
      status.textContent = 'Local map could not start. PNG export is blocked.'
    }
  })()
}

try {
  startSurvey()
} catch {
  document.querySelector('#survey-status')!.textContent =
    'Local map could not start. PNG export is blocked.'
}
