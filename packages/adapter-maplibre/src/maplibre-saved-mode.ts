import {
  installGraphExtension,
  type GraphEngine,
  type GraphExtensionHandle,
  type SavedViewJson,
  type SavedViewPresentationCodec
} from '@graphspotlight/engine'
import { canonicalLongitude } from './relationships.js'
import { GeoScope } from './maplibre-scope.js'
import { hostCapability, surface } from './maplibre-presentation.js'
import { ownRecord } from './maplibre-validation.js'
import {
  geoSavedIdentifier,
  parseGeoSavedCamera,
  parseGeoSavedState,
  type GeoSavedCamera
} from './saved-state.js'
import {
  GeoAdapterError,
  type MapLibreHost,
  type GeoMapEvent,
  type GeoAdapterState
} from './maplibre-types.js'
import type {
  GeoSavedModeHandle,
  GeoSavedModeOptions,
  GeoModeResult
} from './maplibre-saved-mode-types.js'

export interface GeoModeStamp {
  readonly activation: number
  readonly binding: number
  readonly map: number
  readonly style: number
  readonly context: number
  readonly contextLost: boolean
  readonly enabled: boolean
}
/** Adapter-internal capability: it cannot attach a different Engine/Map pair. */
export interface GeoModeOwner {
  readonly worldPolicy: 'single' | 'nearest'
  owns(): boolean
  stamp(): GeoModeStamp
  styleUsable(): boolean
  bindingId(): string | null
  mode(value: boolean): void
  hold(): () => void
  state(): GeoAdapterState
  surface(): HTMLElement | null
  subscribe(listener: () => void): () => void
}
let sequence = 0
export function attachGeoSavedMode<N, E>(
  engine: GraphEngine<N, E>,
  map: MapLibreHost,
  hooks: GeoModeOwner,
  configuration: GeoSavedModeOptions,
  onDispose: () => void
): GeoSavedModeHandle<N, E> {
  const worldPolicy = hooks.worldPolicy
  const options = ownRecord(configuration, [
    'sourceScopeId',
    'providerId',
    'styleId',
    'bindingId',
    'initialCamera',
    'codecId',
    'motion'
  ])
  const identity = Object.freeze({
    sourceScopeId: geoSavedIdentifier(options.sourceScopeId),
    providerId: geoSavedIdentifier(options.providerId),
    styleId: geoSavedIdentifier(options.styleId),
    bindingId: geoSavedIdentifier(options.bindingId)
  })
  const initialCamera = parseGeoSavedCamera(options.initialCamera)
  const codecId = geoSavedIdentifier(
    options.codecId === undefined ? 'graphora-geo' : options.codecId
  )
  if (options.motion !== undefined && typeof options.motion !== 'boolean')
    throw new GeoAdapterError('options', 'motion must be boolean.')
  const motion = options.motion === true
  if (typeof map.stop !== 'function' || typeof map.jumpTo !== 'function')
    throw new GeoAdapterError('unsupported', 'saved-camera-capability')
  let owner: GraphEngine<N, E> | null = engine,
    host: MapLibreHost | null = map
  let parent: GeoModeOwner | null = hooks,
    disposed = false,
    intent = 0,
    workEpoch = 0
  let notifyDisposed: (() => void) | null = onDispose
  let control: GraphExtensionHandle | null = null,
    work: AbortController | null = null
  let workIdentity: string | null = null
  let releaseMotion: (() => void) | null = null
  let command: Command | null = null
  const weakIds = new WeakMap<object, number>()
  let weakSequence = 0
  let measurements: readonly object[] = [],
    measurementRevision = 0
  const weakId = (value: object | null): number => {
    if (value === null) return 0
    let id = weakIds.get(value)
    if (id === undefined) {
      id = ++weakSequence
      weakIds.set(value, id)
    }
    return id
  }
  const requireOwner = () => {
    if (
      disposed ||
      !owner ||
      !host ||
      !parent?.owns() ||
      owner.getDiagnostics().runtime.destroyed
    )
      throw new GeoAdapterError('stale', 'saved-mode-owner-retired')
    return { owner, host, parent }
  }
  const viewKey = () => {
    const current = requireOwner().owner.getViewState()
    if (current.status !== 'current')
      throw new GeoAdapterError('state', 'saved-mode-view-stale')
    return `${current.snapshot.view?.id ?? ''}:${current.snapshot.view?.version ?? 0}`
  }
  const nativeKey = (stamp: GeoModeStamp) =>
    `${stamp.activation}:${stamp.binding}:${stamp.map}:${stamp.style}:${stamp.context}:${stamp.contextLost}:${stamp.enabled}`
  const visualKey = () => {
    const e = requireOwner().owner
    const current = e.getNodeMeasurements()
    if (
      current.length !== measurements.length ||
      current.some((item, index) => item !== measurements[index])
    ) {
      measurements = current
      measurementRevision++
    }
    return `${weakId(e.getStyleRules())}:${measurementRevision}:${weakId(e.getAdditionalLabels())}:${weakId(e.getDisplayDetail())}`
  }
  const workState = () => {
    const { owner: e, parent: p } = requireOwner()
    return `${e.store.getVersion()}|${viewKey()}|${e.getPositionRevision()}|${nativeKey(p.stamp())}|${visualKey()}|${weakId(e.getViewport())}|${weakId(e.getLayoutGeometry())}|${weakId(e.getLayoutArtifacts())}`
  }
  const workKey = () => `${workEpoch}|${workState()}`
  const retireWork = () => {
    workEpoch++
    const previous = work
    work = null
    workIdentity = null
    previous?.abort()
  }
  const endMotion = () => {
    const release = releaseMotion
    releaseMotion = null
    release?.()
  }
  const mode = () =>
    requireOwner().parent.stamp().enabled
      ? ('geo' as const)
      : ('topology' as const)
  const report = (): GeoModeResult =>
    Object.freeze({
      mode: mode(),
      sourceVersion: requireOwner().owner.store.getVersion(),
      ready: requireOwner().parent.state().status === 'ready'
    })
  const readCamera = (native = false) => {
    const { host: h } = requireOwner()
    const center = h.getCenter(),
      padding = h.getPadding()
    const parsed = parseGeoSavedCamera({
      center: {
        longitude:
          worldPolicy === 'nearest'
            ? canonicalLongitude(center.lng)
            : center.lng,
        latitude: center.lat
      },
      zoom: h.getZoom(),
      padding
    })
    return native && worldPolicy === 'nearest'
      ? { ...parsed, center: { ...parsed.center, longitude: center.lng } }
      : parsed
  }
  const admit = (camera: GeoSavedCamera) => {
    const { host: h, parent: p, owner: e } = requireOwner()
    if (!e.getDiagnostics().runtime.mounted)
      throw new GeoAdapterError('state', 'saved-mode-engine-unmounted')
    const unsupported = hostCapability(h, worldPolicy)
    if (p.stamp().contextLost)
      throw new GeoAdapterError('unsupported', 'context-lost')
    if (unsupported || !p.styleUsable())
      throw new GeoAdapterError(
        'unsupported',
        unsupported ?? 'style-not-loaded'
      )
    if (p.bindingId() !== identity.bindingId)
      throw new GeoAdapterError('unsupported', 'saved-binding-mismatch')
    const root = p.surface()
    if (!root)
      throw new GeoAdapterError('state', 'saved-mode-surface-unavailable')
    const size = surface(h, root)
    if (camera.zoom < h.getMinZoom() || camera.zoom > h.getMaxZoom())
      throw new GeoAdapterError('unsupported', 'saved-zoom-policy')
    if (
      camera.padding.left + camera.padding.right >= size.width ||
      camera.padding.top + camera.padding.bottom >= size.height
    )
      throw new GeoAdapterError('unsupported', 'saved-padding-surface')
  }
  interface Command {
    id: number
    source: number
    view: string
    position: number
    visual: string
    native: GeoModeStamp
    token: object
    release: () => void
    targetCamera: GeoSavedCamera | null
    nativeTrace: string | null
    ownMoves: number
    geometry: number
    artifacts: number
    camera: number
    restorePosition: {
      readonly source: number
      readonly position: number
    } | null
  }
  const baseGuard = (c: Command) => {
    const { owner: e, parent: p } = requireOwner()
    let changed: string | null = null
    if (command !== c || intent !== c.id) changed = 'command'
    else if (e.store.getVersion() !== c.source) changed = 'source'
    else if (viewKey() !== c.view) changed = 'view'
    else if (e.getPositionRevision() !== c.position) changed = 'position'
    else if (visualKey() !== c.visual) changed = 'visual'
    else if (nativeKey(p.stamp()) !== nativeKey(c.native)) changed = 'native'
    else if (weakId(e.getViewport()) !== c.camera) changed = 'camera'
    else if (weakId(e.getLayoutGeometry()) !== c.geometry) changed = 'geometry'
    else if (weakId(e.getLayoutArtifacts()) !== c.artifacts)
      changed = 'artifacts'
    if (changed) {
      const error = new GeoAdapterError(
        'stale',
        `saved-mode-${changed}-superseded`
      )
      if (c.nativeTrace) error.cause = new Error(c.nativeTrace)
      throw error
    }
  }
  const begin = (): Command => {
    const { owner: e, parent: p } = requireOwner()
    const c: Command = {
      id: ++intent,
      source: e.store.getVersion(),
      view: viewKey(),
      position: e.getPositionRevision(),
      visual: visualKey(),
      native: p.stamp(),
      token: Object.freeze({}),
      release: () => {},
      targetCamera: null,
      nativeTrace: null,
      ownMoves: 0,
      camera: weakId(e.getViewport()),
      geometry: weakId(e.getLayoutGeometry()),
      artifacts: weakId(e.getLayoutArtifacts()),
      restorePosition: null
    }
    command = c
    try {
      retireWork()
      baseGuard(c)
      c.position = e.cancelPositionWork()
      baseGuard(c)
      c.release = p.hold()
      baseGuard(c)
      return c
    } catch (error) {
      try {
        finish(c)
      } catch (cleanup) {
        throw new AggregateError(
          [error, cleanup],
          'Geo begin and cleanup failed.'
        )
      }
      throw error
    }
  }
  const finish = (c: Command, verify = false) => {
    const release = c.release
    c.release = () => {}
    try {
      release()
      if (verify) baseGuard(c)
    } finally {
      if (command === c) command = null
    }
  }
  const setNativeMode = (c: Command, enabled: boolean) => {
    baseGuard(c)
    const p = requireOwner().parent,
      before = c.native
    p.mode(enabled)
    const next = p.stamp()
    if (
      command !== c ||
      intent !== c.id ||
      next.binding !== before.binding ||
      next.map !== before.map ||
      next.style !== before.style ||
      next.context !== before.context ||
      next.enabled !== enabled ||
      next.activation !==
        before.activation + (!before.enabled && enabled ? 1 : 0)
    )
      throw new GeoAdapterError('stale', 'saved-mode-activation-superseded')
    c.native = next
    baseGuard(c)
    if (!enabled) endMotion()
  }
  const closeEnough = (a: number, b: number) =>
    Math.abs(a - b) <=
    Number.EPSILON * 64 * Math.max(1, Math.abs(a), Math.abs(b))
  const sameCamera = (a: GeoSavedCamera, b: GeoSavedCamera) =>
    closeEnough(a.zoom, b.zoom) &&
    closeEnough(a.center.longitude, b.center.longitude) &&
    closeEnough(a.center.latitude, b.center.latitude) &&
    (['top', 'right', 'bottom', 'left'] as const).every((side) =>
      closeEnough(a.padding[side], b.padding[side])
    )
  const applyCamera = (c: Command, camera: GeoSavedCamera) => {
    baseGuard(c)
    admit(camera)
    baseGuard(c)
    const { host: h } = requireOwner()
    const before = readCamera(true)
    const stop = h.stop
    baseGuard(c)
    if (typeof stop !== 'function')
      throw new GeoAdapterError('unsupported', 'saved-camera-capability')
    Reflect.apply(stop, h, [])
    baseGuard(c)
    if (!sameCamera(readCamera(true), before))
      throw new GeoAdapterError('stale', 'saved-stop-camera-superseded')
    baseGuard(c)
    c.targetCamera = camera
    const jump = h.jumpTo
    baseGuard(c)
    if (typeof jump !== 'function')
      throw new GeoAdapterError('unsupported', 'saved-camera-capability')
    Reflect.apply(jump, h, [
      {
        center: [camera.center.longitude, camera.center.latitude],
        zoom: camera.zoom,
        padding: camera.padding
      },
      { graphoraGeoModeIntent: c.token }
    ])
    baseGuard(c)
    if (c.ownMoves !== 1)
      throw new GeoAdapterError('stale', 'saved-native-move-ack-missing')
    if (!sameCamera(readCamera(true), camera))
      throw new GeoAdapterError('unsupported', 'saved-camera-policy-changed')
    baseGuard(c)
    admit(camera)
    baseGuard(c)
  }
  const execute = (enabled: boolean, camera: GeoSavedCamera | null) => {
    const request = intent,
      before = workKey()
    if (enabled) admit(camera ?? readCamera())
    if (intent !== request || workKey() !== before)
      throw new GeoAdapterError('stale', 'saved-command-preflight-superseded')
    const c = begin()
    let result: GeoModeResult | undefined, failure: unknown
    try {
      setNativeMode(c, enabled)
      if (camera) applyCamera(c, camera)
      result = report()
    } catch (error) {
      failure = error
    }
    try {
      finish(c, result !== undefined)
    } catch (cleanup) {
      failure =
        failure === undefined
          ? cleanup
          : new AggregateError(
              [failure, cleanup],
              'Geo command and cleanup failed.'
            )
    }
    if (failure !== undefined) throw failure
    return result!
  }
  const api: GeoSavedModeHandle<N, E> = {
    get disposed() {
      return disposed
    },
    getMode: mode,
    codec: Object.freeze({
      id: codecId,
      capture() {
        const { parent: p, owner: e } = requireOwner()
        if (command)
          throw new GeoAdapterError('state', 'saved-mode-command-active')
        if (mode() === 'topology') return null
        if (p.state().status !== 'ready')
          throw new GeoAdapterError('state', 'saved-mode-frame-not-ready')
        const before = workKey(),
          source = e.store.getVersion()
        const camera = readCamera()
        admit(camera)
        if (before !== workKey() || e.store.getVersion() !== source)
          throw new GeoAdapterError('stale', 'saved-capture-superseded')
        return parseGeoSavedState({
          version: 1,
          ...identity,
          mode: 'geo',
          camera
        }) as unknown as SavedViewJson
      },
      prepare(
        config: SavedViewJson | null,
        context: Parameters<SavedViewPresentationCodec<N, E>['prepare']>[1]
      ) {
        const { owner: e } = requireOwner()
        const value = config === null ? null : parseGeoSavedState(config)
        if (
          value &&
          Object.keys(identity).some(
            (key) =>
              value[key as keyof typeof identity] !==
              identity[key as keyof typeof identity]
          )
        )
          throw new GeoAdapterError(
            'unsupported',
            'saved-source-provider-binding-mismatch'
          )
        const before = workKey()
        if (value) admit(value.camera)
        if (before !== workKey())
          throw new GeoAdapterError('stale', 'saved-preflight-superseded')
        const positions = new Map(
          context.source.nodes.map((node) => [node.key, node.position])
        )
        const changed = e.snapshot().nodes.some((node) => {
          const next = positions.get(node.key)
          return node.position?.x !== next?.x || node.position?.y !== next?.y
        })
        const expectedSource = e.store.getVersion() + (changed ? 1 : 0)
        let c: Command | null = null,
          applied = false
        return {
          begin() {
            if (before !== workKey())
              throw new GeoAdapterError('stale', 'saved-begin-superseded')
            c = begin()
            c.restorePosition = {
              source: expectedSource,
              position: c.position + (changed ? 1 : 0)
            }
          },
          apply() {
            if (!c || command !== c || intent !== c.id)
              throw new GeoAdapterError('stale', 'saved-apply-superseded')
            // All canonical phases have completed; only native presentation is
            // left, so disposal must not cancel a newer Engine job.
            c.restorePosition = null
            const { owner: current } = requireOwner()
            if (
              current.store.getVersion() !== expectedSource ||
              current.getPositionRevision() !== c.position + (changed ? 1 : 0)
            )
              throw new GeoAdapterError(
                'stale',
                'saved-source-apply-superseded'
              )
            const geometry = current.getLayoutGeometry(),
              artifacts = current.getLayoutArtifacts()
            if (
              (weakId(geometry) !== c.geometry && geometry !== null) ||
              // Routes that outlived the position change have no provenance.
              (weakId(artifacts) !== c.artifacts &&
                artifacts.provenance !== null)
            )
              throw new GeoAdapterError(
                'stale',
                'saved-layout-apply-superseded'
              )
            c.source = expectedSource
            c.position = current.getPositionRevision()
            c.view = viewKey()
            c.camera = weakId(current.getViewport())
            c.geometry = weakId(geometry)
            c.artifacts = weakId(artifacts)
            baseGuard(c)
            setNativeMode(c, value !== null)
            if (value) applyCamera(c, value.camera)
            applied = true
            return {
              ...report(),
              syntheticPolicy: 'omit-with-provenance-diagnostics'
            }
          },
          dispose() {
            const active = c
            c = null
            if (active) finish(active, applied)
          }
        }
      }
    }),
    setMode(value) {
      if (value !== 'geo' && value !== 'topology')
        throw new GeoAdapterError('input', 'Unknown geographic mode.')
      if (mode() === value) return report()
      return execute(value === 'geo', null)
    },
    resetGeo() {
      if (mode() !== 'geo')
        throw new GeoAdapterError('state', 'Geo reset requires active mode.')
      return execute(true, initialCamera)
    },
    captureWorkGuard() {
      requireOwner()
      if (command)
        throw new GeoAdapterError('state', 'saved-mode-command-active')
      const request = intent,
        before = workState()
      if (work && workIdentity !== workKey()) retireWork()
      if (intent !== request || workState() !== before)
        throw new GeoAdapterError('stale', 'saved-work-capture-superseded')
      const key = workKey()
      if (!work) {
        work = new AbortController()
        workIdentity = key
      }
      const signal = work.signal
      return Object.freeze({
        signal,
        isCurrent() {
          if (signal.aborted) return false
          try {
            if (key === workKey()) return true
            if (work?.signal === signal) retireWork()
          } catch {
            /* A retired owner cannot authorize publication. */
          }
          return false
        }
      })
    },
    dispose() {
      control?.dispose()
    }
  }
  const scope = new GeoScope()
  const listen = (event: GeoMapEvent, callback: (event?: unknown) => void) => {
    const h = host!
    scope.own(() => h.off(event, callback))
    h.on(event, callback)
    requireOwner()
  }
  try {
    control = installGraphExtension(engine, {
      id: `geo-saved-mode:${++sequence}`,
      category: 'plugin',
      activate(context) {
        const e = requireOwner().owner
        context.onCleanup(() => scope.close())
        scope.own(() => retireWork())
        scope.own(endMotion)
        scope.own(e.on('graph:changed', retireWork))
        scope.own(e.onLifecycle('view:changed', retireWork))
        listen('move', (event) => {
          if (!parent?.stamp().enabled) return
          retireWork()
          const c = command
          if (!c) return
          if (intent !== c.id) return
          const own =
            event && typeof event === 'object'
              ? Object.getOwnPropertyDescriptor(event, 'graphoraGeoModeIntent')
              : undefined
          if (
            !own ||
            !('value' in own) ||
            own.value !== c.token ||
            !c.targetCamera
          ) {
            c.nativeTrace = JSON.stringify({
              marker: !own
                ? 'missing'
                : !('value' in own) || own.value !== c.token
                  ? 'foreign'
                  : 'own',
              phase: c.targetCamera ? 'jump' : 'before-jump',
              previousMap: c.native.map,
              nextMap: parent!.stamp().map
            })
            intent++
            return
          }
          if (c.ownMoves !== 0) {
            c.nativeTrace = JSON.stringify({
              marker: 'own',
              reason: 'duplicate',
              previousMap: c.native.map,
              nextMap: parent!.stamp().map
            })
            intent++
            return
          }
          const next = parent!.stamp(),
            previous = c.native
          const actual = readCamera(true)
          if (
            next.activation !== previous.activation ||
            next.binding !== previous.binding ||
            next.style !== previous.style ||
            next.context !== previous.context ||
            (next.map !== previous.map && next.map !== previous.map + 1) ||
            !sameCamera(actual, c.targetCamera)
          ) {
            const axes: Record<string, [observed: number, expected: number]> = {
              longitude: [
                actual.center.longitude,
                c.targetCamera.center.longitude
              ],
              latitude: [
                actual.center.latitude,
                c.targetCamera.center.latitude
              ],
              zoom: [actual.zoom, c.targetCamera.zoom],
              top: [actual.padding.top, c.targetCamera.padding.top],
              right: [actual.padding.right, c.targetCamera.padding.right],
              bottom: [actual.padding.bottom, c.targetCamera.padding.bottom],
              left: [actual.padding.left, c.targetCamera.padding.left]
            }
            c.nativeTrace = JSON.stringify({
              marker: 'own',
              previousMap: previous.map,
              nextMap: next.map,
              axes: Object.fromEntries(
                Object.entries(axes).map(([name, [observed, expected]]) => [
                  name,
                  {
                    observed,
                    expected,
                    delta: observed - expected,
                    tolerance:
                      Number.EPSILON *
                      64 *
                      Math.max(1, Math.abs(observed), Math.abs(expected))
                  }
                ])
              )
            })
            intent++
            return
          }
          c.ownMoves++
          // Listener order varies: a bridge attached before Engine.mount sees
          // this event before the parent. Reserve exactly its one increment;
          // baseGuard after jumpTo verifies the actual parent acknowledgement.
          c.native = Object.freeze({ ...next, map: previous.map + 1 })
        })
        listen('movestart', () => {
          if (motion && parent?.stamp().enabled && !releaseMotion) {
            const before = intent
            const release = owner!.acquireMotion('geo-camera')
            if (disposed || intent !== before || !parent?.stamp().enabled)
              release()
            else releaseMotion = release
          }
        })
        listen('moveend', endMotion)
        listen('touchcancel', endMotion)
        listen('webglcontextlost', () => {
          retireWork()
          endMotion()
        })
        listen('remove', () => api.dispose())
        for (const event of [
          'styledataloading',
          'styledata',
          'style.load',
          'webglcontextrestored',
          'projectiontransition',
          'terrain',
          'resize'
        ] as const)
          listen(event, retireWork)
        let native = nativeKey(parent!.stamp())
        scope.own(
          parent!.subscribe(() => {
            if (disposed || !parent) return
            const next = nativeKey(parent.stamp())
            if (next !== native) {
              native = next
              retireWork()
            }
            if (!parent.stamp().enabled) endMotion()
          })
        )
        scope.own(
          e.onLifecycle('render:error', () => {
            retireWork()
            endMotion()
          })
        )
      },
      dispose() {
        if (disposed) return
        disposed = true
        intent++
        const errors: unknown[] = []
        for (const cleanup of [
          () => {
            // Only a still-owned, unfinished Core restore needs retirement.
            // Direct map commands have no remaining canonical writes; a later
            // Engine owner must never be cancelled by this stale command.
            const pending = command?.restorePosition
            if (
              pending &&
              command &&
              owner &&
              !owner.getDiagnostics().runtime.destroyed
            ) {
              const source = owner.store.getVersion(),
                position = owner.getPositionRevision()
              if (
                (source === command.source && position === command.position) ||
                (source === pending.source && position === pending.position)
              )
                owner.cancelPositionWork()
            }
          },
          () => retireWork(),
          endMotion,
          () => scope.close(),
          () => {
            if (command) finish(command)
          }
        ])
          try {
            cleanup()
          } catch (error) {
            errors.push(error)
          }
        owner = null
        host = null
        parent = null
        command = null
        control = null
        measurements = []
        const notify = notifyDisposed
        notifyDisposed = null
        try {
          notify?.()
        } catch (error) {
          errors.push(error)
        }
        if (errors.length)
          throw new AggregateError(errors, 'Geo saved mode cleanup failed.')
      }
    })
    requireOwner()
    return Object.freeze(api)
  } catch (error) {
    try {
      control?.dispose()
    } catch {
      /* Preserve initialization failure. */
    }
    try {
      scope.close()
    } catch {
      /* Preserve initialization failure. */
    }
    owner = null
    host = null
    parent = null
    disposed = true
    notifyDisposed = null
    measurements = []
    throw error
  }
}
