import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGeoClusterList,
  createMapLibreAdapter,
  type GeoClusterListHandle,
  type GeoInputTarget,
  type GeoMapEvent,
  type MapLibreHost
} from '@graphspotlight/adapter-maplibre/maplibre'

const mercatorY = (lat: number) =>
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2

function localMap(stage: HTMLElement) {
  const canvas = stage.ownerDocument.createElement('canvas')
  canvas.setAttribute('aria-label', 'Synthetic location map')
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%'
  })
  stage.append(canvas)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable.')
  const events = new Map<GeoMapEvent, Set<(payload?: unknown) => void>>(),
    abort = new AbortController()
  let longitude = 180,
    latitude = 0,
    zoom = 3,
    cameraCalls = 0

  function emit(event: GeoMapEvent, payload?: unknown) {
    for (const listener of [...(events.get(event) ?? [])]) listener(payload)
  }
  const scale = () => 512 * 2 ** zoom
  const project: MapLibreHost['project'] = ({ lng, lat }) => ({
    x: canvas.clientWidth / 2 + ((lng - longitude) / 360) * scale(),
    y:
      canvas.clientHeight / 2 + (mercatorY(lat) - mercatorY(latitude)) * scale()
  })
  function paint() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    context!.fillStyle = '#dcebf1'
    context!.fillRect(0, 0, width, height)
    context!.strokeStyle = '#b5ced7'
    context!.beginPath()
    for (const lng of [160, 170, 180, 190, 200]) {
      const { x } = project({ lng, lat: 0 })
      context!.moveTo(x, 0)
      context!.lineTo(x, height)
    }
    context!.stroke()
    emit('render')
  }
  function move(lng: number, nextZoom: number, lat = 0) {
    longitude = lng
    latitude = lat
    zoom = nextZoom
    emit('move')
    paint()
  }
  canvas.addEventListener(
    'click',
    (originalEvent) => {
      const rect = canvas.getBoundingClientRect()
      emit('click', {
        originalEvent,
        point: {
          x: originalEvent.clientX - rect.left,
          y: originalEvent.clientY - rect.top
        }
      })
    },
    { signal: abort.signal }
  )
  const observer = new ResizeObserver(() => {
    if (
      canvas.width === canvas.clientWidth &&
      canvas.height === canvas.clientHeight
    )
      return
    emit('resize')
    paint()
  })
  observer.observe(canvas)
  const host: MapLibreHost = {
    version: '6.19.0',
    on(event, listener) {
      const listeners = events.get(event) ?? new Set()
      listeners.add(listener)
      events.set(event, listeners)
    },
    off(event, listener) {
      events.get(event)?.delete(listener)
    },
    getCanvas: () => canvas,
    getCanvasContainer: () => stage,
    getContainer: () => stage,
    getCenter: () => ({ lng: longitude, lat: latitude }),
    getZoom: () => zoom,
    getMinZoom: () => 0,
    getMaxZoom: () => 15,
    getPitch: () => 0,
    getBearing: () => 0,
    getRoll: () => 0,
    getPadding: () => ({}),
    getProjection: () => ({ type: 'mercator' }),
    getTerrain: () => null,
    getRenderWorldCopies: () => true,
    getPixelRatio: () => 1,
    isStyleLoaded: () => true,
    triggerRepaint: paint,
    project,
    unproject([x, y]) {
      const py = mercatorY(latitude) + (y - canvas.clientHeight / 2) / scale()
      return {
        lng: longitude + (360 * (x - canvas.clientWidth / 2)) / scale(),
        lat: (180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * py)))
      }
    },
    fitBounds([sw, ne]) {
      cameraCalls++
      move((sw[0] + ne[0]) / 2, zoom, (sw[1] + ne[1]) / 2)
    },
    easeTo(options) {
      cameraCalls++
      move(options.center[0], options.zoom ?? zoom, options.center[1])
    }
  }
  paint()
  return {
    host,
    move,
    cameraCalls: () => cameraCalls,
    listenerCount: () =>
      [...events.values()].reduce((sum, set) => sum + set.size, 0),
    dispose() {
      observer.disconnect()
      abort.abort()
      events.clear()
      canvas.remove()
    }
  }
}

function location(
  id: string,
  longitude: number,
  latitude: number,
  index: number
) {
  return {
    id,
    position: { x: index * 30, y: (index % 3) * 50 },
    data: { longitude, latitude }
  }
}

const fixture = {
  nodes: [
    ...Array.from({ length: 15 }, (_, i) =>
      location(`dock-${String(i).padStart(2, '0')}`, 168, -6, i)
    ),
    location('east-beacon', 178.3, 0, 15),
    location('west-beacon', -178.3, 0, 16),
    location('relay', -168, 6, 17)
  ],
  edges: [
    { id: 'dock-link', source: 'dock-00', target: 'dock-14' },
    { id: 'survey-link', source: 'east-beacon', target: 'west-beacon' },
    { id: 'relay-link', source: 'dock-14', target: 'relay' }
  ]
}

function measurementFixture() {
  const nodes = Array.from({ length: 1024 }, (_, i) => {
    const group = Math.floor(i / 16)
    return location(
      `site-${String(i).padStart(4, '0')}`,
      ((166 + (group % 8) * 4 + 180) % 360) - 180,
      -14 + Math.floor(group / 8) * 4,
      i
    )
  })
  return {
    nodes,
    edges: nodes.map((node, i) => ({
      id: `link-${i}`,
      source: node.id,
      target: nodes[(i + 1) % nodes.length]!.id
    }))
  }
}

/** All data, projection and rendering are local to the app's two hosts. */
export function mountGeoClusters(
  stage: HTMLElement,
  groups: HTMLElement,
  publish: (report: unknown) => void,
  benchmark = false
) {
  const map = localMap(stage),
    overlay = stage.ownerDocument.createElement('div')
  Object.assign(overlay.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none'
  })
  stage.append(overlay)

  const adapter = createMapLibreAdapter<(typeof fixture.nodes)[number]['data']>(
      {
        binding: { id: 'survey', read: (node) => node.data },
        worldPolicy: 'nearest',
        clustering: { radiusPx: 40, spiderfyMax: 0 }
      }
    ),
    engine = createGraphEngine({
      graph: benchmark ? measurementFixture() : fixture,
      renderer: adapter.renderer
    })
  adapter.attach(engine, map.host)
  let activation: { target: GeoInputTarget; origin: string } | null = null,
    measuring = false,
    measurement: unknown,
    closed = false
  const input = adapter.attachInput({
    surface: overlay,
    callbacks: () => ({
      onClusterClick: ({ cluster }) => list.open(cluster),
      onActivate(target, origin) {
        activation = { target, origin }
        report()
      }
    })
  })
  const list: GeoClusterListHandle = attachGeoClusterList(groups, {
    adapter,
    onSelect: (nodeId) =>
      input.activate({ type: 'node', nodeId }, { origin: 'companion' })
  })
  const source = engine.snapshot(),
    sourceFingerprint = JSON.stringify(source)

  function report() {
    if (measuring || closed) return
    const state = adapter.getState(),
      selected = engine.getInteractionState().selectedNodeIds
    publish({
      status: state.status,
      zoom: map.host.getZoom(),
      paintedFrames: state.paintedFrames,
      measurement,
      cameraCalls: map.cameraCalls(),
      sourceUnchanged: JSON.stringify(engine.snapshot()) === sourceFingerprint,
      clusters:
        state.status === 'ready' && !benchmark
          ? state.clusters.map((cluster) => ({
              id: cluster.id,
              members: cluster.members,
              anchor: cluster.anchor,
              point: adapter.projectGeo(cluster.anchor)
            }))
          : [],
      selected,
      activation,
      locations: source.nodes
        .filter((node) => selected.includes(node.id))
        .map(({ id, position, data }) => ({ id, position, data })),
      relationships: source.edges
        .filter(
          (edge) =>
            selected.includes(edge.source) || selected.includes(edge.target)
        )
        .map(({ id, source, target }) => ({ id, source, target }))
    })
  }
  const off = adapter.subscribe(report)
  engine.mount(overlay)
  engine.render()
  report()

  return {
    camera: map.move,
    filter(hide: boolean) {
      engine.setViewFilters(
        hide
          ? [
              {
                id: 'hide-dock-14',
                kind: 'node-filter',
                predicate: (node) => node.id !== 'dock-14'
              }
            ]
          : []
      )
    },
    measure() {
      if (!benchmark || closed) return
      measuring = true
      try {
        map.move(180, 3)
        const before = adapter.getState().paintedFrames,
          samples = []
        for (let i = 0; i < 25; i++) {
          const started = performance.now()
          map.move(i % 2 === 0 ? 180.2 : 180, i % 2 === 0 ? 3.1 : 3)
          samples.push(performance.now() - started)
        }
        const state = adapter.getState(),
          sorted = [...samples].sort((a, b) => a - b)
        measurement = {
          nodes: source.nodes.length,
          edges: source.edges.length,
          count: samples.length,
          width: map.host.getCanvas().clientWidth,
          height: map.host.getCanvas().clientHeight,
          pixelRatio: map.host.getPixelRatio(),
          clusters: state.clusters.length,
          paintedFrames: state.paintedFrames - before,
          cameraCalls: map.cameraCalls(),
          medianMs: sorted[12],
          p95Ms: sorted[Math.ceil(0.95 * sorted.length) - 1]
        }
      } finally {
        measuring = false
      }
      report()
    },
    dispose() {
      if (closed) return
      closed = true
      off()
      list.dispose()
      input.dispose()
      adapter.dispose()
      engine.destroy()
      const hostListeners = map.listenerCount()
      map.dispose()
      overlay.remove()
      publish({
        status: 'disposed',
        hostListeners,
        resources: adapter.getState().resources
      })
    }
  }
}
