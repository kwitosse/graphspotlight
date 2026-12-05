import { createGraphStore } from '@graphspotlight/core'
import { createSelectionState } from '@graphspotlight/interactions'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  resolveGeoAnchors,
  GeoAnchorError,
  parseGeoSavedState,
  GeoSavedStateError,
  type GeoAnchorBinding,
  type GeoAnchorLimits,
  type GeoAnchorOutcome,
  type GeoSavedState
} from '@graphspotlight/adapter-maplibre'
import {
  createMapLibreAdapter,
  GeoAdapterError,
  type GeoAdapterState,
  type GeoCompositeExportCapability,
  type GeoCompositeExportOptions,
  type GeoCompositeSourceReadiness,
  type GeoInputCallbacks,
  type GeoInputResultOptions,
  type GeoInputTarget,
  type GeoPointerEvent,
  type GeoMapEvent,
  type GeoModeResult,
  type GeoSavedModeOptions,
  type GeoWorkGuard,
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
  let warnedCameraIntent: boolean | undefined
  let lastDuration: number | undefined
  let padding = { top: 0, right: 0, bottom: 0, left: 0 }
  let pending: number | undefined
  const events = new Map<GeoMapEvent, Set<(payload?: unknown) => void>>()
  const emit = (type: GeoMapEvent, payload?: unknown) =>
    events.get(type)?.forEach((listener) => listener(payload))
  const abort = new AbortController()
  for (const type of ['click', 'mousemove'] as const)
    canvas.addEventListener(
      type,
      (originalEvent) => {
        const bounds = canvas.getBoundingClientRect()
        emit(type, {
          point: {
            x: originalEvent.clientX - bounds.left,
            y: originalEvent.clientY - bounds.top
          },
          originalEvent
        })
      },
      { signal: abort.signal }
    )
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
  function move(lng: number, lat: number, nextZoom: number, event?: unknown) {
    emit('movestart', event)
    center.lng = lng
    center.lat = lat
    zoom = nextZoom
    emit('move', event)
    emit('moveend', event)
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
    getPadding() {
      const logicalPadding: ReturnType<
        NonNullable<MapLibreHost['getPadding']>
      > = {
        top: padding.top,
        right: padding.right,
        bottom: padding.bottom,
        left: padding.left
      }
      return logicalPadding
    },
    triggerRepaint: repaint,
    isStyleLoaded: () => true,
    areTilesLoaded: () => true,
    isMoving: () => false,
    getStyle: () => ({
      sources: { survey: { attribution: 'Synthetic local map' } }
    }),
    project({ lng, lat }) {
      const position = project({ lng, lat })
      const local: ReturnType<MapLibreHost['project']> = {
        x: position.x,
        y: position.y
      }
      return local
    },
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
      lastDuration = options.duration
      move(options.center[0], options.center[1], options.zoom ?? zoom)
    },
    jumpTo(options, event) {
      warnedCameraIntent = Boolean(event?.graphoraGeoModeIntent)
      padding = { ...options.padding }
      move(options.center[0], options.center[1], options.zoom, event)
    },
    stop() {
      if (pending !== undefined) view.cancelAnimationFrame(pending)
      pending = undefined
    }
  }
  repaint()
  return {
    host,
    cameraCommand: () => ({
      duration: lastDuration,
      restoredMode: warnedCameraIntent
    }),
    close() {
      abort.abort()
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
    anchors: anchors && {
      ...anchors.report,
      identityUnits: anchors.report.identityUnits
    },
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
    clusters: clusters.map((cluster) => ({
      id: cluster.id,
      count: cluster.count,
      members: cluster.members,
      memberKeys: cluster.memberKeys,
      spiderfied: cluster.spiderfied,
      anchor: cluster.anchor,
      bounds: cluster.bounds
    })),
    resources
  }
}

export function mountGeoFrame(
  stage: HTMLElement,
  publish: (value: unknown) => void
) {
  const map = surveyMap(stage)
  const graphHost = stage.ownerDocument.createElement('div')
  Object.assign(graphHost.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none'
  })
  stage.append(graphHost)
  const binding: GeoAnchorBinding = {
    id: 'survey-positions',
    read: (node) => node.attributes.site
  }
  let sourceReadiness: GeoCompositeSourceReadiness = 'ready'
  const adapter = createMapLibreAdapter({
    binding,
    getCompositeSourceReadiness: (host) =>
      host === map.host ? sourceReadiness : 'unknown'
  })
  const engine = createGraphEngine({
    renderer: adapter.renderer,
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          data: 'Port operations',
          position: { x: -60, y: 0 },
          attributes: { site: { longitude: 9.4, latitude: 53.55 } }
        },
        {
          id: 'storage',
          label: 'Storage',
          position: { x: 60, y: 0 },
          attributes: { site: { longitude: 10.7, latitude: 53.48 } }
        },
        { id: 'pending', label: 'Unsurveyed' }
      ],
      edges: [
        {
          id: 'traffic',
          source: 'gateway',
          target: 'storage',
          data: 'Hourly transfer'
        },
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
  let mapInput: unknown
  let mapFocus: unknown
  let mapHover: unknown
  let mapActivation: unknown
  let mapSelection = createSelectionState()
  let mapError: string | undefined
  let failSelection = false
  const inspect = (state = adapter.getState()) => {
    if (!active) return
    const capability: GeoCompositeExportCapability =
      adapter.getCompositeExportCapability()
    publish({
      action,
      mapInput,
      mapFocus,
      mapHover,
      mapActivation,
      mapSelection,
      mapError,
      state: readState(state),
      camera: {
        center: map.host.getCenter(),
        zoom: map.host.getZoom(),
        command: map.cameraCommand()
      },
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
  const modeOptions: GeoSavedModeOptions = {
    sourceScopeId: 'service-survey',
    providerId: 'local-mercator',
    styleId: 'survey-day',
    bindingId: binding.id,
    codecId: 'survey-camera',
    motion: false,
    initialCamera: {
      center: { longitude: 10.02, latitude: 53.52 },
      zoom: 7,
      padding: { top: 2, right: 4, bottom: 6, left: 8 }
    }
  }
  const mode = adapter.attachSavedMode(modeOptions)
  function modeResult({ mode, sourceVersion, ready }: GeoModeResult) {
    return { mode, sourceVersion, ready }
  }
  function pointer(kind: string, event: GeoPointerEvent, extra?: unknown) {
    const { screenPoint, worldPoint, viewport, nativeEvent, label, geo } = event
    mapInput = {
      kind,
      screenPoint,
      worldPoint,
      zoom: viewport.zoom,
      event: nativeEvent.type,
      label: label?.text,
      geographic: geo?.lngLat,
      cluster: geo?.cluster?.id,
      extra
    }
    inspect()
  }
  const callbacks: GeoInputCallbacks = {
    onNodeClick: (event) =>
      pointer('node', event, { nodeId: event.nodeId, data: event.data }),
    onEdgeClick: (event) =>
      pointer('edge', event, { edgeId: event.edgeId, data: event.data }),
    onCanvasClick: (event) => pointer('canvas', event),
    onClusterClick: (event) => {
      const { bounds, memberKeys, count } = event.cluster
      pointer('cluster', event, {
        bounds: {
          west: bounds.west,
          east: bounds.east,
          south: bounds.south,
          north: bounds.north
        },
        memberKeys,
        count
      })
    },
    onActivate(target, origin) {
      mapActivation = { target, origin }
      inspect()
    },
    onSelectionChange(selection) {
      mapSelection = selection
      inspect()
    },
    onError(error) {
      mapError = error.message
      inspect()
    },
    onFocusChange(target) {
      mapFocus = target
      inspect()
    },
    onHoverChange(target) {
      if (target?.type === 'node')
        mapHover = {
          type: target.type,
          nodeId: target.nodeId,
          label: target.label?.text
        }
      else if (target?.type === 'edge')
        mapHover = {
          type: target.type,
          edgeId: target.edgeId,
          label: target.label?.text
        }
      else mapHover = null
      inspect()
    }
  }
  const input = adapter.attachInput({
    surface: graphHost,
    callbacks: () => callbacks,
    selection() {
      if (failSelection) throw new Error('Example selection reader failed.')
      return mapSelection
    }
  })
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
          {
            padding: { top: 20, right: 20, bottom: 20, left: 20 },
            maxZoom: 7,
            duration: 0
          }
        )
      )
    },
    readInputTargets() {
      assess('read input targets', () => {
        const gateway = adapter.projectGeo({ longitude: 9.4, latitude: 53.55 })
        const storage = adapter.projectGeo({ longitude: 10.7, latitude: 53.48 })
        const cluster = adapter.getState().clusters[0]
        return {
          gateway,
          edge: {
            x: (gateway.x + storage.x) / 2,
            y: (gateway.y + storage.y) / 2
          },
          background: { x: 24, y: 225 },
          cluster: cluster && adapter.projectGeo(cluster.anchor)
        }
      })
    },
    inspectResults() {
      assess('bounded geographic results', () => {
        const query: GeoInputResultOptions = {
          query: 'Gateway',
          nodeText: (node) => (node.id === 'gateway' ? 'Gateway intake' : ''),
          edgeText: (edge) =>
            edge.id === 'traffic' ? 'Traffic from gateway' : '',
          maxCandidates: 12,
          maxRows: 4,
          maxQueryUnits: 40,
          maxLabelUnits: 64,
          maxTextUnits: 200
        }
        return input.getResults(query)
      })
    },
    focusInput() {
      const target: GeoInputTarget = { type: 'node', nodeId: 'storage' }
      input.focus(target)
      assess('focused geographic result', () => target)
    },
    activateInput(simulateFailure = false) {
      action = simulateFailure
        ? 'selection callback failed'
        : 'activated result'
      failSelection = simulateFailure
      try {
        input.activate(
          { type: 'node', nodeId: 'storage' },
          {
            selection: 'replace',
            origin: 'companion'
          }
        )
      } catch (error) {
        if (!simulateFailure) throw error
      } finally {
        failSelection = false
        if (simulateFailure) input.enable()
      }
      inspect()
    },
    fitCluster() {
      assess('fit cluster members', () => {
        const cluster = adapter.getState().clusters[0]
        if (!cluster) return null
        adapter.fitGeoCluster(cluster.id, { duration: 0, maxZoom: 8 })
        return { members: cluster.members }
      })
    },
    cluster() {
      assess('cluster surveyed points', () => {
        const center = map.host.getCenter()
        map.host.stop?.()
        map.host.jumpTo?.({
          center: [center.lng, center.lat],
          zoom: 6,
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        })
        adapter.setClustering({ radiusPx: 150, minPoints: 2, spiderfyMax: 0 })
        adapter.refresh()
        engine.render()
      })
    },
    setMode(next: 'topology' | 'geo') {
      assess('show ' + next, () => {
        const changed = mode.setMode(next)
        return { ...modeResult(changed), activeMode: mode.getMode() }
      })
    },
    resetCamera() {
      assess('reset geographic camera', () => modeResult(mode.resetGeo()))
    },
    captureCamera() {
      assess('saved geographic camera', () => {
        const payload = mode.codec.capture()
        if (payload === null) return null
        const {
          version,
          sourceScopeId,
          providerId,
          styleId,
          bindingId,
          mode: savedMode,
          camera
        }: GeoSavedState = parseGeoSavedState(payload)
        return {
          codec: mode.codec.id,
          version,
          sourceScopeId,
          providerId,
          styleId,
          bindingId,
          mode: savedMode,
          camera
        }
      })
    },
    guardAfterChange() {
      assess('discard asynchronous work after a source change', () => {
        const guard: GeoWorkGuard = mode.captureWorkGuard()
        const before = guard.isCurrent()
        engine.store.updateNodeAttributes('gateway', {
          label: 'Gateway r' + engine.snapshot().version
        })
        return {
          before,
          aborted: guard.signal.aborted,
          mayPublish: guard.isCurrent(),
          retired: mode.disposed
        }
      })
    },
    validateBindings() {
      assess('check saved binding ownership', () => {
        const previous = mode.codec.capture()
        adapter.setBinding({ ...binding, id: 'temporary-survey' })
        try {
          mode.resetGeo()
          return { rejected: false }
        } catch (error) {
          if (!(error instanceof GeoAdapterError)) throw error
          const diagnostic = structuredClone({
            kind: error.kind,
            message: error.message
          })
          const received = new GeoAdapterError(
            diagnostic.kind,
            diagnostic.message,
            { cause: error }
          )
          return {
            rejected: true,
            cause:
              received.cause instanceof Error
                ? received.cause.message
                : undefined,
            kind: received.kind,
            message: received.message,
            previous
          }
        } finally {
          adapter.setBinding(binding)
        }
      })
    },
    inspectAnchorBudget(limited: boolean) {
      assess(
        limited ? 'geographic admission limit' : 'inspect admitted anchors',
        () => {
          const limits: GeoAnchorLimits = {
            maxNodes: limited ? 2 : 40,
            maxIdentityUnits: 4000
          }
          try {
            const admitted = resolveGeoAnchors(engine.snapshot(), binding, {
              limits
            })
            const polarSource = createGraphStore({
              nodes: [
                {
                  id: 'polar',
                  attributes: { site: { longitude: 0, latitude: 89 } }
                }
              ]
            }).snapshot()
            const polar = resolveGeoAnchors(polarSource, binding).nodes
            return [...admitted.nodes, ...polar].map(
              (item: GeoAnchorOutcome) => {
                if (item.status === 'valid')
                  return {
                    key: item.key,
                    location: [item.longitude, item.latitude]
                  }
                if (item.status === 'unsupported-projection')
                  return {
                    key: item.key,
                    latitude: item.latitude,
                    reason: item.reason
                  }
                if (item.status === 'missing') {
                  const location: GeoAnchorOutcome = {
                    id: item.id,
                    key: item.key,
                    status: item.status,
                    reason: item.reason
                  }
                  return {
                    key: location.key,
                    status: location.status,
                    reason: location.reason
                  }
                }
                return { key: item.key, reason: item.reason }
              }
            )
          } catch (error) {
            if (!(error instanceof GeoAnchorError)) throw error
            const diagnostic = structuredClone({
              kind: error.kind,
              message: error.message
            })
            const received = new GeoAnchorError(
              diagnostic.kind,
              diagnostic.message
            )
            return { kind: received.kind, message: received.message }
          }
        }
      )
    },
    inspectDamagedCamera() {
      assess('reject unsupported saved camera version', () => {
        const payload = parseGeoSavedState(mode.codec.capture())
        try {
          return parseGeoSavedState({ ...payload, version: 2 })
        } catch (error) {
          if (!(error instanceof GeoSavedStateError)) throw error
          const diagnostic = structuredClone({
            kind: error.kind,
            message: error.message
          })
          const received = new GeoSavedStateError(
            diagnostic.kind,
            diagnostic.message
          )
          return { kind: received.kind, message: received.message }
        }
      })
    },
    setEnabled(on: boolean) {
      assess(on ? 'enabled' : 'disabled', () =>
        on ? owned.enable() : owned.disable()
      )
    },
    setSourceReadiness(readiness: GeoCompositeSourceReadiness) {
      sourceReadiness = readiness
      action = 'changed host source evidence'
      result = undefined
      inspect()
    },
    async capture(tight: boolean, explicitAttribution = false) {
      action = 'capture requested'
      try {
        const credits: Pick<
          GeoCompositeExportOptions,
          'attribution' | 'additionalAttribution'
        > = explicitAttribution
          ? { attribution: ['Local survey and public service graph'] }
          : { additionalAttribution: ['Service survey'] }
        const composite = await adapter.exportComposite({
          ...credits,
          maxDimension: tight ? 16 : 1600,
          maxPixels: 1000000,
          timeoutMs: 1500,
          signal: signal.signal
        })
        const {
          type,
          kind,
          dataUrl,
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
          png: dataUrl.startsWith('data:image/png;base64,'),
          width,
          height,
          displayWidth,
          displayHeight,
          attribution,
          pixelRatio,
          revision: readRevision(revision),
          camera: {
            longitude: camera.longitude,
            latitude: camera.latitude,
            zoom: camera.zoom
          },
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
      mode.dispose()
      input.dispose()
      owned.dispose()
      engine.destroy()
      adapter.dispose()
      map.close()
      graphHost.remove()
    }
  }
}
