import {
  installGraphExtension,
  type GraphEngine,
  type GraphExtensionHandle,
  type GraphViewSnapshot
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  type GraphRenderer,
  type GraphRenderFrame,
  type RenderSnapshot,
  type ScreenPoint,
  type GraphLayer,
  type GraphLayerHandle,
  type GraphRendererFrameCapability
} from '@graphspotlight/renderer'
import {
  resolveGeoAnchors,
  GeoAnchorError,
  type GeoAnchorSnapshot
} from './anchors.js'
import { canonicalLongitude } from './relationships.js'
import { GeoScope } from './maplibre-scope.js'
import { attachGeoInput } from './maplibre-input.js'
import type { GeoInputHandle } from './maplibre-input-types.js'
import { attachGeoSavedMode } from './maplibre-saved-mode.js'
import type {
  captureComposite,
  compositeOptions,
  PendingComposite
} from './maplibre-export.js'
import type { GeoCompositeExportCapability } from './maplibre-export-types.js'
import {
  clusterConfig,
  clusterZoom,
  type ClusterConfig,
  type GeoCluster
} from './maplibre-cluster.js'
import type { GeoSavedModeHandle } from './maplibre-saved-mode-types.js'
import {
  createGeoPresentation,
  surface,
  hostCapability,
  versionMismatch
} from './maplibre-presentation.js'
import {
  createRouteReader,
  type EdgeRouteReader,
  type EdgeRoutes
} from './edge-routes.js'
import {
  ownRecord,
  bindingConfig,
  anchorConfig,
  presentationConfig,
  layerConfig,
  coordinate
} from './maplibre-validation.js'
import {
  GeoAdapterError,
  type GeoAdapterState,
  type MapLibreAdapterOptions,
  type MapLibreAdapter,
  type MapLibreHost,
  type GeoMapEvent,
  type GeoPresentationRevision,
  type GeoCameraOptions,
  type GeoCoordinate
} from './maplibre-types.js'
const maxStateNotificationPasses = 32
const notificationBudgetReason = 'observer-notification-budget'
let sequence = 0
const wrappedRenderers = new WeakSet<object>()
/**
 * One optional renderer facade, borrowing one app-owned map. No map library import.
 * The export of map and graph comes from the caller, so that only MapLibre loads it.
 */
export function createGeoAdapter<
  N = unknown,
  E = unknown,
  T extends GraphRenderer<N, E> = CanvasGraphRenderer<N, E>
>(
  configuration: MapLibreAdapterOptions<N, E, T>,
  composite?: {
    captureComposite: typeof captureComposite
    compositeOptions: typeof compositeOptions
  }
): MapLibreAdapter<N, E, T> {
  const config = ownRecord(configuration, [
      'binding',
      'edgeRoute',
      'worldPolicy',
      'anchorLimits',
      'presentationLimits',
      'createRenderer',
      'geoLayerIds',
      'clustering',
      'getCompositeSourceReadiness'
    ]),
    anchorLimits = anchorConfig(
      config.anchorLimits as MapLibreAdapterOptions<N, E, T>['anchorLimits']
    ),
    limits = presentationConfig(
      config.presentationLimits as MapLibreAdapterOptions<
        N,
        E,
        T
      >['presentationLimits']
    ),
    geoLayers = layerConfig(config.geoLayerIds as readonly string[] | undefined)
  const configuredWorldPolicy = config.worldPolicy as
    'single' | 'nearest' | undefined
  if (
    configuredWorldPolicy !== undefined &&
    configuredWorldPolicy !== 'single' &&
    configuredWorldPolicy !== 'nearest'
  )
    throw new GeoAdapterError('options', 'Invalid geographic world policy.')
  // Without the option, `attach` takes what the map does.
  let worldPolicy: 'single' | 'nearest' = configuredWorldPolicy ?? 'single'
  let clustering: ClusterConfig | null = clusterConfig(
      config.clustering as MapLibreAdapterOptions<N, E, T>['clustering']
    ),
    lastClusterZoom: number | null = null
  let binding = bindingConfig(
    config.binding as MapLibreAdapterOptions<N, E, T>['binding']
  ) as MapLibreAdapterOptions<N, E, T>['binding'] | null
  const { edgeRoute } = config
  if (edgeRoute !== undefined && typeof edgeRoute !== 'function')
    throw new GeoAdapterError('options', 'edgeRoute must be a function.')
  const routeReader = edgeRoute
    ? createRouteReader(edgeRoute as EdgeRouteReader<E>)
    : null
  if (
    config.createRenderer !== undefined &&
    typeof config.createRenderer !== 'function'
  )
    throw new GeoAdapterError('options', 'createRenderer must be a function.')
  const getCompositeSourceReadiness = config.getCompositeSourceReadiness
  if (
    getCompositeSourceReadiness !== undefined &&
    typeof getCompositeSourceReadiness !== 'function'
  )
    throw new GeoAdapterError(
      'options',
      'getCompositeSourceReadiness must be a function.'
    )
  let engine: GraphEngine<N, E> | null = null,
    map: MapLibreHost | null = null,
    attachment: GraphExtensionHandle | null = null,
    inputHandle: GeoInputHandle<N, E> | null = null,
    savedModeHandle: GeoSavedModeHandle<N, E> | null = null,
    attachingSavedMode = false,
    presentationHold: object | null = null,
    attachingInput = false,
    activeScope: GeoScope | null = null,
    root: HTMLElement | null = null,
    mounted = false,
    targetMounted = false,
    disposed = false,
    rendererDestroyed = false,
    enabled = false,
    epoch = 0,
    activation = 0,
    attachAttempt = 0,
    attaching = false,
    inputOrdinal = 0,
    bindingRevision = 0,
    mapRevision = 0,
    styleRevision = 0,
    contextRevision = 0,
    publicationSequence = 0,
    paintedFrames = 0,
    initialRepaints = 0,
    input: RenderSnapshot<N, E> | null = null,
    presentation: readonly [GraphRenderFrame?] = [],
    anchors: GeoAnchorSnapshot | null = null,
    anchorBindingRevision = -1,
    routes: EdgeRoutes | null = null,
    contextLost = false,
    awaitingHostRender = false,
    cameraDirty = false,
    styleReady = false,
    status: GeoAdapterState['status'] = 'detached',
    reason = 'not-attached',
    notifying = false,
    observerBudgetExceeded = false,
    stateVersion = 0,
    invalidator: (() => void) | null = null,
    topologyReady = true,
    painting = false,
    everGeographic = false
  let published: {
    input: RenderSnapshot<N, E>
    snapshot: RenderSnapshot<N, E>
    view: GraphViewSnapshot<N, E>
    revision: GeoPresentationRevision
    stamp: number
    camera: string
    omissions: GeoAdapterState['omissions']
    omittedItems: number
    omissionsTruncated: boolean
    clusters: readonly GeoCluster[]
    clusterZoom: number | null
  } | null = null
  const counts = {
      mapListeners: 0,
      engineListeners: 0,
      domListeners: 0,
      observers: 0
    },
    subscribers = new Set<(state: GeoAdapterState) => void>(),
    pendingComposites = new Set<PendingComposite>(),
    tileErrors = new Set<string>(),
    failedSourceHosts = new WeakSet<MapLibreHost>(),
    layers = new Map<string, GraphLayerHandle>(),
    /** Layers that take each place from the picture, so they fit on a map. */
    mapLayers = new WeakSet<GraphLayerHandle>()
  const compositeSourceFailure = (host: MapLibreHost) => {
    if (failedSourceHosts.has(host)) return 'map-error'
    if (!getCompositeSourceReadiness) return null
    try {
      const readiness = getCompositeSourceReadiness(host)
      if (readiness === 'ready') return null
      if (readiness === 'failed') return 'map-error'
    } catch {
      // A failed check cannot establish that this frame is complete.
    }
    return 'source-readiness-unknown'
  }
  const pixelRatio = () =>
    enabled && map
      ? map.getPixelRatio()
      : typeof globalThis.devicePixelRatio === 'number'
        ? globalThis.devicePixelRatio
        : 1
  const target = (
    config.createRenderer
      ? Reflect.apply(config.createRenderer, undefined, [
          Object.freeze({ pixelRatio })
        ])
      : new CanvasGraphRenderer<N, E>({ pixelRatio })
  ) as T
  if (
    !target ||
    typeof target.mount !== 'function' ||
    typeof target.render !== 'function' ||
    typeof target.pick !== 'function' ||
    typeof target.resize !== 'function' ||
    typeof target.unmount !== 'function'
  )
    throw new GeoAdapterError(
      'options',
      'Renderer factory must return a fresh GraphRenderer.'
    )
  if (wrappedRenderers.has(target))
    throw new GeoAdapterError(
      'options',
      'Renderer already has a geographic adapter.'
    )
  wrappedRenderers.add(target)
  const state = (): GeoAdapterState =>
    Object.freeze({
      status,
      reason,
      revision: published?.revision ?? null,
      anchors,
      omissions: published?.omissions ?? Object.freeze([]),
      omittedItems: published?.omittedItems ?? 0,
      omissionsTruncated: published?.omissionsTruncated ?? false,
      routeIssues: routes?.issues ?? Object.freeze([]),
      clusters: published?.clusters ?? Object.freeze([]),
      paintedFrames,
      initialRepaints,
      resources: Object.freeze({
        ...counts,
        roots: root ? 1 : 0,
        pendingFrames: 0 as const
      })
    })
  const notify = () => {
    stateVersion++
    if (notifying) return
    notifying = true
    const errors: unknown[] = []
    try {
      // Coalesce nested publications and restart with the newest snapshot.
      for (let pass = 1; ; pass++) {
        const version = stateVersion,
          current = state()
        for (const listener of [...subscribers]) {
          if (version !== stateVersion) break
          if (!subscribers.has(listener)) continue
          try {
            listener(current)
          } catch (error) {
            errors.push(error)
          }
        }
        if (version === stateVersion || current.status === 'disposed') break
        if (pass === maxStateNotificationPasses && !disposed) {
          errors.push(new Error('Geo observer notifications did not settle.'))
          // Retire the paint before delivering one final error or disposal pass.
          runtimeFailure(notificationBudgetReason)
        }
      }
    } finally {
      notifying = false
      if (disposed) subscribers.clear()
    }
    if (errors.length) throw new AggregateError(errors, 'Geo observers failed.')
  }
  const setState = (next: GeoAdapterState['status'], why: string) => {
    if (
      observerBudgetExceeded &&
      (notifying || (next !== 'disabled' && next !== 'detached'))
    )
      return
    const changed = status !== next || reason !== why
    status = next
    reason = why
    if (changed) notify()
  }
  const hide = () => {
    published = null
    if (root) root.style.visibility = 'hidden'
  }
  const markDirty = (why = 'frame') => {
    epoch++
    if (enabled && !disposed && !observerBudgetExceeded) {
      hide()
      setState('waiting', why)
    }
  }
  const requestRender = () => {
    if (rendererDestroyed || !mounted || observerBudgetExceeded) return
    if (invalidator) invalidator()
    else engine?.invalidateRender()
  }
  const cancelComposites = (kind: GeoAdapterError['kind'], why: string) => {
    if (!pendingComposites.size) return
    const error = new GeoAdapterError(kind, why)
    for (const pending of [...pendingComposites]) pending.cancel(error)
  }
  const closeScope = () => {
    cancelComposites('stale', 'geo-export-cancelled')
    tileErrors.clear()
    const previous = activeScope
    activeScope = null
    epoch++
    published = null
    previous?.close()
  }
  const runtimeFailure = (why = 'host-render-or-observer-error') => {
    if (disposed || observerBudgetExceeded) return
    observerBudgetExceeded = why === notificationBudgetReason
    hide()
    epoch++
    try {
      closeScope()
    } catch {
      /* State truthfully exposes any host refusing cleanup. */
    }
    if (disposed) return
    status = 'error'
    reason = why
    try {
      notify()
    } catch {
      /* Do not throw through native map events. */
    }
  }
  const guarded = (work: () => void) => () => {
    try {
      work()
    } catch (error) {
      if (error instanceof GeoAdapterError && error.kind === 'stale') return
      runtimeFailure()
    }
  }
  // MapLibre reports a style as loaded only while no tile is pending. Its geometry
  // stays valid while tiles load, so ask again only after a style replacement.
  const styleUsable = (host: MapLibreHost) =>
    (styleReady ||= host.isStyleLoaded() === true)
  const cameraStamp = (host: MapLibreHost) => {
    const center = host.getCenter(),
      canvas = host.getCanvas(),
      padding = host.getPadding()
    return JSON.stringify([
      center.lng,
      center.lat,
      host.getZoom(),
      host.getBearing(),
      host.getPitch(),
      host.getRoll(),
      host.getProjection()?.type,
      host.getTerrain() != null,
      host.getRenderWorldCopies(),
      host.getPixelRatio(),
      padding.top,
      padding.right,
      padding.bottom,
      padding.left,
      canvas.clientWidth,
      canvas.clientHeight,
      canvas.width,
      canvas.height
    ])
  }
  const suspended = (why: string) => {
    hide()
    const isNew = status !== 'suspended' || reason !== why
    setState('suspended', why)
    if (!isNew) return
    // A map that is just being resized or tilted back needs no advice.
    setTimeout(() => {
      if (status !== 'suspended' || reason !== why) return
      import('./suspend-warning.js').then(
        ({ warnSuspended }) => warnSuspended(why),
        () => {}
      )
    }, 1000)
  }
  const current = () => {
    if (
      !enabled ||
      disposed ||
      rendererDestroyed ||
      !mounted ||
      !activeScope ||
      activeScope.closed ||
      !engine ||
      !map ||
      !root
    )
      throw new GeoAdapterError('stale', 'inactive-geo-session')
    return { owner: engine, host: map, scope: activeScope, surface: root }
  }
  const paint = (fromMap = false) => {
    if (observerBudgetExceeded) return
    if (enabled && presentationHold) return setState('waiting', 'saved-restore')
    const { owner, host, scope, surface: ownedRoot } = current()
    if (!input) return setState('waiting', 'engine-input')
    const source = owner.snapshot(),
      view = owner.viewSnapshot(),
      capturedInput = input,
      stamp = epoch,
      bindingAtStart = bindingRevision
    const guard = () => {
      if (
        activeScope !== scope ||
        scope.closed ||
        !enabled ||
        disposed ||
        rendererDestroyed ||
        engine !== owner ||
        map !== host ||
        !mounted ||
        input !== capturedInput ||
        epoch !== stamp ||
        bindingRevision !== bindingAtStart ||
        owner.snapshot().version !== source.version ||
        owner.viewSnapshot() !== view
      )
        throw new GeoAdapterError('stale', 'superseded-geo-presentation')
    }
    guard()
    if (
      capturedInput.sourceVersion !== source.version ||
      capturedInput.view?.id !== view.view?.id ||
      capturedInput.view?.version !== view.view?.version
    )
      return setState('waiting', 'engine-input')
    if (
      !anchors ||
      anchors.sourceVersion !== source.version ||
      anchorBindingRevision !== bindingAtStart
    ) {
      anchors = resolveGeoAnchors(source, binding!, {
        limits: anchorLimits,
        isCurrent: () => {
          guard()
          return true
        }
      })
      anchorBindingRevision = bindingAtStart
      routes = routeReader?.readAll(source.edges) ?? null
    }
    guard()
    if (routes && routes.pointCount > limits.maxRoutePoints)
      return suspended('route-point-budget')
    if (contextLost) return suspended('context-lost')
    if (!styleUsable(host)) return suspended('style-not-loaded')
    const capability = hostCapability(host, worldPolicy)
    if (capability) return suspended(capability)
    if ((cameraDirty || awaitingHostRender) && !fromMap)
      return setState('waiting', 'host-frame')
    const camera = cameraStamp(host)
    if (
      published?.input === capturedInput &&
      published.stamp === stamp &&
      published.camera === camera
    )
      return
    if (
      [...layers].some(
        ([id, handle]) =>
          handle.enabled &&
          !handle.disposed &&
          !geoLayers.has(id) &&
          !mapLayers.has(handle)
      )
    )
      return suspended('unlisted-layer')
    const size = surface(host, ownedRoot)
    const zoomStep = clustering
      ? clusterZoom(host.getZoom(), lastClusterZoom)
      : null
    const projected = createGeoPresentation(
      capturedInput,
      view,
      anchors,
      host,
      size,
      limits,
      guard,
      worldPolicy,
      clustering && zoomStep !== null
        ? { config: clustering, zoom: zoomStep }
        : null,
      routes?.byKey
    )
    const revision = Object.freeze({
      sequence: ++publicationSequence,
      activation,
      sourceVersion: source.version,
      ...(view.view
        ? { viewId: view.view.id, viewVersion: view.view.version }
        : {}),
      binding: bindingAtStart,
      input: inputOrdinal,
      map: mapRevision,
      style: styleRevision,
      context: contextRevision,
      ...size
    })
    try {
      Reflect.apply(target.resize, target, [
        { width: size.width, height: size.height }
      ])
      guard()
      painting = true
      try {
        Reflect.apply(target.render, target, [
          projected.snapshot,
          ...presentation
        ])
      } finally {
        painting = false
      }
      guard()
      if (cameraStamp(host) !== camera)
        throw new GeoAdapterError('stale', 'camera-changed-during-paint')
      cameraDirty = false
      awaitingHostRender = false
      topologyReady = false
      everGeographic = true
      paintedFrames++
      published = {
        input: capturedInput,
        view,
        revision,
        stamp,
        camera,
        ...projected,
        clusterZoom: zoomStep
      }
      lastClusterZoom = zoomStep
      ownedRoot.style.visibility = 'visible'
      ownedRoot.style.pointerEvents = 'none'
      status = 'ready'
      reason = 'ready'
      notify()
      guard()
    } catch (error) {
      if (published?.revision === revision) hide()
      if (
        root === ownedRoot &&
        enabled &&
        activeScope === scope &&
        epoch === stamp &&
        !published
      )
        ownedRoot.style.visibility = 'hidden'
      throw error
    }
  }
  const tryPaint = (fromMap = false) => {
    try {
      paint(fromMap)
    } catch (error) {
      if (error instanceof GeoAdapterError && error.kind === 'stale') return
      if (error instanceof GeoAnchorError && error.kind === 'stale') return
      if (error instanceof GeoAdapterError || error instanceof GeoAnchorError) {
        suspended(
          error instanceof GeoAdapterError
            ? error.message
            : `anchors-${error.kind}`
        )
        return
      }
      throw error
    }
  }
  const topology = () => {
    if (!mounted || !input || rendererDestroyed) return
    Reflect.apply(target.render, target, [input, ...presentation])
    topologyReady = true
    if (root) {
      root.style.visibility = 'visible'
      root.style.pointerEvents = 'auto'
    }
  }
  const startScope = () => {
    if (
      activeScope ||
      observerBudgetExceeded ||
      !enabled ||
      !mounted ||
      disposed ||
      rendererDestroyed ||
      !engine ||
      !map ||
      !root
    )
      return
    const scope = new GeoScope(),
      owner = engine,
      host = map,
      ownedRoot = root
    let initialFrameRequested = false
    styleReady = false
    activeScope = scope
    activation++
    epoch++
    const guard = () => {
      if (
        activeScope !== scope ||
        scope.closed ||
        !enabled ||
        !mounted ||
        disposed ||
        rendererDestroyed ||
        engine !== owner ||
        map !== host ||
        root !== ownedRoot
      )
        throw new GeoAdapterError('stale', 'activation-superseded')
    }
    const listen = (
      event: GeoMapEvent,
      callback: (payload?: unknown) => void
    ) => {
      const listener = (payload?: unknown) =>
          guarded(() => {
            guard()
            callback(payload)
          })(),
        remove = () => {
          try {
            Reflect.apply(host.off, host, [event, listener])
          } catch (first) {
            try {
              Reflect.apply(host.off, host, [event, listener])
            } catch {
              throw first
            }
          }
        }
      let acquired = false
      scope.own(() => {
        if (acquired) {
          remove()
          acquired = false
          counts.mapListeners--
        }
      })
      // Mark before on: a host may register then throw or reenter before returning.
      acquired = true
      counts.mapListeners++
      try {
        Reflect.apply(host.on, host, [event, listener])
        guard()
      } catch (error) {
        if (scope.closed) {
          remove()
          if (acquired) {
            acquired = false
            counts.mapListeners--
          }
        }
        throw error
      }
    }
    const engineListen = (
      register: (callback: () => void) => () => void,
      callback: () => void
    ) => {
      let off: (() => void) | null = null
      scope.own(() => {
        if (off) {
          const remove = off
          off = null
          remove()
          counts.engineListeners--
        }
      })
      off = register(
        guarded(() => {
          guard()
          callback()
        })
      )
      counts.engineListeners++
      try {
        guard()
      } catch (error) {
        const remove = off
        off = null
        remove()
        counts.engineListeners--
        throw error
      }
    }
    try {
      engineListen(
        (callback) => owner.on('graph:changed', callback),
        () => {
          anchors = null
          markDirty('source')
          requestRender()
        }
      )
      engineListen(
        (callback) => owner.onLifecycle('view:changed', callback),
        () => {
          markDirty('view')
          requestRender()
        }
      )
      engineListen(
        (callback) =>
          owner.onLifecycle('render:scheduled', (event) => {
            if (event.reason !== 'renderer-frame') callback()
          }),
        () => markDirty('engine-input')
      )
      engineListen(
        (callback) => owner.onLifecycle('render:error', callback),
        () => suspended('engine-render-error')
      )
      listen('move', () => {
        mapRevision++
        cameraDirty = true
        markDirty('host-frame')
      })
      listen('resize', () => {
        mapRevision++
        cameraDirty = true
        markDirty('host-frame')
        const canvas = host.getCanvas(),
          viewport = owner.getViewport()
        if (
          canvas.clientWidth > 0 &&
          canvas.clientHeight > 0 &&
          (viewport.width !== canvas.clientWidth ||
            viewport.height !== canvas.clientHeight)
        )
          owner.resize({
            width: canvas.clientWidth,
            height: canvas.clientHeight
          })
      })
      listen('render', () => {
        if (!styleUsable(host) || contextLost) return
        // This host frame has committed even if the newest engine input arrives later.
        cameraDirty = false
        awaitingHostRender = false
        tryPaint(true)
        const frame = target.frame
        if (published && frame && Reflect.apply(frame.needsFrame, frame, []))
          requestRender()
      })
      listen('styledataloading', () => {
        styleReady = false
        styleRevision++
        cameraDirty = true
        markDirty('style')
      })
      listen('styledata', () => {
        styleRevision++
        cameraDirty = true
        markDirty('style')
      })
      listen('style.load', () => {
        styleReady = true
        tileErrors.clear()
        // A new style reinitializes sources. Source-data events also fire for
        // coordinate-only updates and cannot establish that an image loaded.
        failedSourceHosts.delete(host)
        styleRevision++
        cameraDirty = true
        markDirty('style-frame')
      })
      listen('webglcontextlost', () => {
        contextRevision++
        contextLost = true
        awaitingHostRender = true
        mapRevision++
        // A lost context may stop host frames altogether.
        cancelComposites('state', 'geo-export-context-lost')
        markDirty('context-lost')
      })
      listen('webglcontextrestored', () => {
        contextRevision++
        contextLost = false
        awaitingHostRender = true
        mapRevision++
        markDirty('context-frame')
      })
      for (const event of ['terrain', 'projectiontransition'] as const)
        listen(event, () => {
          mapRevision++
          cameraDirty = true
          markDirty('capability')
        })
      listen('error', (payload) => {
        const key = tileKey(payload)
        if (key !== null) tileErrors.add(key)
        else if (
          typeof (payload as { sourceId?: unknown } | null)?.sourceId ===
          'string'
        )
          failedSourceHosts.add(host)
        suspended('host-error')
        // Many errors, such as a query for a missing layer, cause no host frame.
        requestRender()
      })
      listen('sourcedata', (payload) => {
        const key = tileKey(payload)
        if (key !== null) tileErrors.delete(key)
      })
      listen('remove', () => {
        try {
          attachment?.dispose()
        } finally {
          if (!rendererDestroyed) owner.unmount()
        }
      })
      const win = ownedRoot.ownerDocument.defaultView
      if (win) {
        const onResize = guarded(() => {
          guard()
          mapRevision++
          cameraDirty = true
          markDirty('resize')
          requestRender()
        })
        let acquired = false
        scope.own(() => {
          if (acquired) {
            win.removeEventListener('resize', onResize)
            acquired = false
            counts.domListeners--
          }
        })
        acquired = true
        counts.domListeners++
        try {
          win.addEventListener('resize', onResize)
          guard()
        } catch (error) {
          if (scope.closed) {
            win.removeEventListener('resize', onResize)
            if (acquired) {
              acquired = false
              counts.domListeners--
            }
          }
          throw error
        }
      }
      const Resize = ownedRoot.ownerDocument.defaultView?.ResizeObserver
      if (Resize) {
        const observer = new Resize(
          guarded(() => {
            guard()
            markDirty('resize')
            requestRender()
          })
        )
        counts.observers++
        scope.own(() => {
          observer.disconnect()
          counts.observers--
        })
        try {
          observer.observe(ownedRoot)
          guard()
        } catch (error) {
          if (scope.closed) observer.disconnect()
          throw error
        }
      }
      guard()
      cameraDirty = true
      awaitingHostRender = true
      markDirty('initial-host-frame')
      guard()
      if (!initialFrameRequested) {
        // Own the finite barrier before calling a potentially reentrant host.
        initialFrameRequested = true
        initialRepaints++
        host.triggerRepaint()
        guard()
      }
      requestRender()
    } catch (error) {
      if (activeScope === scope) activeScope = null
      try {
        scope.close()
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          'Geo attach and cleanup failed.'
        )
      }
      throw error
    }
  }
  const optionalMethods = new Set([
    'pickLabel',
    'exportImage',
    'exportSvg',
    'setInvalidationHandler',
    'addLayer'
  ])
  const frameCache = new WeakMap<object, GraphRendererFrameCapability>()
  const overrides: Record<string, unknown> = {
    // The map itself lies behind the graph.
    setBackdrop: undefined,
    mount: (container: HTMLElement) => {
      if (rendererDestroyed)
        throw new GeoAdapterError('state', 'Renderer destroyed.')
      if (mounted) return
      const owned = container.ownerDocument.createElement('div')
      root = owned
      owned.dataset.graphoraGeoSurface = ''
      Object.assign(owned.style, {
        position: 'relative',
        width: '100%',
        height: '100%',
        visibility: enabled ? 'hidden' : 'visible'
      })
      try {
        container.appendChild(owned)
        targetMounted = true
        Reflect.apply(target.mount, target, [owned])
        if (rendererDestroyed)
          throw new GeoAdapterError('stale', 'Destroyed during mount.')
        mounted = true
        startScope()
      } catch (error) {
        mounted = false
        const errors: unknown[] = [error]
        try {
          closeScope()
        } catch (e) {
          errors.push(e)
        }
        if (targetMounted)
          try {
            Reflect.apply(target.unmount, target, [])
          } catch (e) {
            errors.push(e)
          }
        targetMounted = false
        owned.remove()
        if (root === owned) root = null
        throw new AggregateError(errors, 'Geo renderer mount failed.')
      }
    },
    unmount: () => {
      mounted = false
      epoch++
      hide()
      const errors: unknown[] = []
      try {
        closeScope()
      } catch (error) {
        errors.push(error)
      }
      if (targetMounted)
        try {
          Reflect.apply(target.unmount, target, [])
        } catch (error) {
          errors.push(error)
        }
      targetMounted = false
      root?.remove()
      root = null
      input = null
      anchors = null
      presentation = []
      topologyReady = true
      try {
        if (!disposed)
          setState(
            enabled ? 'waiting' : 'detached',
            enabled ? 'mount' : 'unmounted'
          )
      } catch (error) {
        errors.push(error)
      }
      if (errors.length)
        throw new AggregateError(errors, 'Geo unmount cleanup failed.')
    },
    destroy: () => {
      if (rendererDestroyed) return
      rendererDestroyed = true
      const errors: unknown[] = []
      try {
        api.dispose()
      } catch (error) {
        errors.push(error)
      }
      try {
        ;(overrides.unmount as () => void)()
      } catch (error) {
        errors.push(error)
      }
      try {
        if (typeof target.destroy === 'function')
          Reflect.apply(target.destroy, target, [])
      } catch (error) {
        errors.push(error)
      }
      invalidator = null
      layers.clear()
      if (errors.length)
        throw new AggregateError(errors, 'Geo renderer destruction failed.')
    },
    resize: (size: Parameters<GraphRenderer['resize']>[0]) => {
      if (enabled) {
        // Engine.resize replaces its canonical viewport/input before this call.
        // A native frame must not republish the previous Engine snapshot while
        // the scheduled render is pending. Only the next render acknowledges it.
        input = null
        markDirty('resize')
        // Geographic target size belongs to the host and is applied by paint.
        // Forwarding the topology size here could clear a newer reentrant paint.
        return
      }
      Reflect.apply(target.resize, target, [size])
    },
    render: (
      snapshot: RenderSnapshot<N, E>,
      ...args: readonly [GraphRenderFrame?]
    ) => {
      input = snapshot
      presentation = args
      inputOrdinal++
      epoch++
      if (!enabled || disposed) {
        topology()
        return
      }
      hide()
      startScope()
      try {
        tryPaint()
      } catch (error) {
        runtimeFailure()
        throw error
      }
    },
    pick: (point: ScreenPoint, snapshot?: RenderSnapshot<N, E>) => {
      if (!enabled || disposed)
        return !everGeographic || topologyReady
          ? Reflect.apply(target.pick, target, [point, snapshot])
          : null
      if (!isPublishedCurrent(snapshot)) return null
      const publication = published!
      const hit = Reflect.apply(target.pick, target, [
        point,
        publication.snapshot
      ])
      if (published !== publication || !isPublishedCurrent(snapshot))
        return null
      if (
        hit?.type === 'node' &&
        publication.clusters.some((item) => item.id === hit.node.key)
      )
        return {
          type: 'canvas' as const,
          screenPoint: hit.screenPoint,
          worldPoint: hit.worldPoint
        }
      if (hit?.type !== 'edge') return hit
      const original = publication.input.edges.find((e) => e.id === hit.edgeId)
      return original
        ? {
            ...hit,
            edge: {
              ...hit.edge,
              key: original.key,
              sourceKey: original.sourceKey,
              targetKey: original.targetKey
            },
            ...(hit.label
              ? { label: { ...hit.label, ownerKey: original.key } }
              : {})
          }
        : null
    },
    pickLabel: (point: ScreenPoint, snapshot?: RenderSnapshot<N, E>) => {
      if (!enabled || disposed)
        return !everGeographic || topologyReady
          ? Reflect.apply(target.pickLabel!, target, [point, snapshot])
          : null
      if (!isPublishedCurrent(snapshot)) return null
      const publication = published!
      const hit = Reflect.apply(target.pickLabel!, target, [
        point,
        publication.snapshot
      ])
      if (published !== publication || !isPublishedCurrent(snapshot))
        return null
      if (hit?.type !== 'edge') return hit
      const original = publication.input.edges.find((e) => e.id === hit.edgeId)
      return original
        ? {
            ...hit,
            edge: {
              ...hit.edge,
              key: original.key,
              sourceKey: original.sourceKey,
              targetKey: original.targetKey
            },
            label: { ...hit.label, ownerKey: original.key }
          }
        : null
    },
    setInvalidationHandler: (next: (() => void) | null) => {
      invalidator = next
      Reflect.apply(target.setInvalidationHandler!, target, [
        next === null
          ? null
          : () => {
              if (enabled) markDirty('renderer-input')
              next()
            }
      ])
    },
    addLayer: (layer: GraphLayer<N, E>, options?: { enabled?: boolean }) => {
      if (layers.size >= 256)
        throw new GeoAdapterError(
          'limit',
          'At most256 tracked layers are supported.'
        )
      const add = (
        target as T & {
          addLayer: (
            layer: GraphLayer<N, E>,
            options?: { enabled?: boolean }
          ) => GraphLayerHandle
        }
      ).addLayer
      const handle = Reflect.apply(add, target, [
        layer,
        options
      ]) as GraphLayerHandle
      layers.set(layer.id, handle)
      if (layer.fitsMaps === true) mapLayers.add(handle)
      if (enabled) {
        markDirty('layer')
        requestRender()
      }
      return Object.freeze({
        id: handle.id,
        get enabled() {
          return handle.enabled
        },
        get disposed() {
          return handle.disposed
        },
        enable: () => {
          Reflect.apply(handle.enable, handle, [])
          if (enabled) {
            markDirty('layer')
            requestRender()
          }
        },
        disable: () => {
          Reflect.apply(handle.disable, handle, [])
          if (enabled) {
            markDirty('layer')
            requestRender()
          }
        },
        dispose: () => {
          try {
            Reflect.apply(handle.dispose, handle, [])
          } finally {
            if (layers.get(layer.id) === handle) {
              layers.delete(layer.id)
              if (enabled) {
                markDirty('layer')
                requestRender()
              }
            }
          }
        }
      })
    }
  }
  for (const method of ['exportImage', 'exportSvg'])
    overrides[method] = (...args: unknown[]) => {
      if (enabled && !disposed)
        throw new GeoAdapterError('unsupported', 'geo-export-unsupported')
      if (everGeographic && !topologyReady)
        throw new GeoAdapterError('state', 'topology-frame-pending')
      const callback = Reflect.get(target, method, target)
      if (typeof callback !== 'function')
        throw new GeoAdapterError('unsupported', `${method}-unsupported`)
      return Reflect.apply(callback, target, args)
    }
  const bound = new Map<PropertyKey, { original: unknown; bound: unknown }>()
  const facade = new Proxy(Object.create(Object.getPrototypeOf(target)) as T, {
    get(_unused, key) {
      if (key === 'frame') {
        const frame = Reflect.get(target, key, target) as
          GraphRendererFrameCapability | undefined
        if (
          !frame ||
          typeof frame !== 'object' ||
          typeof frame.needsFrame !== 'function' ||
          typeof frame.onError !== 'function'
        )
          return frame
        if (!frameCache.has(frame))
          frameCache.set(
            frame,
            Object.freeze({
              needsFrame: () =>
                enabled && !disposed && status !== 'ready'
                  ? false
                  : Reflect.apply(frame.needsFrame, frame, []),
              onError: (error: unknown) =>
                Reflect.apply(frame.onError, frame, [error])
            })
          )
        return frameCache.get(frame)
      }
      if (typeof key === 'string' && Object.hasOwn(overrides, key)) {
        if (
          optionalMethods.has(key) &&
          typeof Reflect.get(target, key, target) !== 'function'
        )
          return undefined
        return overrides[key]
      }
      const value = Reflect.get(target, key, target)
      if (typeof value !== 'function' || key === 'constructor') return value
      if (bound.get(key)?.original !== value)
        bound.set(key, { original: value, bound: value.bind(target) })
      return bound.get(key)!.bound
    },
    set(_unused, key, value) {
      return Reflect.set(target, key, value, target)
    },
    has(_unused, key) {
      return typeof key === 'string' && Object.hasOwn(overrides, key)
        ? !optionalMethods.has(key) ||
            typeof Reflect.get(target, key, target) === 'function'
        : Reflect.has(target, key)
    }
  })
  function isPublishedCurrent(snapshot?: RenderSnapshot<N, E>): boolean {
    if (
      !published ||
      !engine ||
      !map ||
      !enabled ||
      disposed ||
      !mounted ||
      status !== 'ready' ||
      (snapshot !== undefined && snapshot !== published.input)
    )
      return false
    try {
      return (
        published.stamp === epoch &&
        engine.snapshot().version === published.revision.sourceVersion &&
        engine.viewSnapshot() === published.view &&
        !hostCapability(map, worldPolicy) &&
        !contextLost &&
        styleUsable(map) &&
        cameraStamp(map) === published.camera
      )
    } catch {
      return false
    }
  }
  const requireCurrent = () => {
    if (!isPublishedCurrent())
      throw new GeoAdapterError('state', 'geo-frame-not-current')
    return { host: map!, owner: engine!, publication: published!, stamp: epoch }
  }
  const projectPoint = (host: MapLibreHost, point: GeoCoordinate) => {
    const { x, y } = host.project({
      lng: canonicalLongitude(
        point.longitude,
        worldPolicy === 'nearest' ? host.getCenter().lng : 0
      ),
      lat: point.latitude
    })
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new GeoAdapterError('unsupported', 'projection-range')
    return Object.freeze({ x, y })
  }
  const beginCameraAction = () => {
    const session = current(),
      stamp = epoch
    markDirty('camera-action')
    if (
      epoch !== stamp + 1 ||
      activeScope !== session.scope ||
      session.scope.closed ||
      !enabled ||
      disposed ||
      rendererDestroyed ||
      !mounted ||
      engine !== session.owner ||
      map !== session.host ||
      root !== session.surface
    )
      throw new GeoAdapterError('stale', 'camera-action-superseded')
  }
  const ensurePoint = (point: ScreenPoint) => {
    // Native MapLibre events carry Point instances, not plain records.
    if (!point || typeof point !== 'object' || Array.isArray(point))
      throw new GeoAdapterError('input', 'Finite CSS screen point required.')
    const x = Object.getOwnPropertyDescriptor(point, 'x'),
      y = Object.getOwnPropertyDescriptor(point, 'y')
    const value = {
      x: x && Object.hasOwn(x, 'value') ? x.value : undefined,
      y: y && Object.hasOwn(y, 'value') ? y.value : undefined
    }
    if (
      typeof value.x !== 'number' ||
      !Number.isFinite(value.x) ||
      typeof value.y !== 'number' ||
      !Number.isFinite(value.y)
    )
      throw new GeoAdapterError('input', 'Finite CSS screen point required.')
    return { x: value.x, y: value.y }
  }
  const cameraOptions = (
    raw: GeoCameraOptions | undefined
  ): GeoCameraOptions => {
    const value = ownRecord(raw === undefined ? {} : raw, [
        'padding',
        'maxZoom',
        'duration'
      ]),
      current = requireCurrent(),
      duration = value.duration === undefined ? 0 : value.duration
    if (
      typeof duration !== 'number' ||
      !Number.isFinite(duration) ||
      duration < 0 ||
      duration > 10000
    )
      throw new GeoAdapterError(
        'input',
        'Camera duration must be within0..10000ms.'
      )
    const maxZoom = value.maxZoom
    if (
      maxZoom !== undefined &&
      (typeof maxZoom !== 'number' ||
        !Number.isFinite(maxZoom) ||
        maxZoom < current.host.getMinZoom() ||
        maxZoom > current.host.getMaxZoom())
    )
      throw new GeoAdapterError(
        'input',
        'maxZoom must respect host zoom bounds.'
      )
    const padding = value.padding === undefined ? 0 : value.padding,
      parts =
        typeof padding === 'number'
          ? { top: padding, right: padding, bottom: padding, left: padding }
          : ownRecord(padding, ['top', 'right', 'bottom', 'left'])
    for (const name of ['top', 'right', 'bottom', 'left'])
      if (
        typeof parts[name as keyof typeof parts] !== 'number' ||
        !Number.isFinite(parts[name as keyof typeof parts]) ||
        (parts[name as keyof typeof parts] as number) < 0 ||
        (parts[name as keyof typeof parts] as number) > 10000
      )
        throw new GeoAdapterError(
          'input',
          'Finite nonnegative CSS padding required.'
        )
    if (
      (parts.left as number) + (parts.right as number) >=
        current.publication.revision.width ||
      (parts.top as number) + (parts.bottom as number) >=
        current.publication.revision.height
    )
      throw new GeoAdapterError('input', 'Padding leaves no drawable area.')
    return {
      duration,
      padding: parts as {
        top: number
        right: number
        bottom: number
        left: number
      },
      ...(maxZoom === undefined ? {} : { maxZoom: maxZoom as number })
    }
  }
  const api: MapLibreAdapter<N, E, T> = {
    renderer: facade,
    attach: (owner, host, options = {}) => {
      if (disposed || rendererDestroyed)
        throw new GeoAdapterError('state', 'Geo adapter disposed.')
      if (attaching) throw new GeoAdapterError('state', 'attach-in-progress')
      const opts = ownRecord(options, ['enabled'])
      if (opts.enabled !== undefined && typeof opts.enabled !== 'boolean')
        throw new GeoAdapterError('options', 'enabled must be boolean.')
      if (attachment) {
        if (engine === owner && map === host) return attachment
        throw new GeoAdapterError(
          'state',
          'Dispose the previous attachment first.'
        )
      }
      if (versionMismatch(host))
        throw new GeoAdapterError('unsupported', 'map-version')
      worldPolicy =
        configuredWorldPolicy ??
        (host.getRenderWorldCopies() ? 'nearest' : 'single')
      const attempt = ++attachAttempt
      attaching = true
      engine = owner
      map = host
      try {
        const handle = installGraphExtension(
          owner,
          {
            id: `geo-maplibre:${++sequence}`,
            category: 'plugin',
            activate: (context) => {
              if (!notifying) observerBudgetExceeded = false
              enabled = true
              epoch++
              contextLost = false
              awaitingHostRender = false
              cameraDirty = false
              context.onCleanup(() => {
                enabled = false
                epoch++
                hide()
                const errors: unknown[] = []
                try {
                  closeScope()
                } catch (error) {
                  errors.push(error)
                }
                anchors = null
                try {
                  if (!disposed) setState('disabled', 'disabled')
                } catch (error) {
                  errors.push(error)
                }
                if (!rendererDestroyed && mounted)
                  try {
                    owner.render()
                    requestRender()
                  } catch (error) {
                    errors.push(error)
                  }
                if (errors.length)
                  throw new AggregateError(
                    errors,
                    'Geo disable cleanup failed.'
                  )
              })
              if (disposed || context.signal.aborted)
                throw new GeoAdapterError(
                  'stale',
                  'Disposed during activation.'
                )
              startScope()
              setState('waiting', mounted ? 'initial-frame' : 'mount')
              requestRender()
            },
            dispose: () => {
              const errors: unknown[] = []
              try {
                savedModeHandle?.dispose()
              } catch (error) {
                errors.push(error)
              }
              try {
                inputHandle?.dispose()
              } catch (error) {
                errors.push(error)
              }
              enabled = false
              epoch++
              published = null
              anchors = null
              engine = null
              map = null
              attachment = null
              try {
                if (!disposed) setState('detached', 'detached')
              } catch (error) {
                errors.push(error)
              }
              if (errors.length)
                throw new AggregateError(
                  errors,
                  'Geo attachment disposal failed.'
                )
            }
          },
          { enabled: opts.enabled as boolean | undefined }
        )
        if (disposed) {
          handle.dispose()
          throw new GeoAdapterError('stale', 'Disposed during attach.')
        }
        attachment = handle
        return handle
      } catch (error) {
        if (attachAttempt === attempt) {
          engine = null
          map = null
          attachment = null
          enabled = false
          // Extension rollback may already have painted current topology.
          if (!topologyReady) hide()
        }
        throw error
      } finally {
        attaching = false
      }
    },
    attachInput: (options) => {
      if (
        disposed ||
        rendererDestroyed ||
        !attachment ||
        attachment.disposed ||
        !engine ||
        !map ||
        attachingInput ||
        (inputHandle && !inputHandle.disposed)
      )
        throw new GeoAdapterError(
          'state',
          'One input owner requires a completed live Geo attachment.'
        )
      const owner = engine,
        host = map,
        parent = attachment
      attachingInput = true
      let candidate: GeoInputHandle<N, E> | null = null
      const owns = () =>
        !disposed &&
        !rendererDestroyed &&
        engine === owner &&
        map === host &&
        attachment === parent &&
        !parent.disposed
      try {
        candidate = attachGeoInput(owner, host, api, options, owns, () => {
          if (inputHandle === candidate) inputHandle = null
        })
        if (!owns() || candidate.disposed) {
          candidate.dispose()
          throw new GeoAdapterError('stale', 'Input attachment superseded.')
        }
        inputHandle = candidate
        return candidate
      } finally {
        attachingInput = false
      }
    },
    attachSavedMode: (options) => {
      if (
        disposed ||
        rendererDestroyed ||
        !attachment ||
        attachment.disposed ||
        !engine ||
        !map ||
        attachingSavedMode ||
        (savedModeHandle && !savedModeHandle.disposed)
      )
        throw new GeoAdapterError(
          'state',
          'One saved-mode bridge requires a completed live Geo attachment.'
        )
      const owner = engine,
        host = map,
        parent = attachment
      let candidate: GeoSavedModeHandle<N, E> | null = null
      const owns = () =>
        !disposed &&
        !rendererDestroyed &&
        engine === owner &&
        map === host &&
        attachment === parent &&
        !parent.disposed
      attachingSavedMode = true
      try {
        candidate = attachGeoSavedMode(
          owner,
          host,
          {
            owns,
            worldPolicy,
            stamp: () =>
              Object.freeze({
                activation,
                binding: bindingRevision,
                map: mapRevision,
                style: styleRevision,
                context: contextRevision,
                contextLost,
                enabled
              }),
            styleUsable: () => styleUsable(host),
            bindingId: () => binding?.id ?? null,
            mode: (value) => {
              if (!owns())
                throw new GeoAdapterError(
                  'stale',
                  'Saved mode attachment retired.'
                )
              if (value) parent.enable()
              else parent.disable()
            },
            hold: () => {
              if (!owns())
                throw new GeoAdapterError(
                  'stale',
                  'Saved mode attachment retired.'
                )
              const token = {}
              presentationHold = token
              const release = () => {
                if (presentationHold !== token) return
                presentationHold = null
                if (engine && !engine.getDiagnostics().runtime.destroyed)
                  requestRender()
              }
              try {
                markDirty('saved-restore')
              } catch (error) {
                try {
                  release()
                } catch {
                  /* Preserve admission failure. */
                }
                throw error
              }
              return release
            },
            state,
            surface: () => root,
            subscribe: (listener) => api.subscribe(listener)
          },
          options,
          () => {
            if (savedModeHandle === candidate) savedModeHandle = null
          }
        )
        if (!owns() || candidate.disposed) {
          candidate.dispose()
          throw new GeoAdapterError(
            'stale',
            'Saved mode attachment superseded.'
          )
        }
        savedModeHandle = candidate
        return candidate
      } finally {
        attachingSavedMode = false
      }
    },
    getState: state,
    setClustering: (options) => {
      if (disposed) throw new GeoAdapterError('state', 'Geo adapter disposed.')
      clustering = clusterConfig(options)
      lastClusterZoom = null
      markDirty('clustering')
      if (enabled) {
        startScope()
        requestRender()
      }
    },
    fitGeoCluster: (clusterId, options) => {
      const { publication } = requireCurrent(),
        cluster = publication.clusters.find((item) => item.id === clusterId)
      if (!cluster)
        throw new GeoAdapterError('input', 'Unknown or stale cluster.')
      const { west, south, east, north } = cluster.bounds
      if (east - west < 1e-9 && north - south < 1e-9) {
        api.focusGeo(cluster.anchor, {
          zoom: map!.getMaxZoom(),
          duration: options?.duration ?? 0
        })
        return
      }
      api.fitGeoBounds(
        {
          west: canonicalLongitude(west, 0),
          south,
          east: canonicalLongitude(east, 0),
          north
        },
        { padding: 48, duration: 0, ...options }
      )
    },
    getCompositeExportCapability: (): GeoCompositeExportCapability => {
      const unavailable = (
        why: Extract<
          GeoCompositeExportCapability,
          { status: 'unavailable' }
        >['reason'],
        detail: string
      ) =>
        Object.freeze({ status: 'unavailable' as const, reason: why, detail })
      if (disposed) return unavailable('disposed', 'disposed')
      if (!enabled || !map) return unavailable('disabled', status)
      if (contextLost) return unavailable('context-lost', 'context-lost')
      if (tileErrors.size)
        return unavailable('missing-tiles', `${tileErrors.size} tile(s) failed`)
      const sourceFailure = compositeSourceFailure(map)
      if (sourceFailure)
        return unavailable(
          'not-ready',
          sourceFailure === 'map-error' ? 'source-error' : sourceFailure
        )
      if (status !== 'ready') return unavailable('not-ready', reason)
      if (typeof target.exportImage !== 'function')
        return unavailable('no-2d-canvas', 'renderer-export-unsupported')
      return Object.freeze({
        status: 'available' as const,
        scope: 'map+graph+attribution' as const
      })
    },
    exportComposite: (options) => {
      try {
        if (disposed)
          throw new GeoAdapterError('state', 'Geo adapter disposed.')
        const config = composite!.compositeOptions(options)
        if (!enabled || !map || !activeScope)
          throw new GeoAdapterError('state', 'geo-export-disabled')
        if (contextLost)
          throw new GeoAdapterError('state', 'geo-export-context-lost')
        const host = map
        const sourceFailure = compositeSourceFailure(host)
        if (sourceFailure)
          throw new GeoAdapterError('state', `geo-export-${sourceFailure}`)
        return composite!.captureComposite(
          {
            host,
            renderer: target as unknown as GraphRenderer<unknown, unknown>,
            isCurrent: () => map === host && isPublishedCurrent(),
            revision: () => published?.revision ?? null,
            contextLost: () => contextLost,
            missingTiles: () => tileErrors.size,
            fatal: () =>
              disposed
                ? 'disposed'
                : !enabled || map !== host
                  ? 'disabled'
                  : status === 'error'
                    ? 'adapter-error'
                    : status === 'suspended' &&
                        reason !== 'style-not-loaded' &&
                        reason !== 'context-lost'
                      ? `suspended-${reason}`
                      : compositeSourceFailure(host),
            countListener: (delta) => {
              counts.mapListeners += delta
            }
          },
          config,
          (pending) => {
            pendingComposites.add(pending)
            return () => pendingComposites.delete(pending)
          }
        )
      } catch (error) {
        return Promise.reject(error)
      }
    },
    subscribe: (listener) => {
      if (disposed) throw new GeoAdapterError('state', 'Geo adapter disposed.')
      if (typeof listener !== 'function')
        throw new GeoAdapterError('options', 'Listener must be a function.')
      if (subscribers.size >= 256 && !subscribers.has(listener))
        throw new GeoAdapterError(
          'limit',
          'At most256 state observers are supported.'
        )
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
      }
    },
    setBinding: (next) => {
      if (disposed) throw new GeoAdapterError('state', 'Geo adapter disposed.')
      binding = bindingConfig(next)
      bindingRevision++
      anchors = null
      markDirty('binding')
      if (enabled) {
        startScope()
        requestRender()
      }
    },
    refresh: () => {
      if (disposed) throw new GeoAdapterError('state', 'Geo adapter disposed.')
      if (observerBudgetExceeded && notifying) return
      observerBudgetExceeded = false
      routeReader?.forget()
      bindingRevision++
      anchors = null
      markDirty('refresh')
      if (enabled) {
        startScope()
        requestRender()
      }
    },
    projectGeo: (point) => {
      const p = coordinate(point)
      if (painting) return projectPoint(map!, p)
      const { host, stamp } = requireCurrent(),
        out = projectPoint(host, p)
      if (stamp !== epoch || !isPublishedCurrent())
        throw new GeoAdapterError('stale', 'Projection superseded.')
      return out
    },
    unprojectGeo: (point) => {
      const p = ensurePoint(point),
        { host, stamp } = requireCurrent(),
        out = host.unproject([p.x, p.y])
      if (stamp !== epoch || !isPublishedCurrent())
        throw new GeoAdapterError('stale', 'Projection superseded.')
      return coordinate(
        {
          longitude:
            worldPolicy === 'nearest' ? canonicalLongitude(out.lng) : out.lng,
          latitude: out.lat
        },
        false
      )
    },
    pickGeo: (point) => {
      const p = ensurePoint(point)
      if (!isPublishedCurrent()) return null
      const { owner, publication, stamp } = requireCurrent()
      if (publication.clusters.length) {
        const raw = Reflect.apply(target.pick, target, [
          p,
          publication.snapshot
        ]) as { type: string; node?: { key: string } } | null
        const cluster =
          raw?.type === 'node'
            ? publication.clusters.find((item) => item.id === raw.node!.key)
            : undefined
        if (cluster) {
          if (!isPublishedCurrent() || epoch !== stamp) return null
          const screenPoint = Object.freeze(p)
          return Object.freeze({
            revision: publication.revision,
            hit: Object.freeze({
              type: 'canvas' as const,
              screenPoint,
              worldPoint: screenPoint
            }),
            screenPoint,
            lngLat: api.unprojectGeo(p),
            anchor: cluster.anchor,
            cluster
          })
        }
      }
      const hit = owner.pick(p)
      if (!hit || !isPublishedCurrent() || epoch !== stamp) return null
      const lngLat = api.unprojectGeo(p),
        anchorByKey = new Map(anchors!.nodes.map((n) => [n.key, n]))
      let anchor: GeoCoordinate | undefined,
        endpoints: readonly [GeoCoordinate, GeoCoordinate] | undefined
      const get = (key: string) => {
        const a = anchorByKey.get(key)
        return a?.status === 'valid'
          ? Object.freeze({ longitude: a.longitude, latitude: a.latitude })
          : undefined
      }
      if (hit.type === 'node') anchor = get(hit.node.key)
      if (hit.type === 'edge') {
        const a = get(hit.edge.sourceKey),
          b = get(hit.edge.targetKey)
        if (a && b) endpoints = Object.freeze([a, b])
      }
      if (!isPublishedCurrent() || epoch !== stamp) return null
      return Object.freeze({
        revision: publication.revision,
        hit,
        screenPoint: Object.freeze(p),
        lngLat,
        ...(anchor ? { anchor } : {}),
        ...(endpoints ? { endpoints } : {})
      })
    },
    fitGeoBounds: (bounds, options) => {
      const raw = ownRecord(bounds, ['west', 'south', 'east', 'north']),
        a = coordinate({ longitude: raw.west, latitude: raw.south }),
        b = coordinate({ longitude: raw.east, latitude: raw.north }),
        opts = cameraOptions(options),
        { host } = requireCurrent(),
        beforeCamera = cameraStamp(host),
        beforeStyle = styleRevision,
        beforeContext = contextRevision
      const east =
        worldPolicy === 'nearest' && a.longitude > b.longitude
          ? b.longitude + 360
          : b.longitude
      if (
        a.longitude > east ||
        a.latitude > b.latitude ||
        east - a.longitude >= 180
      )
        throw new GeoAdapterError('unsupported', 'dateline-or-reversed-bounds')
      beginCameraAction()
      cameraDirty = true
      mapRevision++
      host.fitBounds(
        [
          [a.longitude, a.latitude],
          [east, b.latitude]
        ],
        opts
      )
      if (
        enabled &&
        map === host &&
        !contextLost &&
        styleRevision === beforeStyle &&
        contextRevision === beforeContext &&
        cameraStamp(host) === beforeCamera
      ) {
        cameraDirty = false
        tryPaint()
      }
    },
    focusGeo: (target, options = {}) => {
      const shape = ownRecord(target, ['nodeId', 'longitude', 'latitude'])
      const { host, owner } = requireCurrent()
      let p: GeoCoordinate
      if (Object.hasOwn(shape, 'nodeId')) {
        const value = ownRecord(shape, ['nodeId']).nodeId
        if (!(
          typeof value === 'string' ||
          (typeof value === 'number' && Number.isFinite(value))
        ))
          throw new GeoAdapterError('input', 'Valid source node ID required.')
        const key = String(value),
          view = owner.viewSnapshot(),
          proof = view.provenance.nodes.find((n) => n.visibleKey === key)
        if (!proof || proof.kind !== 'source')
          throw new GeoAdapterError('unsupported', 'hidden-or-synthetic-node')
        const anchor = anchors?.nodes.find((n) => n.key === key)
        if (anchor?.status !== 'valid')
          throw new GeoAdapterError('unsupported', 'node-anchor-unavailable')
        p = { longitude: anchor.longitude, latitude: anchor.latitude }
      } else p = coordinate(shape)
      const opts = ownRecord(options, ['zoom', 'duration']),
        zoom = opts.zoom,
        duration = opts.duration === undefined ? 0 : opts.duration
      if (
        typeof duration !== 'number' ||
        !Number.isFinite(duration) ||
        duration < 0 ||
        duration > 10000 ||
        (zoom !== undefined &&
          (typeof zoom !== 'number' ||
            !Number.isFinite(zoom) ||
            zoom < host.getMinZoom() ||
            zoom > host.getMaxZoom()))
      )
        throw new GeoAdapterError('input', 'Invalid focus camera options.')
      requireCurrent()
      const beforeCamera = cameraStamp(host),
        beforeStyle = styleRevision,
        beforeContext = contextRevision
      beginCameraAction()
      cameraDirty = true
      mapRevision++
      host.easeTo({
        center: [p.longitude, p.latitude],
        duration,
        ...(zoom === undefined ? {} : { zoom: zoom as number })
      })
      if (
        enabled &&
        map === host &&
        !contextLost &&
        styleRevision === beforeStyle &&
        contextRevision === beforeContext &&
        cameraStamp(host) === beforeCamera
      ) {
        cameraDirty = false
        tryPaint()
      }
    },
    dispose: () => {
      if (disposed) return
      disposed = true
      enabled = false
      epoch++
      if (!topologyReady) hide()
      else published = null
      const errors: unknown[] = []
      try {
        attachment?.dispose()
      } catch (error) {
        errors.push(error)
      }
      try {
        closeScope()
      } catch (error) {
        errors.push(error)
      }
      engine = null
      map = null
      attachment = null
      binding = null
      anchors = null
      input = null
      presentation = []
      layers.clear()
      bound.clear()
      status = 'disposed'
      reason = 'disposed'
      try {
        notify()
      } catch (error) {
        errors.push(error)
      }
      if (errors.length)
        throw new AggregateError(errors, 'Geo adapter disposal failed.')
    }
  }
  return Object.freeze(api)
}
/** Stable key of a native tile error/data event, or null for non-tile events. */
function tileKey(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const { tile, sourceId } = payload as { tile?: unknown; sourceId?: unknown }
  if (!tile || typeof tile !== 'object') return null
  const key = (tile as { tileID?: { key?: unknown } }).tileID?.key
  if (typeof key !== 'string' && typeof key !== 'number') return null
  return `${typeof sourceId === 'string' ? sourceId : ''}\u0000${String(key)}`
}
