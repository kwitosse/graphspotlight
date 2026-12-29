import type { GraphId } from '@graphspotlight/core'
import {
  installGraphExtension,
  type GraphEngine,
  type GraphExtensionHandle
} from '@graphspotlight/engine'
import {
  clickEventFromPick,
  createSelectionState,
  toggleSelection,
  hoverTargetFromPick,
  createHoverState,
  focusToInteractionRenderState,
  createFocusState,
  reconcileFocus,
  type FocusTarget,
  type HoverTarget,
  type SelectionState
} from '@graphspotlight/interactions'
import {
  updateHover,
  sameLabelHit
} from '@graphspotlight/interactions/internal'
import {
  createViewport,
  mergeInteractionRenderState,
  type InteractionRenderState,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { GeoScope } from './maplibre-scope.js'
import { createGeoInputResults } from './maplibre-input-results.js'
import { ownRecord } from './maplibre-validation.js'
import { isBridged } from './maplibre-presentation.js'
import {
  GeoAdapterError,
  type MapLibreAdapter,
  type MapLibreHost,
  type GeoMapEvent
} from './maplibre-types.js'
import type {
  GeoInputCallbacks,
  GeoInputHandle,
  GeoInputOptions,
  GeoInputTarget,
  GeoPointerEvent
} from './maplibre-input-types.js'

let sequence = 0
const callbackKeys = [
  'onNodeClick',
  'onEdgeClick',
  'onCanvasClick',
  'onClusterClick',
  'onSelectionChange',
  'onHoverChange',
  'onFocusChange',
  'onActivate',
  'onError'
] as const
/** Native MapLibre is the sole gesture recognizer. This module translates completed intents. */
export function attachGeoInput<N, E>(
  engine: GraphEngine<N, E>,
  map: MapLibreHost,
  geo: Pick<
    MapLibreAdapter<N, E>,
    'getState' | 'subscribe' | 'pickGeo' | 'fitGeoCluster'
  >,
  configuration: GeoInputOptions<N, E>,
  ownsAttachment: () => boolean,
  onDispose: () => void
): GeoInputHandle<N, E> {
  const options = ownRecord(configuration, [
      'surface',
      'callbacks',
      'selection'
    ]),
    surface = options.surface as HTMLElement,
    callbackReader = options.callbacks as GeoInputOptions<N, E>['callbacks'],
    selectionReader = options.selection as GeoInputOptions<N, E>['selection']
  if (
    !surface ||
    surface.nodeType !== 1 ||
    surface === map.getContainer() ||
    surface.contains(map.getCanvas()) ||
    // Other maps are one element, and the overlay may be inside it.
    (!isBridged(map) && map.getCanvas().contains(surface))
  )
    throw new GeoAdapterError(
      'options',
      'An app-owned pass-through overlay host is required.'
    )
  if (
    surface.ownerDocument.defaultView?.getComputedStyle(surface)
      .pointerEvents !== 'none'
  )
    throw new GeoAdapterError(
      'options',
      'Overlay host must declare pointer-events:none.'
    )
  for (const reader of [callbackReader, selectionReader])
    if (reader !== undefined && typeof reader !== 'function')
      throw new GeoAdapterError('options', 'Input readers must be functions.')
  const callbacks = (): GeoInputCallbacks<N, E> => {
    const value = ownRecord(
      callbackReader === undefined ? {} : callbackReader(),
      callbackKeys
    )
    for (const key of callbackKeys)
      if (value[key] !== undefined && typeof value[key] !== 'function')
        throw new GeoAdapterError(
          'options',
          'Input callbacks must be functions.'
        )
    if (selectionReader && !value.onSelectionChange)
      throw new GeoAdapterError(
        'options',
        'Controlled selection requires onSelectionChange.'
      )
    return value as GeoInputCallbacks<N, E>
  }
  callbacks()
  if (!ownsAttachment() || engine.getDiagnostics().runtime.destroyed)
    throw new GeoAdapterError(
      'stale',
      'Input attachment retired during configuration.'
    )
  let disposed = false,
    active: GeoScope | null = null,
    generation = 0,
    hover: HoverTarget = null,
    ownedHover: InteractionRenderState | null = null,
    hoverView: ReturnType<typeof engine.viewSnapshot> | null = null,
    ownedFocus: FocusTarget = null,
    focusView: ReturnType<typeof engine.viewSnapshot> | null = null,
    ownWrite = 0,
    visibilityEpoch = 0,
    flushing = false,
    pendingPointer: number | null = null,
    cancelled = false,
    input: GeoInputHandle<N, E> | null = null,
    retireBeforePublish = false,
    control: GraphExtensionHandle | null = null,
    failed = false
  const results = createGeoInputResults(
    engine,
    geo,
    () => !disposed && ownsAttachment()
  )
  const base = () => {
    if (disposed || !ownsAttachment())
      throw new GeoAdapterError('stale', 'Input attachment retired.')
    return {
      generation,
      source: engine.snapshot().version,
      view: engine.viewSnapshot(),
      interaction: engine.getInteractionState()
    }
  }
  type Token = ReturnType<typeof base>
  const visualInputs = () => ({
    rules: engine.getStyleRules(),
    measurements: engine.getNodeMeasurements(),
    labels: engine.getAdditionalLabels(),
    viewport: engine.getViewport(),
    geometry: engine.getLayoutGeometry(),
    artifacts: engine.getLayoutArtifacts(),
    detail: engine.getDisplayDetail(),
    anchors: geo.getState().anchors,
    motionOwners: engine.getDiagnostics().runtime.motionOwners
  })
  type VisualInputs = ReturnType<typeof visualInputs>
  const sameInputs = (a: VisualInputs, b: VisualInputs) =>
    a.rules === b.rules &&
    a.labels === b.labels &&
    a.viewport === b.viewport &&
    a.geometry === b.geometry &&
    a.artifacts === b.artifacts &&
    a.detail === b.detail &&
    a.anchors === b.anchors &&
    a.motionOwners === b.motionOwners &&
    a.measurements.length === b.measurements.length &&
    a.measurements.every((item, i) => item === b.measurements[i])
  let pendingPaint: {
    token: Token
    interaction: InteractionRenderState
    inputs: VisualInputs
    epoch: number
    revision: NonNullable<ReturnType<typeof geo.getState>['revision']>
  } | null = null
  const current = (token: Token, interaction = token.interaction) =>
    !disposed &&
    ownsAttachment() &&
    !engine.getDiagnostics().runtime.destroyed &&
    token.generation === generation &&
    engine.snapshot().version === token.source &&
    engine.viewSnapshot() === token.view &&
    engine.getInteractionState() === interaction
  const sameState = (a: InteractionRenderState, b: InteractionRenderState) =>
    Object.keys(a).every((key) => {
      const x = Reflect.get(a, key),
        y = Reflect.get(b, key)
      return Array.isArray(x) && Array.isArray(y)
        ? x.length === y.length && x.every((id, i) => id === y[i])
        : x === y
    })
  const publish = (
    token: Token,
    next: InteractionRenderState
  ): InteractionRenderState | null => {
    if (!current(token)) return null
    let entries = 0,
      identityUnits = 0
    for (const ids of [
      next.selectedNodeIds,
      next.selectedEdgeIds,
      next.highlightedNodeIds,
      next.highlightedEdgeIds
    ]) {
      if ((entries += ids.length) > 100000)
        throw new GeoAdapterError(
          'limit',
          'Interaction arrays exceed the input budget.'
        )
      for (const id of ids) {
        if (!(
          typeof id === 'string' ||
          (typeof id === 'number' && Number.isFinite(id))
        ))
          throw new GeoAdapterError(
            'input',
            'Interaction arrays require valid graph IDs.'
          )
        if ((identityUnits += String(id).length) > 8388608)
          throw new GeoAdapterError(
            'limit',
            'Interaction identities exceed the input budget.'
          )
      }
    }
    const inputs = visualInputs(),
      beforeRevision = geo.getState().revision,
      beforeEpoch = visibilityEpoch,
      expected = mergeInteractionRenderState(next)
    pendingPaint = null
    ownWrite++
    let result: InteractionRenderState
    try {
      result = engine.setInteractionState(expected)
    } finally {
      ownWrite--
    }
    // Core publication is already linearized. Only its exact expected state is ours.
    if (!current(token, result) || !sameState(result, expected)) return null
    if (
      beforeRevision &&
      visibilityEpoch === beforeEpoch &&
      sameInputs(inputs, visualInputs())
    )
      pendingPaint = {
        token,
        interaction: result,
        inputs,
        epoch: beforeEpoch,
        revision: beforeRevision
      }
    return result
  }
  const ensureVisible = () => {
    const { revision: shown, reason } = geo.getState(),
      pending = pendingPaint
    // A map that repaints on its own, as with moving dots, can show a frame
    // from before the last interaction change. A pick needs that change.
    if (shown && shown.input !== pending?.revision.input) return true
    if (
      !pending ||
      flushing ||
      engine.getDiagnostics().runtime.rendering ||
      (!shown && !['engine-input', 'resize'].includes(reason)) ||
      pending.epoch !== visibilityEpoch ||
      !current(pending.token, pending.interaction) ||
      !sameInputs(pending.inputs, visualInputs())
    )
      return Boolean(shown)
    pendingPaint = null
    flushing = true
    try {
      engine.render()
    } finally {
      flushing = false
    }
    const revision = geo.getState().revision,
      before = pending.revision
    return (
      !!revision &&
      pending.epoch === visibilityEpoch &&
      current(pending.token, pending.interaction) &&
      sameInputs(pending.inputs, visualInputs()) &&
      revision.activation === before.activation &&
      revision.map === before.map &&
      revision.style === before.style &&
      revision.context === before.context &&
      revision.binding === before.binding &&
      revision.width === before.width &&
      revision.height === before.height &&
      revision.pixelRatio === before.pixelRatio
    )
  }
  const canonical = (target: GeoInputTarget): GeoInputTarget => {
    const shape = ownRecord(target, ['type', 'nodeId', 'edgeId']),
      id = shape.type === 'node' ? shape.nodeId : shape.edgeId
    if (
      (shape.type !== 'node' && shape.type !== 'edge') ||
      !(
        typeof id === 'string' ||
        (typeof id === 'number' && Number.isFinite(id))
      ) ||
      (shape.type === 'node' && Object.hasOwn(shape, 'edgeId')) ||
      (shape.type === 'edge' && Object.hasOwn(shape, 'nodeId'))
    )
      throw new GeoAdapterError(
        'input',
        'Valid original graph target required.'
      )
    const source = engine.snapshot(),
      owner =
        shape.type === 'node'
          ? source.nodes.find((node) => node.key === String(id))
          : source.edges.find((edge) => edge.key === String(id))
    if (!owner)
      throw new GeoAdapterError('input', 'Unknown original graph target.')
    return shape.type === 'node'
      ? { type: 'node', nodeId: owner.id }
      : { type: 'edge', edgeId: owner.id }
  }
  const selection = (): SelectionState => {
    const value = selectionReader
      ? ownRecord(selectionReader(), ['selectedNodeIds', 'selectedEdgeIds'])
      : engine.getInteractionState()
    let units = 0,
      count = 0
    const ids = (raw: unknown): GraphId[] => {
      if (!Array.isArray(raw) || (count += raw.length) > 100000)
        throw new GeoAdapterError('limit', 'Selection exceeds its ID budget.')
      const result: GraphId[] = []
      for (let i = 0; i < raw.length; i++) {
        const descriptor = Object.getOwnPropertyDescriptor(raw, String(i)),
          id = descriptor?.value
        if (
          !descriptor ||
          !Object.hasOwn(descriptor, 'value') ||
          !(
            typeof id === 'string' ||
            (typeof id === 'number' && Number.isFinite(id))
          )
        )
          throw new GeoAdapterError(
            'input',
            'Controlled selection requires finite original IDs.'
          )
        if ((units += String(id).length) > 8388608)
          throw new GeoAdapterError(
            'limit',
            'Selection exceeds its identity budget.'
          )
        result.push(id)
      }
      return result
    }
    return createSelectionState({
      selectedNodeIds: ids(value.selectedNodeIds).map(
        (id) => engine.store.getNode(id)?.id ?? id
      ),
      selectedEdgeIds: ids(value.selectedEdgeIds).map(
        (id) => engine.store.getEdge(id)?.id ?? id
      )
    })
  }
  const select = (
    token: Token,
    target: GeoInputTarget | null,
    mode: 'replace' | 'toggle' | 'preserve',
    hooks: GeoInputCallbacks<N, E>
  ): InteractionRenderState | null => {
    if (mode === 'preserve') return current(token) ? token.interaction : null
    const previous = selection()
    if (!current(token)) return null
    const next =
      mode === 'toggle' && target
        ? toggleSelection(previous, target).state
        : createSelectionState({
            selectedNodeIds: target?.type === 'node' ? [target.nodeId] : [],
            selectedEdgeIds: target?.type === 'edge' ? [target.edgeId] : []
          })
    if (
      next.selectedNodeIds.length === previous.selectedNodeIds.length &&
      next.selectedEdgeIds.length === previous.selectedEdgeIds.length &&
      next.selectedNodeIds.every(
        (id, i) => id === previous.selectedNodeIds[i]
      ) &&
      next.selectedEdgeIds.every((id, i) => id === previous.selectedEdgeIds[i])
    )
      return token.interaction
    if (selectionReader) {
      hooks.onSelectionChange?.(next)
      return current(token) ? token.interaction : null
    }
    const accepted = publish(token, { ...token.interaction, ...next })
    if (accepted) hooks.onSelectionChange?.(next)
    return accepted && current(token, accepted) ? accepted : null
  }
  const setHover = (target: HoverTarget) => {
    const update = updateHover(createHoverState(hover), target)
    // Label identity is also relevant even though the legacy hover helper compares owners.
    if (!update.changed && sameLabelHit(hover?.label, target?.label)) return
    const token = base(),
      hooks = callbacks()
    if (!current(token)) return
    const accepted = publish(token, {
      ...token.interaction,
      hoveredNodeId: target?.type === 'node' ? target.nodeId : null,
      hoveredEdgeId: target?.type === 'edge' ? target.edgeId : null
    })
    if (!accepted) return
    hover = target
    ownedHover = accepted
    hoverView = token.view
    hooks.onHoverChange?.(target)
  }
  const reconcileOwnedFocus = () => {
    if (!ownedFocus || engine.viewSnapshot() === focusView) return
    const target = ownedFocus,
      view = engine.viewSnapshot(),
      state = engine.getInteractionState(),
      stillOwned =
        target.type === 'node'
          ? state.focusedNodeId === target.nodeId &&
            state.focusedEdgeId === null
          : state.focusedEdgeId === target.edgeId &&
            state.focusedNodeId === null,
      visible =
        target.type === 'node'
          ? view.provenance.nodes.some(
              (item) =>
                item.kind === 'source' &&
                item.visibleKey === String(target.nodeId)
            )
          : view.provenance.edges.some(
              (item) =>
                item.kind === 'source' &&
                item.visibleKey === String(target.edgeId)
            )
    focusView = view
    if (!stillOwned) {
      ownedFocus = null
      return
    }
    if (visible) return
    generation++
    const token = base(),
      hooks = callbacks(),
      next = reconcileFocus(target, [])
    if (!current(token)) return
    const accepted = publish(
      token,
      focusToInteractionRenderState(next, token.interaction)
    )
    if (accepted) {
      ownedFocus = next
      hooks.onFocusChange?.(next)
    }
  }
  const clearOwnedHover = () => {
    if (!hover) return
    const state = engine.getInteractionState()
    if (
      ownedHover &&
      state.hoveredNodeId === ownedHover.hoveredNodeId &&
      state.hoveredEdgeId === ownedHover.hoveredEdgeId
    )
      setHover(null)
    else {
      hover = null
      ownedHover = null
    }
  }
  const close = () => {
    const old = active
    active = null
    pendingPaint = null
    pendingPointer = null
    generation++
    old?.close()
  }
  const releaseHover = () => {
    if (!ownedHover) return
    try {
      if (engine.getDiagnostics().runtime.destroyed) return
      const state = engine.getInteractionState()
      if (
        state.hoveredNodeId === ownedHover.hoveredNodeId &&
        state.hoveredEdgeId === ownedHover.hoveredEdgeId
      )
        engine.setInteractionState({
          ...state,
          hoveredNodeId: null,
          hoveredEdgeId: null
        })
    } finally {
      hover = null
      ownedHover = null
    }
  }
  const fault = (error: unknown, rethrown = false) => {
    failed = true
    try {
      if (control) control.disable()
      else close()
    } catch {
      // All scope inverses are attempted; a refusing host must not throw through DOM.
    } finally {
      try {
        let onError: GeoInputCallbacks<N, E>['onError']
        try {
          onError = callbacks().onError
        } catch {
          // A failing reader has no handler to offer.
        }
        if (onError)
          onError(
            new GeoAdapterError('state', 'Geographic input callback failed.', {
              cause: error
            })
          )
        // Input stays off after a failure, so show it as an uncaught error.
        else if (!rethrown) globalThis.reportError?.(error)
      } catch {
        /* Errors do not escape native event dispatch. */
      }
    }
  }
  const pathAllowed = (event: Event): boolean =>
    !event.defaultPrevented &&
    !event.composedPath().some((target) => {
      const node = target as HTMLElement
      return (
        node.nodeType === 1 &&
        (node.isContentEditable ||
          node.matches?.(
            'input,textarea,select,button,a,[role="textbox"],[data-graphora-layer],[data-graphora-input="exclusive"]'
          ))
      )
    })
  const activatePointer = (raw: unknown) => {
    if (!active || cancelled) return
    const event = raw as {
        originalEvent: MouseEvent
        point: ScreenPoint
        defaultPrevented?: boolean
      },
      native = event.originalEvent
    if (
      !native ||
      native.button !== 0 ||
      event.defaultPrevented ||
      !pathAllowed(native)
    )
      return
    if (!ensureVisible()) return
    const initial = geo.getState().revision
    if (!initial) return
    generation++
    const token = base(),
      picked = geo.pickGeo(event.point),
      hooks = callbacks()
    if (!current(token) || geo.getState().revision !== initial) return
    const viewport = createViewport({
        width: initial.width,
        height: initial.height,
        center: { x: initial.width / 2, y: initial.height / 2 },
        zoom: 1
      }),
      click = picked ? clickEventFromPick(picked.hit, viewport) : null,
      payload: GeoPointerEvent<N, E> = {
        screenPoint: event.point,
        worldPoint: event.point,
        viewport,
        nativeEvent: native,
        ...(picked ? { geo: picked } : {}),
        ...(click?.label ? { label: click.label } : {})
      }
    if (picked?.cluster) {
      // Cluster markers are presentation-only: no source selection change.
      // Default action is an explicit fit to the members; apps may replace it.
      if (hooks.onClusterClick)
        hooks.onClusterClick({ ...payload, cluster: picked.cluster })
      else geo.fitGeoCluster(picked.cluster.id)
      return
    }
    let target: GeoInputTarget | null = null
    if (click?.type === 'node:clicked') {
      target = canonical({ type: 'node', nodeId: click.nodeId })
      hooks.onNodeClick?.({
        ...payload,
        nodeId: click.nodeId,
        data: click.node.data
      })
    } else if (click?.type === 'edge:clicked') {
      target = canonical({ type: 'edge', edgeId: click.edgeId })
      hooks.onEdgeClick?.({
        ...payload,
        edgeId: click.edgeId,
        data: click.edge.data
      })
    } else hooks.onCanvasClick?.(payload)
    if (!current(token) || geo.getState().revision !== initial) return
    const accepted = select(
      token,
      target,
      native.ctrlKey || native.metaKey ? 'toggle' : 'replace',
      hooks
    )
    if (target && accepted && current(token, accepted))
      hooks.onActivate?.(target, 'pointer')
  }
  const acquire = () => {
    if (
      active ||
      failed ||
      disposed ||
      !ownsAttachment() ||
      geo.getState().status !== 'ready'
    )
      return
    const scope = new GeoScope()
    active = scope
    const listen = (type: GeoMapEvent, work: (event: unknown) => void) => {
      const callback = (...args: unknown[]) => {
        if (active !== scope || scope.closed || disposed || !ownsAttachment())
          return
        try {
          work(args[0])
        } catch (error) {
          fault(error)
        }
      }
      const remove = () => {
        try {
          map.off(type, callback)
        } catch (first) {
          try {
            map.off(type, callback)
          } catch {
            throw first
          }
        }
      }
      scope.own(remove)
      map.on(type, callback)
      if (active !== scope || scope.closed || disposed || !ownsAttachment()) {
        remove()
        throw new GeoAdapterError('stale', 'Input acquisition superseded.')
      }
    }
    try {
      listen('click', activatePointer)
      listen('mousemove', (raw) => {
        const event = raw as { point: ScreenPoint; originalEvent: MouseEvent }
        if (
          !event.originalEvent ||
          !pathAllowed(event.originalEvent) ||
          event.originalEvent.buttons !== 0
        )
          return
        if (!ensureVisible()) return
        const before = geo.getState().revision
        if (!before) return
        const picked = geo.pickGeo(event.point)
        if (geo.getState().revision === before)
          setHover(hoverTargetFromPick(picked?.hit))
      })
      listen('mouseout', clearOwnedHover)
      listen('move', () => {
        generation++
        clearOwnedHover()
      })
      listen('touchcancel', () => {
        cancelled = true
        generation++
        clearOwnedHover()
      })
      const canvas = map.getCanvas(),
        reset = (event: Event) => {
          cancelled = false
          if (
            event.type === 'pointerdown' &&
            typeof (event as PointerEvent).pointerId === 'number'
          )
            pendingPointer = (event as PointerEvent).pointerId
        },
        end = (event: Event) => {
          if (pendingPointer === (event as PointerEvent).pointerId)
            pendingPointer = null
        },
        lost = (event: Event) => {
          // Touch implicitly captures; normal pointerup releases it before click.
          if (pendingPointer === (event as PointerEvent).pointerId) cancel()
        },
        cancel = () => {
          cancelled = true
          pendingPointer = null
          generation++
          try {
            clearOwnedHover()
          } catch (error) {
            fault(error)
          }
        }
      for (const [type, callback] of [
        ['pointerdown', reset],
        ['pointerup', end],
        ['touchstart', reset],
        ['mousedown', reset],
        ['pointercancel', cancel],
        ['lostpointercapture', lost]
      ] as const) {
        scope.own(() => canvas.removeEventListener(type, callback))
        canvas.addEventListener(type, callback, { passive: true })
        if (scope.closed || active !== scope) {
          canvas.removeEventListener(type, callback)
          throw new GeoAdapterError('stale', 'Input acquisition superseded.')
        }
      }
    } catch (error) {
      if (active === scope) active = null
      scope.close()
      throw error
    }
  }
  const handle = installGraphExtension(engine, {
    id: `geo-input:${++sequence}`,
    category: 'behavior',
    activate(context) {
      failed = false
      const reconcile = () => {
        visibilityEpoch++
        pendingPaint = null
        if (
          disposed ||
          !ownsAttachment() ||
          engine.getDiagnostics().runtime.destroyed ||
          ownWrite
        )
          return
        try {
          reconcileOwnedFocus()
        } catch (error) {
          fault(error)
        }
      }
      context.onCleanup(engine.onLifecycle('view:changed', reconcile))
      context.onCleanup(engine.on('graph:changed', reconcile))
      context.onCleanup(
        engine.onLifecycle('render:scheduled', (event) => {
          // A future animation sample is not a foreign geometry mutation.
          if (event.reason === 'renderer-frame') return
          if (event.reason !== 'interaction' || !ownWrite) {
            visibilityEpoch++
            pendingPaint = null
          }
        })
      )
      context.onCleanup(() => {
        try {
          close()
        } finally {
          releaseHover()
        }
      })
      context.onCleanup(
        geo.subscribe((state) => {
          try {
            if (
              !ownsAttachment() ||
              engine.getDiagnostics().runtime.destroyed
            ) {
              if (input) input.dispose()
              else {
                retireBeforePublish = true
                close()
              }
              return
            }
            if (!ownWrite) reconcileOwnedFocus()
            if (
              state.status === 'disabled' ||
              state.status === 'detached' ||
              state.status === 'disposed' ||
              state.status === 'suspended' ||
              state.status === 'error'
            ) {
              close()
              clearOwnedHover()
              return
            }
            if (
              [
                'host-frame',
                'style',
                'style-frame',
                'context-lost',
                'context-frame',
                'capability',
                'renderer-input',
                'binding',
                'refresh',
                'camera-action',
                'layer'
              ].includes(state.reason)
            ) {
              visibilityEpoch++
              pendingPaint = null
              generation++
              clearOwnedHover()
              close()
              return
            }
            if (!ownWrite && hover && engine.viewSnapshot() !== hoverView) {
              const view = engine.viewSnapshot(),
                visible =
                  hover.type === 'node'
                    ? view.provenance.nodes.some(
                        (item) =>
                          item.kind === 'source' &&
                          item.visibleKey ===
                            String(hover!.type === 'node' ? hover!.nodeId : '')
                      )
                    : view.provenance.edges.some(
                        (item) =>
                          item.kind === 'source' &&
                          item.visibleKey ===
                            String(hover!.type === 'edge' ? hover!.edgeId : '')
                      )
              hoverView = view
              if (!visible) {
                generation++
                clearOwnedHover()
              }
            }
            acquire()
          } catch (error) {
            fault(error)
          }
        })
      )
      acquire()
    },
    dispose() {
      disposed = true
      results.clear()
      close()
      onDispose()
    }
  })
  control = handle
  if (failed) handle.disable()
  input = Object.freeze({
    get id() {
      return handle.id
    },
    get enabled() {
      return handle.enabled
    },
    get disposed() {
      return handle.disposed
    },
    enable: () => handle.enable(),
    disable: () => handle.disable(),
    dispose: () => handle.dispose(),
    getResults: results.read,
    activate(target: GeoInputTarget, settings = {}) {
      if (!handle.enabled || disposed || !ownsAttachment())
        throw new GeoAdapterError('state', 'Input is inactive.')
      const value = ownRecord(settings, ['selection', 'origin']),
        mode = value.selection === undefined ? 'replace' : value.selection,
        origin = value.origin === undefined ? 'programmatic' : value.origin
      if (
        !['replace', 'toggle', 'preserve'].includes(mode as string) ||
        !['companion', 'programmatic'].includes(origin as string)
      )
        throw new GeoAdapterError('options', 'Invalid activation options.')
      generation++
      const token = base(),
        owner = canonical(target)
      try {
        const hooks = callbacks()
        if (!current(token)) return
        const accepted = select(
          token,
          owner,
          mode as 'replace' | 'toggle' | 'preserve',
          hooks
        )
        if (accepted && current(token, accepted))
          hooks.onActivate?.(owner, origin as 'companion' | 'programmatic')
      } catch (error) {
        fault(error, true)
        throw error
      }
    },
    focus(target: FocusTarget) {
      if (!handle.enabled || disposed || !ownsAttachment())
        throw new GeoAdapterError('state', 'Input is inactive.')
      generation++
      const token = base(),
        owner = target === null ? null : canonical(target),
        next = createFocusState(owner)
      if (
        owner &&
        !(
          owner.type === 'node'
            ? token.view.provenance.nodes
            : token.view.provenance.edges
        ).some(
          (item) =>
            item.kind === 'source' &&
            item.visibleKey ===
              String(owner.type === 'node' ? owner.nodeId : owner.edgeId)
        )
      )
        throw new GeoAdapterError(
          'unsupported',
          'Logical Canvas focus requires a visible original owner.'
        )
      try {
        const hooks = callbacks()
        if (!current(token)) return
        const accepted = publish(
          token,
          focusToInteractionRenderState(next, token.interaction)
        )
        if (accepted) {
          ownedFocus = next
          focusView = token.view
          hooks.onFocusChange?.(next)
        }
      } catch (error) {
        fault(error, true)
        throw error
      }
    }
  })
  if (retireBeforePublish) input.dispose()
  return input
}
