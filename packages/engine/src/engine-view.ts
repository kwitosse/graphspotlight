import type { EngineState } from './engine-state.js'
import {
  type GraphDiagnosticsReadOptions,
  type GraphEngineDiagnostics,
  type GraphRendererDiagnostics,
  readRendererDiagnostics
} from './diagnostics.js'
import { graphExtensionCounts } from './extensions.js'
import type {
  GraphFilterControl,
  GraphViewFilter,
  GraphViewRefreshResult,
  GraphViewPickResult,
  GraphViewRefreshReason,
  GraphViewSnapshot,
  ViewNodeProvenance,
  ViewEdgeProvenance
} from './view.js'
import {
  isSourceOnlyView,
  visibleEdgeProvenance,
  visibleNodeProvenance
} from './view.js'
import {
  currentViewIdentity,
  invalidateActiveLayoutsForViewChange,
  cancelActiveLayoutRuns
} from './engine-layout.js'
import { assertActive, emitLifecycle } from './engine-lifecycle-events.js'
import {
  invalidateGeometryForViewChange,
  invalidateLayoutGeometry,
  invalidateNodeMeasurementGeometry
} from './engine-layout-artifacts.js'
import type { GraphViewGrouping } from './grouped-view.js'
import type { GraphViewProjection } from './projection.js'
import type { GraphViewEdgeAggregation } from './edge-aggregation.js'
import type { GraphId, NodePositionUpdate } from '@graphspotlight/core'
import type {
  ScreenPoint,
  InteractionRenderStateInput,
  InteractionRenderState,
  ResolvedInteractionStyleSet,
  PickResult
} from '@graphspotlight/renderer'
import {
  mergeInteractionRenderState,
  skippedItems,
  type GraphPickFilter
} from '@graphspotlight/renderer/internal'
import { GraphStyleEvaluationError } from './style-rules.js'
import {
  createPresentationSnapshot,
  createRenderSnapshot
} from './engine-render-snapshot.js'
import {
  simulationGeometryToken,
  publishWithRegionInvalidation
} from './engine-position-work.js'
import {
  scheduleRenderIfMounted,
  cancelPendingRender
} from './engine-rendering.js'

export function getDiagnostics<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: GraphDiagnosticsReadOptions = {}
): GraphEngineDiagnostics {
  const requested = options.rendererReports ?? false
  if (typeof requested !== 'boolean')
    throw new TypeError('rendererReports must be boolean')
  const read = () => {
    const source = runtime.destroyed ? null : runtime.engine.store.snapshot()
    const state = runtime.destroyed ? null : runtime.viewRuntime.getState()
    const view =
      state === null
        ? null
        : state.status === 'current'
          ? state.snapshot
          : state.lastCommittedSnapshot
    return {
      source:
        source === null
          ? null
          : Object.freeze({
              version: source.version,
              nodeCount: source.nodes.length,
              edgeCount: source.edges.length
            }),
      view:
        view === null || state === null
          ? null
          : Object.freeze({
              status: state.status,
              sourceVersion: view.sourceVersion,
              viewVersion: view.view?.version ?? null,
              nodeCount: view.nodes.length,
              edgeCount: view.edges.length
            }),
      runtime: Object.freeze({
        mounted: runtime.mounted,
        destroyed: runtime.destroyed,
        rendering: runtime.rendering,
        renderPending: runtime.pendingRender !== null,
        activeLayouts: runtime.activeLayoutRuns.size,
        animation: runtime.animation !== null,
        simulation: runtime.simulation?.getStatus() ?? null,
        motionOwners: runtime.motionOwners.size
      }),
      extensions: graphExtensionCounts(runtime.engine)
    }
  }
  let state = read()
  let renderer: GraphRendererDiagnostics = Object.freeze({
    status: 'not-requested'
  })
  if (requested) {
    if (runtime.destroyed) renderer = Object.freeze({ status: 'destroyed' })
    else if (runtime.inspectingDiagnostics)
      renderer = Object.freeze({ status: 'reentrant' })
    else {
      runtime.inspectingDiagnostics = true
      try {
        const before = JSON.stringify(state)
        renderer = readRendererDiagnostics(
          runtime.renderer,
          () => !runtime.destroyed && before === JSON.stringify(read())
        )
        state = read()
        if (before !== JSON.stringify(state))
          renderer = Object.freeze({ status: 'superseded' })
      } finally {
        runtime.inspectingDiagnostics = false
      }
    }
  }
  return Object.freeze({ ...state, renderer })
}

/** A camera on its way can go on when only the visible items change. */
function cancelMotionForView<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  if (!runtime.cameraAnimationContinuesOnGraphUpdates)
    runtime.animation?.cancel()
}

export function setViewFilters<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  filters: readonly GraphViewFilter<NodeData, EdgeData>[]
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  cancelMotionForView(runtime)
  const previousView = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.setFilters(
    runtime.engine.store.snapshot(),
    filters
  )
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previousView, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

/** Limits the view for a control. With `blend`, the change fades in. */
export function setControlFilters<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  control: GraphFilterControl,
  filters: readonly GraphViewFilter<NodeData, EdgeData>[],
  blend = false
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  cancelMotionForView(runtime)
  const previousView = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.setControlFilters(
    runtime.engine.store.snapshot(),
    control,
    filters
  )
  if (result.ok) {
    runtime.blendedView = blend ? result.snapshot : null
    invalidateGeometryForViewChange(runtime, previousView, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function setViewConfiguration<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  filters: readonly GraphViewFilter<NodeData, EdgeData>[],
  grouping: GraphViewGrouping | undefined,
  projection?: GraphViewProjection | null,
  edgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData> | null
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  const previous = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.setConfiguration(
    runtime.engine.store.snapshot(),
    filters,
    grouping,
    projection,
    edgeAggregation
  )
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previous, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function setViewProjection<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  projection: GraphViewProjection | undefined
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  const previous = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.setProjection(
    runtime.engine.store.snapshot(),
    projection
  )
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previous, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
    runtime.animation?.cancel()
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function setViewEdgeAggregation<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  aggregation: GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  const previous = currentViewIdentity(runtime.viewRuntime.getState()),
    result = runtime.viewRuntime.setEdgeAggregation(
      runtime.engine.store.snapshot(),
      aggregation
    )
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previous, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
    runtime.animation?.cancel()
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function setSyntheticNodePositions<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  updates: readonly NodePositionUpdate[]
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  const result = runtime.viewRuntime.setSyntheticPositions(
    runtime.engine.store.snapshot(),
    updates
  )
  if (result.ok) {
    invalidateLayoutGeometry(runtime)
    runtime.renderSnapshotCache = null
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'source', result)
  return result
}

export function setViewGroups<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  grouping: GraphViewGrouping | undefined
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  const previous = runtime.viewRuntime.getState()
  if (
    grouping === undefined &&
    previous.status === 'current' &&
    runtime.viewRuntime.getConfiguration().grouping === undefined
  )
    return { ok: true, snapshot: previous.snapshot }
  cancelMotionForView(runtime)
  const snapshot =
    previous.status === 'current'
      ? previous.snapshot
      : previous.lastCommittedSnapshot
  const result = runtime.viewRuntime.setGrouping(
    runtime.engine.store.snapshot(),
    grouping
  )
  if (result.ok) {
    invalidateGeometryForViewChange(
      runtime,
      snapshot.view,
      result.snapshot.view
    )
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function updateViewFilter<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  id: string,
  replacement: GraphViewFilter<NodeData, EdgeData>
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  cancelMotionForView(runtime)
  const previousView = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.updateFilter(
    runtime.engine.store.snapshot(),
    id,
    replacement
  )
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previousView, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function setViewFilterEnabled<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  id: string,
  enabled: boolean
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  cancelMotionForView(runtime)
  const previousView = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.setFilterEnabled(
    runtime.engine.store.snapshot(),
    id,
    enabled
  )
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previousView, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

export function refreshView<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  cancelMotionForView(runtime)
  const previousView = currentViewIdentity(runtime.viewRuntime.getState())
  const result = runtime.viewRuntime.refresh(runtime.engine.store.snapshot())
  if (result.ok) {
    invalidateGeometryForViewChange(runtime, previousView, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'refresh', result)
  return result
}

export function pick<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  point: ScreenPoint,
  skip?: GraphPickFilter
): GraphViewPickResult<NodeData, EdgeData> | null {
  assertActive(runtime)
  if (
    runtime.renderer === undefined ||
    runtime.engine.getViewState().status === 'stale'
  ) {
    return null
  }

  const snapshot = runtime.engine.viewSnapshot()
  try {
    const picked = runtime.renderer.pick(
      point,
      createPresentationSnapshot(runtime, snapshot),
      skippedItems.get(runtime.engine)?.and(skip) ?? skip
    )
    return addPickProvenance(picked, snapshot)
  } catch (error) {
    if (error instanceof GraphStyleEvaluationError && !runtime.evaluatingStyles)
      return null
    throw error
  }
}

/** Nobody steps through more items than this at one point. */
const MAX_PICKED_ITEMS = 50

export function pickAll<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  point: ScreenPoint
): readonly GraphViewPickResult<NodeData, EdgeData>[] {
  const found = new Map<string, GraphViewPickResult<NodeData, EdgeData>>()
  let before = -1
  // A renderer that knows no filter answers with the same item again.
  while (found.size > before && found.size < MAX_PICKED_ITEMS) {
    before = found.size
    const picked = pick(runtime, point, (type, key) =>
      found.has(`${type}:${key}`)
    )
    const item =
      picked?.type === 'node'
        ? picked.node
        : picked?.type === 'edge'
          ? picked.edge
          : null
    if (item) found.set(`${picked!.type}:${item.key}`, picked!)
  }
  return [...found.values()]
}

export function setInteractionState<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  interaction: InteractionRenderStateInput
): InteractionRenderState {
  assertActive(runtime)

  if (
    interaction.draggingNodeId !== undefined &&
    interaction.draggingNodeId !== null &&
    runtime.animation !== null
  ) {
    // A finished layout only leaves out the node in the hand.
    const only = runtime.layoutTransition
      ? String(interaction.draggingNodeId)
      : undefined
    runtime.layoutTransition?.releaseCamera()
    const view = runtime.engine.viewSnapshot()
    const positions = view.nodes.flatMap((node) => {
      if (only !== undefined && node.key !== only) return []
      const position = runtime.animationPositions?.get(node.key)
      return position === undefined
        ? []
        : [{ id: node.id, key: node.key, position }]
    })
    runtime.animation?.cancel()
    if (positions.length > 0)
      runtime.engine.applyLayoutResult({ positions, bounds: null })
  }

  const previous = runtime.interaction
  const geometryBefore = runtime.simulation
    ? simulationGeometryToken(createRenderSnapshot(runtime))
    : null
  runtime.interaction = mergeInteractionRenderState(interaction)
  if (
    runtime.interaction.draggingNodeId !== null &&
    runtime.interaction.draggingNodeId !== previous.draggingNodeId &&
    runtime.previewRun === null
  ) {
    runtime.positionOwnerSequence++
    cancelActiveLayoutRuns(runtime, 'superseded')
  }
  if (
    geometryBefore !== null &&
    geometryBefore !== simulationGeometryToken(createRenderSnapshot(runtime))
  )
    runtime.simulation?.cancel('interaction-geometry-changed')
  if (
    previous.draggingNodeId !== null &&
    runtime.interaction.draggingNodeId !== previous.draggingNodeId
  )
    runtime.simulation?.endDrag()
  const publish = () => {
    scheduleRenderIfMounted(runtime, 'interaction')
    runtime.nodeDragGroup?.isCurrent()
  }
  if (
    runtime.regionScope !== null &&
    regionInteractionChanged(
      previous,
      runtime.interaction,
      runtime.interactionStyles
    )
  )
    publishWithRegionInvalidation(runtime, 'interaction-changed', publish)
  else publish()

  return runtime.interaction
}

export function finishViewRefresh<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: GraphViewRefreshReason,
  result: GraphViewRefreshResult<NodeData, EdgeData>
): void {
  if (result.ok && !isCurrentViewSnapshot(runtime, result.snapshot)) {
    finishViewRefreshBody(runtime, reason, result)
    return
  }
  publishWithRegionInvalidation(runtime, 'view-changed', () =>
    finishViewRefreshBody(runtime, reason, result)
  )
}

export function finishViewRefreshBody<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  reason: GraphViewRefreshReason,
  result: GraphViewRefreshResult<NodeData, EdgeData>
): void {
  if (result.ok) {
    if (runtime.destroyed) return
    const current = isCurrentViewSnapshot(runtime, result.snapshot)
    if (current && reason !== 'source') runtime.nodeDragViewRevision++
    if (current && runtime.nodeMeasurements.size) {
      const validMeasurementKeys = new Set(
        [...runtime.engine.snapshot().nodes, ...result.snapshot.nodes].map(
          (node) => node.key
        )
      )
      if (runtime.nodeMeasurements.prune(validMeasurementKeys))
        invalidateNodeMeasurementGeometry(runtime)
    }
    // Layout terminal observers can publish a newer view or destroy the
    // engine before this refresh reaches its interaction bookkeeping.
    if (isCurrentViewSnapshot(runtime, result.snapshot))
      reconcileSyntheticInteraction(runtime, result.snapshot)
    if (runtime.destroyed) return
    if (reason !== 'source' || result.snapshot.view !== undefined) {
      emitLifecycle(runtime, {
        type: 'view:changed',
        reason,
        sourceVersion: result.snapshot.sourceVersion,
        ...(result.snapshot.view === undefined
          ? {}
          : { view: result.snapshot.view }),
        nodeCount: result.snapshot.nodes.length,
        edgeCount: result.snapshot.edges.length
      })
    }
    if (!isCurrentViewSnapshot(runtime, result.snapshot)) return
    scheduleRenderIfMounted(
      runtime,
      result.snapshot.view === undefined ? 'graph' : 'view'
    )
    if (reason !== 'source' && isCurrentViewSnapshot(runtime, result.snapshot))
      runtime.nodeDragGroup?.end('view-changed')
    return
  }

  if (reason !== 'source') runtime.nodeDragViewRevision++
  emitLifecycle(runtime, {
    type: 'view:error',
    reason,
    attemptedSourceVersion: result.attemptedSourceVersion,
    lastCommittedSourceVersion: result.lastCommittedSnapshot.sourceVersion,
    error: result.error
  })
  if (runtime.destroyed) {
    return
  }
  if (runtime.viewRuntime.getState().status === 'stale') {
    cancelPendingRender(runtime)
    runtime.deferredRenderReasons.clear()
  }
  if (reason !== 'source') runtime.nodeDragGroup?.end('view-changed')
}

export function isCurrentViewSnapshot<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): boolean {
  if (runtime.destroyed) return false
  const state = runtime.viewRuntime.getState()
  return state.status === 'current' && state.snapshot === snapshot
}

export function reconcileSyntheticInteraction<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): void {
  const previous = runtime.syntheticInteractionMembership
  const next: typeof previous = isSourceOnlyView(snapshot)
    ? new Map()
    : collectSyntheticMembership(snapshot.provenance)
  runtime.syntheticInteractionMembership = next
  if (previous.size === 0) return
  let lost = false
  // Only a few items are selected or pointed at, so only those are compared.
  const keep = (id: GraphId): boolean => {
    const before = previous.get(String(id))
    const now = next.get(String(id))
    const isSame =
      !before ||
      before === now ||
      (!!now && describeMembers(before) === describeMembers(now))
    lost ||= !isSame
    return isSame
  }
  const keepOne = (id: GraphId | null): GraphId | null =>
    id !== null && keep(id) ? id : null
  const { interaction } = runtime
  const kept = {
    ...interaction,
    selectedNodeIds: interaction.selectedNodeIds.filter(keep),
    selectedEdgeIds: interaction.selectedEdgeIds.filter(keep),
    highlightedNodeIds: interaction.highlightedNodeIds.filter(keep),
    highlightedEdgeIds: interaction.highlightedEdgeIds.filter(keep),
    focusedNodeId: keepOne(interaction.focusedNodeId),
    focusedEdgeId: keepOne(interaction.focusedEdgeId),
    hoveredNodeId: keepOne(interaction.hoveredNodeId),
    hoveredEdgeId: keepOne(interaction.hoveredEdgeId),
    draggingNodeId: keepOne(interaction.draggingNodeId)
  }
  if (lost) runtime.interaction = mergeInteractionRenderState(kept)
}

function regionInteractionChanged(
  a: InteractionRenderState,
  b: InteractionRenderState,
  styles: ResolvedInteractionStyleSet
): boolean {
  const ids = (left: readonly GraphId[], right: readonly GraphId[]) =>
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  if (
    !ids(a.selectedNodeIds, b.selectedNodeIds) ||
    !ids(a.selectedEdgeIds, b.selectedEdgeIds) ||
    a.draggingNodeId !== b.draggingNodeId
  )
    return true
  const affects = (
    style: ResolvedInteractionStyleSet[keyof ResolvedInteractionStyleSet]
  ) =>
    style.node?.visible !== undefined ||
    style.node?.opacity !== undefined ||
    style.edge?.visible !== undefined ||
    style.edge?.opacity !== undefined
  return (
    ((a.hoveredNodeId !== b.hoveredNodeId ||
      a.hoveredEdgeId !== b.hoveredEdgeId) &&
      affects(styles.hover)) ||
    ((a.focusedNodeId !== b.focusedNodeId ||
      a.focusedEdgeId !== b.focusedEdgeId) &&
      affects(styles.focus)) ||
    ((!ids(a.highlightedNodeIds, b.highlightedNodeIds) ||
      !ids(a.highlightedEdgeIds, b.highlightedEdgeIds)) &&
      (affects(styles.highlight) || affects(styles.dimmed)))
  )
}

function addPickProvenance<NodeData, EdgeData>(
  picked: PickResult<NodeData, EdgeData> | null,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): GraphViewPickResult<NodeData, EdgeData> | null {
  if (picked?.type === 'node') {
    const provenance = visibleNodeProvenance(snapshot, picked.node.key)
    if (provenance === undefined) return null
    return Object.freeze({ ...picked, provenance })
  }
  if (picked?.type === 'edge') {
    const provenance = visibleEdgeProvenance(snapshot, picked.edge.key)
    if (provenance === undefined) return null
    return Object.freeze({ ...picked, provenance })
  }
  return picked
}

/** What each closed group and each merged edge stands for. */
export function collectSyntheticMembership(
  provenance: GraphViewSnapshot['provenance']
): EngineState<unknown, unknown>['syntheticInteractionMembership'] {
  const membership = new Map<string, ViewNodeProvenance | ViewEdgeProvenance>()
  for (const entries of [provenance.nodes, provenance.edges])
    for (const entry of entries)
      if (entry.kind !== 'source') membership.set(entry.visibleKey, entry)
  return membership
}

/** Leaves out sums, because these change without a change of the members. */
const describeMembers = (
  provenance: ViewNodeProvenance | ViewEdgeProvenance
): string => JSON.stringify({ ...provenance, aggregation: undefined })
