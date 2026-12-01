import { createGraphEngine } from '@graphspotlight/engine'
import {
  createMapLibreAdapter,
  GeoAdapterError,
  type GeoAdapterState,
  type GeoMapEvent,
  type GeoPresentationRevision,
  type MapLibreHost
} from '@graphspotlight/adapter-maplibre/maplibre'

const mapPoint = (lng: number, lat: number) => ({
  x: (lng + 180) / 360,
  y: (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2
})

/** Local Mercator drawing surface implementing the adapter's public host interface. */
function surveyMap(container: HTMLElement) {
  const canvas = container.ownerDocument.createElement('canvas')
  Object.assign(canvas.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%'
  })
  container.append(canvas)
  const ctx = canvas.getContext('2d')
  const view = container.ownerDocument.defaultView
  if (!ctx || !view)
    throw new Error('The geographic fixture needs a Canvas 2D surface.')
  const center = { lng: 10, lat: 53.5 }
  let zoom = 7
  let pending: number | undefined
  const events = new Map<GeoMapEvent, Set<() => void>>()
  const emit = (type: GeoMapEvent) =>
    events.get(type)?.forEach((listener) => listener())
  const project = ({ lng, lat }: { lng: number; lat: number }) => {
    const from = mapPoint(center.lng, center.lat)
    const to = mapPoint(lng, lat)
    const scale = 256 * 2 ** zoom
    return {
      x: canvas.clientWidth / 2 + (to.x - from.x) * scale,
      y: canvas.clientHeight / 2 + (to.y - from.y) * scale
    }
  }
  const repaint = () => {
    if (pending !== undefined) return
    pending = view.requestAnimationFrame(() => {
      pending = undefined
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      ctx.fillStyle = '#e5edf1'
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = '#d1dedf'
      ctx.strokeStyle = '#aac6cc'
      for (const lng of [8, 9, 10, 11, 12]) {
        const point = project({ lng, lat: center.lat })
        ctx.beginPath()
        ctx.moveTo(point.x, 0)
        ctx.lineTo(point.x, height)
        ctx.stroke()
      }
      const channel = project({ lng: 10, lat: 53.42 })
      ctx.fillStyle = '#aecbdc'
      ctx.fillRect(0, channel.y - 8, width, 16)
      ctx.fillStyle = '#395161'
      ctx.font = '12px system-ui'
      ctx.fillText('Local Mercator survey', 12, 22)
      emit('render')
    })
  }
  function move(lng: number, lat: number, nextZoom: number) {
    emit('movestart')
    center.lng = lng
    center.lat = lat
    zoom = nextZoom
    emit('move')
    emit('moveend')
    repaint()
  }
  const host: MapLibreHost = {
    version: '6.19.0',
    on(type, listener) {
      const list = events.get(type) ?? new Set()
      list.add(listener)
      events.set(type, list)
    },
    off(type, listener) {
      events.get(type)?.delete(listener)
    },
    getContainer: () => container,
    getCanvas: () => canvas,
    getCanvasContainer: () => container,
    getCenter: () => ({ ...center }),
    getZoom: () => zoom,
    getMinZoom: () => 2,
    getMaxZoom: () => 15,
    getPitch: () => 0,
    getBearing: () => 0,
    getRoll: () => 0,
    getProjection: () => ({ type: 'mercator' }),
    getTerrain: () => null,
    getRenderWorldCopies: () => false,
    getPixelRatio: () => 1,
    getPadding: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    triggerRepaint: repaint,
    isStyleLoaded: () => true,
    areTilesLoaded: () => true,
    isMoving: () => false,
    getStyle: () => ({
      sources: { survey: { attribution: 'Synthetic local map' } }
    }),
    project,
    unproject([x, y]) {
      const from = mapPoint(center.lng, center.lat)
      const scale = 256 * 2 ** zoom
      const px = from.x + (x - canvas.clientWidth / 2) / scale
      const py = from.y + (y - canvas.clientHeight / 2) / scale
      return {
        lng: 360 * px - 180,
        lat: (180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * py)))
      }
    },
    fitBounds([sw, ne], options) {
      move(
        (sw[0] + ne[0]) / 2,
        (sw[1] + ne[1]) / 2,
        Math.min(options?.maxZoom ?? 8, 8)
      )
    },
    easeTo(options) {
      move(options.center[0], options.center[1], options.zoom ?? zoom)
    }
  }
  repaint()
  return {
    host,
    close() {
      if (pending !== undefined) view.cancelAnimationFrame(pending)
      events.clear()
      canvas.remove()
    }
  }
}

function readRevision(revision: GeoPresentationRevision | null) {
  if (!revision) return null
  const {
    sequence,
    activation,
    sourceVersion,
    viewId,
    viewVersion,
    binding,
    input,
    map,
    style,
    context,
    width,
    height,
    pixelRatio
  } = revision
  return {
    sequence,
    activation,
    sourceVersion,
    viewId,
    viewVersion,
    binding,
    input,
    map,
    style,
    context,
    width,
    height,
    pixelRatio
  }
}

function readState(state: GeoAdapterState) {
  const {
    status,
    reason,
    revision,
    anchors,
    omissions,
    omittedItems,
    omissionsTruncated,
    paintedFrames,
    initialRepaints,
    clusters,
    resources
  } = state
  return {
    status,
    reason,
    revision: readRevision(revision),
    anchors: anchors?.report,
    omissions: omissions.map(({ ownerType, id, key, reason }) => ({
      ownerType,
      id,
      key,
      reason
    })),
    omittedItems,
    omissionsTruncated,
    paintedFrames,
    initialRepaints,
    clusters,
    resources
  }
}

export function mountGeoFrame(
  stage: HTMLElement,
  publish: (value: unknown) => void
) {
  const map = surveyMap(stage)
  const graphHost = stage.ownerDocument.createElement('div')
  Object.assign(graphHost.style, { position: 'absolute', inset: '0' })
  stage.append(graphHost)
  const adapter = createMapLibreAdapter({
    binding: { id: 'survey-positions', read: (node) => node.attributes.site }
  })
  const engine = createGraphEngine({
    renderer: adapter.renderer,
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          attributes: { site: { longitude: 9.4, latitude: 53.55 } }
        },
        {
          id: 'storage',
          label: 'Storage',
          attributes: { site: { longitude: 10.7, latitude: 53.48 } }
        },
        { id: 'pending', label: 'Unsurveyed' }
      ],
      edges: [
        { id: 'traffic', source: 'gateway', target: 'storage' },
        { id: 'pending-link', source: 'gateway', target: 'pending' }
      ]
    },
    viewId: 'geo-survey'
  })
  const owned = adapter.attach(engine, map.host, { enabled: true })
  const signal = new AbortController()
  let active = true
  let action = 'attached'
  let result: unknown
  const inspect = (state = adapter.getState()) => {
    if (!active) return
    const capability = adapter.getCompositeExportCapability()
    publish({
      action,
      state: readState(state),
      camera: { center: map.host.getCenter(), zoom: map.host.getZoom() },
      exportCapability:
        capability.status === 'available'
          ? { status: capability.status, scope: capability.scope }
          : {
              status: capability.status,
              reason: capability.reason,
              detail: capability.detail
            },
      result
    })
  }
  const stop = adapter.subscribe(inspect)
  engine.mount(graphHost)
  engine.render()
  inspect()
  function assess(label: string, probe: () => unknown) {
    action = label
    try {
      result = probe()
    } catch (error) {
      if (!(error instanceof GeoAdapterError)) throw error
      result = { kind: error.kind, message: error.message }
    }
    inspect()
  }
  return {
    pick() {
      assess('picked gateway', () => {
        const screen = adapter.projectGeo({ longitude: 9.4, latitude: 53.55 })
        const roundTrip = adapter.unprojectGeo(screen)
        const hit = adapter.pickGeo(screen)
        if (!hit) return { screen, roundTrip, target: null }
        return {
          screen,
          roundTrip,
          target: hit.hit.type,
          point: hit.screenPoint,
          coordinate: hit.lngLat,
          anchor: hit.anchor,
          endpoints: hit.endpoints,
          revision: hit.revision.sequence
        }
      })
    },
    focus() {
      assess('focused storage', () =>
        adapter.focusGeo({ nodeId: 'storage' }, { zoom: 8, duration: 0 })
      )
    },
    fit() {
      assess('fit survey bounds', () =>
        adapter.fitGeoBounds(
          { west: 9.2, east: 11.1, south: 53.3, north: 53.8 },
          { padding: 20, maxZoom: 7, duration: 0 }
        )
      )
    },
    setEnabled(on: boolean) {
      assess(on ? 'enabled' : 'disabled', () =>
        on ? owned.enable() : owned.disable()
      )
    },
    async capture(tight: boolean) {
      action = 'capture requested'
      try {
        const composite = await adapter.exportComposite({
          additionalAttribution: ['Service survey'],
          maxDimension: tight ? 16 : 1600,
          maxPixels: 1000000,
          timeoutMs: 1500,
          signal: signal.signal
        })
        const {
          type,
          kind,
          width,
          height,
          displayWidth,
          displayHeight,
          attribution,
          pixelRatio,
          revision,
          camera,
          omittedLayerIds,
          assetFallbacks,
          waitMs
        } = composite
        result = {
          type,
          kind,
          width,
          height,
          displayWidth,
          displayHeight,
          attribution,
          pixelRatio,
          revision: readRevision(revision),
          camera,
          omittedLayerIds,
          assetFallbacks,
          measuredWait: Number.isFinite(waitMs)
        }
        action = 'captured composite'
      } catch (error) {
        if (!(error instanceof GeoAdapterError)) throw error
        result = { kind: error.kind, message: error.message }
        action = 'rejected composite'
      }
      inspect()
    },
    close() {
      active = false
      signal.abort()
      stop()
      owned.dispose()
      engine.destroy()
      adapter.dispose()
      map.close()
      graphHost.remove()
    }
  }
}
