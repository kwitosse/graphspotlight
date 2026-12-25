import type { EngineState } from './engine-state.js'
import {
  type GraphDiagnosticsReadOptions,
  type GraphEngineDiagnostics,
  type GraphRendererDiagnostics,
  readRendererDiagnostics
} from './diagnostics.js'
import { graphExtensionCounts } from './extensions.js'
import type {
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
import type {
  GraphId,
  GraphSnapshot,
  NodePositionUpdate
} from '@graphspotlight/core'
import {
  type ScreenPoint,
  type InteractionRenderStateInput,
  type InteractionRenderState,
  mergeInteractionRenderState,
  type ResolvedInteractionStyleSet,
  type PickResult
} from '@graphspotlight/renderer'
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

export function setViewFilters<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  filters: readonly GraphViewFilter<NodeData, EdgeData>[]
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  runtime.animation?.cancel()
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

/** Limits the view to one moment. With `blend`, the change fades in. */
export function setTimeFilters<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  filters: readonly GraphViewFilter<NodeData, EdgeData>[],
  blend = false
): GraphViewRefreshResult<NodeData, EdgeData> {
  return refreshWith(
    runtime,
    (source) => runtime.viewRuntime.setTimeFilters(source, filters),
    (snapshot) => {
      runtime.blendedView = blend ? snapshot : null
    }
  )
}

/** Hides what a legend has switched off. */
export function setLegendFilters<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  legend: object,
  filters: readonly GraphViewFilter<NodeData, EdgeData>[]
): GraphViewRefreshResult<NodeData, EdgeData> {
  return refreshWith(runtime, (source) =>
    runtime.viewRuntime.setLegendFilters(source, legend, filters)
  )
}

function refreshWith<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  update: (
    source: GraphSnapshot<NodeData, EdgeData>
  ) => GraphViewRefreshResult<NodeData, EdgeData>,
  onUpdated?: (snapshot: GraphViewSnapshot<NodeData, EdgeData>) => void
): GraphViewRefreshResult<NodeData, EdgeData> {
  assertActive(runtime)
  runtime.animation?.cancel()
  const previousView = currentViewIdentity(runtime.viewRuntime.getState())
  const result = update(runtime.engine.store.snapshot())
  if (result.ok) {
    onUpdated?.(result.snapshot)
    invalidateGeometryForViewChange(runtime, previousView, result.snapshot.view)
    invalidateActiveLayoutsForViewChange(runtime)
  }
  finishViewRefresh(runtime, 'filters', result)
  return result
}

/**
 * Lifts the filters of the timeline and the legends, so that a layout places
 * every item. They take over again when no layout is running.
 */
export function showItemsForLayout<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.suspendTimeline?.()
  for (const suspend of runtime.suspendLegends) suspend()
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
  if (!runtime.cameraAnimationContinuesOnGraphUpdates)
    runtime.animation?.cancel()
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
  runtime.animation?.cancel()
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
  runtime.animation?.cancel()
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
  runtime.animation?.cancel()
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
  point: ScreenPoint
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
      createPresentationSnapshot(runtime, snapshot)
    )
    return addPickProvenance(picked, snapshot)
  } catch (error) {
    if (error instanceof GraphStyleEvaluationError && !runtime.evaluatingStyles)
      return null
    throw error
  }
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
    const view = runtime.engine.viewSnapshot()
    const positions = view.nodes.flatMap((node) => {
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
  const next: ReturnType<typeof collectSyntheticMembership> = isSourceOnlyView(
    snapshot
  )
    ? new Map()
    : collectSyntheticMembership(snapshot.provenance)
  const keep = (id: GraphId | null): boolean =>
    id === null ||
    !previous.has(String(id)) ||
    previous.get(String(id)) === next.get(String(id))
  runtime.syntheticInteractionMembership = next
  if (
    [
      ...runtime.interaction.selectedNodeIds,
      ...runtime.interaction.selectedEdgeIds,
      ...runtime.interaction.highlightedNodeIds,
      ...runtime.interaction.highlightedEdgeIds,
      runtime.interaction.focusedNodeId,
      runtime.interaction.focusedEdgeId,
      runtime.interaction.hoveredNodeId,
      runtime.interaction.hoveredEdgeId,
      runtime.interaction.draggingNodeId
    ].some((id) => !keep(id))
  )
    runtime.interaction = mergeInteractionRenderState({
      ...runtime.interaction,
      selectedNodeIds: runtime.interaction.selectedNodeIds.filter(keep),
      selectedEdgeIds: runtime.interaction.selectedEdgeIds.filter(keep),
      highlightedNodeIds: runtime.interaction.highlightedNodeIds.filter(keep),
      highlightedEdgeIds: runtime.interaction.highlightedEdgeIds.filter(keep),
      focusedNodeId: keep(runtime.interaction.focusedNodeId)
        ? runtime.interaction.focusedNodeId
        : null,
      focusedEdgeId: keep(runtime.interaction.focusedEdgeId)
        ? runtime.interaction.focusedEdgeId
        : null,
      hoveredNodeId: keep(runtime.interaction.hoveredNodeId)
        ? runtime.interaction.hoveredNodeId
        : null,
      hoveredEdgeId: keep(runtime.interaction.hoveredEdgeId)
        ? runtime.interaction.hoveredEdgeId
        : null,
      draggingNodeId: keep(runtime.interaction.draggingNodeId)
        ? runtime.interaction.draggingNodeId
        : null
    })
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

// View snapshots with unchanged topology share their provenance object, so
// position-only refreshes reuse the membership instead of rescanning it.
const syntheticMembershipCache = new WeakMap<
  GraphViewSnapshot['provenance'],
  ReadonlyMap<string, string>
>()

export function collectSyntheticMembership(
  provenance: GraphViewSnapshot['provenance']
): ReadonlyMap<string, string> {
  const cached = syntheticMembershipCache.get(provenance)
  if (cached !== undefined) return cached
  const membership = new Map<string, string>()
  for (const entries of [provenance.nodes, provenance.edges]) {
    for (const entry of entries) {
      if (entry.kind !== 'source')
        membership.set(entry.visibleKey, syntheticMembership(entry))
    }
  }
  syntheticMembershipCache.set(provenance, membership)
  return membership
}

function syntheticMembership(
  provenance: ViewNodeProvenance | ViewEdgeProvenance
): string {
  // Metric refreshes change geometry/view identity, not the selected member set.
  return provenance.kind === 'aggregate' && provenance.aggregation !== undefined
    ? JSON.stringify({
        kind: provenance.kind,
        visibleKey: provenance.visibleKey,
        sourceNodeKeys: provenance.sourceNodeKeys,
        sourceEdgeKeys: provenance.sourceEdgeKeys
      })
    : JSON.stringify(provenance)
}
