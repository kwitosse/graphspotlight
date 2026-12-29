import type { LayoutEdgeRoute } from '@graphspotlight/layouts'

import type { EngineState } from './engine-state.js'
import { RenderRecordCache } from './render-record-cache.js'
import {
  type GraphStyleRules,
  GraphStyleEvaluationError,
  normalizeStyleRules,
  EMPTY_EVALUATED_STYLES,
  equalStyleGeometry,
  type ResolvedGraphStyleRules,
  type EvaluatedStyles,
  evaluateStyleRules
} from './style-rules.js'
import { assertActive, emitLifecycle } from './engine-lifecycle-events.js'
import {
  invalidateLayoutGeometry,
  invalidateNodeMeasurementGeometry
} from './engine-layout-artifacts.js'
import {
  invalidateActiveLayoutsForGeometryChange,
  sameViewIdentity
} from './engine-layout.js'
import {
  publishWithRegionInvalidation,
  invalidateRegion
} from './engine-position-work.js'
import type {
  GraphNodeMeasurement,
  GraphNodeMeasurementOptions,
  GraphNodeMeasurementClearOptions
} from './node-measurements.js'
import type { GraphId } from '@graphspotlight/core'
import {
  type AdditionalLabelReportEntry,
  additionalLabelReport,
  type AdditionalLabel,
  normalizeAdditionalLabels
} from './additional-labels.js'
import type {
  InteractionStyleInput,
  InteractionStyleMode,
  RenderColorScheme,
  RenderSnapshot,
  RenderThemeInput,
  GraphRendererFrameCapability,
  GraphRenderFrame,
  ResolvedInteractionStyleSet,
  ViewportSize
} from '@graphspotlight/renderer'
import {
  renderColorScheme,
  resolveInteractionStyles,
  resolveRenderTheme,
  setViewport as updateViewport
} from '@graphspotlight/renderer/internal'
import type {
  GraphEngineRenderReason,
  GraphEngineRenderMode
} from './lifecycle.js'
import type {
  GraphEngineRenderHandle,
  GraphEngineRenderScheduler
} from './engine-options.js'
import { MANY_NODES, nextTask } from './next-task.js'
import { createPresentationSnapshot } from './engine-render-snapshot.js'
import { sameRegionViewport, constrainCamera } from './engine-camera.js'
import type { GraphViewSnapshot } from './view.js'

/**
 * Null while a filter error keeps the view from being read. Styles set in that
 * time are evaluated with the first frame after the error is resolved.
 */
function currentView<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): GraphViewSnapshot<NodeData, EdgeData> | null {
  return runtime.viewRuntime.getState().status === 'stale'
    ? null
    : runtime.engine.viewSnapshot()
}

export function setStyleRules<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  rules: GraphStyleRules<NodeData, EdgeData>,
  controlRules: GraphStyleRules<NodeData, EdgeData> | null = runtime
    .controlStyles?.control ?? null
): void {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot replace or refresh rules reentrantly.'
    )
  const app = normalizeStyleRules(rules)
  const control = controlRules && normalizeStyleRules(controlRules)
  const config = control
    ? Object.freeze({
        nodes: Object.freeze([...app.nodes, ...control.nodes]),
        edges: Object.freeze([...app.edges, ...control.edges])
      })
    : app
  const snapshot = currentView(runtime)
  const previous =
    snapshot === null
      ? null
      : runtime.styleEvaluation?.view === snapshot &&
          !(runtime.styleEvaluation.result instanceof GraphStyleEvaluationError)
        ? runtime.styleEvaluation.result
        : runtime.styleRules.nodes.length === 0 &&
            runtime.styleRules.edges.length === 0
          ? EMPTY_EVALUATED_STYLES
          : null
  const result =
    snapshot === null ? null : evaluateStyles(runtime, snapshot, config)
  const sameGeometry =
    snapshot !== null &&
    result !== null &&
    previous !== null &&
    equalStyleGeometry(snapshot, runtime.theme, previous, result)
  runtime.styleRules = config
  runtime.controlStyles = control && { app, control }
  runtime.styleEvaluation =
    snapshot === null || result === null
      ? null
      : { view: snapshot, rules: config, result }
  runtime.renderSnapshotCache = null
  if (!sameGeometry) {
    runtime.styleGeometryRevision += 1
    invalidateLayoutGeometry(runtime, true)
    invalidateActiveLayoutsForGeometryChange(runtime)
  }
  publishWithRegionInvalidation(runtime, 'styles-changed', () => {
    scheduleRenderIfMounted(runtime, 'manual')
    runtime.nodeDragGroup?.end('styles-changed')
  })
}

/** Adds rules of a control after those of the app. Null removes them. */
export function setControlStyleRules<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  rules: GraphStyleRules<NodeData, EdgeData> | null
): void {
  setStyleRules(runtime, runtime.engine.getStyleRules(), rules)
}

export function setTheme<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  input: RenderThemeInput | undefined
): boolean {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot change the theme reentrantly.'
    )
  const theme = resolveRenderTheme(input)
  if (equalInteractionTokens(theme, runtime.theme)) return false
  const snapshot = currentView(runtime)
  const styles =
    runtime.styleRules.nodes.length === 0 &&
    runtime.styleRules.edges.length === 0
      ? EMPTY_EVALUATED_STYLES
      : runtime.styleEvaluation?.view === snapshot &&
          !(runtime.styleEvaluation.result instanceof GraphStyleEvaluationError)
        ? runtime.styleEvaluation.result
        : null
  const sameGeometry =
    snapshot !== null &&
    styles !== null &&
    equalStyleGeometry(snapshot, runtime.theme, styles, styles, theme)
  runtime.theme = theme
  runtime.interactionStyles =
    runtime.interactionPalettes[renderColorScheme(theme)]
  runtime.renderSnapshotCache = null
  // Cached records hold styles resolved from the previous theme.
  runtime.renderRecords = new RenderRecordCache()
  if (!sameGeometry) {
    runtime.styleGeometryRevision += 1
    invalidateLayoutGeometry(runtime, true)
    invalidateActiveLayoutsForGeometryChange(runtime)
  }
  publishWithRegionInvalidation(runtime, 'styles-changed', () =>
    scheduleRenderIfMounted(runtime, 'manual')
  )
  return true
}

export function refreshStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.engine.setStyleRules(runtime.engine.getStyleRules())
}

/** One palette for light and one for dark themes, from the same overrides. */
export type InteractionStylePalettes = Readonly<
  Record<RenderColorScheme, ResolvedInteractionStyleSet>
>

export function resolveInteractionPalettes(
  input: InteractionStyleInput | undefined,
  mode?: InteractionStyleMode
): InteractionStylePalettes {
  return {
    light: resolveInteractionStyles(input, mode, 'light'),
    dark: resolveInteractionStyles(input, mode, 'dark')
  }
}

export function updateInteractionStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  resolve: () => InteractionStylePalettes
): void {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot change interaction styles reentrantly.'
    )
  const palettes = resolve()
  const styles = palettes[renderColorScheme(runtime.theme)]
  runtime.interactionPalettes = palettes
  if (equalInteractionTokens(styles, runtime.interactionStyles)) return
  runtime.interactionStyles = styles
  runtime.renderSnapshotCache = null
  publishWithRegionInvalidation(runtime, 'styles-changed', () =>
    scheduleRenderIfMounted(runtime, 'interaction')
  )
}

// Both palettes contain only validated, bounded style records and dash arrays.
function equalInteractionTokens(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (
    left === null ||
    right === null ||
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    Array.isArray(left) !== Array.isArray(right)
  )
    return false
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        Object.hasOwn(right, key) &&
        equalInteractionTokens(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key]
        )
    )
  )
}

export function updateNodeMeasurements<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  updates: readonly GraphNodeMeasurement[],
  options: GraphNodeMeasurementOptions = {}
): boolean {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style callbacks cannot mutate node measurements.'
    )
  const state = runtime.viewRuntime.getState()
  if (state.status === 'stale') return false
  if (
    options.expectedSourceVersion !== undefined &&
    options.expectedSourceVersion !== runtime.engine.snapshot().version
  )
    return false
  if (
    options.expectedView !== undefined &&
    !sameViewIdentity(state.snapshot.view, options.expectedView ?? undefined)
  )
    return false
  const valid = (key: string, id: GraphId) =>
    runtime.engine.store.getNode(id)?.id ??
    state.snapshot.nodes.find((node) => node.key === key)?.id
  const result = runtime.nodeMeasurements.update(updates, valid, options)
  if (result.changed)
    invalidateNodeMeasurementGeometry(
      runtime,
      updates.map(({ id }) => id)
    )
  return result.accepted
}

export function clearNodeMeasurements<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  ids?: readonly GraphId[],
  options: GraphNodeMeasurementClearOptions = {}
): number {
  if (runtime.destroyed) return 0
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style callbacks cannot clear node measurements.'
    )
  const count = runtime.nodeMeasurements.clear(ids, options)
  if (count) invalidateNodeMeasurementGeometry(runtime, ids)
  return count
}

export function getAdditionalLabelReport<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly AdditionalLabelReportEntry[] {
  assertActive(runtime)
  return additionalLabelReport(
    runtime.additionalLabels,
    runtime.engine.snapshot(),
    runtime.engine.viewSnapshot()
  )
}

export function setAdditionalLabels<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  labels: readonly AdditionalLabel[]
): void {
  assertActive(runtime)
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot replace additional labels reentrantly.'
    )
  const config = normalizeAdditionalLabels(labels)
  runtime.additionalLabels = config
  runtime.styleGeometryRevision += 1
  runtime.renderSnapshotCache = null
  const generation = runtime.layoutGeometryGeneration
  invalidateLayoutGeometry(runtime, true)
  if (runtime.layoutGeometryGeneration === generation)
    runtime.layoutGeometryGeneration += 1
  invalidateActiveLayoutsForGeometryChange(runtime)
  scheduleRenderIfMounted(runtime, 'manual')
}

export function invalidateMotionDetail<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  // Motion changes display detail and leaves the frozen scene records valid.
  if (runtime.renderSnapshotCache)
    runtime.renderSnapshotCache = {
      ...runtime.renderSnapshotCache,
      viewport: null
    }
  scheduleRenderIfMounted(runtime, 'manual')
}

export function invalidateRender<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  assertActive(runtime)
  if (runtime.handlingFrameFailure) return
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'manual')
}

export function render<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  assertActive(runtime)
  if (runtime.handlingFrameFailure) return

  if (runtime.rendering) {
    return
  }

  runtime.renderSnapshotCache = null
  const pendingReasons = cancelPendingRender(runtime)
  renderNow(runtime, 'immediate', [...pendingReasons, 'manual'])
}

export function rendererFrameCapability<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): GraphRendererFrameCapability | undefined {
  if (runtime.frameGetterFailed) return undefined
  runtime.frameCandidate = undefined
  let capability: GraphRendererFrameCapability | undefined
  try {
    capability = runtime.renderer?.frame
  } catch (error) {
    runtime.frameGetterFailed = true
    throw error
  }
  runtime.frameCandidate = capability
  if (capability === undefined || capability === runtime.failedFrameCapability)
    return undefined
  if (
    !capability ||
    typeof capability !== 'object' ||
    typeof capability.needsFrame !== 'function' ||
    typeof capability.onError !== 'function'
  )
    throw new TypeError(
      'Renderer frame capability requires needsFrame and onError methods.'
    )
  return capability
}

export function failRendererFrame<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  error: unknown,
  capability: GraphRendererFrameCapability | undefined
): void {
  if (capability !== undefined && runtime.failedFrameCapability === capability)
    return
  if (capability !== undefined) runtime.failedFrameCapability = capability
  const previous = runtime.handlingFrameFailure
  runtime.handlingFrameFailure = true
  runtime.deferredRenderReasons.delete('renderer-frame')
  try {
    if (capability && typeof capability.onError === 'function')
      capability.onError(error)
  } catch {
    // Preserve the first scheduling/paint failure if the failure hook throws.
  } finally {
    runtime.handlingFrameFailure = previous
  }
}

export function scheduleRenderIfMounted<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: GraphEngineRenderReason,
  allowFrame = true
): void {
  if (runtime.rendering || runtime.renderSuppressionDepth > 0) {
    runtime.deferredRenderReasons.add(reason)
    if (runtime.handlingFrameFailure || !allowFrame)
      runtime.deferredFrameSuppressed = true
    return
  }

  if (runtime.destroyed || !runtime.mounted || runtime.renderer === undefined) {
    return
  }

  if (runtime.pendingRender !== null) {
    runtime.pendingRender.reasons.add(reason)
    return
  }

  const pending: PendingRender = {
    handle: null,
    assigned: false,
    allowFrame: allowFrame && !runtime.handlingFrameFailure,
    reasons: new Set([reason])
  }
  runtime.pendingRender = pending
  let capability: GraphRendererFrameCapability | undefined
  let requesting = true,
    synchronous = false
  try {
    capability = pending.allowFrame
      ? rendererFrameCapability(runtime)
      : undefined
    pending.handle = runtime.renderScheduler.schedule((timeMs) => {
      if (requesting && capability !== undefined) {
        synchronous = true
        return
      }
      if (runtime.pendingRender !== pending) {
        return
      }

      runtime.pendingRender = null

      if (runtime.destroyed || !runtime.mounted) {
        return
      }
      // Nobody would see it. The drawing is made once the layout is ready.
      if (runtime.concealment !== null) {
        runtime.concealment.skipped = true
        return
      }
      // A failed filter leaves nothing current to draw. The last frame stays
      // until refreshView() repairs the view and schedules the next one.
      if (runtime.viewRuntime.getState().status === 'stale') return
      if (!pending.isPrepared && prepareLargePicture(runtime, pending)) {
        for (const waiting of pending.reasons)
          scheduleRenderIfMounted(runtime, waiting, allowFrame)
        // Something else could have asked for a frame in the meantime.
        const next = runtime.pendingRender as PendingRender | null
        if (next) next.isPrepared = true
        return
      }

      let frame: GraphRenderFrame | undefined
      try {
        if (pending.allowFrame && capability !== undefined) {
          const time =
            timeMs === undefined
              ? runtime.renderScheduler.now
                ? runtime.renderScheduler.now()
                : typeof performance !== 'undefined'
                  ? performance.now()
                  : Date.now()
              : timeMs
          if (typeof time !== 'number' || !Number.isFinite(time))
            throw new TypeError('Renderer frame clock must be finite.')
          frame = Object.freeze({ timeMs: time })
        }
        renderNow(
          runtime,
          'scheduled',
          [...pending.reasons],
          frame,
          pending.allowFrame
        )
      } catch (error) {
        failRendererFrame(runtime, error, capability)
        throw error
      }
    })
    pending.assigned = true
    requesting = false
    if (synchronous) {
      if (runtime.pendingRender === pending) runtime.pendingRender = null
      try {
        runtime.renderScheduler.cancel(pending.handle)
      } catch {
        /* The synchronous-callback violation remains the primary failure. */
      }
      throw new TypeError(
        'Renderer frame scheduler callbacks must be asynchronous.'
      )
    }
  } catch (error) {
    requesting = false
    if (runtime.pendingRender === pending) {
      runtime.pendingRender = null
    }
    failRendererFrame(runtime, error, capability ?? runtime.frameCandidate)
    throw error
  }
  emitLifecycle(runtime, {
    type: 'render:scheduled',
    reason,
    snapshotVersion: runtime.engine.snapshot().version
  })
}

/**
 * Computes what the drawing of a large new picture needs, so that it can follow
 * in the next frame. Both in one go would block the page for longer. Returns
 * false when there is nothing to gain, and the picture is drawn at once.
 */
function prepareLargePicture<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { reasons }: PendingRender
): boolean {
  return (
    reasons.has('layout') &&
    runtime.engine.viewSnapshot().nodes.length > MANY_NODES &&
    preparePicture(runtime)
  )
}

/**
 * The browser waits for its next frame before it draws. The first picture uses
 * that time to compute what it needs, so that it appears sooner.
 */
export async function prepareFirstPicture<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): Promise<void> {
  const pending = runtime.pendingRender
  if (!pending || typeof MessageChannel !== 'function') return
  await nextTask()
  if (
    runtime.pendingRender === pending &&
    !runtime.destroyed &&
    runtime.mounted &&
    runtime.concealment === null &&
    runtime.viewRuntime.getState().status === 'current'
  )
    preparePicture(runtime)
}

/** Returns false if the renderer or something that moves rules it out. */
function preparePicture<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): boolean {
  const renderer = runtime.renderer as
    | { prepare?: (snapshot: RenderSnapshot<NodeData, EdgeData>) => void }
    | undefined
  if (
    !renderer?.prepare ||
    runtime.renderScheduler !== defaultRenderScheduler ||
    runtime.animation !== null ||
    runtime.simulation !== null ||
    runtime.layoutTransition !== null
  )
    return false
  try {
    renderer.prepare(createPresentationSnapshot(runtime))
    return true
  } catch {
    // Drawing reports the error.
    return false
  }
}

/** Draws these routes instead of those of the layout, until new ones are ready. */
export function setHeldRoutes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  routes: ReadonlyMap<string, LayoutEdgeRoute> | null
): void {
  if (runtime.heldRoutes === routes) return
  runtime.heldRoutes = routes
  runtime.routesCheckedFor = null
  runtime.renderSnapshotCache = null
  scheduleRenderIfMounted(runtime, 'layout')
}

export function cancelPendingRender<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly GraphEngineRenderReason[] {
  if (runtime.pendingRender === null) {
    return []
  }

  const pending = runtime.pendingRender
  runtime.pendingRender = null
  if (pending.assigned) {
    try {
      runtime.renderScheduler.cancel(pending.handle as GraphEngineRenderHandle)
    } catch (error) {
      let capability: GraphRendererFrameCapability | undefined
      try {
        capability = rendererFrameCapability(runtime)
      } catch {
        /* Capability failure cannot replace the original cancellation error. */
      }
      failRendererFrame(runtime, error, capability)
      throw error
    }
  }

  return [...pending.reasons]
}

export function renderNow<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  mode: GraphEngineRenderMode,
  reasons: readonly GraphEngineRenderReason[],
  frame?: GraphRenderFrame,
  allowFrame = true
): void {
  if (runtime.renderer === undefined) {
    return
  }

  const renderReasons = Object.freeze([...new Set(reasons)])
  const snapshotVersion = runtime.engine.snapshot().version
  const mountedAtStart = runtime.mounted
  const animationAtStart = runtime.animation
  const simulationAtStart = runtime.simulation
  let capability: GraphRendererFrameCapability | undefined
  runtime.rendering = true
  let frameFailed = false
  try {
    // Preserve the lifecycle boundary that verifies source snapshot access
    // before deriving renderer state.
    runtime.engine.snapshot()
    const snapshot = createPresentationSnapshot(runtime)
    emitLifecycle(runtime, {
      type: 'render:before',
      mode,
      reasons: renderReasons,
      snapshotVersion
    })

    if (runtime.destroyed || (mountedAtStart && !runtime.mounted)) {
      return
    }
    if (animationAtStart !== null && animationAtStart !== runtime.animation)
      return
    if (simulationAtStart !== null && simulationAtStart !== runtime.simulation)
      return

    capability = allowFrame ? rendererFrameCapability(runtime) : undefined
    if (frame !== undefined && capability !== undefined)
      runtime.renderer.render(snapshot, frame)
    else runtime.renderer.render(snapshot)

    if (runtime.destroyed) {
      return
    }
    if (runtime.concealment === null) runtime.lastDrawn = snapshot

    emitLifecycle(runtime, {
      type: 'render:after',
      mode,
      reasons: renderReasons,
      snapshotVersion
    })
    if (
      allowFrame &&
      capability !== undefined &&
      runtime.mounted &&
      !runtime.destroyed &&
      runtime.renderer.frame === capability
    ) {
      const demand = capability.needsFrame()
      if (typeof demand !== 'boolean')
        throw new TypeError(
          'Renderer frame demand must return a boolean synchronously.'
        )
      if (demand) {
        if (
          runtime.renderScheduler === defaultRenderScheduler &&
          typeof globalThis.requestAnimationFrame !== 'function'
        )
          throw new Error(
            'Continuous renderer frames require a browser frame clock or an injected scheduler.'
          )
        scheduleRenderIfMounted(runtime, 'renderer-frame')
      }
    }
  } catch (error) {
    frameFailed = true
    failRendererFrame(runtime, error, capability ?? runtime.frameCandidate)
    if (!runtime.destroyed) {
      try {
        emitLifecycle(runtime, {
          type: 'render:error',
          mode,
          reasons: renderReasons,
          snapshotVersion,
          error
        })
      } catch {
        /* Lifecycle observers cannot replace the original frame error. */
      }
    }
    throw error
  } finally {
    finishRendererFrame(runtime, frameFailed)
  }
}

export function finishRendererFrame<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  failed: boolean
): void {
  runtime.rendering = false
  if (!failed) {
    flushDeferredRenderReasons(runtime)
    return
  }
  try {
    flushDeferredRenderReasons(runtime)
  } catch {
    /* Preserve the first failure after cleaning the owned scheduling slot. */
  }
}

export function flushDeferredRenderReasons<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (runtime.rendering || runtime.renderSuppressionDepth > 0) {
    return
  }

  const deferredReasons = [...runtime.deferredRenderReasons]
  const allowFrame = !runtime.deferredFrameSuppressed
  runtime.deferredFrameSuppressed = false
  runtime.deferredRenderReasons.clear()
  for (const reason of deferredReasons) {
    scheduleRenderIfMounted(runtime, reason, allowFrame)
  }
}

export function resizeRenderer<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  size: ViewportSize
): void {
  const previousViewport = runtime.viewport
  runtime.viewportGeneration++
  runtime.viewport = constrainCamera(
    runtime,
    updateViewport(runtime.viewport, size)
  )
  if (!sameRegionViewport(previousViewport, runtime.viewport))
    invalidateRegion(runtime, 'camera-changed')
  runtime.renderer?.resize({
    width: runtime.viewport.width,
    height: runtime.viewport.height
  })
}

export function evaluateStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>,
  rules: ResolvedGraphStyleRules<NodeData, EdgeData>
): EvaluatedStyles {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError('Style evaluation is reentrant.')
  runtime.evaluatingStyles = true
  const checkCurrent = (): void => {
    if (
      runtime.destroyed ||
      runtime.engine.store.getVersion() !== snapshot.sourceVersion ||
      runtime.engine.viewSnapshot() !== snapshot
    )
      throw new GraphStyleEvaluationError(
        'Graph, view or lifecycle changed during style evaluation; callbacks must be pure.'
      )
  }
  try {
    const result = evaluateStyleRules(
      snapshot,
      rules,
      checkCurrent,
      runtime.styleEvaluation?.result instanceof GraphStyleEvaluationError
        ? undefined
        : runtime.styleEvaluation?.result
    )
    checkCurrent()
    return result
  } finally {
    runtime.evaluatingStyles = false
  }
}

export function getEvaluatedStyles<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): EvaluatedStyles {
  if (runtime.evaluatingStyles)
    throw new GraphStyleEvaluationError(
      'Style evaluation cannot read resolved styles reentrantly.'
    )
  if (
    runtime.styleEvaluation?.view === snapshot &&
    runtime.styleEvaluation.rules === runtime.styleRules
  ) {
    if (runtime.styleEvaluation.result instanceof GraphStyleEvaluationError)
      throw runtime.styleEvaluation.result
    return runtime.styleEvaluation.result
  }
  try {
    const result = evaluateStyles(runtime, snapshot, runtime.styleRules)
    runtime.styleEvaluation = {
      view: snapshot,
      rules: runtime.styleRules,
      result
    }
    return result
  } catch (cause) {
    const error =
      cause instanceof GraphStyleEvaluationError
        ? cause
        : new GraphStyleEvaluationError('Style evaluation failed.', {}, cause)
    if (!runtime.destroyed) {
      // An impure callback may already have advanced the source/view. Cache
      // against that resulting view to stop its scheduled render retry from
      // invoking the same callback and creating a mutation/render feedback loop.
      const current = runtime.viewRuntime.getState()
      runtime.styleEvaluation = {
        view: current.status === 'current' ? current.snapshot : snapshot,
        rules: runtime.styleRules,
        result: error
      }
    }
    throw error
  }
}

export interface PendingRender {
  handle: GraphEngineRenderHandle | null
  assigned: boolean
  readonly allowFrame: boolean
  readonly reasons: Set<GraphEngineRenderReason>
  /** The last frame has computed what this one draws. */
  isPrepared?: boolean
}

export const defaultRenderScheduler: GraphEngineRenderScheduler = {
  schedule(callback) {
    if (typeof globalThis.requestAnimationFrame === 'function') {
      return globalThis.requestAnimationFrame(callback)
    }

    return setTimeout(callback, 0)
  },
  cancel(handle) {
    if (
      typeof handle === 'number' &&
      typeof globalThis.cancelAnimationFrame === 'function'
    ) {
      globalThis.cancelAnimationFrame(handle)
      return
    }

    clearTimeout(handle)
  }
}
