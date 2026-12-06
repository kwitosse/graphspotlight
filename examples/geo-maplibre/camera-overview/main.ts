import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createMapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'
import {
  AttributionControl,
  Map as NativeMap,
  NavigationControl,
  setWorkerUrl,
  type StyleSpecification
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { viewportFootprint, worldPoint, wrapLongitude } from './overview'
import './style.css'

const credit = 'Synthetic date-line survey'
const islands = [
  [
    [155, -12],
    [180, -12],
    [180, 25],
    [168, 29],
    [158, 19],
    [155, -12]
  ],
  [
    [-180, 3],
    [-160, 3],
    [-155, 17],
    [-169, 24],
    [-180, 24],
    [-180, 3]
  ]
]
const style: StyleSpecification = {
  version: 8,
  projection: { type: 'mercator' },
  sources: {
    survey: {
      type: 'geojson',
      attribution: credit,
      data: {
        type: 'FeatureCollection',
        features: islands.map((ring) => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [ring] }
        }))
      }
    }
  },
  layers: [
    {
      id: 'water',
      type: 'background',
      paint: { 'background-color': '#cee3e9' }
    },
    {
      id: 'survey',
      type: 'fill',
      source: 'survey',
      paint: { 'fill-color': '#8eaf8d' }
    }
  ]
}

const nodes = [
  {
    id: 'north',
    label: 'North relay',
    position: { x: -130, y: -35 },
    data: { longitude: 177.6, latitude: 15 }
  },
  {
    id: 'harbor',
    label: 'Harbor relay',
    position: { x: -44, y: 45 },
    data: { longitude: 178.5, latitude: 15.4 }
  },
  {
    id: 'west',
    label: 'West station',
    position: { x: 46, y: -28 },
    data: { longitude: -174, latitude: 9 }
  },
  {
    id: 'east',
    label: 'East station',
    position: { x: 133, y: 42 },
    data: { longitude: 165, latitude: 2 }
  }
]
const graph: RawGraph<{ longitude: number; latitude: number }> = {
  nodes,
  edges: [
    { id: 'harbor-link', source: 'north', target: 'harbor' },
    { id: 'ocean-link', source: 'harbor', target: 'west' },
    { id: 'east-link', source: 'north', target: 'east' }
  ]
}

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.querySelector<T>('#' + id)!
const percent = (value: number) => value * 100 + '%'

function focusInView(target: HTMLElement) {
  target.focus({ preventScroll: true })
  const { top, right, bottom, left } = target.getBoundingClientRect()
  const { clientWidth, clientHeight } = document.documentElement
  if (bottom <= 0 || top >= clientHeight || right <= 0 || left >= clientWidth)
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function mountSurvey() {
  const mapRoot = element('map')
  const graphRoot = element('graph')
  const stage = element('stage')
  const viewport = element('world-viewport')
  const note = element('overview-note')
  const camera = element('camera')
  const presentation = element('presentation')
  const toggle = element<HTMLButtonElement>('show-topology')
  const returnButton = element<HTMLButtonElement>('return')
  const owner = new AbortController()
  const signal = owner.signal

  for (const ring of islands) {
    const land = document.createElement('div')
    land.className = 'world-land'
    land.style.clipPath =
      'polygon(' +
      ring
        .map(([longitude, latitude]) => {
          const { x, y } = worldPoint(longitude, latitude)
          return percent(x) + ' ' + percent(y)
        })
        .join(', ') +
      ')'
    element('world-land').append(land)
  }
  // Original source places never come from the adapter's clustered frame.
  for (const node of nodes) {
    const dot = document.createElement('span')
    const { x, y } = worldPoint(node.data.longitude, node.data.latitude)
    dot.className = 'source-dot'
    dot.dataset.source = node.id
    dot.style.left = percent(x)
    dot.style.top = percent(y)
    element('world-locations').append(dot)
  }
  element('source-locations').textContent =
    'Source locations: ' + nodes.map((node) => node.label).join(', ') + '.'

  setWorkerUrl(workerUrl)
  const map = new NativeMap({
    container: mapRoot,
    center: [179, 12],
    zoom: 3,
    minZoom: 0,
    maxZoom: 8,
    renderWorldCopies: true,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false
  })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  map.addControl(new NavigationControl({ showCompass: false }))
  map.addControl(new AttributionControl({ compact: false }), 'bottom-left')
  map.getCanvas().tabIndex = 0

  const geo = createMapLibreAdapter<{ longitude: number; latitude: number }>({
    worldPolicy: 'nearest',
    binding: { id: 'date-line-survey', read: (node) => node.data },
    clustering: { radiusPx: 22 }
  })
  const engine = createGraphEngine({ graph, renderer: geo.renderer })
  let attachment: ReturnType<typeof geo.attach> | undefined
  let frame: number | undefined
  let following = false
  let stopInput = () => {}

  function paintOverview() {
    frame = undefined
    if (!following) return
    const bounds = map.getBounds()
    const footprint = viewportFootprint({
      west: bounds.getWest(),
      east: bounds.getEast(),
      south: bounds.getSouth(),
      north: bounds.getNorth()
    })
    viewport.dataset.coverage = footprint.coverage
    viewport.replaceChildren(
      ...footprint.rectangles.map((rect) => {
        const marker = document.createElement('span')
        marker.className = 'view-rectangle'
        Object.assign(marker.style, {
          left: percent(rect.left),
          top: percent(rect.top),
          width: percent(rect.width),
          height: percent(rect.height)
        })
        return marker
      })
    )
    const { lng, lat } = map.getCenter()
    camera.textContent =
      'Center ' +
      wrapLongitude(lng).toFixed(3) +
      '°, ' +
      lat.toFixed(3) +
      '° · Zoom ' +
      map.getZoom().toFixed(2) +
      (map.isMoving() ? ' · Moving' : '')
    const message =
      footprint.coverage === 'world'
        ? 'Viewport covers every longitude.'
        : footprint.coverage === 'split'
          ? 'Viewport crosses the date line.'
          : 'Viewport follows the geographic map.'
    if (note.textContent !== message) note.textContent = message
  }

  function schedule() {
    if (following && frame === undefined)
      frame = window.requestAnimationFrame(paintOverview)
  }

  function follow() {
    if (following) return
    following = true
    map.on('move', schedule)
    map.on('moveend', schedule)
    map.on('resize', schedule)
    schedule()
  }

  function pause() {
    if (!following) return
    following = false
    map.off('move', schedule)
    map.off('moveend', schedule)
    map.off('resize', schedule)
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    frame = undefined
    viewport.replaceChildren()
    delete viewport.dataset.coverage
  }

  const unsubscribe = geo.subscribe((state) => {
    if (stage.dataset.mode !== 'geo') return
    const clusters = state.clusters.length
    const message =
      state.status === 'ready'
        ? 'Geographic map · ' +
          clusters +
          (clusters === 1 ? ' display cluster' : ' display clusters')
        : 'Preparing geographic graph…'
    if (presentation.textContent !== message) presentation.textContent = message
  })

  toggle.addEventListener(
    'click',
    () => {
      if (!attachment?.enabled) return
      map.stop()
      pause()
      stage.dataset.mode = 'topology'
      mapRoot.inert = true
      attachment.disable()
      presentation.textContent = 'Topology graph.'
      note.textContent = 'Overview paused in topology view.'
      camera.textContent = ''
      toggle.disabled = true
      focusInView(returnButton)
    },
    { signal }
  )

  returnButton.addEventListener(
    'click',
    () => {
      if (!attachment) return
      if (!attachment.enabled) {
        stage.dataset.mode = 'geo'
        mapRoot.inert = false
        attachment.enable()
        follow()
        toggle.disabled = false
      }
      focusInView(map.getCanvas())
    },
    { signal }
  )

  function onLoad() {
    if (signal.aborted) return
    attachment = geo.attach(engine, map)
    engine.mount(graphRoot)
    stopInput = geo.attachInput({
      surface: graphRoot,
      callbacks: () => ({
        onSelectionChange: (selection) =>
          engine.setInteractionState({
            ...engine.getInteractionState(),
            selectedNodeIds: selection.selectedNodeIds,
            selectedEdgeIds: selection.selectedEdgeIds
          })
      })
    }).dispose
    follow()
    toggle.disabled = returnButton.disabled = false
  }

  window.addEventListener(
    'pagehide',
    (event) => {
      if (event.persisted) return
      owner.abort()
      pause()
      map.off('load', onLoad)
      unsubscribe()
      stopInput()
      attachment?.dispose()
      engine.destroy()
      geo.dispose()
      map.remove()
      toggle.disabled = returnButton.disabled = true
    },
    { signal }
  )

  map.once('load', onLoad)
  map.setStyle(style)
}

mountSurvey()
