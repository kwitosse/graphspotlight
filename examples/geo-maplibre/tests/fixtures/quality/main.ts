import {
  Map as NativeMap,
  setWorkerUrl,
  type ImageSource,
  type ImageSourceSpecification,
  type StyleSpecification
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  attachGeoClusterList,
  createMapLibreAdapter,
  type GeoAdapterState,
  type GeoCompositeSourceReadiness,
  type GeoCoordinate,
  type MapLibreAdapter,
  type MapLibreHost
} from '@graphspotlight/adapter-maplibre/maplibre'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { cameraLongitudes, lifecycleCycles } from './contract'

const east = { longitude: 179, latitude: 0 }
const west = { longitude: -179, latitude: 0 }
const control = { longitude: 179.0002, latitude: 0.0003 }
const graph: RawGraph<GeoCoordinate> = {
  nodes: [
    { id: 'east', label: 'East', data: east, position: { x: -60, y: 20 } },
    { id: 'west', label: 'West', data: west, position: { x: 60, y: 20 } },
    {
      id: 'control',
      label: 'Local control',
      data: control,
      position: { x: -60, y: -60 }
    },
    { id: 'unlocated', label: 'Unlocated queue', position: { x: 60, y: -60 } }
  ],
  edges: [
    { id: 'across', source: 'east', target: 'west', directed: true },
    { id: 'nearby', source: 'east', target: 'control' },
    { id: 'queue', source: 'east', target: 'unlocated' }
  ]
}
const overlay = document.querySelector<HTMLElement>('#overlay')!
const localStyle = (color = '#ebeeda'): StyleSpecification => ({
  version: 8,
  projection: { type: 'mercator' },
  sources: {
    control: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Point',
          coordinates: [control.longitude, control.latitude]
        }
      }
    }
  },
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': color }
    },
    {
      id: 'native-control',
      source: 'control',
      type: 'circle',
      paint: { 'circle-radius': 13, 'circle-color': '#814e10' }
    }
  ]
})
const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

function observeBrowserResources() {
  const nativeWorker = window.Worker
  const nativeRequest = window.requestAnimationFrame.bind(window)
  const nativeCancel = window.cancelAnimationFrame.bind(window)
  const workers = new Set<Worker>()
  const frames = new Set<number>()
  window.Worker = class extends nativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options)
      workers.add(this)
    }
    override terminate() {
      workers.delete(this)
      super.terminate()
    }
  }
  window.requestAnimationFrame = (callback) => {
    const handle = nativeRequest((time) => {
      frames.delete(handle)
      callback(time)
    })
    frames.add(handle)
    return handle
  }
  window.cancelAnimationFrame = (handle) => {
    nativeCancel(handle)
    frames.delete(handle)
  }
  return {
    sample: () => ({ workers: workers.size, frames: frames.size }),
    restore() {
      window.Worker = nativeWorker
      window.requestAnimationFrame = nativeRequest
      window.cancelAnimationFrame = nativeCancel
    }
  }
}

function scene(
  map: NativeMap,
  getCompositeSourceReadiness?: (
    host: MapLibreHost
  ) => GeoCompositeSourceReadiness
) {
  let projection = 0
  let graphDraw = 0
  let projectedPoints = 0
  const originalProject = map.project
  map.project = (coordinate) => {
    const start = performance.now()
    const projected = originalProject.call(map, coordinate)
    projection += performance.now() - start
    projectedPoints++
    return projected
  }
  const geo = createMapLibreAdapter<GeoCoordinate>({
    getCompositeSourceReadiness,
    worldPolicy: 'nearest',
    binding: { id: 'local-control-points', read: (node) => node.data },
    createRenderer: ({ pixelRatio }) => {
      const renderer = new CanvasGraphRenderer<GeoCoordinate>({ pixelRatio })
      const render = renderer.render.bind(renderer)
      renderer.render = (...args) => {
        const start = performance.now()
        render(...args)
        graphDraw += performance.now() - start
      }
      return renderer
    }
  })
  const engine = createGraphEngine<GeoCoordinate>({
    graph,
    renderer: geo.renderer,
    theme: {
      node: { fill: '#93254c', radius: 9 },
      edge: { stroke: '#123c76', strokeWidth: 4 }
    }
  })
  const ready = (after: number) => {
    const accepts = (state: GeoAdapterState) =>
      state.status === 'ready' &&
      state.revision !== null &&
      state.revision.sequence > after
    const state = geo.getState()
    return accepts(state)
      ? Promise.resolve(state)
      : new Promise<GeoAdapterState>((resolve) => {
          const unsubscribe = geo.subscribe((candidate) => {
            if (!accepts(candidate)) return
            unsubscribe()
            resolve(candidate)
          })
        })
  }
  const attachment = geo.attach(engine, map)
  engine.mount(overlay)
  engine.render()
  return {
    geo,
    engine,
    attachment,
    ready,
    measure: () => ({ projection, graphDraw, projectedPoints }),
    resetMeasurements: () => {
      projection = 0
      graphDraw = 0
      projectedPoints = 0
    },
    dispose() {
      try {
        attachment.dispose()
        engine.destroy()
        geo.dispose()
      } finally {
        map.project = originalProject
      }
      return {
        resources: geo.getState().resources,
        children: overlay.childElementCount
      }
    }
  }
}

const point = (map: NativeMap, coordinate: GeoCoordinate) =>
  map.project([coordinate.longitude, coordinate.latitude])

const imageId = 'export-image'
const coordinates = (west: number): ImageSourceSpecification['coordinates'] => [
  [west, 0.3],
  [west + 0.6, 0.3],
  [west + 0.6, -0.3],
  [west, -0.3]
]
const imageStyle = (url: string): StyleSpecification => ({
  version: 8,
  projection: { type: 'mercator' },
  sources: {
    [imageId]: { type: 'image', url, coordinates: coordinates(178.7) }
  },
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#ebeeda' }
    },
    {
      id: 'image',
      type: 'raster',
      source: imageId,
      paint: { 'raster-fade-duration': 0 }
    }
  ]
})
async function exportImageSourcePixel(
  map: NativeMap,
  geo: MapLibreAdapter<GeoCoordinate>
) {
  const capability = geo.getCompositeExportCapability()
  try {
    const result = await geo.exportComposite({
      attribution: [],
      timeoutMs: 2000
    })
    const image = new Image()
    image.src = result.dataUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = result.width
    canvas.height = result.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const pixel = map.project([179.12, 0.12])
    return {
      capability,
      kind: result.kind,
      pixel: Array.from(
        ctx.getImageData(
          Math.round(pixel.x * result.pixelRatio),
          Math.round(pixel.y * result.pixelRatio),
          1,
          1
        ).data
      )
    }
  } catch (error) {
    return { capability, error: (error as Error).message }
  }
}

function nextImageRender(map: NativeMap) {
  const rendered = map.once('render')
  map.triggerRepaint()
  return rendered
}

async function runImageSourceExport() {
  setWorkerUrl(workerUrl)
  const map = new NativeMap({
    container: 'map',
    style: localStyle(),
    center: [179, 0],
    zoom: 8,
    attributionControl: false,
    interactive: false
  })
  await map.once('load')
  const current = scene(map)
  const { geo } = current
  const goodUrl = new URL('export-image.png', location.href).href
  const badUrl = new URL('missing-export-image.png', location.href).href
  const nextRender = () => nextImageRender(map)
  const moveImage = (source: ImageSource) =>
    source.setCoordinates(coordinates(178.72))
  const exportPixel = () => exportImageSourcePixel(map, geo)
  const loadImageStyle = async () => {
    const idle = map.once('idle')
    map.setStyle(imageStyle(goodUrl), { diff: false })
    await idle
    await nextRender()
  }

  try {
    await loadImageStyle()
    moveImage(map.getSource<ImageSource>(imageId)!)
    await nextRender()
    const healthy = await exportPixel()

    const error = map.once('error')
    map.setStyle(imageStyle(badUrl), { diff: false })
    const failure = await error
    await nextRender()
    const failed = await exportPixel()
    const failedSource = map.getSource<ImageSource>(imageId)!
    const coordinateEvents: string[] = []
    const record = ({
      sourceId,
      sourceDataType
    }: {
      sourceId: string
      sourceDataType?: string
    }) => {
      if (sourceId === imageId && sourceDataType)
        coordinateEvents.push(sourceDataType)
    }
    map.on('sourcedata', record)
    moveImage(failedSource)
    map.off('sourcedata', record)
    await nextRender()
    const moved = await exportPixel()

    await loadImageStyle()
    const recovered = await exportPixel()
    return {
      nativeError: failure.error.message,
      coordinateEvents,
      replacedSource: map.getSource(imageId) !== failedSource,
      healthy,
      failed,
      moved,
      recovered
    }
  } finally {
    current.dispose()
    map.remove()
  }
}

async function runImageSourceReadiness(
  scenario: 'failed' | 'healthy' | 'legacy' | 'unknown',
  goodUrl: string,
  badUrl: string
) {
  setWorkerUrl(workerUrl)
  const map = new NativeMap({
    container: 'map',
    center: [179, 0],
    zoom: 8,
    attributionControl: false,
    interactive: false
  })
  let readiness: GeoCompositeSourceReadiness = 'unknown'
  let observedErrors = 0
  let observedStyle = false
  const onStyleLoad = () => {
    observedStyle = true
  }
  const onError = (event: object) => {
    if (!('sourceId' in event) || event.sourceId !== imageId) return
    readiness = 'failed'
    observedErrors++
  }
  const onIdle = () => {
    if (observedStyle && readiness === 'unknown') readiness = 'ready'
  }
  const startObserving = () => {
    map.on('error', onError)
    map.on('style.load', onStyleLoad)
    map.on('idle', onIdle)
  }
  const loadStyle = async (url: string) => {
    readiness = 'unknown'
    observedStyle = false
    const settled = url === badUrl ? map.once('error') : map.once('idle')
    map.setStyle(imageStyle(url), { diff: false })
    await settled
    await nextImageRender(map)
  }
  const stopObserving = () => {
    map.off('error', onError)
    map.off('style.load', onStyleLoad)
    map.off('idle', onIdle)
    readiness = 'unknown'
  }
  if (scenario !== 'unknown') startObserving()

  let current: ReturnType<typeof scene> | undefined
  try {
    await loadStyle(scenario === 'healthy' ? goodUrl : badUrl)
    const beforeAttach = {
      readiness,
      observedErrors,
      nativeLoaded: map.isSourceLoaded(imageId)
    }
    current = scene(
      map,
      scenario === 'legacy'
        ? undefined
        : (host) => (host === map ? readiness : 'unknown')
    )
    const { geo, engine } = current
    await current.ready(0)
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['control']
    })
    await nextImageRender(map)
    const originalCanvas = map.getCanvas()
    const readView = () => ({
      sameCanvas: map.getCanvas() === originalCanvas,
      center: map.getCenter().toArray(),
      zoom: map.getZoom(),
      pixelRatio: map.getPixelRatio(),
      selected: engine.getInteractionState().selectedNodeIds
    })
    const capture = async () => {
      const before = readView()
      const result = await exportImageSourcePixel(map, geo)
      return { before, result, after: readView() }
    }
    const initial = await capture()
    let recovery
    if (scenario === 'failed' || scenario === 'unknown') {
      if (scenario === 'unknown') startObserving()
      const previous = map.getSource(imageId)
      await loadStyle(goodUrl)
      recovery = {
        replacedSource: map.getSource(imageId) !== previous,
        capture: await capture()
      }
    }
    const cleanup = current.dispose()
    current = undefined
    stopObserving()
    const errorsAtCleanup = observedErrors
    const nativeError = map.once('error')
    await loadStyle(badUrl)
    const event = await nativeError
    return {
      beforeAttach,
      initial,
      recovery,
      cleanup,
      detached: {
        nativeError: event.error.message,
        readiness,
        errorsAtCleanup,
        observedErrors
      }
    }
  } finally {
    current?.dispose()
    stopObserving()
    map.remove()
  }
}

async function runQuality(runLifecycle: boolean) {
  const resources = observeBrowserResources()
  const afterNativeRemoval = { workers: -1, frames: -1 }
  setWorkerUrl(workerUrl)
  const started = performance.now()
  const map = new NativeMap({
    container: 'map',
    style: localStyle(),
    center: [180, 0],
    zoom: 6,
    renderWorldCopies: true,
    fadeDuration: 0,
    attributionControl: false,
    interactive: false
  })
  let current: ReturnType<typeof scene> | undefined
  try {
    await map.once('load')
    let recordMapFrame: (() => void) | undefined
    // Register ahead of the adapter so this closes the native-frame phase.
    map.on('render', () => {
      const record = recordMapFrame
      recordMapFrame = undefined
      record?.()
    })
    current = scene(map)
    const { geo, engine, ready, measure, resetMeasurements } = current
    await ready(0)
    const initialization = performance.now() - started
    const samples = []
    for (const longitude of cameraLongitudes) {
      const before = geo.getState().revision!.sequence
      const start = performance.now()
      let mapFrame = 0
      recordMapFrame = () => {
        mapFrame = performance.now() - start
      }
      resetMeasurements()
      map.jumpTo({ center: [longitude, 0] })
      await ready(before)
      const paints = measure()
      const seam = { x: 320, y: 200 }
      const pickStart = performance.now()
      const selected = geo.pickGeo(seam)
      const picking = performance.now() - pickStart
      samples.push({
        longitude,
        mapFrame,
        ...paints,
        picking,
        edge: selected?.hit.type === 'edge' ? selected.hit.edgeId : null,
        endpoints: selected?.endpoints
      })
    }

    const beforeZoom = geo.getState().revision!.sequence
    map.jumpTo({ center: [east.longitude, east.latitude], zoom: 17 })
    await ready(beforeZoom)
    const projected = geo.projectGeo(control)
    const native = point(map, control)
    const hit = geo.pickGeo(projected)
    const canvas = overlay.querySelector('canvas')!
    const ratio = devicePixelRatio
    const color = [
      ...canvas
        .getContext('2d')!
        .getImageData(
          Math.round(projected.x * ratio),
          Math.round(projected.y * ratio),
          1,
          1
        ).data
    ]

    const beforeRace = geo.getState().revision!
    const view = engine.viewSnapshot()
    map.setStyle(localStyle('#d2dded'), { diff: false })
    const stalePick = geo.pickGeo(projected)
    engine.setViewFilters([
      {
        id: 'hide-tested-control',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'control'
      }
    ])
    engine.updateNodePosition('east', { x: -90, y: 10 })
    engine.render()
    const afterRace = (await ready(beforeRace.sequence)).revision!
    const filtered = geo.pickGeo(projected)
    const remainedGeographic = engine.store.getNode('east')?.data
    const sourceVersion = engine.snapshot().version
    const viewVersion = engine.viewSnapshot().view?.version
    const races = {
      before: {
        source: beforeRace.sourceVersion,
        view: view.view?.version,
        style: beforeRace.style
      },
      after: {
        source: afterRace.sourceVersion,
        view: afterRace.viewVersion,
        style: afterRace.style
      },
      sourceVersion,
      viewVersion,
      stalePick: stalePick?.hit.type ?? null,
      filtered: filtered?.hit.type ?? null,
      remainedGeographic
    }

    const beforeCluster = geo.getState().revision!.sequence
    geo.setClustering({ radiusPx: 24, spiderfyMax: 0 })
    map.jumpTo({ center: [180, 0], zoom: 3 })
    const clustered = await ready(beforeCluster)
    const [cluster] = clustered.clusters
    const center = geo.projectGeo(cluster!.anchor)
    const eastPoint = point(map, east)
    const westPoint = point(map, { ...west, longitude: west.longitude + 360 })
    const pickedCluster = geo.pickGeo(center)?.cluster
    map.jumpTo({ center: [0, 0], zoom: 3 })
    const acrossWorld = await ready(clustered.revision!.sequence)
    const clustering = {
      members: pickedCluster?.members,
      id: pickedCluster?.id,
      anchor: pickedCluster?.anchor,
      center,
      projectedMean: {
        x: (eastPoint.x + westPoint.x) / 2,
        y: (eastPoint.y + westPoint.y) / 2
      },
      acrossWorldGroups: acrossWorld.clusters.length
    }

    const initialDisposed = current.dispose()
    current = undefined
    await nextFrame()
    await nextFrame()
    const beforeLoops = resources.sample()
    const lifecycles = []
    for (let i = 0; runLifecycle && i < lifecycleCycles; i++) {
      current = scene(map)
      const first = await current.ready(0)
      current.attachment.disable()
      const disabled = current.geo.getState()
      current.attachment.enable()
      await current.ready(first.revision!.sequence)
      const retired = current.dispose()
      current = undefined
      await nextFrame()
      await nextFrame()
      lifecycles.push({
        disabled: disabled.resources,
        retired,
        browser: resources.sample()
      })
    }
    return {
      device: {
        mapVersion: map.version,
        dpr: devicePixelRatio,
        logicalProcessors: navigator.hardwareConcurrency,
        userAgent: navigator.userAgent
      },
      initialization,
      samples,
      zoom: {
        projected,
        native: { x: native.x, y: native.y },
        selected: hit?.hit.type === 'node' ? hit.hit.nodeId : null,
        color
      },
      races,
      clustering,
      initialDisposed,
      beforeLoops,
      lifecycles,
      afterNativeRemoval
    }
  } finally {
    current?.dispose()
    map.remove()
    await nextFrame()
    await nextFrame()
    Object.assign(afterNativeRemoval, resources.sample())
    resources.restore()
  }
}

async function openClusterMap(longitude: number) {
  setWorkerUrl(workerUrl)
  const map = new NativeMap({
    container: 'map',
    style: localStyle(),
    center: [longitude, 0],
    zoom: 3,
    renderWorldCopies: true,
    fadeDuration: 0,
    attributionControl: false
  })
  await map.once('load')
  return map
}

async function mountReentrantClusters(mode: 'selection' | 'dateline') {
  const map = await openClusterMap(mode === 'selection' ? 180 : 0),
    current = scene(map),
    { geo, engine, ready } = current,
    container = document.createElement('div'),
    clustering = { radiusPx: 24, spiderfyMax: 0 }
  document.body.append(container)
  let armed = false,
    nestedMembers: readonly GraphId[] | undefined
  const off = geo.subscribe((state) => {
    if (!armed || state.status !== 'ready' || !state.clusters.length) return
    armed = false
    engine.setViewFilters([
      {
        id: 'hide-west',
        kind: 'node-filter',
        predicate: (node) => node.id !== 'west'
      }
    ])
    engine.render()
    nestedMembers = geo.getState().clusters[0]?.members
  })
  const input = geo.attachInput({
    surface: overlay,
    callbacks: () => ({
      onClusterClick: ({ cluster }) => list.open(cluster)
    })
  })
  const list = attachGeoClusterList(container, {
    adapter: geo,
    onSelect(nodeId) {
      input.activate({ type: 'node', nodeId }, { origin: 'companion' })
      if (mode === 'selection' && nodeId === 'east') {
        armed = true
        // Deliver the next presentation from a native frame while the engine is idle.
        map.jumpTo({ center: [180.1, 0] })
      }
    }
  })

  if (mode === 'selection') {
    const before = (await ready(0)).revision!.sequence
    geo.setClustering(clustering)
    await ready(before)
  } else await ready(0)

  return {
    showDateline() {
      armed = true
      map.jumpTo({ center: [180, 0] })
      geo.setClustering(clustering)
    },
    read() {
      const state = geo.getState(),
        cluster = state.clusters[0]
      return {
        status: state.status,
        members: cluster?.members,
        nestedMembers,
        selected: engine.getInteractionState().selectedNodeIds,
        marker: cluster && geo.projectGeo(cluster.anchor)
      }
    },
    dispose() {
      list.dispose()
      input.dispose()
      off()
      container.remove()
      const retired = current.dispose()
      map.remove()
      return retired
    }
  }
}

async function mountObserverBudget(count: number | 'persistent') {
  const map = await openClusterMap(180),
    current = scene(map),
    { geo, engine, ready } = current,
    container = document.createElement('div')
  document.body.append(container)
  const before = (await ready(0)).revision!.sequence
  geo.setClustering({ radiusPx: 8, spiderfyMax: 0 })
  await ready(before)

  let armed = false,
    disposeOnError = false,
    turns = 0,
    removed = false,
    callsAfterRemoval = 0,
    delivered: GeoAdapterState | undefined
  const early = Array.from(
    { length: count === 'persistent' ? 1 : count },
    () => {
      const off = geo.subscribe((state) => {
        if (!armed) return
        if (state.status === 'error' && count === 'persistent') {
          if (disposeOnError) geo.dispose()
          else {
            geo.refresh()
            engine.render()
          }
          return
        }
        if (state.status !== 'ready' && state.reason !== 'clustering') return
        turns++
        removed = true
        offRemoved()
        if (count !== 'persistent') off()
        engine.render()
      })
      return off
    }
  )
  const offRemoved = geo.subscribe(() => {
    if (removed) callsAfterRemoval++
  })
  const offLate = geo.subscribe((state) => {
    delivered = state
  })
  const list = attachGeoClusterList(container, { adapter: geo, onSelect() {} })
  return {
    async run(source: 'public' | 'native', retire = false) {
      armed = true
      disposeOnError = retire
      let thrown: string | undefined
      try {
        if (source === 'public')
          geo.setClustering({ radiusPx: 24, spiderfyMax: 0 })
        else map.jumpTo({ center: [180.1, 0] })
      } catch (error) {
        thrown = error instanceof Error ? error.name : String(error)
      }
      // Exercise any engine frame still queued by one of the observers.
      for (let frame = 0; frame < 3; frame++) await nextFrame()
      const state = geo.getState()
      return {
        thrown,
        state: state.status,
        reason: state.reason,
        delivered: delivered?.status,
        deliveredRevision: delivered?.revision?.sequence ?? null,
        currentRevision: state.revision?.sequence ?? null,
        turns,
        callsAfterRemoval,
        mapListeners: state.resources.mapListeners
      }
    },
    recover() {
      armed = false
      geo.refresh()
    },
    dispose() {
      list.dispose()
      for (const off of early) off()
      offLate()
      offRemoved()
      container.remove()
      const retired = current.dispose()
      map.remove()
      return retired
    }
  }
}

declare global {
  interface Window {
    runGeoQuality: typeof runQuality
    runImageSourceExport: typeof runImageSourceExport
    runImageSourceReadiness: typeof runImageSourceReadiness
    mountReentrantClusters: typeof mountReentrantClusters
    reentrantClusters: Awaited<ReturnType<typeof mountReentrantClusters>>
    mountObserverBudget: typeof mountObserverBudget
    observerBudget: Awaited<ReturnType<typeof mountObserverBudget>>
  }
}
window.runGeoQuality = runQuality
window.runImageSourceExport = runImageSourceExport
window.runImageSourceReadiness = runImageSourceReadiness
window.mountReentrantClusters = mountReentrantClusters
window.mountObserverBudget = mountObserverBudget
