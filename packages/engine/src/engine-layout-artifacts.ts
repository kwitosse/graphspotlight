import { fontVersion } from '@graphspotlight/renderer/internal'
import { ownNodeSize } from './node-size.js'
import type { EngineState } from './engine-state.js'
import {
  type CreateLayoutGeometryOptions,
  createBaseLayoutGeometry,
  validateGeometryForSnapshot,
  rebaseLayoutGeometry,
  layoutProvenanceEquals
} from './layout-geometry.js'
import type {
  CustomLayoutNodePosition,
  LayoutNodePosition,
  CustomLayoutResult,
  LayoutGeometrySnapshot,
  LayoutLabelGeometry,
  LayoutResult
} from '@graphspotlight/layouts'
import {
  createLayoutAbortError,
  freezeLayoutGeometrySnapshot
} from '@graphspotlight/layouts/runtime'
import { assertActive } from './engine-lifecycle-events.js'
import {
  getEvaluatedStyles,
  scheduleRenderIfMounted,
  flushDeferredRenderReasons
} from './engine-rendering.js'
import { estimateLabelSize } from './node-label-block.js'
import { createArtifactRepairSnapshot } from './engine-render-snapshot.js'
import {
  invalidateActiveLayoutsForGeometryChange,
  isCurrentViewIdentity,
  cancelLayoutPreviews,
  staleLayoutRun,
  sameViewIdentity
} from './engine-layout.js'
import type {
  GraphEngineLayoutOptions,
  GraphEngineLayoutApplication
} from './engine-options.js'
import {
  validateLayoutArtifacts,
  applyArtifactUpdates,
  keepUnmovedRoutes,
  type GraphLayoutArtifacts,
  EMPTY_LAYOUT_ARTIFACTS
} from './layout-artifacts.js'
import { fitViewportAfterLayout, constrainCamera } from './engine-camera.js'
import { publishWithRegionInvalidation } from './engine-position-work.js'
import { finishViewRefresh } from './engine-view.js'
import type { GraphViewIdentity, GraphViewSnapshot } from './view.js'
import type { ViewportState } from '@graphspotlight/renderer'
import type {
  GraphBounds,
  GraphSnapshot,
  InternalGraphId,
  Point,
  GraphId
} from '@graphspotlight/core'

export function createLayoutGeometry<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  options: CreateLayoutGeometryOptions = {}
): LayoutGeometrySnapshot {
  assertActive(runtime)
  const snapshot = runtime.engine.viewSnapshot()
  const styles = getEvaluatedStyles(runtime, snapshot)
  const geometry = createBaseLayoutGeometry(
    snapshot.view === undefined ? runtime.engine.snapshot() : snapshot,
    runtime.theme,
    {
      ...options,
      styleRevision: options.styleRevision ?? runtime.styleGeometryRevision,
      metricsRevision:
        options.metricsRevision === undefined
          ? runtime.nodeMeasurements.revision
          : runtime.nodeMeasurements.revision === 0
            ? options.metricsRevision
            : JSON.stringify([
                options.metricsRevision,
                runtime.nodeMeasurements.revision
              ])
    },
    snapshot.view,
    (key) => styles.nodes.get(key)?.node,
    (node) => ownNodeSize(runtime, node, styles)
  )
  if (!options.measureLabels) return geometry
  const generation = runtime.layoutGeometryGeneration
  const measured = freezeLayoutGeometrySnapshot({
    ...geometry,
    labels: createArtifactRepairSnapshot(runtime).labels.map((label) => ({
      id: String(label.id),
      ownerType: label.ownerType,
      ownerId: label.ownerId,
      ownerKey: label.ownerKey,
      size: options.measureLabels!(label),
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    }))
  })
  const current = runtime.engine.createLayoutGeometry({
    ...options,
    measureLabels: undefined
  })
  if (
    generation !== runtime.layoutGeometryGeneration ||
    JSON.stringify(current.provenance) !== JSON.stringify(geometry.provenance)
  )
    throw new Error('Label measurement was superseded reentrantly.')
  return measured
}

/** What the visible labels need at zoom 1, or undefined when there are none. */
export function estimateLabelSizes<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): readonly LayoutLabelGeometry[] | undefined {
  const { nodes, edges } = runtime.engine.viewSnapshot()
  if (
    runtime.additionalLabels.length === 0 &&
    !nodes.some(({ label }) => label) &&
    !edges.some(({ label }) => label)
  )
    return undefined
  // Labels that the application measured are more exact than an estimate.
  const measured = new Map(
    runtime.layoutGeometry?.labels.map((label) => [label.id, label])
  )
  // The size of a fitted node already has room for its label.
  const labels = createArtifactRepairSnapshot(runtime).labels.filter(
    ({ scalesWithZoom }) => !scalesWithZoom
  )
  if (labels.length === 0) return undefined
  return Object.freeze(
    labels.map((label) =>
      Object.freeze(
        measured.get(String(label.id)) ?? {
          id: String(label.id),
          ownerType: label.ownerType,
          ownerId: label.ownerId,
          ownerKey: label.ownerKey,
          size: Object.freeze(estimateLabelSize(label)),
          padding: NO_PADDING
        }
      )
    )
  )
}

const NO_PADDING = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 })

export function setLayoutGeometry<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  geometry: LayoutGeometrySnapshot | null
): void {
  assertActive(runtime)
  // Sizes for the next layout change nothing about the picture.
  if (!runtime.layoutTransition) runtime.animation?.cancel()
  const viewSnapshot = runtime.engine.viewSnapshot()
  const snapshot =
    viewSnapshot.view === undefined ? runtime.engine.snapshot() : viewSnapshot
  const nextGeometry =
    geometry === null
      ? null
      : validateGeometryForSnapshot(
          geometry,
          snapshot,
          viewSnapshot.view,
          runtime.additionalLabels
        )
  if (nextGeometry !== null) {
    const nodes = new Map(nextGeometry.nodes.map((node) => [node.key, node]))
    const styles = getEvaluatedStyles(runtime, viewSnapshot)
    for (const node of viewSnapshot.nodes) {
      const measurement = ownNodeSize(runtime, node, styles)
      const supplied = nodes.get(node.key)
      if (
        measurement &&
        (!supplied ||
          supplied.size.width !== measurement.width ||
          supplied.size.height !== measurement.height)
      )
        throw new Error(
          'Installed geometry must preserve measured node body dimensions.'
        )
    }
  }
  runtime.layoutGeometry = nextGeometry
  runtime.layoutGeometryFonts = fontVersion()
  runtime.layoutGeometryGeneration += 1
  releaseLayoutArtifacts(runtime)
  invalidateActiveLayoutsForGeometryChange(runtime)
  scheduleRenderIfMounted(runtime, 'layout')
}

interface LayoutAnimationPublication {
  readonly current: () => boolean
  readonly commit: () => ViewportState
}

export function applyLayoutResult<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: LayoutResult,
  options?: GraphEngineLayoutOptions
): GraphEngineLayoutApplication
export function applyLayoutResult<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: LayoutResult,
  options: GraphEngineLayoutOptions,
  animation: LayoutAnimationPublication
): GraphEngineLayoutApplication | null
export function applyLayoutResult<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: LayoutResult,
  options: GraphEngineLayoutOptions = {},
  animation?: LayoutAnimationPublication
): GraphEngineLayoutApplication | null {
  assertActive(runtime)
  cancelLayoutPreviews(runtime, 'superseded')
  const ownSimulationCommit =
    runtime.simulationCommit !== null &&
    runtime.simulationApplyingResult === result
  const ownLayout =
    runtime.publishingLayoutRun?.applyingResult === result
      ? runtime.publishingLayoutRun
      : null
  if (ownLayout) delete ownLayout.applyingResult
  runtime.simulationApplyingResult = null
  let owner =
    ownSimulationCommit || ownLayout !== null || animation !== undefined
      ? runtime.positionOwnerSequence
      : ++runtime.positionOwnerSequence
  if (ownLayout && (ownLayout.terminal || ownLayout.positionOwner !== owner))
    throw createLayoutAbortError(
      'Layout publication lost position ownership.',
      'superseded'
    )
  if (!ownSimulationCommit) runtime.simulation?.cancel('layout-applied')
  if (animation === undefined) runtime.animation?.cancel()
  else if (!animation.current()) return null
  assertActive(runtime)
  if (owner !== runtime.positionOwnerSequence)
    throw createLayoutAbortError(
      'Layout application was superseded reentrantly.',
      'superseded'
    )
  const snapshotBefore = runtime.engine.viewSnapshot()
  const geometryBefore = runtime.layoutGeometry
  const geometryGeneration = runtime.layoutGeometryGeneration
  validateLayoutResultForView(result, snapshotBefore)
  const artifactUpdates = validateLayoutArtifacts(
    result,
    snapshotBefore,
    geometryBefore
  )
  validateResultProvenance(result, geometryBefore)
  validateGeometryAwareBounds(result, snapshotBefore)
  let nextViewport = fitViewportAfterLayout(
    runtime,
    runtime.viewport,
    result,
    options
  )

  let appliedVersion = snapshotBefore.version
  runtime.heldPlaces = null
  const previousExpectedPositionVersion = runtime.expectedLayoutPositionVersion
  if (animation !== undefined) {
    // Claim both position and camera publication after reentrant cleanup and
    // validation. The mutation below does not call out before updating source.
    if (!animation.current()) return null
    nextViewport = animation.commit()
    owner = ++runtime.positionOwnerSequence
  }
  publishWithRegionInvalidation(runtime, 'layout-published', () => {
    runtime.renderSuppressionDepth += 1
    runtime.viewportGeneration++
    runtime.viewport = constrainCamera(runtime, nextViewport)
    const { arranged } = runtime
    runtime.arranged = arrangedAfter(
      runtime,
      result,
      result.positions.length < snapshotBefore.nodes.length
    )
    // Also nodes that stay in place get another size or name.
    if (arranged.size + runtime.arranged.size > 0)
      runtime.renderSnapshotCache = null
    // A result for some of the nodes, such as an insertion, is no new layout.
    if (result.positions.length === snapshotBefore.nodes.length)
      clearLayoutArtifacts(runtime)
    else if (result.positions.length > 0) releaseLayoutArtifacts(runtime)
    try {
      const syntheticKeys = new Set(
        snapshotBefore.provenance.nodes
          .filter((p) => p.kind === 'group')
          .map((p) => p.visibleKey)
      )
      const sourcePositions = result.positions.filter(
        (p) => !syntheticKeys.has(String(p.id))
      )
      const syntheticPositions = result.positions.filter((p) =>
        syntheticKeys.has(String(p.id))
      )
      runtime.expectedLayoutPositionVersion =
        sourcePositions.length === 0 ? null : snapshotBefore.version + 1
      if (ownSimulationCommit && runtime.simulationCommit !== null) {
        runtime.simulationCommit.expected =
          runtime.expectedLayoutPositionVersion
        runtime.simulationCommit.version = snapshotBefore.version
      }
      runtime.viewRuntime.applySyntheticPositions(syntheticPositions)
      if (ownSimulationCommit && runtime.simulationCommit !== null) {
        runtime.simulationCommit.synthetic = syntheticPositions.length > 0
        runtime.simulationCommit.entered = sourcePositions.length > 0
      }
      if (owner !== runtime.positionOwnerSequence || ownLayout?.terminal)
        throw createLayoutAbortError(
          'Layout publication was superseded before commit.',
          'superseded'
        )
      if (ownLayout) ownLayout.commitEntered = true
      appliedVersion = runtime.engine.store.updateNodePositions(
        sourcePositions,
        {
          source: 'layout'
        }
      ).version
      if (sourcePositions.length === 0 && syntheticPositions.length > 0) {
        const refreshed = runtime.viewRuntime.refresh(
          runtime.engine.store.snapshot()
        )
        finishViewRefresh(runtime, 'source', refreshed)
      }

      if (
        (geometryBefore !== null || artifactUpdates.edgeRoutes !== undefined) &&
        owner === runtime.positionOwnerSequence &&
        !runtime.destroyed &&
        runtime.engine.snapshot().version === appliedVersion &&
        runtime.layoutGeometryGeneration === geometryGeneration &&
        runtime.layoutGeometry === geometryBefore &&
        isCurrentViewIdentity(
          runtime.viewRuntime.getState(),
          snapshotBefore.view
        )
      ) {
        runtime.layoutGeometry =
          geometryBefore !== null && result.positions.length > 0
            ? rebaseLayoutGeometry(geometryBefore, appliedVersion)
            : geometryBefore
        if (runtime.automaticGeometry === geometryBefore)
          runtime.automaticGeometry = runtime.layoutGeometry
        runtime.layoutArtifacts = applyArtifactUpdates(
          runtime.layoutArtifacts,
          artifactUpdates,
          runtime.layoutGeometry?.provenance ?? null
        )
        if (artifactUpdates.edgeRoutes !== undefined) {
          runtime.keepsUnmovedRoutes =
            geometryBefore === null ||
            ownLayout?.keepsUnmovedRoutes === true ||
            runtime.rerouteOnDrag !== null
          runtime.reroutes = null
          runtime.routedFor = {
            nodes: runtime.engine.viewSnapshot().nodes,
            geometry: runtime.layoutGeometry
          }
        }
        runtime.renderSnapshotCache = null
      } else if (
        geometryBefore !== null &&
        owner === runtime.positionOwnerSequence &&
        runtime.layoutGeometry === geometryBefore &&
        !isCurrentViewIdentity(
          runtime.viewRuntime.getState(),
          snapshotBefore.view
        )
      ) {
        invalidateLayoutGeometry(runtime)
      }
    } finally {
      runtime.expectedLayoutPositionVersion = previousExpectedPositionVersion
      runtime.renderSuppressionDepth -= 1
      if (runtime.renderSuppressionDepth === 0)
        flushDeferredRenderReasons(runtime)
    }

    scheduleRenderIfMounted(runtime, 'layout')
  })

  return Object.freeze({
    result,
    appliedNodeCount: result.positions.length,
    appliedVersion,
    bounds: result.bounds,
    viewport: runtime.viewport
  })
}

/** The directions of names and the sizes of nodes once this result applies. */
export function arrangedAfter<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { positions }: LayoutResult,
  partial: boolean
): ReadonlyMap<string, LayoutNodePosition> {
  const next = new Map(partial ? runtime.arranged : [])
  for (const node of positions)
    if (node.outward === undefined && !node.nodeSize) next.delete(node.key)
    else next.set(node.key, node)
  return next
}

export function clearLayoutArtifacts<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  runtime.heldRoutes = null
  runtime.reroutes = null
  if (runtime.layoutArtifacts === EMPTY_LAYOUT_ARTIFACTS) return
  runtime.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
  runtime.renderSnapshotCache = null
}

/** A change that moves no node by itself keeps the routes that allow it. */
function releaseLayoutArtifacts<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): void {
  const { reroutes, layoutArtifacts } = runtime
  const { edgeRoutes } = layoutArtifacts
  clearLayoutArtifacts(runtime)
  if (!runtime.keepsUnmovedRoutes || edgeRoutes === null) return
  runtime.reroutes = reroutes
  runtime.layoutArtifacts = Object.freeze({
    ...EMPTY_LAYOUT_ARTIFACTS,
    edgeRoutes
  })
}

/**
 * Artifacts for the current view, without the routes of moved or hidden ends.
 * The routes come back when their ends do.
 */
export function currentLayoutArtifacts<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>
): GraphLayoutArtifacts {
  if (!runtime.keepsUnmovedRoutes) return runtime.layoutArtifacts
  const state = runtime.viewRuntime.getState()
  if (state.status === 'stale') return EMPTY_LAYOUT_ARTIFACTS
  if (
    runtime.shownArtifacts === null ||
    runtime.routesCheckedFor !== state.snapshot ||
    runtime.routesCheckedIn !== runtime.layoutArtifacts
  ) {
    // After undo, the nodes are back where they already had routes.
    if (runtime.reroutes !== null)
      runtime.layoutArtifacts =
        runtime.reroutes.find(state.snapshot) ?? runtime.layoutArtifacts
    const { layoutArtifacts: placed, heldRoutes: held } = runtime
    runtime.routesCheckedFor = state.snapshot
    runtime.routesCheckedIn = placed
    const kept = keepUnmovedRoutes(placed, state.snapshot)
    runtime.shownArtifacts = held
      ? Object.freeze({
          ...kept,
          edgeRoutes: Object.freeze([
            ...(kept.edgeRoutes ?? []),
            ...held.values()
          ])
        })
      : kept
  }
  return runtime.shownArtifacts
}

export function invalidateLayoutGeometry<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  /** New sizes or labels leave every node in place, so a camera may move on. */
  positionsKept = false
): void {
  for (const run of [...runtime.activeLayoutRuns.values()]) {
    if (run.preview)
      staleLayoutRun(
        runtime,
        run,
        runtime.engine.store.getVersion(),
        'geometry-changed'
      )
  }
  runtime.simulation?.cancel('geometry-changed')
  if (
    !runtime.cameraAnimationContinuesOnGraphUpdates &&
    !(
      positionsKept &&
      (runtime.cameraAnimationActive || runtime.layoutTransition)
    )
  )
    runtime.animation?.cancel()
  releaseLayoutArtifacts(runtime)
  if (runtime.layoutGeometry === null) return
  runtime.layoutGeometry = null
  runtime.layoutGeometryGeneration += 1
}

export function invalidateNodeMeasurementGeometry<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  /** The nodes that may have another size now. Any node if left out. */
  ids?: readonly GraphId[]
): void {
  runtime.layoutGeometry = null
  runtime.layoutGeometryGeneration++
  releaseLayoutArtifacts(runtime)
  if (ids) for (const id of ids) runtime.remeasured.add(String(id))
  else runtime.renderSnapshotCache = null
  if (runtime.layoutCameraTakeover !== null) runtime.animation?.cancel()
  invalidateActiveLayoutsForGeometryChange(runtime)
  scheduleRenderIfMounted(runtime, 'manual')
}

export function invalidateGeometryForViewChange<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  previous: GraphViewIdentity | undefined,
  current: GraphViewIdentity | undefined
): void {
  if (!sameViewIdentity(previous, current)) {
    invalidateLayoutGeometry(runtime)
  }
}

export function validateResultProvenance(
  result: LayoutResult,
  geometry: LayoutGeometrySnapshot | null
): void {
  if (result.provenance === undefined) return
  if (
    geometry === null ||
    !layoutProvenanceEquals(result.provenance, geometry.provenance)
  ) {
    throw new Error('Layout result geometry provenance is not current.')
  }
}

export function validateGeometryAwareBounds<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphSnapshot<NodeData, EdgeData>
): void {
  if (result.provenance === undefined || result.bounds !== null) return
  const positionedKeys = new Set(result.positions.map((item) => item.key))
  const leavesPositionedNode = snapshot.nodes.some(
    (node) => positionedKeys.has(node.key) || node.position !== null
  )
  if (leavesPositionedNode) {
    throw new Error(
      'A geometry-aware layout result cannot use null bounds while active nodes remain positioned.'
    )
  }
}

/** Fills in what a custom layout may leave out. Complete results stay as is. */
export function completeLayoutResult<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  result: CustomLayoutResult
): LayoutResult {
  if (typeof result !== 'object' || result === null)
    throw new TypeError('Layout result must be an object.')
  // Anything else is reported by the validation that follows.
  if (!Array.isArray(result.positions)) return result as LayoutResult
  let { positions } = result
  if (positions.some((item) => item?.key === undefined))
    positions = positions.map((item) =>
      item?.key === undefined ? { ...item, key: String(item?.id) } : item
    )
  const { bounds = positionBounds(runtime, result, positions) } = result
  return positions === result.positions && bounds === result.bounds
    ? (result as LayoutResult)
    : ({ ...result, positions, bounds } as LayoutResult)
}

/** Every placed node counts, because a layout may move only some of them. */
function positionBounds<NodeData, EdgeData>(
  runtime: EngineState<NodeData, EdgeData>,
  { provenance }: CustomLayoutResult,
  positions: readonly CustomLayoutNodePosition[]
): GraphBounds | null {
  const points = new Map(positions.map(({ key, position }) => [key, position]))
  for (const { key, position } of runtime.engine.viewSnapshot().nodes)
    if (position && !points.has(key)) points.set(key, position)
  const boxes = new Map(
    provenance && runtime.layoutGeometry?.nodes.map((node) => [node.key, node])
  )
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const [key, point] of points) {
    const { size, padding } = boxes.get(key!) ?? {}
    const x = (size?.width ?? 0) / 2
    const y = (size?.height ?? 0) / 2
    minX = Math.min(minX, point?.x - x - (padding?.left ?? 0))
    minY = Math.min(minY, point?.y - y - (padding?.top ?? 0))
    maxX = Math.max(maxX, point?.x + x + (padding?.right ?? 0))
    maxY = Math.max(maxY, point?.y + y + (padding?.bottom ?? 0))
  }
  // Invalid positions are reported by the validation that follows.
  if (!Number.isFinite(maxX - minX) || !Number.isFinite(maxY - minY))
    return null
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

export function validateLayoutResultForView<NodeData, EdgeData>(
  result: LayoutResult,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): void {
  if (typeof result !== 'object' || result === null) {
    throw new TypeError('Layout result must be an object.')
  }
  if (!Array.isArray(result.positions)) {
    throw new TypeError('Layout result positions must be an array.')
  }
  validateLayoutBounds(result.bounds)
  if (
    result.positions.some((node) =>
      [node?.outward, node?.nodeSize?.width, node?.nodeSize?.height].some(
        (value) => value !== undefined && !Number.isFinite(value)
      )
    )
  )
    throw new TypeError('outward and nodeSize of a node must be finite.')
  const seenKeys = new Set<InternalGraphId>()
  const nodesByKey = new Map(snapshot.nodes.map((node) => [node.key, node]))

  for (const nodePosition of result.positions) {
    validateLayoutNodePosition(nodePosition.position, nodePosition.id)

    if (seenKeys.has(nodePosition.key)) {
      throw new Error(
        `Layout result contains duplicate node key ${JSON.stringify(nodePosition.key)}.`
      )
    }

    seenKeys.add(nodePosition.key)

    const node = nodesByKey.get(nodePosition.key)

    if (!node || node.id !== nodePosition.id) {
      throw new Error(
        `Layout result references unknown node ${JSON.stringify(nodePosition.id)}.`
      )
    }
  }
}

function validateLayoutBounds(bounds: LayoutResult['bounds']): void {
  if (bounds === null) return
  if (typeof bounds !== 'object') {
    throw new TypeError('Layout result bounds must be an object or null.')
  }
  for (const field of [
    'minX',
    'minY',
    'maxX',
    'maxY',
    'width',
    'height'
  ] as const) {
    if (!Number.isFinite(bounds[field])) {
      throw new Error(`Layout result bounds ${field} must be finite.`)
    }
  }
  if (
    bounds.maxX < bounds.minX ||
    bounds.maxY < bounds.minY ||
    bounds.width !== bounds.maxX - bounds.minX ||
    bounds.height !== bounds.maxY - bounds.minY
  ) {
    throw new Error('Layout result bounds are inconsistent.')
  }
}

export function validateLayoutNodePosition(
  position: Point,
  nodeId: GraphId
): void {
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) {
    throw new Error(
      `Layout result position for node ${JSON.stringify(nodeId)} must contain finite x and y numbers.`
    )
  }
}
