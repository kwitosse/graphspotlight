import {
  type GraphEngineOptions,
  type GraphEngineFitOptions,
  type GraphEngineLayoutAnimationOptions,
  type GraphEngineLayoutOptions,
  type GraphEngineLayoutApplication,
  type GraphEngineLayoutRun,
  type GraphEngineLayout,
  type GraphEngineScopedLayoutOptions,
  type GraphEngineLayoutHandle,
  GraphLayoutOwnershipError
} from './engine-options.js'
import {
  type GraphEventTarget,
  type GraphStore,
  createGraphStore,
  type RawGraph,
  type GraphMutationResult,
  type GraphSnapshot,
  type NodePositionUpdate,
  type GraphId,
  type Point,
  type Unsubscribe,
  type GraphEvent,
  type InternalGraphId
} from '@graphspotlight/core'
import {
  normalizeDisplayDetailOptions,
  createViewportConstraints,
  createViewport,
  resolveRenderTheme,
  mergeInteractionRenderState,
  resolveInteractionStyles,
  type ScreenPoint,
  type ViewportState,
  type InteractionRenderState,
  type DisplayDetailOptions,
  type ViewportPartial,
  type ViewportConstraints,
  type WorldRectangle,
  type FitBoundsOptions,
  type InteractionRenderStateInput,
  type ViewportSize,
  type GraphRegionLimits,
  type GraphRegionCaptureStart,
  type GraphNodeDragGroupOptions,
  type GraphNodeDragGroupStart,
  fitBounds
} from '@graphspotlight/renderer'
import {
  normalizeAdditionalLabels,
  type AdditionalLabel,
  type AdditionalLabelReportEntry
} from './additional-labels.js'
import {
  normalizeStyleRules,
  type ResolvedGraphStyleRules,
  type GraphStyleRules
} from './style-rules.js'
import {
  defaultRenderScheduler,
  setStyleRules,
  refreshStyles,
  updateNodeMeasurements,
  clearNodeMeasurements,
  getAdditionalLabelReport,
  setAdditionalLabels,
  getEvaluatedStyles,
  createArtifactRepairSnapshot,
  scheduleRenderIfMounted,
  invalidateRender,
  render,
  flushDeferredRenderReasons
} from './engine-rendering.js'
import {
  createDefaultResizeObserver,
  trackCleanup,
  mount,
  unmount,
  destroy,
  assertActive,
  emitLifecycle,
  finishPendingDestroyLifecycle,
  onLifecycle,
  onAnyLifecycle,
  reportLifecycleObserverError
} from './engine-lifecycle.js'
import {
  GraphViewRuntime,
  type GraphViewSnapshot,
  type GraphViewState,
  type GraphViewFilter,
  type GraphViewRefreshResult,
  type GraphViewPickResult,
  type GraphViewIdentity
} from './view.js'
import {
  collectSyntheticMembership,
  finishViewRefresh,
  getDiagnostics,
  setViewFilters,
  setViewConfiguration,
  setViewProjection,
  setViewEdgeAggregation,
  setSyntheticNodePositions,
  setViewGroups,
  updateViewFilter,
  setViewFilterEnabled,
  refreshView,
  pick,
  setInteractionState
} from './engine-view.js'
import {
  constrainCamera,
  acquireMotion,
  setDisplayDetail,
  setViewport,
  setViewportConstraints,
  zoomToRectangle,
  fitToView,
  resize,
  fitViewportAfterLayout,
  validateFitOptions
} from './engine-camera.js'
import {
  invalidateRegion,
  animateLayoutResult,
  animateViewport,
  startSimulation,
  captureRegionSelection,
  startNodeDragGroup,
  publishWithRegionInvalidation,
  cancelPositionWork
} from './engine-position-work.js'
import type {
  GraphDiagnosticsReadOptions,
  GraphEngineDiagnostics
} from './diagnostics.js'
import type { GraphViewGrouping } from './grouped-view.js'
import type { GraphViewProjection } from './projection.js'
import type { GraphViewEdgeAggregation } from './edge-aggregation.js'
import type {
  GraphNodeMeasurement,
  GraphNodeMeasurementOptions,
  GraphNodeMeasurementClearOptions
} from './node-measurements.js'
import {
  type CreateLayoutGeometryOptions,
  createBaseLayoutGeometry,
  validateGeometryForSnapshot,
  rebaseLayoutGeometry,
  hasCompleteNodeGeometry,
  layoutProvenanceEquals
} from './layout-geometry.js'
import {
  type LayoutGeometrySnapshot,
  freezeLayoutGeometrySnapshot,
  type LayoutResult,
  type SimulationSource,
  type LayoutRunContext,
  type LayoutNodePosition,
  type LayoutOutputRequest,
  type LayoutCapabilities
} from '@graphspotlight/layouts'
import {
  type LocalArtifactRepairOptions,
  LocalArtifactRepair
} from './local-artifact-repair.js'
import {
  type GraphLayoutArtifacts,
  validateLayoutArtifacts,
  applyArtifactUpdates,
  EMPTY_LAYOUT_ARTIFACTS
} from './layout-artifacts.js'
import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import type {
  GraphAnimationHandle,
  GraphAnimationOptions
} from './animation.js'
import type {
  GraphSimulationOptions,
  GraphSimulationHandle
} from './simulation.js'
import {
  type GraphLayoutPreviewHandle,
  createLayoutPreviewGate,
  type LayoutPreviewGate
} from './layout-preview.js'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleListener
} from './lifecycle.js'
import { EngineState } from './engine-state.js'

export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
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

function isCurrentViewIdentity<NodeData, EdgeData>(
  state: GraphViewState<NodeData, EdgeData>,
  expected: GraphViewIdentity | undefined
): boolean {
  return (
    state.status === 'current' &&
    sameViewIdentity(state.snapshot.view, expected)
  )
}

function normalizeLayoutOutputRequest(
  output: LayoutOutputRequest | undefined
): Readonly<Required<LayoutOutputRequest>> {
  const edgeRoutes = output?.edgeRoutes ?? 'ignore'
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

    if (!node || node.key !== nodePosition.key || node.id !== nodePosition.id) {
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
    bounds.width < 0 ||
    bounds.height < 0 ||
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
  if (
    typeof position !== 'object' ||
    position === null ||
    typeof position.x !== 'number' ||
    !Number.isFinite(position.x) ||
    typeof position.y !== 'number' ||
    !Number.isFinite(position.y)
  ) {
    throw new Error(
      `Layout result position for node ${JSON.stringify(nodeId)} must contain finite x and y numbers.`
    )
  }
}

export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly state = new EngineState(this)

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.state.cancelLayoutPreviews = this.cancelLayoutPreviews.bind(this)
    this.state.cancelActiveLayoutRuns = this.cancelActiveLayoutRuns.bind(this)
    this.state.invalidateGeometryForViewChange =
      this.invalidateGeometryForViewChange.bind(this)
    this.state.invalidateActiveLayoutsForViewChange =
      this.invalidateActiveLayoutsForViewChange.bind(this)
    this.state.invalidateLayoutGeometry =
      this.invalidateLayoutGeometry.bind(this)
    this.state.invalidateActiveLayoutsForGeometryChange =
      this.invalidateActiveLayoutsForGeometryChange.bind(this)
    this.state.invalidateNodeMeasurementGeometry =
      this.invalidateNodeMeasurementGeometry.bind(this)
    this.state.clearLayoutArtifacts = this.clearLayoutArtifacts.bind(this)
    this.state.cancelLayoutRun = this.cancelLayoutRun.bind(this)
    this.state.displayDetail = normalizeDisplayDetailOptions(
      options.displayDetail
    )
    this.store = options.store ?? createGraphStore(options.graph)
    this.state.renderer = options.renderer
    this.state.layout = options.layout
    this.state.viewportConstraints =
      options.viewportConstraints === undefined
        ? undefined
        : createViewportConstraints(options.viewportConstraints)
    this.state.viewport = constrainCamera(
      this.state,
      options.viewport ?? createViewport()
    )
    this.state.theme = resolveRenderTheme(options.theme)
    this.state.additionalLabels = normalizeAdditionalLabels(
      options.additionalLabels ?? []
    )
    if (
      options.edgeAnchors !== undefined &&
      options.edgeAnchors !== null &&
      typeof options.edgeAnchors !== 'function'
    )
      throw new TypeError('edgeAnchors must be a function or null.')
    this.state.edgeAnchors = options.edgeAnchors ?? null
    this.state.styleRules = normalizeStyleRules(
      options.styleRules === undefined ? {} : options.styleRules
    )
    this.state.interaction = mergeInteractionRenderState(options.interaction)
    this.state.interactionStyles = resolveInteractionStyles(
      options.interactionStyles
    )
    this.state.renderScheduler =
      options.renderScheduler ?? defaultRenderScheduler
    this.state.lifecycleObserverErrorHandler =
      options.lifecycleObserverErrorHandler
    this.state.resizeObserverFactory =
      options.resizeObserverFactory === undefined
        ? createDefaultResizeObserver
        : options.resizeObserverFactory

    if (options.store && options.graph) {
      this.store.loadGraph(options.graph)
    }

    this.state.viewRuntime = new GraphViewRuntime(this.store.snapshot(), {
      viewId: options.viewId,
      filters: options.viewFilters,
      grouping: options.viewGroups,
      projection: options.viewProjection,
      edgeAggregation: options.viewEdgeAggregation
    })
    this.state.syntheticInteractionMembership = collectSyntheticMembership(
      this.state.viewRuntime.snapshot().provenance
    )

    trackCleanup(
      this.state,
      this.store.on('graph:batch-applied', (event) => {
        if (event.reasons.includes('position:update'))
          this.state.positionOwnerSequence++
      })
    )
    trackCleanup(
      this.state,
      this.store.on('graph:changed', (event) => {
        if (this.state.destroyed) {
          return
        }
        if (
          event.reason === 'position:update' &&
          event.version !== this.state.expectedLayoutPositionVersion &&
          event.version !== this.state.expectedDragPositionVersion
        )
          this.state.positionOwnerSequence++
        const dragErrors: unknown[] = []
        try {
          invalidateRegion(this.state, 'source-changed')
        } catch (error) {
          dragErrors.push(error)
        }
        try {
          this.state.nodeDragGroup?.isCurrent()
        } catch (error) {
          dragErrors.push(error)
        }
        const refresh = () => {
          if (
            event.reason !== 'position:update' ||
            event.version !== this.state.simulationCommit?.expected
          )
            this.state.simulation?.cancel('source-changed')
          this.state.animation?.cancel()
          if (
            (event.reason === 'load' || event.reason === 'clear') &&
            this.state.nodeMeasurements.clear()
          )
            this.invalidateNodeMeasurementGeometry()

          this.invalidateActiveLayoutsForGraphChange()
          if (this.state.destroyed) {
            return
          }
          if (event.version !== this.state.expectedLayoutPositionVersion) {
            this.invalidateLayoutGeometry()
          }
          if (
            this.state.viewRuntime.noteSourceChangeDuringEvaluation(
              this.store.getVersion()
            )
          ) {
            return
          }

          const result = this.state.viewRuntime.refresh(this.store.snapshot())
          finishViewRefresh(this.state, 'source', result)
        }
        try {
          refresh()
        } catch (error) {
          if (dragErrors.length === 0) throw error
          dragErrors.push(error)
        }
        if (dragErrors.length)
          throw new AggregateError(
            dragErrors,
            'Source change observers failed after publication.'
          )
      })
    )
    try {
      this.state.renderer?.setInvalidationHandler?.(() => {
        if (!this.state.destroyed) this.invalidateRender()
      })
    } catch (error) {
      try {
        this.destroy()
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Renderer invalidation setup failed.'
        )
      }
      throw error
    }
  }

  mount(container: HTMLElement): void {
    return mount(this.state, container)
  }

  unmount(): void {
    return unmount(this.state)
  }

  destroy(): void {
    return destroy(this.state)
  }

  loadGraph(graph: RawGraph<NodeData, EdgeData>): GraphMutationResult {
    assertActive(this.state)

    return this.store.loadGraph(graph)
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return this.store.snapshot()
  }

  viewSnapshot(): GraphViewSnapshot<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.viewRuntime.snapshot()
  }

  getViewState(): GraphViewState<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.viewRuntime.getState()
  }

  /** Scalar inspection only; disposed view/source metadata is explicitly unavailable. */
  getDiagnostics(
    options: GraphDiagnosticsReadOptions = {}
  ): GraphEngineDiagnostics {
    return getDiagnostics(this.state, options)
  }

  setViewFilters(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewFilters(this.state, filters)
  }

  getViewConfiguration() {
    assertActive(this.state)
    return this.state.viewRuntime.getConfiguration()
  }

  setViewConfiguration(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[],
    grouping: GraphViewGrouping | undefined,
    projection?: GraphViewProjection | null,
    edgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData> | null
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewConfiguration(
      this.state,
      filters,
      grouping,
      projection,
      edgeAggregation
    )
  }

  setViewProjection(
    projection: GraphViewProjection | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewProjection(this.state, projection)
  }

  setViewEdgeAggregation(
    aggregation: GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewEdgeAggregation(this.state, aggregation)
  }

  setSyntheticNodePositions(
    updates: readonly NodePositionUpdate[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setSyntheticNodePositions(this.state, updates)
  }

  setViewGroups(
    grouping: GraphViewGrouping | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewGroups(this.state, grouping)
  }

  updateViewFilter(
    id: string,
    replacement: GraphViewFilter<NodeData, EdgeData>
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return updateViewFilter(this.state, id, replacement)
  }

  setViewFilterEnabled(
    id: string,
    enabled: boolean
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    return setViewFilterEnabled(this.state, id, enabled)
  }

  refreshView(): GraphViewRefreshResult<NodeData, EdgeData> {
    return refreshView(this.state)
  }

  pick(point: ScreenPoint): GraphViewPickResult<NodeData, EdgeData> | null {
    return pick(this.state, point)
  }

  getStyleRules(): ResolvedGraphStyleRules<NodeData, EdgeData> {
    assertActive(this.state)
    return this.state.styleRules
  }

  /** Preflight a complete ordered rule configuration before publishing it. */
  setStyleRules(rules: GraphStyleRules<NodeData, EdgeData>): void {
    return setStyleRules(this.state, rules)
  }

  /** Reevaluate pure rules after application-owned captured state changes. */
  refreshStyles(): void {
    return refreshStyles(this.state)
  }

  /** Inspect immutable runtime body measurements without source graph writes. */
  getNodeMeasurements(): readonly GraphNodeMeasurement[] {
    return this.state.nodeMeasurements.snapshot()
  }

  updateNodeMeasurements(
    updates: readonly GraphNodeMeasurement[],
    options: GraphNodeMeasurementOptions = {}
  ): boolean {
    return updateNodeMeasurements(this.state, updates, options)
  }

  clearNodeMeasurements(
    ids?: readonly GraphId[],
    options: GraphNodeMeasurementClearOptions = {}
  ): number {
    return clearNodeMeasurements(this.state, ids, options)
  }

  getAdditionalLabels(): readonly AdditionalLabel[] {
    assertActive(this.state)
    return this.state.additionalLabels
  }

  getAdditionalLabelReport(): readonly AdditionalLabelReportEntry[] {
    return getAdditionalLabelReport(this.state)
  }

  /** Atomic presentation replacement; source data/version remain unchanged. */
  setAdditionalLabels(labels: readonly AdditionalLabel[]): void {
    return setAdditionalLabels(this.state, labels)
  }

  /** Build stable fill measurements, including runtime rectangle overrides. */
  createLayoutGeometry(
    options: CreateLayoutGeometryOptions = {}
  ): LayoutGeometrySnapshot {
    assertActive(this.state)
    const snapshot = this.viewSnapshot()
    const styles = getEvaluatedStyles(this.state, snapshot)
    const geometry = createBaseLayoutGeometry(
      snapshot.view === undefined ? this.snapshot() : snapshot,
      this.state.theme,
      {
        ...options,
        styleRevision:
          options.styleRevision ?? this.state.styleGeometryRevision,
        metricsRevision:
          options.metricsRevision === undefined
            ? this.state.nodeMeasurements.revision
            : this.state.nodeMeasurements.revision === 0
              ? options.metricsRevision
              : JSON.stringify([
                  options.metricsRevision,
                  this.state.nodeMeasurements.revision
                ])
      },
      snapshot.view,
      (key) => styles.nodes.get(key)?.node,
      (key) => this.state.nodeMeasurements.get(key)
    )
    if (!options.measureLabels) return geometry
    const generation = this.state.layoutGeometryGeneration
    const measured = freezeLayoutGeometrySnapshot({
      ...geometry,
      labels: createArtifactRepairSnapshot(this.state).labels.map((label) => ({
        id: String(label.id),
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        ownerKey: label.ownerKey,
        size: options.measureLabels!(label),
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      }))
    })
    const current = this.createLayoutGeometry({
      ...options,
      measureLabels: undefined
    })
    if (
      generation !== this.state.layoutGeometryGeneration ||
      JSON.stringify(current.provenance) !== JSON.stringify(geometry.provenance)
    )
      throw new Error('Label measurement was superseded reentrantly.')
    return measured
  }

  /** Explicit position-free repair, executed through the ordinary scoped layout path. */
  createLocalArtifactRepair(
    options: LocalArtifactRepairOptions = {}
  ): LocalArtifactRepair<NodeData, EdgeData> {
    assertActive(this.state)
    return new LocalArtifactRepair(
      () => createArtifactRepairSnapshot(this.state),
      options
    )
  }

  /** Install caller-owned layout measurements for the current graph version. */
  setLayoutGeometry(geometry: LayoutGeometrySnapshot | null): void {
    assertActive(this.state)
    this.state.animation?.cancel()
    const viewSnapshot = this.viewSnapshot()
    const snapshot =
      viewSnapshot.view === undefined ? this.snapshot() : viewSnapshot
    const nextGeometry =
      geometry === null
        ? null
        : validateGeometryForSnapshot(
            geometry,
            snapshot,
            viewSnapshot.view,
            this.state.additionalLabels
          )
    if (nextGeometry !== null) {
      const nodes = new Map(nextGeometry.nodes.map((node) => [node.key, node]))
      for (const node of viewSnapshot.nodes) {
        const measurement = this.state.nodeMeasurements.get(node.key)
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
    this.state.layoutGeometry = nextGeometry
    this.state.layoutGeometryGeneration += 1
    this.clearLayoutArtifacts()
    this.invalidateActiveLayoutsForGeometryChange()
    scheduleRenderIfMounted(this.state, 'layout')
  }

  getLayoutArtifacts(): GraphLayoutArtifacts {
    assertActive(this.state)
    return this.state.layoutArtifacts
  }

  getLayoutGeometry(): LayoutGeometrySnapshot | null {
    assertActive(this.state)
    return this.state.layoutGeometry
  }

  getViewport(): ViewportState {
    assertActive(this.state)

    return this.state.viewport
  }

  getInteractionState(): InteractionRenderState {
    assertActive(this.state)

    return this.state.interaction
  }

  getDisplayDetail(): Readonly<Required<DisplayDetailOptions>> {
    assertActive(this.state)
    return this.state.displayDetail
  }

  /** Acquire independent display-motion ownership. Release is idempotent, including after destroy. */
  acquireMotion(reason: string): () => void {
    return acquireMotion(this.state, reason)
  }

  setDisplayDetail(options: DisplayDetailOptions): void {
    return setDisplayDetail(this.state, options)
  }

  setViewport(viewport: ViewportPartial): ViewportState {
    return setViewport(this.state, viewport)
  }

  getViewportConstraints(): Readonly<ViewportConstraints> | undefined {
    assertActive(this.state)
    return this.state.viewportConstraints
  }

  setViewportConstraints(
    value: ViewportConstraints | undefined
  ): ViewportState {
    return setViewportConstraints(this.state, value)
  }

  zoomToRectangle(
    rectangle: WorldRectangle,
    options: FitBoundsOptions = {}
  ): ViewportState {
    return zoomToRectangle(this.state, rectangle, options)
  }

  /** Frame the current scene; see {@link GraphEngineFitOptions}. */
  fitToView(options: GraphEngineFitOptions = {}): ViewportState {
    return fitToView(this.state, options)
  }

  setInteractionState(
    interaction: InteractionRenderStateInput
  ): InteractionRenderState {
    return setInteractionState(this.state, interaction)
  }

  resize(size: ViewportSize): ViewportState {
    return resize(this.state, size)
  }

  /** Current explicit edge attachment resolver, or null for boundary clipping. */
  getEdgeAnchors(): GraphEdgeAnchorResolver<NodeData, EdgeData> | null {
    assertActive(this.state)
    return this.state.edgeAnchors
  }

  /**
   * Replace the explicit edge attachment resolver. Drawing, picking and SVG
   * export share the resulting endpoints. Pass null to restore clipping.
   */
  setEdgeAnchors(
    resolver: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  ): void {
    assertActive(this.state)
    if (resolver !== null && typeof resolver !== 'function')
      throw new TypeError('Edge anchor resolver must be a function or null.')
    if (resolver === this.state.edgeAnchors) return
    this.state.edgeAnchors = resolver
    this.state.renderSnapshotCache = null
    scheduleRenderIfMounted(this.state, 'manual')
  }

  invalidateRender(): void {
    return invalidateRender(this.state)
  }

  render(): void {
    return render(this.state)
  }

  /** Animate visible positions without publishing source changes on each frame. */
  animateLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutAnimationOptions = {}
  ): GraphAnimationHandle {
    return animateLayoutResult(this.state, result, options)
  }

  /** Animate camera focus/zoom; viewport size and zoom limits stay authoritative. */
  animateViewport(
    target: Pick<ViewportPartial, 'center' | 'zoom'>,
    options: GraphAnimationOptions = {}
  ): GraphAnimationHandle {
    return animateViewport(this.state, target, options)
  }

  /** Start an explicit, version-guarded simulation transaction. Core stays canonical until commit. */
  startSimulation(
    source: SimulationSource<NodeData, EdgeData>,
    options: GraphSimulationOptions = {}
  ): GraphSimulationHandle {
    return startSimulation(this.state, source, options)
  }

  /** Bounded CSS-center capture for the shared optional region-selection controller. */
  captureRegionSelection(
    options: { readonly limits?: GraphRegionLimits } = {}
  ): GraphRegionCaptureStart {
    return captureRegionSelection(this.state, options)
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  startNodeDragGroup(
    options: GraphNodeDragGroupOptions
  ): GraphNodeDragGroupStart {
    return startNodeDragGroup(this.state, options)
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  canDragNode(id: GraphId): boolean {
    return this.state.simulation?.canDrag(id) ?? true
  }

  /** Shared input host writes preview while a simulation owns the position transaction. */
  updateNodePosition(id: GraphId, position: Point): void {
    assertActive(this.state)
    if (this.state.simulation) this.state.simulation.drag(id, position)
    else this.store.updateNodePosition(id, position)
  }

  applyLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutOptions = {}
  ): GraphEngineLayoutApplication {
    assertActive(this.state)
    this.cancelLayoutPreviews('superseded')
    const ownSimulationCommit =
      this.state.simulationCommit !== null &&
      this.state.simulationApplyingResult === result
    const ownLayout =
      this.state.publishingLayoutRun?.applyingResult === result
        ? this.state.publishingLayoutRun
        : null
    if (ownLayout) delete ownLayout.applyingResult
    this.state.simulationApplyingResult = null
    const owner =
      ownSimulationCommit || ownLayout !== null
        ? this.state.positionOwnerSequence
        : ++this.state.positionOwnerSequence
    if (ownLayout && (ownLayout.terminal || ownLayout.positionOwner !== owner))
      throw new Error('Layout publication lost position ownership.')
    if (!ownSimulationCommit) this.state.simulation?.cancel('layout-applied')
    this.state.animation?.cancel()
    assertActive(this.state)
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Layout application was superseded reentrantly.')
    const snapshotBefore = this.viewSnapshot()
    const geometryBefore = this.state.layoutGeometry
    const geometryGeneration = this.state.layoutGeometryGeneration
    validateLayoutResultForView(result, snapshotBefore)
    const artifactUpdates = validateLayoutArtifacts(
      result,
      snapshotBefore,
      geometryBefore
    )
    validateResultProvenance(result, geometryBefore)
    validateGeometryAwareBounds(result, snapshotBefore)
    const nextViewport = fitViewportAfterLayout(
      this.state,
      this.state.viewport,
      result,
      options
    )

    let appliedVersion = snapshotBefore.version
    const previousExpectedPositionVersion =
      this.state.expectedLayoutPositionVersion
    publishWithRegionInvalidation(this.state, 'layout-published', () => {
      this.state.renderSuppressionDepth += 1
      this.state.viewportGeneration++
      this.state.viewport = constrainCamera(this.state, nextViewport)
      if (result.positions.length > 0) this.clearLayoutArtifacts()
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
        this.state.expectedLayoutPositionVersion =
          sourcePositions.length === 0 ? null : snapshotBefore.version + 1
        if (ownSimulationCommit && this.state.simulationCommit !== null) {
          this.state.simulationCommit.expected =
            this.state.expectedLayoutPositionVersion
          this.state.simulationCommit.version = snapshotBefore.version
        }
        this.state.viewRuntime.applySyntheticPositions(syntheticPositions)
        if (ownSimulationCommit && this.state.simulationCommit !== null) {
          this.state.simulationCommit.synthetic = syntheticPositions.length > 0
          this.state.simulationCommit.entered = sourcePositions.length > 0
        }
        if (owner !== this.state.positionOwnerSequence || ownLayout?.terminal)
          throw new Error('Layout publication was superseded before commit.')
        if (ownLayout) ownLayout.commitEntered = true
        appliedVersion = this.store.updateNodePositions(sourcePositions).version
        if (sourcePositions.length === 0 && syntheticPositions.length > 0) {
          const refreshed = this.state.viewRuntime.refresh(
            this.store.snapshot()
          )
          finishViewRefresh(this.state, 'source', refreshed)
        }

        if (
          geometryBefore !== null &&
          owner === this.state.positionOwnerSequence &&
          !this.state.destroyed &&
          this.snapshot().version === appliedVersion &&
          this.state.layoutGeometryGeneration === geometryGeneration &&
          this.state.layoutGeometry === geometryBefore &&
          isCurrentViewIdentity(
            this.state.viewRuntime.getState(),
            snapshotBefore.view
          )
        ) {
          this.state.layoutGeometry =
            result.positions.length > 0
              ? rebaseLayoutGeometry(geometryBefore, appliedVersion)
              : geometryBefore
          this.state.layoutArtifacts = applyArtifactUpdates(
            this.state.layoutArtifacts,
            artifactUpdates,
            this.state.layoutGeometry.provenance
          )
          this.state.renderSnapshotCache = null
        } else if (
          geometryBefore !== null &&
          owner === this.state.positionOwnerSequence &&
          this.state.layoutGeometry === geometryBefore &&
          !isCurrentViewIdentity(
            this.state.viewRuntime.getState(),
            snapshotBefore.view
          )
        ) {
          this.invalidateLayoutGeometry()
        }
      } finally {
        this.state.expectedLayoutPositionVersion =
          previousExpectedPositionVersion
        this.state.renderSuppressionDepth -= 1
        if (this.state.renderSuppressionDepth === 0)
          flushDeferredRenderReasons(this.state)
      }

      scheduleRenderIfMounted(this.state, 'layout')
    })

    return Object.freeze({
      result,
      appliedNodeCount: result.positions.length,
      appliedVersion,
      bounds: result.bounds,
      viewport: this.state.viewport
    })
  }

  async runLayout(
    options: GraphEngineLayoutOptions = {}
  ): Promise<GraphEngineLayoutRun | null> {
    return this.executeLayout(this.state.layout, options)
  }

  /** Scalar ownership stamp; also safe to inspect after destruction. */
  getPositionRevision(): number {
    return this.state.positionOwnerSequence
  }

  /** Cancel only this Engine's current jobs; canonical publications remain. */
  cancelPositionWork(): number {
    return cancelPositionWork(this.state)
  }

  /** Compute and hold a position-only presentation until explicit Apply/Discard. */
  startLayoutPreview(
    layout: GraphEngineLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {}
  ): GraphLayoutPreviewHandle {
    const preview = createLayoutPreviewGate()
    const job = this.startScopedLayout(layout, options, preview)
    void job.finished.catch((error: unknown) => {
      preview.terminate(
        'error',
        error instanceof Error ? error.message : 'Layout preview failed.'
      )
    })
    return preview.handle(job.runId, job.finished, job.cancel)
  }

  startLayout(
    layout: GraphEngineLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {}
  ): GraphEngineLayoutHandle {
    return this.startScopedLayout(layout, options)
  }

  private startScopedLayout(
    layout: GraphEngineLayout<NodeData, EdgeData>,
    options: GraphEngineScopedLayoutOptions = {},
    preview?: LayoutPreviewGate
  ): GraphEngineLayoutHandle {
    assertActive(this.state)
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
    if (fit) fitBounds(this.state.viewport, null, fit === true ? {} : fit)
    options = {
      ...options,
      output: normalizeLayoutOutputRequest(options.output)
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
      normalizeLayoutOutputRequest(options.output)
    )
    if (expected !== undefined && expected !== this.state.positionOwnerSequence)
      throw new GraphLayoutOwnershipError(
        expected,
        this.state.positionOwnerSequence
      )
    const request: ScopedLayoutRequest = {
      runId: ++this.state.layoutRunSequence,
      cancelled: false,
      ...(preview ? { preview } : {})
    }
    const binding: { engine: GraphEngine<NodeData, EdgeData> | null } = {
      engine: this
    }
    const finished = this.executeLayout(layout, options, request)
      .then((result) => {
        if (result === null) throw new Error('Scoped layout requires a layout.')
        return result
      })
      .finally(() => {
        binding.engine = null
        delete request.run
      })
    void finished.catch(() => undefined)
    return Object.freeze({
      runId: request.runId,
      finished,
      cancel() {
        if (binding.engine === null || request.cancelled) return
        request.cancelled = true
        const run = request.run
        if (!run || run.terminal) return
        if (run.commitEntered) {
          // The atomic source publication cannot be rolled back. Retire only
          // remaining own geometry/artifact work; do not cancel a successor.
          if (binding.engine.state.positionOwnerSequence === run.positionOwner)
            binding.engine.state.positionOwnerSequence++
        } else binding.engine.cancelLayoutRun(run, 'cancelled')
      }
    })
  }

  private async executeLayout(
    layout: GraphEngineLayout<NodeData, EdgeData> | undefined,
    options: GraphEngineScopedLayoutOptions,
    request?: ScopedLayoutRequest
  ): Promise<GraphEngineLayoutRun | null> {
    this.state.layoutRequestIntent++
    const cancellation = this.state.positionWorkCancellation
    if (this.state.dispatchingLifecycle) {
      await Promise.resolve()
    }
    assertActive(this.state)
    if (cancellation !== this.state.positionWorkCancellation)
      throw new Error('Layout run was cancelled before execution.')
    if (request?.cancelled)
      throw new Error('Layout run was cancelled before execution.')
    if (request && request.runId !== this.state.layoutRunSequence)
      throw new Error('Layout run was superseded before execution.')
    if (
      options.expectedPositionRevision !== undefined &&
      options.expectedPositionRevision !== this.state.positionOwnerSequence
    )
      throw new GraphLayoutOwnershipError(
        options.expectedPositionRevision,
        this.state.positionOwnerSequence
      )
    const owner = ++this.state.positionOwnerSequence
    this.state.simulation?.cancel('layout-started')
    this.state.animation?.cancel()
    assertActive(this.state)
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Layout start was superseded reentrantly.')

    if (!layout) {
      return null
    }

    const runId = request?.runId ?? (this.state.layoutRunSequence += 1)
    if (request) {
      this.cancelLayoutRunsBefore(runId)
      if (owner !== this.state.positionOwnerSequence)
        throw new Error('Layout start was superseded reentrantly.')
    }
    const snapshot = this.viewSnapshot()
    const snapshotVersion = snapshot.sourceVersion
    const output = { ...normalizeLayoutOutputRequest(options.output) }
    const capabilities = layout.capabilities
    validateArtifactRequestSupport(layout.name, capabilities, output)
    const nodeGeometryCapability = capabilities?.nodeGeometry ?? 'ignored'
    const wantsArtifacts =
      (output.edgeRoutes !== 'ignore' && capabilities?.edgeRoutes === true) ||
      (output.labelPlacements !== 'ignore' &&
        capabilities?.labelPlacements === true)
    if (options.measureNodes !== undefined) {
      const before = this.state.layoutGeometryGeneration
      const measured = this.createLayoutGeometry(options.measureNodes)
      if (
        owner !== this.state.positionOwnerSequence ||
        snapshotVersion !== this.store.getVersion() ||
        before !== this.state.layoutGeometryGeneration ||
        !isCurrentViewIdentity(this.state.viewRuntime.getState(), snapshot.view)
      )
        throw new Error('Layout measurement was superseded reentrantly.')
      this.setLayoutGeometry(measured)
      if (owner !== this.state.positionOwnerSequence)
        throw new Error(
          'Layout measurement installation was superseded reentrantly.'
        )
    }
    if (
      this.state.nodeMeasurements.size &&
      this.state.layoutGeometry === null &&
      (nodeGeometryCapability !== 'ignored' || wantsArtifacts)
    )
      this.setLayoutGeometry(this.createLayoutGeometry())
    const geometry =
      nodeGeometryCapability === 'ignored' && !wantsArtifacts
        ? undefined
        : this.state.layoutGeometry
    for (const field of ['edgeRoutes', 'labelPlacements'] as const) {
      if (
        output[field] !== 'ignore' &&
        (geometry === undefined || geometry === null)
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
    const context: LayoutRunContext = Object.freeze(
      abortController === undefined
        ? {
            ...(geometry === undefined || geometry === null
              ? {}
              : { geometry }),
            output: Object.freeze(output)
          }
        : {
            ...(geometry === undefined || geometry === null
              ? {}
              : { geometry }),
            output: Object.freeze(output),
            signal: abortController.signal
          }
    )
    if (owner !== this.state.positionOwnerSequence)
      throw new Error('Layout preparation was superseded reentrantly.')
    const geometryGeneration = this.state.layoutGeometryGeneration
    const run = this.createActiveLayoutRun(
      runId,
      layout.name,
      snapshotVersion,
      geometryGeneration,
      snapshot.view,
      abortController
    )
    if (request) request.run = run
    if (request?.preview) run.preview = request.preview
    this.state.activeLayoutRuns.set(runId, run)
    try {
      emitLifecycle(this.state, {
        type: 'layout:started',
        runId,
        layoutName: run.layoutName,
        snapshotVersion
      })
      this.cancelLayoutRunsBefore(runId)
    } catch (error) {
      try {
        this.finishLayoutError(run, error)
      } catch {
        /* Preserve the original observer failure after ownership cleanup. */
      }
      throw error
    }

    if (!run.terminal && abortController !== undefined) {
      const current = this.state.viewRuntime.getState()
      if (snapshotVersion !== this.store.getVersion()) this.staleLayoutRun(run)
      else if (
        current.status === 'stale' ||
        !sameViewIdentity(current.snapshot.view, snapshot.view)
      )
        this.staleLayoutRun(run, this.store.getVersion(), 'view-changed')
      else if (this.state.layoutGeometryGeneration !== geometryGeneration)
        this.staleLayoutRun(run, this.store.getVersion(), 'geometry-changed')
    }

    if (run.terminal) {
      return run.cancellation
    }

    let layoutPromise: Promise<LayoutResult>
    try {
      layoutPromise = Promise.resolve(layout.run(snapshot, context))
    } catch (error) {
      this.finishLayoutError(run, error)
      throw error
    }

    try {
      let result = await Promise.race([layoutPromise, run.cancellation])
      if (!run.terminal && owner !== this.state.positionOwnerSequence)
        this.cancelLayoutRun(run, 'superseded')

      if (run.terminal) {
        return run.cancellation
      }

      if (this.state.destroyed) {
        this.cancelLayoutRun(run, 'destroyed')
        return run.cancellation
      }

      if (this.snapshot().version !== snapshotVersion) {
        this.staleLayoutRun(run)
        return run.cancellation
      }
      if (this.state.layoutGeometryGeneration !== geometryGeneration) {
        throw new Error(
          'Layout run was superseded by a layout geometry change.'
        )
      }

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

      const currentView = this.state.viewRuntime.getState()
      if (
        currentView.status === 'stale' ||
        !sameViewIdentity(currentView.snapshot.view, run.view)
      ) {
        this.staleLayoutRun(run, this.snapshot().version, 'view-changed')
        return run.cancellation
      }

      validateRequestedArtifactUpdates(result, capabilities, output)

      let restorePositions: LayoutNodePosition[] | null = null
      if (run.preview) {
        result = structuredClone(result)
        validateLayoutResultForView(result, snapshot)
        validateLayoutArtifacts(result, snapshot, this.state.layoutGeometry)
        validateResultProvenance(result, this.state.layoutGeometry)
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
        this.state.previewRun = run
        this.state.previewPositions = new Map(
          result.positions.map((p) => [p.key, Object.freeze({ ...p.position })])
        )
        this.state.renderSnapshotCache = null
        invalidateRegion(this.state, 'positions-changed')
        if (run.terminal || this.state.positionOwnerSequence !== owner) {
          if (!run.terminal) this.cancelLayoutRun(run, 'superseded')
          return run.cancellation
        }
        run.preview.present(snapshotVersion, result.positions, snapshot.view)
        scheduleRenderIfMounted(this.state, 'layout')
        await Promise.race([run.preview.decision, run.cancellation])
        assertActive(this.state)
        if (
          run.terminal ||
          this.state.positionOwnerSequence !== owner ||
          this.store.getVersion() !== snapshotVersion ||
          this.state.layoutGeometryGeneration !== geometryGeneration ||
          !isCurrentViewIdentity(this.state.viewRuntime.getState(), run.view)
        ) {
          if (!run.terminal) this.cancelLayoutRun(run, 'superseded')
          return run.cancellation
        }
      }

      // This is the commit boundary. Core position events occur inside the
      // publication below and describe an already-applied atomic update.
      this.state.activeLayoutRuns.delete(runId)
      this.state.publishingLayoutRun = run
      run.applyingResult = result
      let application: GraphEngineLayoutApplication
      try {
        application = this.applyLayoutResult(result, options)
      } catch (error) {
        this.finishLayoutError(run, error)
        throw error
      } finally {
        delete run.applyingResult
        this.state.publishingLayoutRun = null
      }

      if (run.preview) {
        const restoreOwner = run.positionOwner
        const restoreVersion = application.appliedVersion
        const restoreView = run.view
        const restoreGeometry = geometryGeneration
        const positions = restorePositions
        run.preview.applied(() => {
          assertActive(this.state)
          if (positions === null)
            throw new Error(
              'Cannot restore: a previewed node had no previous position.'
            )
          if (
            this.state.positionOwnerSequence !== restoreOwner ||
            this.store.getVersion() !== restoreVersion ||
            this.state.layoutGeometryGeneration !== restoreGeometry ||
            !isCurrentViewIdentity(
              this.state.viewRuntime.getState(),
              restoreView
            )
          )
            throw new Error(
              'Cannot restore: the source, view, geometry or position owner changed.'
            )
          this.applyLayoutResult({ positions, bounds: null })
        })
      }
      this.finishLayoutTerminal(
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
      finishPendingDestroyLifecycle(this.state)

      return Object.freeze({
        ...application,
        layoutName: run.layoutName
      })
    } catch (error) {
      if (!run.terminal) {
        this.finishLayoutError(run, error)
      }
      finishPendingDestroyLifecycle(this.state)
      throw error
    }
  }

  onLifecycle<TType extends GraphEngineLifecycleEvent['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEngineLifecycleEvent, { type: TType }>
    ) => void
  ): Unsubscribe {
    return onLifecycle(this.state, type, handler)
  }

  onAnyLifecycle(handler: GraphEngineLifecycleListener): Unsubscribe {
    return onAnyLifecycle(this.state, handler)
  }

  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe {
    assertActive(this.state)

    return trackCleanup(this.state, this.store.on(type, handler))
  }

  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe {
    assertActive(this.state)

    return trackCleanup(this.state, this.store.onAny(handler))
  }

  private createActiveLayoutRun(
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
      positionOwner: this.state.positionOwnerSequence,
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

  private cancelLayoutPreviews(reason: 'superseded' | 'cancelled'): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.preview) this.cancelLayoutRun(run, reason)
    }
  }

  private cancelActiveLayoutRuns(reason: 'superseded' | 'destroyed'): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      this.cancelLayoutRun(run, reason)
    }
  }

  private cancelLayoutRunsBefore(runId: number): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.runId < runId) {
        this.cancelLayoutRun(run, 'superseded')
      }
    }
  }

  private cancelLayoutRun(
    run: ActiveLayoutRun,
    reason: 'superseded' | 'destroyed' | 'cancelled'
  ): void {
    if (run.terminal) {
      return
    }

    try {
      this.finishLayoutTerminal(run, {
        type: 'layout:cancelled',
        runId: run.runId,
        layoutName: run.layoutName,
        snapshotVersion: run.snapshotVersion,
        reason
      })
    } finally {
      run.rejectCancellation(
        new Error(
          reason === 'superseded'
            ? 'Layout run was superseded by a newer layout run.'
            : reason === 'cancelled'
              ? 'Layout run was cancelled.'
              : 'GraphEngine has been destroyed.'
        )
      )
    }
  }

  private invalidateActiveLayoutsForGraphChange(): void {
    const currentVersion = this.snapshot().version
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.snapshotVersion !== currentVersion) {
        this.staleLayoutRun(run, currentVersion)
      }
    }
  }

  private invalidateActiveLayoutsForViewChange(): void {
    this.state.simulation?.cancel('view-changed')
    const state = this.state.viewRuntime.getState()
    const currentView =
      state.status === 'current' ? state.snapshot.view : undefined
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (
        state.status === 'stale' ||
        !sameViewIdentity(run.view, currentView)
      ) {
        this.staleLayoutRun(run, this.snapshot().version, 'view-changed')
      }
    }
  }

  private invalidateActiveLayoutsForGeometryChange(): void {
    this.state.simulation?.cancel('geometry-changed')
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.geometryGeneration !== this.state.layoutGeometryGeneration) {
        this.staleLayoutRun(run, this.snapshot().version, 'geometry-changed')
      }
    }
  }

  private clearLayoutArtifacts(): void {
    this.state.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
    this.state.renderSnapshotCache = null
  }

  private invalidateLayoutGeometry(): void {
    for (const run of [...this.state.activeLayoutRuns.values()]) {
      if (run.preview)
        this.staleLayoutRun(run, this.store.getVersion(), 'geometry-changed')
    }
    this.state.simulation?.cancel('geometry-changed')
    this.state.animation?.cancel()
    this.clearLayoutArtifacts()
    if (this.state.layoutGeometry === null) return
    this.state.layoutGeometry = null
    this.state.layoutGeometryGeneration += 1
  }

  private invalidateNodeMeasurementGeometry(): void {
    this.state.layoutGeometry = null
    this.state.layoutGeometryGeneration++
    this.clearLayoutArtifacts()
    this.invalidateActiveLayoutsForGeometryChange()
    scheduleRenderIfMounted(this.state, 'manual')
  }

  private invalidateGeometryForViewChange(
    previous: GraphViewIdentity | undefined,
    current: GraphViewIdentity | undefined
  ): void {
    if (!sameViewIdentity(previous, current)) {
      this.invalidateLayoutGeometry()
    }
  }

  private staleLayoutRun(
    run: ActiveLayoutRun,
    currentVersion = this.snapshot().version,
    reason:
      'graph-changed' | 'view-changed' | 'geometry-changed' = 'graph-changed'
  ): void {
    if (run.terminal) {
      return
    }

    try {
      this.finishLayoutTerminal(run, {
        type: 'layout:stale',
        runId: run.runId,
        layoutName: run.layoutName,
        snapshotVersion: run.snapshotVersion,
        currentVersion,
        reason
      })
    } finally {
      run.rejectCancellation(
        new Error(
          reason === 'graph-changed'
            ? 'Layout run was superseded by a graph change.'
            : reason === 'view-changed'
              ? 'Layout run was superseded by a graph view change.'
              : 'Layout run was superseded by a layout geometry change.'
        )
      )
    }
  }

  private finishLayoutError(run: ActiveLayoutRun, error: unknown): void {
    if (run.terminal) {
      return
    }

    this.finishLayoutTerminal(run, {
      type: 'layout:error',
      runId: run.runId,
      layoutName: run.layoutName,
      snapshotVersion: run.snapshotVersion,
      error
    })
  }

  private finishLayoutTerminal(
    run: ActiveLayoutRun,
    event: GraphEngineLifecycleEvent,
    abort = true
  ): void {
    if (run.terminal) return
    run.terminal = true
    this.state.activeLayoutRuns.delete(run.runId)
    const clearPreview = this.state.previewRun === run
    if (clearPreview) {
      this.state.previewRun = null
      this.state.previewPositions = null
      this.state.renderSnapshotCache = null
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
      if (clearPreview && !this.state.destroyed)
        scheduleRenderIfMounted(this.state, 'layout')
    }
    const controller = run.abortController
    delete run.abortController
    if (controller === undefined || !abort) {
      try {
        emitLifecycle(this.state, event)
      } finally {
        schedulePreview()
      }
      return
    }
    // Claim terminal state and release ownership before app-owned abort listeners.
    // A reentrant destroy must wait for this terminal before engine:destroyed.
    this.state.terminatingLayoutDepth++
    try {
      try {
        controller.abort()
      } catch (error) {
        reportLifecycleObserverError(this.state, error, event)
      } finally {
        emitLifecycle(this.state, event)
      }
    } finally {
      this.state.terminatingLayoutDepth--
      try {
        finishPendingDestroyLifecycle(this.state)
      } finally {
        schedulePreview()
      }
    }
  }
}
