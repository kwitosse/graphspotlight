import type { EngineState } from './engine-state.js'
import {
  type GraphEngineLayoutOptions,
  type GraphEngineScopedLayoutOptions,
  type GraphEngineLayoutHandle,
  GraphLayoutOwnershipError,
  type GraphEngineLayoutRun,
  type GraphEngineLayoutApplication
} from './engine-options.js'
import {
  type GraphLayoutPreviewHandle,
  createLayoutPreviewGate,
  type LayoutPreviewGate
} from './layout-preview.js'
import { getSourceNodeSize } from '@graphspotlight/core'
import {
  hasRoomFor,
  reportLayoutFit,
  validateFitOptions
} from './engine-camera.js'
import type { GraphSnapshot } from '@graphspotlight/core'
import { fitBounds, type ViewportState } from '@graphspotlight/renderer'
import { assertActive, emitLifecycle } from './engine-lifecycle-events.js'
import {
  hasCompleteNodeGeometry,
  layoutProvenanceEquals
} from './layout-geometry.js'
import type {
  CustomGraphLayout,
  CustomLayoutResult,
  LayoutRunContext,
  LayoutResult,
  LayoutNodePosition,
  LayoutOutputRequest,
  LayoutCapabilities
} from '@graphspotlight/layouts'
import { createLayoutAbortError } from '@graphspotlight/layouts/runtime'
import {
  completeLayoutResult,
  estimateLabelSizes,
  validateLayoutResultForView,
  validateResultProvenance,
  validateGeometryAwareBounds
} from './engine-layout-artifacts.js'
import { validateLayoutArtifacts } from './layout-artifacts.js'
import { describeClosedGroups, describeOpenGroups } from './layout-groups.js'
import { invalidateRegion } from './engine-position-work.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import type { GraphViewIdentity, GraphViewState } from './view.js'
import type { GraphEngineLifecycleEvent } from './lifecycle.js'

export function startLayoutPreview<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  layout: CustomGraphLayout<NodeData, EdgeData>,
  options: GraphEngineScopedLayoutOptions = {}
): GraphLayoutPreviewHandle {
  const preview = createLayoutPreviewGate()
  const job = startScopedLayout(runtime, layout, options, preview)
  void job.finished.catch((error: unknown) => {
    preview.terminate(
      'error',
      error instanceof Error ? error.message : 'Layout preview failed.'
    )
  })
  return preview.handle(job.runId, job.finished, job.cancel)
}

export function startLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  layout: CustomGraphLayout<NodeData, EdgeData>,
  options: GraphEngineScopedLayoutOptions = {}
): GraphEngineLayoutHandle {
  return startScopedLayout(runtime, layout, options)
}

export function startScopedLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  layout: CustomGraphLayout<NodeData, EdgeData>,
  options: GraphEngineScopedLayoutOptions = {},
  preview?: LayoutPreviewGate
): GraphEngineLayoutHandle {
  assertActive(runtime)
  if (
    !layout ||
    typeof layout.name !== 'string' ||
    !layout.name.trim() ||
    typeof layout.run !== 'function'
  )
    throw new TypeError('Expected a named GraphLayout with run().')
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Scoped layout options must be an object.')
  options = { ...options }
  const fit = options.fitToView
  if (
    fit !== undefined &&
    typeof fit !== 'boolean' &&
    (!fit || typeof fit !== 'object' || Array.isArray(fit))
  )
    throw new TypeError('fitToView must be boolean or fit options.')
  if (fit && fit !== true) validateFitOptions(fit)
  // Without room for the padding, the fit waits until the host is larger.
  if (fit && fit !== true && hasRoomFor(runtime.viewport, fit))
    fitBounds(runtime.viewport, null, fit)
  options = {
    ...options,
    output: normalizeLayoutOutputRequest(options.output, layout.capabilities)
  }
  if (options.measureNodes !== undefined) {
    const value = options.measureNodes
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).some((key) => key !== 'padding')
    )
      throw new TypeError('measureNodes accepts only node padding.')
    const padding = value.padding
    if (padding !== undefined) {
      const values =
        typeof padding === 'number'
          ? [padding]
          : padding && typeof padding === 'object' && !Array.isArray(padding)
            ? [padding.top, padding.right, padding.bottom, padding.left]
            : []
      if (
        values.length === 0 ||
        values.some(
          (value) =>
            typeof value !== 'number' || !Number.isFinite(value) || value < 0
        )
      )
        throw new TypeError('Node padding must be finite and nonnegative.')
    }
    options = {
      ...options,
      measureNodes: {
        ...(padding === undefined
          ? {}
          : {
              padding: typeof padding === 'number' ? padding : { ...padding }
            })
      }
    }
  }
  const expected = options.expectedPositionRevision
  if (
    expected !== undefined &&
    (!Number.isSafeInteger(expected) || expected < 0)
  )
    throw new TypeError(
      'expectedPositionRevision must be a nonnegative safe integer.'
    )
  validateArtifactRequestSupport(
    layout.name,
    layout.capabilities,
    normalizeLayoutOutputRequest(options.output, layout.capabilities)
  )
  if (expected !== undefined && expected !== runtime.positionOwnerSequence)
    throw new GraphLayoutOwnershipError(expected, runtime.positionOwnerSequence)
  const request: ScopedLayoutRequest = {
    runId: ++runtime.layoutRunSequence,
    cancelled: false,
    ...(preview ? { preview } : {})
  }
  const binding: { state: EngineState<NodeData, EdgeData> | null } = {
    state: runtime
  }
  const finished = executeLayout(runtime, layout, options, request)
    .then((result) => {
      if (result === null) throw new Error('Scoped layout requires a layout.')
      return result
    })
    .finally(() => {
      binding.state = null
      delete request.run
    })
  void finished.catch(() => undefined)
  return Object.freeze({
    runId: request.runId,
    finished,
    cancel() {
      if (binding.state === null || request.cancelled) return
      request.cancelled = true
      const run = request.run
      if (!run || run.terminal) return
      if (run.commitEntered) {
        // The atomic source publication cannot be rolled back. Retire only
        // remaining own geometry/artifact work; do not cancel a successor.
        if (binding.state.positionOwnerSequence === run.positionOwner)
          binding.state.positionOwnerSequence++
      } else cancelLayoutRun(binding.state, run, 'cancelled')
    }
  })
}

export async function executeLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  layout: CustomGraphLayout<NodeData, EdgeData> | undefined,
  options: GraphEngineScopedLayoutOptions,
  request?: ScopedLayoutRequest
): Promise<GraphEngineLayoutRun | null> {
  runtime.layoutRequestIntent++
  const cancellation = runtime.positionWorkCancellation
  if (runtime.lifecycleEvents.dispatching) {
    await Promise.resolve()
    if (runtime.destroyed)
      throw createLayoutAbortError(
        'GraphEngine has been destroyed.',
        'destroyed'
      )
  }
  assertActive(runtime)
  if (cancellation !== runtime.positionWorkCancellation)
    throw createLayoutAbortError(
      'Layout run was cancelled before execution.',
      'cancelled'
    )
  if (request?.cancelled)
    throw createLayoutAbortError(
      'Layout run was cancelled before execution.',
      'cancelled'
    )
  if (request && request.runId !== runtime.layoutRunSequence)
    throw createLayoutAbortError(
      'Layout run was superseded before execution.',
      'superseded'
    )
  if (
    options.expectedPositionRevision !== undefined &&
    options.expectedPositionRevision !== runtime.positionOwnerSequence
  )
    throw new GraphLayoutOwnershipError(
      options.expectedPositionRevision,
      runtime.positionOwnerSequence
    )
  if (layout) for (const suspend of runtime.suspendFilters.values()) suspend()
  const owner = ++runtime.positionOwnerSequence
  runtime.simulation?.cancel('layout-started')
  runtime.animation?.cancel()
  assertActive(runtime)
  if (owner !== runtime.positionOwnerSequence)
    throw createLayoutAbortError(
      'Layout start was superseded reentrantly.',
      'superseded'
    )

  if (!layout) {
    return null
  }

  const runId = request?.runId ?? (runtime.layoutRunSequence += 1)
  if (request) {
    cancelLayoutRunsBefore(runtime, runId)
    if (owner !== runtime.positionOwnerSequence)
      throw createLayoutAbortError(
        'Layout start was superseded reentrantly.',
        'superseded'
      )
  }
  const snapshot = runtime.engine.viewSnapshot()
  const snapshotVersion = snapshot.sourceVersion
  const capabilities = layout.capabilities
  const output = {
    ...normalizeLayoutOutputRequest(options.output, capabilities)
  }
  validateArtifactRequestSupport(layout.name, capabilities, output)
  const nodeGeometryCapability = capabilities?.nodeGeometry ?? 'ignored'
  const wantsArtifacts =
    (output.edgeRoutes !== 'ignore' && capabilities?.edgeRoutes === true) ||
    (output.labelPlacements !== 'ignore' &&
      capabilities?.labelPlacements === true)
  if (options.measureNodes !== undefined) {
    const before = runtime.layoutGeometryGeneration
    const measured = runtime.engine.createLayoutGeometry(options.measureNodes)
    if (
      owner !== runtime.positionOwnerSequence ||
      snapshotVersion !== runtime.engine.store.getVersion() ||
      before !== runtime.layoutGeometryGeneration ||
      !isCurrentViewIdentity(runtime.viewRuntime.getState(), snapshot.view)
    )
      throw createLayoutAbortError(
        'Layout measurement was superseded reentrantly.',
        'superseded'
      )
    runtime.engine.setLayoutGeometry(measured)
    if (owner !== runtime.positionOwnerSequence)
      throw createLayoutAbortError(
        'Layout measurement installation was superseded reentrantly.',
        'superseded'
      )
  }
  const groups = describeOpenGroups(snapshot.groups)
  const measuresNodes =
    nodeGeometryCapability !== 'ignored' &&
    (capabilities?.measuresNodes === true ||
      (capabilities?.measuresNodes === 'sized' &&
        snapshot.nodes.some(
          ({ attributes }) => getSourceNodeSize(attributes) !== undefined
        )))
  const wantsGeometry =
    runtime.nodeMeasurements.size > 0 ||
    (groups !== undefined && capabilities?.groups === true)
  const closedGroups = describeClosedGroups(snapshot)
  if (
    (wantsGeometry || measuresNodes || nodeGeometryCapability === 'required') &&
    runtime.layoutGeometry === null &&
    (nodeGeometryCapability !== 'ignored' || wantsArtifacts)
  ) {
    runtime.engine.setLayoutGeometry(runtime.engine.createLayoutGeometry())
    if (!wantsGeometry) runtime.automaticGeometry = runtime.layoutGeometry
  }
  // A custom layout that never asked for sizes does not get those that an
  // earlier built-in layout left behind.
  const isLeftBehind =
    runtime.layoutGeometry !== null &&
    runtime.layoutGeometry === runtime.automaticGeometry &&
    nodeGeometryCapability !== 'required' &&
    !measuresNodes &&
    !wantsGeometry
  const geometry =
    isLeftBehind || (nodeGeometryCapability === 'ignored' && !wantsArtifacts)
      ? undefined
      : runtime.layoutGeometry
  for (const field of ['edgeRoutes', 'labelPlacements'] as const) {
    if (
      output[field] !== 'ignore' &&
      (geometry === undefined || geometry === null) &&
      !(field === 'edgeRoutes' && capabilities?.edgeRoutesByDefault)
    ) {
      if (output[field] === 'required')
        throw new Error('Required layout artifacts need installed geometry.')
      output[field] = 'ignore'
    }
  }
  if (
    nodeGeometryCapability === 'required' &&
    (geometry === undefined ||
      geometry === null ||
      !hasCompleteNodeGeometry(geometry, snapshot))
  ) {
    throw new Error(
      `Layout ${JSON.stringify(layout.name)} requires geometry for every active node.`
    )
  }
  const abortController =
    capabilities?.abortSignal === true ? new AbortController() : undefined
  const labelSizes = capabilities?.labelRoom
    ? estimateLabelSizes(runtime)
    : undefined
  const previousPositions = capabilities?.previousPositions
    ? runtime.arrangedTogether.pictureBefore(layout.name, snapshot.nodes)
    : undefined
  const context: LayoutRunContext = Object.freeze({
    ...(geometry === undefined || geometry === null ? {} : { geometry }),
    ...(groups && { groups }),
    ...(labelSizes && { labelSizes }),
    ...(previousPositions && { previousPositions }),
    ...(closedGroups && { closedGroups }),
    output: Object.freeze(output),
    ...(abortController && { signal: abortController.signal })
  })
  if (owner !== runtime.positionOwnerSequence)
    throw createLayoutAbortError(
      'Layout preparation was superseded reentrantly.',
      'superseded'
    )
  const geometryGeneration = runtime.layoutGeometryGeneration
  const run = createActiveLayoutRun(
    runtime,
    runId,
    layout.name,
    snapshotVersion,
    geometryGeneration,
    snapshot.view,
    abortController
  )
  if (
    capabilities?.edgeRoutesByDefault &&
    nodeGeometryCapability !== 'required'
  )
    run.keepsUnmovedRoutes = true
  if (request) request.run = run
  if (request?.preview) run.preview = request.preview
  runtime.activeLayoutRuns.set(runId, run)
  try {
    emitLifecycle(runtime, {
      type: 'layout:started',
      runId,
      layoutName: run.layoutName,
      snapshotVersion
    })
    cancelLayoutRunsBefore(runtime, runId)
  } catch (error) {
    try {
      finishLayoutError(runtime, run, error)
    } catch {
      /* Preserve the original observer failure after ownership cleanup. */
    }
    throw error
  }

  if (!run.terminal && abortController !== undefined) {
    const current = runtime.viewRuntime.getState()
    if (snapshotVersion !== runtime.engine.store.getVersion())
      staleLayoutRun(runtime, run)
    else if (
      current.status === 'stale' ||
      !sameViewIdentity(current.snapshot.view, snapshot.view)
    )
      staleLayoutRun(
        runtime,
        run,
        runtime.engine.store.getVersion(),
        'view-changed'
      )
    else if (runtime.layoutGeometryGeneration !== geometryGeneration)
      staleLayoutRun(
        runtime,
        run,
        runtime.engine.store.getVersion(),
        'geometry-changed'
      )
  }

  if (run.terminal) {
    return run.cancellation
  }

  let layoutPromise: Promise<CustomLayoutResult>
  try {
    layoutPromise = Promise.resolve(layout.run(snapshot, context))
  } catch (error) {
    finishLayoutError(runtime, run, error)
    throw error
  }

  try {
    const returned = await Promise.race([layoutPromise, run.cancellation])
    if (!run.terminal && owner !== runtime.positionOwnerSequence)
      cancelLayoutRun(runtime, run, 'superseded')

    if (run.terminal) {
      return run.cancellation
    }

    if (runtime.destroyed) {
      cancelLayoutRun(runtime, run, 'destroyed')
      return run.cancellation
    }

    if (runtime.engine.snapshot().version !== snapshotVersion) {
      staleLayoutRun(runtime, run)
      return run.cancellation
    }
    if (runtime.layoutGeometryGeneration !== geometryGeneration) {
      staleLayoutRun(runtime, run, snapshotVersion, 'geometry-changed')
      return run.cancellation
    }

    let result = completeLayoutResult(runtime, returned)
    if (geometry !== undefined && geometry !== null) {
      if (result.provenance === undefined) {
        throw new Error(
          `Layout ${JSON.stringify(layout.name)} must return the supplied geometry provenance.`
        )
      }
      if (!layoutProvenanceEquals(result.provenance, geometry.provenance)) {
        throw new Error(
          `Layout ${JSON.stringify(layout.name)} returned mismatched geometry provenance.`
        )
      }
    }

    const currentView = runtime.viewRuntime.getState()
    if (
      currentView.status === 'stale' ||
      !sameViewIdentity(currentView.snapshot.view, run.view)
    ) {
      staleLayoutRun(
        runtime,
        run,
        runtime.engine.snapshot().version,
        'view-changed'
      )
      return run.cancellation
    }

    validateRequestedArtifactUpdates(result, capabilities, output)

    let restorePositions: LayoutNodePosition[] | null = null
    if (run.preview) {
      result = structuredClone(result)
      validateLayoutResultForView(result, snapshot)
      validateLayoutArtifacts(result, snapshot, runtime.layoutGeometry)
      validateResultProvenance(result, runtime.layoutGeometry)
      validateGeometryAwareBounds(result, snapshot)
      const previous = new Map(snapshot.nodes.map((node) => [node.key, node]))
      restorePositions = []
      for (const target of result.positions) {
        const node = previous.get(target.key)!
        if (!node.position) {
          restorePositions = null
          break
        }
        restorePositions.push({
          id: node.id,
          key: node.key,
          position: { ...node.position }
        })
      }
      runtime.previewRun = run
      runtime.previewPositions = new Map(
        result.positions.map((p) => [p.key, Object.freeze({ ...p.position })])
      )
      runtime.renderSnapshotCache = null
      invalidateRegion(runtime, 'positions-changed')
      if (run.terminal || runtime.positionOwnerSequence !== owner) {
        if (!run.terminal) cancelLayoutRun(runtime, run, 'superseded')
        return run.cancellation
      }
      run.preview.present(snapshotVersion, result.positions, snapshot.view)
      scheduleRenderIfMounted(runtime, 'layout')
      await Promise.race([run.preview.decision, run.cancellation])
      assertActive(runtime)
      if (
        run.terminal ||
        runtime.positionOwnerSequence !== owner ||
        runtime.engine.store.getVersion() !== snapshotVersion ||
        runtime.layoutGeometryGeneration !== geometryGeneration ||
        !isCurrentViewIdentity(runtime.viewRuntime.getState(), run.view)
      ) {
        if (!run.terminal) cancelLayoutRun(runtime, run, 'superseded')
        return run.cancellation
      }
    }

    // Nodes without a place appear at their new one.
    const glides =
      Boolean(options.animate) &&
      runtime.mounted &&
      snapshot.nodes.some((node) => node.position !== null)
    // This is the commit boundary. Core position events occur inside the
    // publication below and describe an already-applied atomic update.
    runtime.activeLayoutRuns.delete(runId)
    runtime.publishingLayoutRun = run
    run.applyingResult = result
    let application: GraphEngineLayoutApplication
    const camera = runtime.viewport
    try {
      application = runtime.engine.applyLayoutResult(
        result,
        glides ? { ...options, fitToView: false } : options
      )
    } catch (error) {
      finishLayoutError(runtime, run, error)
      throw error
    } finally {
      delete run.applyingResult
      runtime.publishingLayoutRun = null
    }

    if (run.preview) {
      const restoreOwner = run.positionOwner
      const restoreVersion = application.appliedVersion
      const restoreView = run.view
      const restoreGeometry = geometryGeneration
      const positions = restorePositions
      run.preview.applied(() => {
        assertActive(runtime)
        if (positions === null)
          throw new Error(
            'Cannot restore: a previewed node had no previous position.'
          )
        if (
          runtime.positionOwnerSequence !== restoreOwner ||
          runtime.engine.store.getVersion() !== restoreVersion ||
          runtime.layoutGeometryGeneration !== restoreGeometry ||
          !isCurrentViewIdentity(runtime.viewRuntime.getState(), restoreView)
        )
          throw new Error(
            'Cannot restore: the source, view, geometry or position owner changed.'
          )
        runtime.engine.applyLayoutResult({ positions, bounds: null })
      })
    }
    runtime.arrangedTogether.record(snapshot.nodes, layout)
    finishLayoutTerminal(
      runtime,
      run,
      {
        type: 'layout:completed',
        runId,
        layoutName: run.layoutName,
        snapshotVersion,
        appliedVersion: application.appliedVersion,
        appliedNodeCount: application.appliedNodeCount
      },
      false
    )
    runtime.lifecycleEvents.finishPendingDestroy()
    if (glides) glideFrom(runtime, run, snapshot, result, options, camera)
    if (!runtime.destroyed) reportLayoutFit(runtime, camera)

    return Object.freeze({
      ...application,
      layoutName: run.layoutName
    })
  } catch (error) {
    if (!run.terminal) {
      finishLayoutError(runtime, run, error)
    }
    runtime.lifecycleEvents.finishPendingDestroy()
    throw error
  }
}

export function createActiveLayoutRun<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  runId: number,
  layoutName: string,
  snapshotVersion: number,
  geometryGeneration: number,
  view?: GraphViewIdentity,
  abortController?: AbortController
): ActiveLayoutRun {
  let rejectCancellation: (error: Error) => void = () => {}
  const cancellation = new Promise<never>((_resolve, reject) => {
    rejectCancellation = reject
  })
  void cancellation.catch(() => undefined)

  const run: ActiveLayoutRun = {
    positionOwner: runtime.positionOwnerSequence,
    runId,
    layoutName,
    snapshotVersion,
    geometryGeneration,
    ...(view === undefined ? {} : { view }),
    cancellation,
    rejectCancellation,
    terminal: false
  }
  if (abortController !== undefined) run.abortController = abortController
  return run
}

export function cancelLayoutPreviews<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: 'superseded' | 'cancelled'
): void {
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    if (run.preview) cancelLayoutRun(runtime, run, reason)
  }
}

export function cancelActiveLayoutRuns<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: 'superseded' | 'destroyed'
): void {
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    cancelLayoutRun(runtime, run, reason)
  }
}

export function cancelLayoutRunsBefore<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  runId: number
): void {
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    if (run.runId < runId) {
      cancelLayoutRun(runtime, run, 'superseded')
    }
  }
}

export function cancelLayoutRun<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  run: ActiveLayoutRun,
  reason: 'superseded' | 'destroyed' | 'cancelled'
): void {
  if (run.terminal) {
    return
  }

  try {
    finishLayoutTerminal(runtime, run, {
      type: 'layout:cancelled',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      reason
    })
  } finally {
    run.rejectCancellation(
      createLayoutAbortError(
        reason === 'superseded'
          ? 'Layout run was superseded by a newer layout run.'
          : reason === 'cancelled'
            ? 'Layout run was cancelled.'
            : 'GraphEngine has been destroyed.',
        reason
      )
    )
  }
}

export function invalidateActiveLayoutsForGraphChange<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const currentVersion = runtime.engine.snapshot().version
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    if (run.snapshotVersion !== currentVersion) {
      staleLayoutRun(runtime, run, currentVersion)
    }
  }
}

export function invalidateActiveLayoutsForViewChange<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.simulation?.cancel('view-changed')
  const state = runtime.viewRuntime.getState()
  const currentView =
    state.status === 'current' ? state.snapshot.view : undefined
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    if (state.status === 'stale' || !sameViewIdentity(run.view, currentView)) {
      staleLayoutRun(
        runtime,
        run,
        runtime.engine.snapshot().version,
        'view-changed'
      )
    }
  }
}

export function invalidateActiveLayoutsForGeometryChange<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.simulation?.cancel('geometry-changed')
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    if (run.geometryGeneration !== runtime.layoutGeometryGeneration) {
      staleLayoutRun(
        runtime,
        run,
        runtime.engine.snapshot().version,
        'geometry-changed'
      )
    }
  }
}

export function staleLayoutRun<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  run: ActiveLayoutRun,
  currentVersion = runtime.engine.snapshot().version,
  reason:
    'graph-changed' | 'view-changed' | 'geometry-changed' = 'graph-changed'
): void {
  if (run.terminal) {
    return
  }

  try {
    finishLayoutTerminal(runtime, run, {
      type: 'layout:stale',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      currentVersion,
      reason
    })
  } finally {
    run.rejectCancellation(
      createLayoutAbortError(
        reason === 'graph-changed'
          ? 'Layout run was superseded by a graph change.'
          : reason === 'view-changed'
            ? 'Layout run was superseded by a graph view change.'
            : 'Layout run was superseded by a layout geometry change.',
        reason
      )
    )
  }
}

export function finishLayoutError<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  run: ActiveLayoutRun,
  error: unknown
): void {
  if (run.terminal) {
    return
  }

  finishLayoutTerminal(runtime, run, {
    type: 'layout:error',
    runId: run.runId,
    layoutName: run.layoutName,
    snapshotVersion: run.snapshotVersion,
    error
  })
}

export function finishLayoutTerminal<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  run: ActiveLayoutRun,
  event: GraphEngineLifecycleEvent,
  abort = true
): void {
  if (run.terminal) return
  run.terminal = true
  runtime.activeLayoutRuns.delete(run.runId)
  const clearPreview = runtime.previewRun === run
  if (clearPreview) {
    runtime.previewRun = null
    runtime.previewPositions = null
    runtime.renderSnapshotCache = null
  }
  if (run.preview && event.type !== 'layout:completed')
    run.preview.terminate(
      event.type === 'layout:error' ? 'error' : 'stale',
      event.type === 'layout:stale'
        ? `Layout preview was superseded: ${event.reason}.`
        : event.type === 'layout:error' && event.error instanceof Error
          ? event.error.message
          : 'Layout preview was retired.'
    )
  const schedulePreview = () => {
    if (clearPreview && !runtime.destroyed)
      scheduleRenderIfMounted(runtime, 'layout')
  }
  const controller = run.abortController
  delete run.abortController
  if (controller === undefined || !abort) {
    try {
      emitLifecycle(runtime, event)
    } finally {
      schedulePreview()
    }
    return
  }
  // Claim terminal state and release ownership before app-owned abort listeners.
  // A reentrant destroy must wait for this terminal before engine:destroyed.
  runtime.terminatingLayoutDepth++
  try {
    try {
      controller.abort()
    } catch (error) {
      runtime.lifecycleEvents.reportObserverError(error, event)
    } finally {
      emitLifecycle(runtime, event)
    }
  } finally {
    runtime.terminatingLayoutDepth--
    try {
      runtime.lifecycleEvents.finishPendingDestroy()
    } finally {
      schedulePreview()
    }
  }
}

interface ScopedLayoutRequest {
  readonly runId: number
  cancelled: boolean
  run?: ActiveLayoutRun
  preview?: LayoutPreviewGate
}

export interface ActiveLayoutRun {
  readonly positionOwner: number
  applyingResult?: LayoutResult
  commitEntered?: boolean
  keepsUnmovedRoutes?: boolean
  readonly runId: number
  readonly layoutName: string
  readonly snapshotVersion: number
  readonly view?: GraphViewIdentity
  readonly geometryGeneration: number
  readonly cancellation: Promise<never>
  readonly rejectCancellation: (error: Error) => void
  terminal: boolean
  preview?: LayoutPreviewGate
  abortController?: AbortController
}

export function sameViewIdentity(
  first: GraphViewIdentity | undefined,
  second: GraphViewIdentity | undefined
): boolean {
  return (
    first === second ||
    (first !== undefined &&
      second !== undefined &&
      first.id === second.id &&
      first.version === second.version)
  )
}

export function currentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>
): GraphViewIdentity | undefined {
  return state.status === 'current'
    ? state.snapshot.view
    : state.lastCommittedSnapshot.view
}

export function isCurrentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>,
  expected: GraphViewIdentity | undefined
): boolean {
  return (
    state.status === 'current' &&
    sameViewIdentity(state.snapshot.view, expected)
  )
}

function normalizeLayoutOutputRequest(
  output: LayoutOutputRequest | undefined,
  capabilities: LayoutCapabilities | undefined
): Readonly<Required<LayoutOutputRequest>> {
  const edgeRoutes =
    output?.edgeRoutes ??
    (capabilities?.edgeRoutesByDefault ? 'if-supported' : 'ignore')
  const labelPlacements = output?.labelPlacements ?? 'ignore'
  for (const [name, value] of [
    ['edge routes', edgeRoutes],
    ['label placements', labelPlacements]
  ] as const) {
    if (!['ignore', 'if-supported', 'required'].includes(value)) {
      throw new TypeError(
        `Layout output request for ${name} must be "ignore", "if-supported", or "required".`
      )
    }
  }
  return Object.freeze({ edgeRoutes, labelPlacements })
}

function validateArtifactRequestSupport(
  layoutName: string,
  capabilities: LayoutCapabilities | undefined,
  output: Readonly<Required<LayoutOutputRequest>>
): void {
  if (output.edgeRoutes === 'required') {
    if (capabilities?.edgeRoutes !== true) {
      throw new Error(
        `Layout ${JSON.stringify(layoutName)} does not support required edge routes.`
      )
    }
  }
  if (output.labelPlacements === 'required') {
    if (capabilities?.labelPlacements !== true) {
      throw new Error(
        `Layout ${JSON.stringify(layoutName)} does not support required label placements.`
      )
    }
  }
}

function validateRequestedArtifactUpdates(
  result: LayoutResult,
  capabilities: LayoutCapabilities | undefined,
  output: Readonly<Required<LayoutOutputRequest>>
): void {
  for (const field of ['edgeRoutes', 'labelPlacements'] as const) {
    const supported =
      capabilities?.[field] === true && output[field] !== 'ignore'
    if (result[field] !== undefined && !supported) {
      throw new Error(`Layout returned ignored or unsupported ${field}.`)
    }
    if (supported && result[field] === undefined) {
      throw new Error(`Layout omitted requested ${field}.`)
    }
  }
}

/**
 * Shows the way from the old positions to the applied ones. An observer of the
 * finished run can have changed the graph, and then there is nothing to show.
 */
function glideFrom<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  run: ActiveLayoutRun,
  before: GraphSnapshot<NodeData, EdgeData>,
  result: LayoutResult,
  { animate, fitToView }: GraphEngineLayoutOptions,
  camera: ViewportState
): void {
  if (
    runtime.destroyed ||
    !runtime.mounted ||
    run.positionOwner !== runtime.positionOwnerSequence
  )
    return
  const targets = new Map(result.positions.map((item) => [item.key, item]))
  const fromPositions = before.nodes.flatMap((node) => {
    const target = targets.get(node.key)
    return node.position && target
      ? [{ id: node.id, key: node.key, position: { ...node.position } }]
      : []
  })
  const current = new Map(
    runtime.engine.viewSnapshot().nodes.map((node) => [node.key, node.position])
  )
  if (result.positions.some(({ key }) => !current.get(key))) return
  // Applying the positions gave the measured sizes a new version.
  const provenance = runtime.layoutGeometry?.provenance
  const target =
    result.provenance && provenance ? { ...result, provenance } : result
  const glide = runtime.engine.animateLayoutResult(target, {
    durationMs: 400,
    easing: 'ease-in-out',
    cameraUpdates: 'continue-layout',
    ...(typeof animate === 'object' ? animate : {}),
    fromPositions,
    fitToView
  })
  // A person can take over the camera on the way. That move is not a fit.
  const fitted = fitToView ? runtime.lastFit?.viewport : undefined
  void glide.finished.then(
    () => {
      const { center, zoom } = runtime.viewport
      if (
        !runtime.destroyed &&
        fitted?.zoom === zoom &&
        fitted.center.x === center.x &&
        fitted.center.y === center.y
      )
        reportLayoutFit(runtime, camera)
    },
    () => undefined
  )
}
