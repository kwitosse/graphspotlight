import type { EngineState } from './engine-state.js'
import {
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
  resolveLayoutFit,
  validateFitOptions,
  visibleSize
} from './engine-camera.js'
import { fitBounds, fontVersion } from '@graphspotlight/renderer/internal'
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
import { hasFittedNodes } from './node-size.js'
import { holdPicture, loadTurningPaths } from './layout-transition.js'
import { createPartLayout } from './part-layout.js'
import { holdPins, pinnedPlaces } from './pins.js'
import { loadRerouting } from './reroute-edges.js'
import { invalidateRegion } from './engine-position-work.js'
import { createRenderSnapshot } from './engine-render-snapshot.js'
import { scheduleRenderIfMounted } from './engine-rendering.js'
import { MANY_NODES, nextTask } from './next-task.js'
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
  // An animated layout takes over from a movement that is still under way.
  const holds = layout !== undefined && holdPicture(runtime, options.animate)
  if (!holds || !runtime.layoutTransition) runtime.animation?.cancel()
  assertActive(runtime)
  if (owner !== runtime.positionOwnerSequence)
    throw createLayoutAbortError(
      'Layout start was superseded reentrantly.',
      'superseded'
    )

  if (!layout) {
    return null
  }
  const part =
    options.nodeIds && createPartLayout(runtime, layout, options.nodeIds)
  if (part) layout = part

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
  const fitted = nodeGeometryCapability !== 'ignored' && hasFittedNodes(runtime)
  // A web font that has loaded since then gave these nodes other sizes.
  if (fitted && runtime.layoutGeometryFonts !== fontVersion())
    runtime.layoutGeometry = null
  const groups = describeOpenGroups(snapshot.groups)
  const measuresNodes =
    nodeGeometryCapability !== 'ignored' &&
    (capabilities?.measuresNodes === true ||
      (capabilities?.measuresNodes === 'sized' &&
        snapshot.nodes.some(
          ({ attributes }) => getSourceNodeSize(attributes) !== undefined
        )))
  const wantsGeometry =
    fitted ||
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
  const fixedNodes = pinnedPlaces(runtime, snapshot)
  const viewSize = part ? undefined : visibleSize(runtime)
  const context: LayoutRunContext = Object.freeze({
    ...(geometry === undefined || geometry === null ? {} : { geometry }),
    ...(groups && { groups }),
    ...(labelSizes && { labelSizes }),
    ...(previousPositions && { previousPositions }),
    ...(closedGroups && { closedGroups }),
    ...(fixedNodes && { fixedNodes }),
    ...(viewSize && { viewSize }),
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
    part ||
    (capabilities?.edgeRoutesByDefault && nodeGeometryCapability !== 'required')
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
    if (typeof layout.run !== 'function')
      throw new TypeError(
        `A layout must be an object such as createForceLayout(), not ${typeof layout === 'function' ? 'a function. Call it first' : typeof layout === 'string' ? JSON.stringify(layout) : 'an object without run()'}.`
      )
    layoutPromise = Promise.resolve(
      layout.runInSlices?.(snapshot, context) ?? layout.run(snapshot, context)
    )
    const fit = options.fitToView
    if (
      snapshot.nodes.length > MANY_NODES &&
      fit &&
      resolveLayoutFit(fit, 0).extent === 'rendered'
    )
      layoutPromise = layoutPromise.then(async (result) => {
        // The camera needs the picture before the nodes move. Both in one go
        // would block the page for longer.
        if (!run.terminal && runtime.engine.viewSnapshot() === snapshot)
          createRenderSnapshot(runtime)
        await nextTask()
        return result
      })
    // A first move right after the layout needs this code at once.
    if (holds || runtime.rerouteOnDrag)
      layoutPromise = Promise.all([
        layoutPromise,
        holds && loadTurningPaths(),
        runtime.rerouteOnDrag && loadRerouting()
      ]).then(([result]) => result)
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

    // The routes of a part belong to the whole picture, whatever its layout does.
    if (!part) validateRequestedArtifactUpdates(result, capabilities, output)
    // Pins may have changed during the run.
    const pins = pinnedPlaces(runtime, snapshot)
    if (pins) {
      validateLayoutResultForView(result, snapshot)
      result = holdPins(runtime, result, snapshot, pins)
    }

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

    // This is the commit boundary. Core position events occur inside the
    // publication below and describe an already-applied atomic update.
    runtime.activeLayoutRuns.delete(runId)
    runtime.publishingLayoutRun = run
    run.applyingResult = result
    let application: GraphEngineLayoutApplication
    const camera = runtime.viewport
    try {
      application = runtime.engine.applyLayoutResult(result, options)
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
    if (part) part.applied?.()
    else runtime.arrangedTogether.record(snapshot.nodes, layout)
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
    if (!runtime.destroyed) part?.reportMove?.()
    if (!runtime.destroyed)
      reportLayoutFit(
        runtime,
        camera,
        runtime.layoutTransition?.camera ?? undefined
      )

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
  for (const [field, name] of [
    ['edgeRoutes', 'edge routes'],
    ['labelPlacements', 'label placements']
  ] as const)
    if (output[field] === 'required' && capabilities?.[field] !== true)
      throw new Error(
        `Layout ${JSON.stringify(layoutName)} does not support required ${name}.`
      )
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
