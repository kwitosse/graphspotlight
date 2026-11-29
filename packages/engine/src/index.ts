import { freezeLayoutGeometrySnapshot } from '@graphspotlight/layouts'
import { DEFAULT_INTERACTION_RENDER_STATE } from '@graphspotlight/renderer'
import {
  LocalArtifactRepair,
  type LocalArtifactRepairOptions
} from './local-artifact-repair.js'
export type {
  LocalArtifactRepairOptions,
  LocalArtifactRepairReport
} from './local-artifact-repair.js'
export { LocalArtifactRepair } from './local-artifact-repair.js'
export { createLocalGroupLayoutController } from './local-group-layouts.js'
export type {
  LocalGroupLayoutPolicy,
  LocalGroupLayoutOptions,
  LocalGroupLayoutState,
  LocalGroupLayoutJob,
  LocalGroupLayoutController
} from './local-group-layouts.js'
import {
  createLayoutPreviewGate,
  type LayoutPreviewGate
} from './layout-preview.js'
export type {
  GraphLayoutPreviewHandle,
  GraphLayoutPreviewState,
  GraphLayoutPreviewStatus
} from './layout-preview.js'
import type { GraphLayoutPreviewHandle } from './layout-preview.js'
import {
  EMPTY_EVALUATED_STYLES,
  GraphStyleEvaluationError,
  equalStyleGeometry,
  evaluateStyleRules,
  normalizeStyleRules,
  type EvaluatedStyles,
  type GraphStyleRules,
  type ResolvedGraphStyleRules
} from './style-rules.js'
import {
  normalizeAdditionalLabels,
  additionalLabelReport,
  type AdditionalLabel,
  type AdditionalLabelReportEntry
} from './additional-labels.js'
export type {
  AdditionalLabel,
  AdditionalLabelReportEntry
} from './additional-labels.js'
import {
  createAnimationController,
  type GraphAnimationHandle,
  type GraphAnimationOptions
} from './animation.js'
import { createNodeDragGroup, dragGroupLimits } from './node-drag-group.js'
import { createRegionContext } from './region-context.js'
import {
  resolveGraphRegionLimits,
  worldToScreen,
  type GraphRegionContext,
  type GraphRegionCaptureStart,
  type GraphRegionLimits,
  type GraphRegionNode,
  type GraphRegionEdge
} from '@graphspotlight/renderer'
import type {
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupSession,
  GraphNodeDragGroupStart
} from '@graphspotlight/renderer'
export type {
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupSession,
  GraphNodeDragGroupStart,
  GraphNodeDragGroupState,
  GraphNodeDragGroupMove,
  GraphNodeDragGroupMember
} from '@graphspotlight/renderer'
export { createLayoutUpdateController } from './layout-updates.js'
export type {
  LayoutUpdateMode,
  LayoutUpdateLimits,
  LayoutUpdateInsertionOptions,
  LayoutUpdatePolicy,
  LayoutUpdateOptions,
  LayoutUpdateRequest,
  LayoutUpdateStatus,
  LayoutUpdateState,
  LayoutUpdateJob,
  LayoutUpdateController
} from './layout-updates.js'
import {
  createSimulationController,
  type SimulationController,
  type GraphSimulationHandle,
  type GraphSimulationOptions,
  type GraphSimulationResult,
  type GraphSimulationProgress
} from './simulation.js'
export type {
  GraphSimulationHandle,
  GraphSimulationOptions,
  GraphSimulationProgress,
  GraphSimulationResult,
  GraphSimulationStatus
} from './simulation.js'
export type {
  GraphAnimationHandle,
  GraphAnimationOptions,
  GraphAnimationResult,
  GraphAnimationScheduler
} from './animation.js'
export { GraphStyleEvaluationError } from './style-rules.js'
export type {
  NodeAppearance,
  EdgeAppearance,
  GraphStyleRule,
  NodeStyleRule,
  EdgeStyleRule,
  GraphStyleRules,
  ResolvedGraphStyleRules
} from './style-rules.js'
import {
  EMPTY_LAYOUT_ARTIFACTS,
  applyArtifactUpdates,
  validateLayoutArtifacts,
  type GraphLayoutArtifacts
} from './layout-artifacts.js'
import {
  NodeMeasurementRegistry,
  type GraphNodeMeasurement,
  type GraphNodeMeasurementOptions,
  type GraphNodeMeasurementClearOptions
} from './node-measurements.js'
import { graphExtensionCounts } from './extensions.js'
import {
  resolveEdgeAnchors,
  type GraphEdgeAnchorResolver
} from './edge-anchors.js'
import {
  readRendererDiagnostics,
  type GraphEngineDiagnostics,
  type GraphDiagnosticsReadOptions,
  type GraphRendererDiagnostics
} from './diagnostics.js'
export { createGraphDiagnostics } from './diagnostics.js'
export type {
  GraphEngineDiagnostics,
  GraphDiagnosticsReadOptions,
  GraphRendererDiagnostics,
  GraphDiagnosticReport,
  GraphDiagnosticsOptions,
  GraphDiagnosticsEntry,
  GraphDiagnosticsSnapshot,
  GraphDiagnostics,
  GraphDiagnosticsHost
} from './diagnostics.js'
export type {
  GraphNodeMeasurement,
  GraphNodeMeasurementOptions,
  GraphNodeMeasurementClearOptions
} from './node-measurements.js'
export type { GraphLayoutArtifacts } from './layout-artifacts.js'
import {
  corePackageName,
  createGraphStore,
  type GraphEvent,
  type GraphEventTarget,
  type GraphId,
  type NodePositionUpdate,
  type GraphMutationResult,
  type GraphSnapshot,
  type GraphStore,
  type InternalGraphId,
  type PackageInfo,
  type Point,
  type RawGraph,
  type Unsubscribe
} from '@graphspotlight/core'
import {
  layoutsPackageName,
  type LayoutCapabilities,
  type GraphLayout,
  type LayoutGeometrySnapshot,
  type LayoutOutputRequest,
  type LayoutRunContext,
  type LayoutResult,
  type LayoutNodePosition,
  type SimulationSource
} from '@graphspotlight/layouts'
import {
  createViewport,
  normalizeDisplayDetailOptions,
  resolveDisplayDetail,
  type DisplayDetailOptions,
  type DisplayDetailDecision,
  freezeRenderSnapshot,
  fitBounds,
  mergeInteractionRenderState,
  rendererPackageName,
  resolveEdgeStyle,
  resolveInteractionStyles,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme,
  setViewport as updateViewport,
  createViewportConstraints,
  constrainViewportToBounds,
  fitWorldRectangle,
  fitSceneExtents,
  type FitBoundsOptions,
  type SceneExtentItem,
  type GraphRenderer,
  type GraphRendererFrameCapability,
  type GraphRenderFrame,
  type InteractionRenderState,
  type InteractionRenderStateInput,
  type InteractionStyleInput,
  type PickResult,
  type RenderEdge,
  type RenderLabel,
  type RenderNode,
  type RenderSnapshot,
  type RenderThemeInput,
  type ResolvedInteractionStyleSet,
  type ResolvedTheme,
  type ScreenPoint,
  type ViewportSize,
  type ViewportPartial,
  type ViewportState,
  type ViewportConstraints,
  type WorldRectangle,
  type WorldPoint
} from '@graphspotlight/renderer'
import type {
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleEventType,
  GraphEngineLifecycleListener,
  GraphEngineLifecycleObserverErrorHandler,
  GraphEngineRenderMode,
  GraphEngineRenderReason
} from './lifecycle.js'
import {
  createBaseLayoutGeometry,
  hasCompleteNodeGeometry,
  layoutProvenanceEquals,
  rebaseLayoutGeometry,
  validateGeometryForSnapshot,
  type CreateLayoutGeometryOptions
} from './layout-geometry.js'
import {
  GraphViewRuntime,
  type GraphViewFilter,
  type GraphViewIdentity,
  type GraphViewPickResult,
  type GraphViewRefreshReason,
  type GraphViewRefreshResult,
  type GraphViewSnapshot,
  type GraphViewState
} from './view.js'
import type { GraphViewGrouping } from './grouped-view.js'
import { projectGroupedInteraction } from './semantic-interaction.js'
export { projectGroupedInteraction } from './semantic-interaction.js'
export { createSemanticZoomController } from './semantic-zoom.js'
export type {
  SemanticZoomMode,
  SemanticGroupOverride,
  SemanticZoomOptions,
  SemanticZoomState,
  SemanticZoomController
} from './semantic-zoom.js'
export { groupViewNodeId } from './grouped-view.js'
import type { GraphViewProjection } from './projection.js'
import type { GraphViewEdgeAggregation } from './edge-aggregation.js'
import type { ViewNodeProvenance, ViewEdgeProvenance } from './view.js'
export { GraphViewAggregationError } from './edge-aggregation.js'
export type {
  GraphViewEdgeAggregation,
  EdgeAggregationKeyPart,
  EdgeAggregationContext,
  EdgeAggregationSummary,
  EdgeAggregationReport
} from './edge-aggregation.js'
export { GraphViewProjectionError, projectionViewEdgeId } from './projection.js'
export type {
  GraphViewProjection,
  GraphViewProjectionReport,
  ProjectionViewEdgeProvenance
} from './projection.js'
export {
  captureSavedView,
  parseSavedView,
  restoreSavedView,
  createSavedViewHistory,
  SavedViewRestoreError
} from './saved-view.js'
export type {
  SavedViewJson,
  SavedViewFilter,
  SavedView,
  SavedViewFilterCodec,
  SavedViewEdgeAggregation,
  SavedViewEdgeAggregationCodec,
  SavedViewPresentation,
  SavedViewPresentationCodec,
  SavedViewPresentationTransaction,
  SavedViewOptions,
  SavedViewRestorePhase,
  SavedViewRestoreResult,
  SavedViewHistoryOptions,
  SavedViewRecordOptions,
  SavedViewHistory
} from './saved-view.js'
export { createGroupBackgroundLayer } from './group-layer.js'
export type {
  GraphViewGrouping,
  GraphViewGroup,
  GraphViewGroupSnapshot
} from './grouped-view.js'

export type {
  GraphEngineSimulationEvent,
  GraphEngineDestroyedEvent,
  GraphEngineLayoutCancelledEvent,
  GraphEngineLayoutCompletedEvent,
  GraphEngineLayoutErrorEvent,
  GraphEngineLayoutStaleEvent,
  GraphEngineLayoutStartedEvent,
  GraphEngineLifecycleEvent,
  GraphEngineLifecycleEventType,
  GraphEngineLifecycleListener,
  GraphEngineLifecycleObserverErrorHandler,
  GraphEngineRenderAfterEvent,
  GraphEngineRenderBeforeEvent,
  GraphEngineRenderErrorEvent,
  GraphEngineRenderMode,
  GraphEngineRenderReason,
  GraphEngineRenderScheduledEvent,
  GraphEngineViewChangedEvent,
  GraphEngineViewErrorEvent
} from './lifecycle.js'
export type { CreateLayoutGeometryOptions } from './layout-geometry.js'
export { GraphViewUnavailableError } from './view.js'
export type {
  GraphViewAdjacency,
  GraphViewAdjacencyEntry,
  GraphViewFilter,
  GraphViewFilterContext,
  GraphViewIdentity,
  GraphViewPickResult,
  GraphViewProvenance,
  GraphViewRefreshReason,
  GraphViewRefreshResult,
  GraphViewSnapshot,
  GraphViewState,
  SourceViewEdgeProvenance,
  SourceViewNodeProvenance,
  ViewNodeProvenance,
  ViewEdgeProvenance
} from './view.js'

export const enginePackageName = '@graphspotlight/engine'

export const enginePackageInfo: PackageInfo = {
  name: enginePackageName,
  area: 'engine'
}

export const enginePackageDependencies = [
  corePackageName,
  rendererPackageName,
  layoutsPackageName
] as const

export {
  GRAPHORA_COLLAPSE_ATTRIBUTE,
  collapseGroup,
  createCollapseState,
  createCollapsedGraph,
  expandGroup,
  isGroupCollapsed,
  toggleCollapsedGroup
} from './collapse.js'
export type {
  CollapseEdgeGroup,
  CollapseGroup,
  CollapseState,
  CollapseStateInput,
  CollapsedGraphOptions
} from './collapse.js'
export { createGraphPositionMemory } from './position-memory.js'
export type {
  GraphEdgeAnchorInput,
  GraphEdgeAnchorResolver,
  GraphEdgeAnchors
} from './edge-anchors.js'
export type {
  GraphPositionMemory,
  GraphPositionMemoryOptions
} from './position-memory.js'
export {
  GRAPHORA_CLUSTER_ATTRIBUTE,
  createClusteredGraph
} from './clustering.js'
export type {
  ClusterEdgeGroup,
  ClusteredGraphOptions,
  ClusterGroup
} from './clustering.js'

export type GraphEngineRenderer<
  NodeData = unknown,
  EdgeData = unknown
> = GraphRenderer<NodeData, EdgeData>

export type GraphEngineLayout<
  NodeData = unknown,
  EdgeData = unknown
> = GraphLayout<NodeData, EdgeData>

/**
 * Fit options for Engine framing. `extent: 'positions'` (default, unchanged)
 * frames node centers only; `'rendered'` frames what is drawn: node bodies
 * at their resolved size plus node labels below them, so start views never
 * cut off edge nodes or their labels.
 */
export interface GraphEngineFitOptions extends FitBoundsOptions {
  readonly extent?: 'positions' | 'rendered'
}

export interface GraphEngineLayoutOptions {
  readonly fitToView?: boolean | GraphEngineFitOptions
  readonly output?: LayoutOutputRequest
}

export interface GraphEngineLayoutAnimationOptions
  extends GraphAnimationOptions, GraphEngineLayoutOptions {
  /** Explicit starts for newly visible members, e.g. their former group center. */
  readonly fromPositions?: readonly LayoutNodePosition[]
}

export interface GraphEngineLayoutApplication {
  readonly result: LayoutResult
  readonly appliedNodeCount: number
  readonly appliedVersion: number
  readonly bounds: LayoutResult['bounds']
  readonly viewport: ViewportState
}

export interface GraphEngineLayoutRun extends GraphEngineLayoutApplication {
  readonly layoutName: string
}

export interface GraphEngineScopedLayoutOptions extends GraphEngineLayoutOptions {
  readonly expectedPositionRevision?: number
  readonly measureNodes?: Pick<CreateLayoutGeometryOptions, 'padding'>
}

export interface GraphEngineLayoutHandle {
  readonly runId: number
  readonly finished: Promise<GraphEngineLayoutRun>
  /** Invalidates only this job; never invokes foreign layout lifetime methods. */
  cancel(): void
}

export class GraphLayoutOwnershipError extends Error {
  constructor(
    readonly expected: number,
    readonly current: number
  ) {
    super('Layout position ownership changed before execution.')
    this.name = 'GraphLayoutOwnershipError'
  }
}

interface ScopedLayoutRequest {
  readonly runId: number
  cancelled: boolean
  run?: ActiveLayoutRun
  preview?: LayoutPreviewGate
}

export type GraphEngineRenderHandle = number | ReturnType<typeof setTimeout>

export interface GraphEngineRenderScheduler {
  schedule(callback: (timeMs?: number) => void): GraphEngineRenderHandle
  cancel(handle: GraphEngineRenderHandle): void
  now?(): number
}

export interface GraphEngineResizeObserver {
  observe(container: HTMLElement): void
  disconnect(): void
}

export type GraphEngineResizeObserverFactory = (
  callback: (size: ViewportSize) => void
) => GraphEngineResizeObserver | null

export interface GraphEngineOptions<NodeData = unknown, EdgeData = unknown> {
  graph?: RawGraph<NodeData, EdgeData>
  store?: GraphStore<NodeData, EdgeData>
  renderer?: GraphRenderer<NodeData, EdgeData>
  layout?: GraphEngineLayout<NodeData, EdgeData>
  viewport?: ViewportState
  viewportConstraints?: ViewportConstraints
  displayDetail?: DisplayDetailOptions
  theme?: RenderThemeInput
  styleRules?: GraphStyleRules<NodeData, EdgeData>
  additionalLabels?: readonly AdditionalLabel[]
  /** Optional explicit edge attachment points, for example semantic ports. */
  edgeAnchors?: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  interaction?: InteractionRenderStateInput
  interactionStyles?: InteractionStyleInput
  renderScheduler?: GraphEngineRenderScheduler
  resizeObserverFactory?: GraphEngineResizeObserverFactory | null
  lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler
  viewId?: string
  viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
  viewGroups?: GraphViewGrouping
  viewProjection?: GraphViewProjection
  viewEdgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData>
}

interface PendingRender {
  handle: GraphEngineRenderHandle | null
  assigned: boolean
  readonly allowFrame: boolean
  readonly reasons: Set<GraphEngineRenderReason>
}

interface ActiveLayoutRun {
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

interface QueuedLifecycleEvent {
  readonly event: GraphEngineLifecycleEvent
  readonly deliverAfterDestroy: boolean
}

/** Region coordinates belong to one exact CSS viewport. */
function sameRegionViewport(a: ViewportState, b: ViewportState): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.zoom === b.zoom &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y
  )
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

function simulationGeometryToken(snapshot: RenderSnapshot): string {
  return JSON.stringify([
    snapshot.nodes.map((node) => [
      node.key,
      node.radius,
      node.size.width,
      node.size.height,
      node.style.shape,
      node.style.visible
    ]),
    snapshot.labels.map((label) => [
      label.id,
      label.style.fontFamily,
      label.style.fontSize,
      label.style.fontWeight,
      label.style.maxWidth,
      label.style.maxLines,
      label.style.lineHeight,
      label.style.ellipsis,
      label.style.direction,
      label.style.backgroundPadding,
      label.style.visible
    ])
  ])
}

interface RenderSnapshotCache<NodeData, EdgeData> {
  readonly view: GraphViewSnapshot<NodeData, EdgeData>
  readonly viewport: ViewportState
  readonly interaction: InteractionRenderState
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
}

export class GraphEngine<
  NodeData = unknown,
  EdgeData = unknown
> implements GraphEventTarget<NodeData, EdgeData> {
  readonly store: GraphStore<NodeData, EdgeData>

  private readonly renderer?: GraphRenderer<NodeData, EdgeData>
  private readonly layout?: GraphEngineLayout<NodeData, EdgeData>
  private readonly renderScheduler: GraphEngineRenderScheduler
  private readonly resizeObserverFactory: GraphEngineResizeObserverFactory | null
  private readonly lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler
  private readonly theme: ResolvedTheme
  private styleRules: ResolvedGraphStyleRules<NodeData, EdgeData>
  private styleEvaluation: {
    view: GraphViewSnapshot<NodeData, EdgeData>
    rules: ResolvedGraphStyleRules<NodeData, EdgeData>
    result: EvaluatedStyles | GraphStyleEvaluationError
  } | null = null
  private evaluatingStyles = false
  private styleGeometryRevision = 0
  private readonly nodeMeasurements = new NodeMeasurementRegistry()
  private additionalLabels: readonly AdditionalLabel[]
  private readonly interactionStyles: ResolvedInteractionStyleSet
  private readonly viewRuntime: GraphViewRuntime<NodeData, EdgeData>
  private syntheticInteractionMembership: ReadonlyMap<string, string> = new Map<
    string,
    string
  >()
  private animation: GraphAnimationHandle | null = null
  private positionWorkCancellation = 0
  private animationPositions: ReadonlyMap<string, Point> | null = null
  private previewRun: ActiveLayoutRun | null = null
  private previewPositions: ReadonlyMap<string, Point> | null = null
  private simulation: SimulationController | null = null
  private simulationPreview = false
  private simulationPositions: ReadonlyMap<string, Point> | null = null
  private simulationCommit: {
    entered: boolean
    expected: number | null
    synthetic: boolean
    version: number
  } | null = null
  private simulationApplyingResult: LayoutResult | null = null
  private positionOwnerSequence = 0
  private nodeDragGroup: GraphNodeDragGroupSession | null = null
  private nodeDragSequence = 0
  private nodeDragViewRevision = 0
  private regionScope: GraphRegionContext | null = null
  private regionGeneration = 0
  private regionOwner = 0
  private regionBlocked = false
  private renderSnapshotCache: RenderSnapshotCache<NodeData, EdgeData> | null =
    null
  private edgeAnchors: GraphEdgeAnchorResolver<NodeData, EdgeData> | null = null
  private displayDetail: Readonly<Required<DisplayDetailOptions>>
  private displayDecision?: DisplayDetailDecision
  private readonly motionOwners = new Set<object>()
  private viewport: ViewportState
  private viewportConstraints: Readonly<ViewportConstraints> | undefined
  private viewportGeneration = 0
  private interaction: InteractionRenderState
  private readonly cleanups = new Set<Unsubscribe>()
  private readonly lifecycleListenersByType = new Map<
    GraphEngineLifecycleEventType,
    Map<GraphEngineLifecycleListener, Unsubscribe>
  >()
  private readonly anyLifecycleListeners = new Map<
    GraphEngineLifecycleListener,
    Unsubscribe
  >()
  private readonly lifecycleEventQueue: QueuedLifecycleEvent[] = []
  private dispatchingLifecycle = false
  private pendingRender: PendingRender | null = null
  private failedFrameCapability: unknown = Symbol('unfailed-renderer-frame')
  private frameCandidate: GraphRendererFrameCapability | undefined
  private handlingFrameFailure = false
  private frameGetterFailed = false
  private deferredFrameSuppressed = false
  private readonly deferredRenderReasons = new Set<GraphEngineRenderReason>()
  private resizeObserver: GraphEngineResizeObserver | null = null
  private renderSuppressionDepth = 0
  private rendering = false
  private layoutRunSequence = 0
  private layoutRequestIntent = 0
  private layoutArtifacts: GraphLayoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
  private layoutGeometry: LayoutGeometrySnapshot | null = null
  private layoutGeometryGeneration = 0
  private expectedLayoutPositionVersion: number | null = null
  private expectedDragPositionVersion: number | null = null
  private readonly activeLayoutRuns = new Map<number, ActiveLayoutRun>()
  private publishingLayoutRun: ActiveLayoutRun | null = null
  private terminatingLayoutDepth = 0
  private destroyLifecyclePending = false
  private destroyLifecycleFinished = false
  private mounted = false
  private destroyed = false
  private inspectingDiagnostics = false

  constructor(options: GraphEngineOptions<NodeData, EdgeData> = {}) {
    this.displayDetail = normalizeDisplayDetailOptions(options.displayDetail)
    this.store = options.store ?? createGraphStore(options.graph)
    this.renderer = options.renderer
    this.layout = options.layout
    this.viewportConstraints =
      options.viewportConstraints === undefined
        ? undefined
        : createViewportConstraints(options.viewportConstraints)
    this.viewport = this.constrainCamera(options.viewport ?? createViewport())
    this.theme = resolveRenderTheme(options.theme)
    this.additionalLabels = normalizeAdditionalLabels(
      options.additionalLabels ?? []
    )
    if (
      options.edgeAnchors !== undefined &&
      options.edgeAnchors !== null &&
      typeof options.edgeAnchors !== 'function'
    )
      throw new TypeError('edgeAnchors must be a function or null.')
    this.edgeAnchors = options.edgeAnchors ?? null
    this.styleRules = normalizeStyleRules(
      options.styleRules === undefined ? {} : options.styleRules
    )
    this.interaction = mergeInteractionRenderState(options.interaction)
    this.interactionStyles = resolveInteractionStyles(options.interactionStyles)
    this.renderScheduler = options.renderScheduler ?? defaultRenderScheduler
    this.lifecycleObserverErrorHandler = options.lifecycleObserverErrorHandler
    this.resizeObserverFactory =
      options.resizeObserverFactory === undefined
        ? createDefaultResizeObserver
        : options.resizeObserverFactory

    if (options.store && options.graph) {
      this.store.loadGraph(options.graph)
    }

    this.viewRuntime = new GraphViewRuntime(this.store.snapshot(), {
      viewId: options.viewId,
      filters: options.viewFilters,
      grouping: options.viewGroups,
      projection: options.viewProjection,
      edgeAggregation: options.viewEdgeAggregation
    })
    this.syntheticInteractionMembership = collectSyntheticMembership(
      this.viewRuntime.snapshot().provenance
    )

    this.trackCleanup(
      this.store.on('graph:batch-applied', (event) => {
        if (event.reasons.includes('position:update'))
          this.positionOwnerSequence++
      })
    )
    this.trackCleanup(
      this.store.on('graph:changed', (event) => {
        if (this.destroyed) {
          return
        }
        if (
          event.reason === 'position:update' &&
          event.version !== this.expectedLayoutPositionVersion &&
          event.version !== this.expectedDragPositionVersion
        )
          this.positionOwnerSequence++
        const dragErrors: unknown[] = []
        try {
          this.invalidateRegion('source-changed')
        } catch (error) {
          dragErrors.push(error)
        }
        try {
          this.nodeDragGroup?.isCurrent()
        } catch (error) {
          dragErrors.push(error)
        }
        const refresh = () => {
          if (
            event.reason !== 'position:update' ||
            event.version !== this.simulationCommit?.expected
          )
            this.simulation?.cancel('source-changed')
          this.animation?.cancel()
          if (
            (event.reason === 'load' || event.reason === 'clear') &&
            this.nodeMeasurements.clear()
          )
            this.invalidateNodeMeasurementGeometry()

          this.invalidateActiveLayoutsForGraphChange()
          if (this.destroyed) {
            return
          }
          if (event.version !== this.expectedLayoutPositionVersion) {
            this.invalidateLayoutGeometry()
          }
          if (
            this.viewRuntime.noteSourceChangeDuringEvaluation(
              this.store.getVersion()
            )
          ) {
            return
          }

          const result = this.viewRuntime.refresh(this.store.snapshot())
          this.finishViewRefresh('source', result)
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
      this.renderer?.setInvalidationHandler?.(() => {
        if (!this.destroyed) this.invalidateRender()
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
    this.assertActive()

    if (this.mounted) {
      this.unmount()
    }
    this.regionBlocked = false

    this.renderer?.mount(container)
    this.mounted = true
    this.resizeRenderer(readContainerSize(container, this.viewport))
    this.observeContainer(container)
    this.scheduleRenderIfMounted('mount')
  }

  unmount(): void {
    this.regionBlocked = true
    const wasMounted = this.mounted
    this.mounted = false
    this.nodeDragSequence++
    const errors: unknown[] = []
    try {
      this.invalidateRegion('unmounted')
    } catch (error) {
      errors.push(error)
    }
    try {
      this.nodeDragGroup?.end('unmounted')
    } catch (error) {
      errors.push(error)
    }
    this.cancelLayoutPreviews('cancelled')
    this.simulation?.cancel('unmounted')
    this.animation?.cancel()
    if (!wasMounted) {
      if (errors.length)
        throw new AggregateError(errors, 'Engine unmount cleanup failed.')
      return
    }

    for (const cleanup of [
      () => this.cancelPendingRender(),
      () => this.disconnectResizeObserver(),
      () => this.renderer?.unmount()
    ])
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    if (errors.length)
      throw new AggregateError(errors, 'Engine unmount cleanup failed.')
  }

  destroy(): void {
    if (this.destroyed) {
      return
    }

    this.regionBlocked = true
    const errors: unknown[] = []
    try {
      this.invalidateRegion('destroyed')
    } catch (error) {
      errors.push(error)
    }
    try {
      this.nodeDragGroup?.end('destroyed')
    } catch (error) {
      errors.push(error)
    }
    if (this.destroyed) {
      if (errors.length)
        throw new AggregateError(errors, 'Engine destroy cleanup failed.')
      return
    }
    this.destroyed = true
    this.simulation?.cancel('destroyed')
    this.animation?.cancel()
    this.motionOwners.clear()
    this.cancelActiveLayoutRuns('destroyed')
    this.layoutGeometry = null
    this.layoutGeometryGeneration += 1

    for (const cleanup of [...this.cleanups]) {
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    }
    this.cleanups.clear()

    const wasMounted = this.mounted
    this.mounted = false
    try {
      this.cancelPendingRender()
    } catch (error) {
      errors.push(error)
    }
    this.deferredRenderReasons.clear()
    try {
      this.disconnectResizeObserver()
    } catch (error) {
      errors.push(error)
    }
    if (wasMounted) {
      try {
        this.renderer?.unmount()
      } catch (error) {
        errors.push(error)
      }
    }
    try {
      this.renderer?.destroy?.()
    } catch (error) {
      errors.push(error)
    }
    try {
      this.renderer?.setInvalidationHandler?.(null)
    } catch (error) {
      errors.push(error)
    }
    this.viewRuntime.destroy()
    this.syntheticInteractionMembership = new Map<string, string>()
    this.styleEvaluation = null
    this.nodeMeasurements.clear()
    this.styleRules = normalizeStyleRules({})
    this.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
    this.layoutGeometry = null
    this.renderSnapshotCache = null

    if (this.publishingLayoutRun !== null || this.terminatingLayoutDepth > 0) {
      this.destroyLifecyclePending = true
    } else {
      this.finishDestroyLifecycle()
    }

    throwDestroyErrors(errors)
  }

  loadGraph(graph: RawGraph<NodeData, EdgeData>): GraphMutationResult {
    this.assertActive()

    return this.store.loadGraph(graph)
  }

  snapshot(): GraphSnapshot<NodeData, EdgeData> {
    return this.store.snapshot()
  }

  viewSnapshot(): GraphViewSnapshot<NodeData, EdgeData> {
    this.assertActive()
    return this.viewRuntime.snapshot()
  }

  getViewState(): GraphViewState<NodeData, EdgeData> {
    this.assertActive()
    return this.viewRuntime.getState()
  }

  /** Scalar inspection only; disposed view/source metadata is explicitly unavailable. */
  getDiagnostics(
    options: GraphDiagnosticsReadOptions = {}
  ): GraphEngineDiagnostics {
    const requested = options.rendererReports ?? false
    if (typeof requested !== 'boolean')
      throw new TypeError('rendererReports must be boolean')
    const read = () => {
      const source = this.destroyed ? null : this.store.snapshot()
      const state = this.destroyed ? null : this.viewRuntime.getState()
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
          mounted: this.mounted,
          destroyed: this.destroyed,
          rendering: this.rendering,
          renderPending: this.pendingRender !== null,
          activeLayouts: this.activeLayoutRuns.size,
          animation: this.animation !== null,
          simulation: this.simulation?.getStatus() ?? null,
          motionOwners: this.motionOwners.size
        }),
        extensions: graphExtensionCounts(this)
      }
    }
    let state = read()
    let renderer: GraphRendererDiagnostics = Object.freeze({
      status: 'not-requested'
    })
    if (requested) {
      if (this.destroyed) renderer = Object.freeze({ status: 'destroyed' })
      else if (this.inspectingDiagnostics)
        renderer = Object.freeze({ status: 'reentrant' })
      else {
        this.inspectingDiagnostics = true
        try {
          const before = JSON.stringify(state)
          renderer = readRendererDiagnostics(
            this.renderer,
            () => !this.destroyed && before === JSON.stringify(read())
          )
          state = read()
          if (before !== JSON.stringify(state))
            renderer = Object.freeze({ status: 'superseded' })
        } finally {
          this.inspectingDiagnostics = false
        }
      }
    }
    return Object.freeze({ ...state, renderer })
  }

  setViewFilters(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.animation?.cancel()
    const previousView = currentViewIdentity(this.viewRuntime.getState())
    const result = this.viewRuntime.setFilters(this.store.snapshot(), filters)
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  getViewConfiguration() {
    this.assertActive()
    return this.viewRuntime.getConfiguration()
  }

  setViewConfiguration(
    filters: readonly GraphViewFilter<NodeData, EdgeData>[],
    grouping: GraphViewGrouping | undefined,
    projection?: GraphViewProjection | null,
    edgeAggregation?: GraphViewEdgeAggregation<NodeData, EdgeData> | null
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    const previous = currentViewIdentity(this.viewRuntime.getState())
    const result = this.viewRuntime.setConfiguration(
      this.store.snapshot(),
      filters,
      grouping,
      projection,
      edgeAggregation
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previous, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setViewProjection(
    projection: GraphViewProjection | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    const previous = currentViewIdentity(this.viewRuntime.getState())
    const result = this.viewRuntime.setProjection(
      this.store.snapshot(),
      projection
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previous, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
      this.animation?.cancel()
    }
    this.finishViewRefresh('filters', result)
    return result
  }
  setViewEdgeAggregation(
    aggregation: GraphViewEdgeAggregation<NodeData, EdgeData> | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    const previous = currentViewIdentity(this.viewRuntime.getState()),
      result = this.viewRuntime.setEdgeAggregation(
        this.store.snapshot(),
        aggregation
      )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previous, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
      this.animation?.cancel()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setSyntheticNodePositions(
    updates: readonly NodePositionUpdate[]
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    const result = this.viewRuntime.setSyntheticPositions(
      this.store.snapshot(),
      updates
    )
    if (result.ok) {
      this.invalidateLayoutGeometry()
      this.renderSnapshotCache = null
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('source', result)
    return result
  }

  setViewGroups(
    grouping: GraphViewGrouping | undefined
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.animation?.cancel()
    const previous = this.viewRuntime.getState()
    const snapshot =
      previous.status === 'current'
        ? previous.snapshot
        : previous.lastCommittedSnapshot
    const result = this.viewRuntime.setGrouping(this.store.snapshot(), grouping)
    if (result.ok) {
      this.invalidateGeometryForViewChange(snapshot.view, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  updateViewFilter(
    id: string,
    replacement: GraphViewFilter<NodeData, EdgeData>
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.animation?.cancel()
    const previousView = currentViewIdentity(this.viewRuntime.getState())
    const result = this.viewRuntime.updateFilter(
      this.store.snapshot(),
      id,
      replacement
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  setViewFilterEnabled(
    id: string,
    enabled: boolean
  ): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.animation?.cancel()
    const previousView = currentViewIdentity(this.viewRuntime.getState())
    const result = this.viewRuntime.setFilterEnabled(
      this.store.snapshot(),
      id,
      enabled
    )
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('filters', result)
    return result
  }

  refreshView(): GraphViewRefreshResult<NodeData, EdgeData> {
    this.assertActive()
    this.animation?.cancel()
    const previousView = currentViewIdentity(this.viewRuntime.getState())
    const result = this.viewRuntime.refresh(this.store.snapshot())
    if (result.ok) {
      this.invalidateGeometryForViewChange(previousView, result.snapshot.view)
      this.invalidateActiveLayoutsForViewChange()
    }
    this.finishViewRefresh('refresh', result)
    return result
  }

  pick(point: ScreenPoint): GraphViewPickResult<NodeData, EdgeData> | null {
    this.assertActive()
    if (this.renderer === undefined || this.getViewState().status === 'stale') {
      return null
    }

    const snapshot = this.viewSnapshot()
    try {
      const picked = this.renderer.pick(
        point,
        this.createRenderSnapshot(snapshot)
      )
      return addPickProvenance(picked, snapshot)
    } catch (error) {
      if (error instanceof GraphStyleEvaluationError && !this.evaluatingStyles)
        return null
      throw error
    }
  }

  getStyleRules(): ResolvedGraphStyleRules<NodeData, EdgeData> {
    this.assertActive()
    return this.styleRules
  }

  /** Preflight a complete ordered rule configuration before publishing it. */
  setStyleRules(rules: GraphStyleRules<NodeData, EdgeData>): void {
    this.assertActive()
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot replace or refresh rules reentrantly.'
      )
    const config = normalizeStyleRules(rules)
    const snapshot = this.viewSnapshot()
    const previous =
      this.styleEvaluation?.view === snapshot &&
      !(this.styleEvaluation.result instanceof GraphStyleEvaluationError)
        ? this.styleEvaluation.result
        : this.styleRules.nodes.length === 0 &&
            this.styleRules.edges.length === 0
          ? EMPTY_EVALUATED_STYLES
          : null
    const result = this.evaluateStyles(snapshot, config)
    const sameGeometry =
      previous !== null &&
      equalStyleGeometry(snapshot, this.theme, previous, result)
    this.styleRules = config
    this.styleEvaluation = { view: snapshot, rules: config, result }
    this.renderSnapshotCache = null
    if (!sameGeometry) {
      this.styleGeometryRevision += 1
      this.invalidateLayoutGeometry()
      this.invalidateActiveLayoutsForGeometryChange()
    }
    this.publishWithRegionInvalidation('styles-changed', () => {
      this.scheduleRenderIfMounted('manual')
      this.nodeDragGroup?.end('styles-changed')
    })
  }

  /** Reevaluate pure rules after application-owned captured state changes. */
  refreshStyles(): void {
    this.setStyleRules(this.styleRules)
  }

  /** Inspect immutable runtime body measurements without source graph writes. */
  getNodeMeasurements(): readonly GraphNodeMeasurement[] {
    return this.nodeMeasurements.snapshot()
  }

  updateNodeMeasurements(
    updates: readonly GraphNodeMeasurement[],
    options: GraphNodeMeasurementOptions = {}
  ): boolean {
    this.assertActive()
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style callbacks cannot mutate node measurements.'
      )
    const state = this.viewRuntime.getState()
    if (state.status === 'stale') return false
    if (
      options.expectedSourceVersion !== undefined &&
      options.expectedSourceVersion !== this.snapshot().version
    )
      return false
    if (
      options.expectedView !== undefined &&
      !sameViewIdentity(state.snapshot.view, options.expectedView ?? undefined)
    )
      return false
    const valid = (key: string, id: GraphId) =>
      this.store.getNode(id)?.id ??
      state.snapshot.nodes.find((node) => node.key === key)?.id
    const result = this.nodeMeasurements.update(updates, valid, options)
    if (result.changed) this.invalidateNodeMeasurementGeometry()
    return result.accepted
  }

  clearNodeMeasurements(
    ids?: readonly GraphId[],
    options: GraphNodeMeasurementClearOptions = {}
  ): number {
    if (this.destroyed) return 0
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style callbacks cannot clear node measurements.'
      )
    const count = this.nodeMeasurements.clear(ids, options)
    if (count) this.invalidateNodeMeasurementGeometry()
    return count
  }

  getAdditionalLabels(): readonly AdditionalLabel[] {
    this.assertActive()
    return this.additionalLabels
  }

  getAdditionalLabelReport(): readonly AdditionalLabelReportEntry[] {
    this.assertActive()
    return additionalLabelReport(
      this.additionalLabels,
      this.snapshot(),
      this.viewSnapshot()
    )
  }

  /** Atomic presentation replacement; source data/version remain unchanged. */
  setAdditionalLabels(labels: readonly AdditionalLabel[]): void {
    this.assertActive()
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot replace additional labels reentrantly.'
      )
    const config = normalizeAdditionalLabels(labels)
    this.additionalLabels = config
    this.styleGeometryRevision += 1
    this.renderSnapshotCache = null
    const generation = this.layoutGeometryGeneration
    this.invalidateLayoutGeometry()
    if (this.layoutGeometryGeneration === generation)
      this.layoutGeometryGeneration += 1
    this.invalidateActiveLayoutsForGeometryChange()
    this.scheduleRenderIfMounted('manual')
  }

  /** Build stable fill measurements, including runtime rectangle overrides. */
  createLayoutGeometry(
    options: CreateLayoutGeometryOptions = {}
  ): LayoutGeometrySnapshot {
    this.assertActive()
    const snapshot = this.viewSnapshot()
    const styles = this.getEvaluatedStyles(snapshot)
    const geometry = createBaseLayoutGeometry(
      snapshot.view === undefined ? this.snapshot() : snapshot,
      this.theme,
      {
        ...options,
        styleRevision: options.styleRevision ?? this.styleGeometryRevision,
        metricsRevision:
          options.metricsRevision === undefined
            ? this.nodeMeasurements.revision
            : this.nodeMeasurements.revision === 0
              ? options.metricsRevision
              : JSON.stringify([
                  options.metricsRevision,
                  this.nodeMeasurements.revision
                ])
      },
      snapshot.view,
      (key) => styles.nodes.get(key)?.node,
      (key) => this.nodeMeasurements.get(key)
    )
    if (!options.measureLabels) return geometry
    const generation = this.layoutGeometryGeneration
    const measured = freezeLayoutGeometrySnapshot({
      ...geometry,
      labels: this.createArtifactRepairSnapshot().labels.map((label) => ({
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
      generation !== this.layoutGeometryGeneration ||
      JSON.stringify(current.provenance) !== JSON.stringify(geometry.provenance)
    )
      throw new Error('Label measurement was superseded reentrantly.')
    return measured
  }

  /** Explicit position-free repair, executed through the ordinary scoped layout path. */
  createLocalArtifactRepair(
    options: LocalArtifactRepairOptions = {}
  ): LocalArtifactRepair<NodeData, EdgeData> {
    this.assertActive()
    return new LocalArtifactRepair(
      () => this.createArtifactRepairSnapshot(),
      options
    )
  }

  /** Install caller-owned layout measurements for the current graph version. */
  setLayoutGeometry(geometry: LayoutGeometrySnapshot | null): void {
    this.assertActive()
    this.animation?.cancel()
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
            this.additionalLabels
          )
    if (nextGeometry !== null) {
      const nodes = new Map(nextGeometry.nodes.map((node) => [node.key, node]))
      for (const node of viewSnapshot.nodes) {
        const measurement = this.nodeMeasurements.get(node.key)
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
    this.layoutGeometry = nextGeometry
    this.layoutGeometryGeneration += 1
    this.clearLayoutArtifacts()
    this.invalidateActiveLayoutsForGeometryChange()
    this.scheduleRenderIfMounted('layout')
  }

  getLayoutArtifacts(): GraphLayoutArtifacts {
    this.assertActive()
    return this.layoutArtifacts
  }

  getLayoutGeometry(): LayoutGeometrySnapshot | null {
    this.assertActive()
    return this.layoutGeometry
  }

  getViewport(): ViewportState {
    this.assertActive()

    return this.viewport
  }

  getInteractionState(): InteractionRenderState {
    this.assertActive()

    return this.interaction
  }

  getDisplayDetail(): Readonly<Required<DisplayDetailOptions>> {
    this.assertActive()
    return this.displayDetail
  }

  /** Acquire independent display-motion ownership. Release is idempotent, including after destroy. */
  acquireMotion(reason: string): () => void {
    this.assertActive()
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style callbacks cannot acquire motion.'
      )
    if (typeof reason !== 'string' || reason.trim().length === 0)
      throw new TypeError('Motion reason must be a nonempty string.')
    const owner = {}
    const wasMoving = this.motionOwners.size > 0
    this.motionOwners.add(owner)
    try {
      if (!wasMoving) this.invalidateMotionDetail()
    } catch (error) {
      // The scheduler can throw before the caller receives its release handle.
      // Roll back only this acquisition: scheduler callbacks can acquire others.
      this.motionOwners.delete(owner)
      this.renderSnapshotCache = null
      throw error
    }
    return () => {
      if (!this.motionOwners.delete(owner) || this.destroyed) return
      if (this.motionOwners.size === 0) this.invalidateMotionDetail()
    }
  }

  private invalidateMotionDetail(): void {
    this.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  setDisplayDetail(options: DisplayDetailOptions): void {
    this.assertActive()
    const config = normalizeDisplayDetailOptions(options)
    this.displayDetail = config
    this.displayDecision = undefined
    this.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  setViewport(viewport: ViewportPartial): ViewportState {
    this.assertActive()
    this.viewportGeneration++
    this.animation?.cancel()

    const previousViewport = this.viewport
    this.viewport = this.constrainCamera(
      updateViewport(this.viewport, viewport)
    )
    // Return this publication, not a successor installed by external callbacks.
    const publishedViewport = this.viewport
    if (!sameRegionViewport(previousViewport, this.viewport))
      this.invalidateRegion('camera-changed')

    if (hasViewportSizeChanged(previousViewport, this.viewport)) {
      this.renderer?.resize({
        width: this.viewport.width,
        height: this.viewport.height
      })
    }

    this.scheduleRenderIfMounted('viewport')

    return publishedViewport
  }

  getViewportConstraints(): Readonly<ViewportConstraints> | undefined {
    this.assertActive()
    return this.viewportConstraints
  }

  setViewportConstraints(
    value: ViewportConstraints | undefined
  ): ViewportState {
    this.assertActive()
    const next =
      value === undefined ? undefined : createViewportConstraints(value)
    const viewport = next
      ? constrainViewportToBounds(this.viewport, next.panExtent)
      : this.viewport
    const owner = ++this.viewportGeneration
    this.animation?.cancel()
    this.assertActive()
    if (owner !== this.viewportGeneration)
      throw new Error('Viewport policy replacement was superseded reentrantly.')
    const previousViewport = this.viewport
    this.viewportConstraints = next
    this.viewport = viewport
    if (!sameRegionViewport(previousViewport, this.viewport))
      this.invalidateRegion('camera-changed')
    this.scheduleRenderIfMounted('viewport')
    return this.viewport
  }

  zoomToRectangle(
    rectangle: WorldRectangle,
    options: FitBoundsOptions = {}
  ): ViewportState {
    this.assertActive()
    return this.setViewport(
      fitWorldRectangle(this.viewport, rectangle, options)
    )
  }

  /** Frame the current scene; see {@link GraphEngineFitOptions}. */
  fitToView(options: GraphEngineFitOptions = {}): ViewportState {
    this.assertActive()
    validateFitOptions(options)
    return this.setViewport(this.fitViewport(this.viewport, null, options))
  }

  private fitViewport(
    viewport: ViewportState,
    result: LayoutResult | null,
    options: GraphEngineFitOptions
  ): ViewportState {
    if (options.extent !== 'rendered')
      return fitBounds(
        viewport,
        result ? result.bounds : this.viewSnapshot().bounds,
        options
      )
    const positions = new Map(
      result?.positions.map((item) => [item.key, item.position])
    )
    const render = this.createRenderSnapshot()
    const labels = new Map(
      render.labels
        .filter(
          (label) =>
            label.ownerType === 'node' && label.layoutCenter === undefined
        )
        .map((label) => [label.ownerKey, label])
    )
    const items: SceneExtentItem[] = []
    for (const node of render.nodes) {
      if (!node.style.visible) continue
      const label = labels.get(node.key)
      items.push({
        center: positions.get(node.key) ?? node.position,
        halfWidth: node.size.width / 2,
        halfHeight: node.size.height / 2,
        ...(label
          ? {
              labelBelow: estimateNodeLabelBlock(label, node.style.strokeWidth)
            }
          : {})
      })
    }
    if (items.length === 0 && result !== null)
      return fitBounds(viewport, result.bounds, options)
    return fitSceneExtents(viewport, items, options)
  }

  private fitViewportAfterLayout(
    viewport: ViewportState,
    result: LayoutResult,
    options: GraphEngineLayoutOptions
  ): ViewportState {
    if (result.positions.length === 0) return viewport
    if (options.fitToView === undefined || options.fitToView === false)
      return viewport
    const fit = options.fitToView === true ? {} : options.fitToView
    validateFitOptions(fit)
    return this.fitViewport(viewport, result, fit)
  }

  private constrainCamera(viewport: ViewportState): ViewportState {
    return this.viewportConstraints
      ? constrainViewportToBounds(viewport, this.viewportConstraints.panExtent)
      : viewport
  }

  setInteractionState(
    interaction: InteractionRenderStateInput
  ): InteractionRenderState {
    this.assertActive()

    if (
      interaction.draggingNodeId !== undefined &&
      interaction.draggingNodeId !== null &&
      this.animation !== null
    ) {
      const view = this.viewSnapshot()
      const positions = view.nodes.flatMap((node) => {
        const position = this.animationPositions?.get(node.key)
        return position === undefined
          ? []
          : [{ id: node.id, key: node.key, position }]
      })
      this.animation?.cancel()
      if (positions.length > 0)
        this.applyLayoutResult({ positions, bounds: null })
    }

    const previous = this.interaction
    const geometryBefore = this.simulation
      ? simulationGeometryToken(this.createRenderSnapshot())
      : null
    this.interaction = mergeInteractionRenderState(interaction)
    if (
      this.interaction.draggingNodeId !== null &&
      this.interaction.draggingNodeId !== previous.draggingNodeId &&
      this.previewRun === null
    ) {
      this.positionOwnerSequence++
      this.cancelActiveLayoutRuns('superseded')
    }
    if (
      geometryBefore !== null &&
      geometryBefore !== simulationGeometryToken(this.createRenderSnapshot())
    )
      this.simulation?.cancel('interaction-geometry-changed')
    if (
      previous.draggingNodeId !== null &&
      this.interaction.draggingNodeId !== previous.draggingNodeId
    )
      this.simulation?.endDrag()
    const publish = () => {
      this.scheduleRenderIfMounted('interaction')
      this.nodeDragGroup?.isCurrent()
    }
    if (
      this.regionScope !== null &&
      regionInteractionChanged(
        previous,
        this.interaction,
        this.interactionStyles
      )
    )
      this.publishWithRegionInvalidation('interaction-changed', publish)
    else publish()

    return this.interaction
  }

  resize(size: ViewportSize): ViewportState {
    this.assertActive()
    this.viewportGeneration++
    this.animation?.cancel()

    this.resizeRenderer(size)
    this.scheduleRenderIfMounted('resize')

    return this.viewport
  }

  /** Current explicit edge attachment resolver, or null for boundary clipping. */
  getEdgeAnchors(): GraphEdgeAnchorResolver<NodeData, EdgeData> | null {
    this.assertActive()
    return this.edgeAnchors
  }

  /**
   * Replace the explicit edge attachment resolver. Drawing, picking and SVG
   * export share the resulting endpoints. Pass null to restore clipping.
   */
  setEdgeAnchors(
    resolver: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  ): void {
    this.assertActive()
    if (resolver !== null && typeof resolver !== 'function')
      throw new TypeError('Edge anchor resolver must be a function or null.')
    if (resolver === this.edgeAnchors) return
    this.edgeAnchors = resolver
    this.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  invalidateRender(): void {
    this.assertActive()
    if (this.handlingFrameFailure) return
    this.renderSnapshotCache = null
    this.scheduleRenderIfMounted('manual')
  }

  render(): void {
    this.assertActive()
    if (this.handlingFrameFailure) return

    if (this.rendering) {
      return
    }

    this.renderSnapshotCache = null
    const pendingReasons = this.cancelPendingRender()
    this.renderNow('immediate', [...pendingReasons, 'manual'])
  }

  /** Animate visible positions without publishing source changes on each frame. */
  animateLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutAnimationOptions = {}
  ): GraphAnimationHandle {
    this.assertActive()
    const target = structuredClone(result)
    validateLayoutResultForView(target, this.viewSnapshot())
    validateLayoutArtifacts(target, this.viewSnapshot(), this.layoutGeometry)
    validateResultProvenance(target, this.layoutGeometry)
    validateGeometryAwareBounds(target, this.viewSnapshot())
    if (options.fromPositions !== undefined)
      validateLayoutResultForView(
        { positions: options.fromPositions, bounds: null },
        this.viewSnapshot()
      )
    const viewport = this.fitViewportAfterLayout(this.viewport, target, options)
    return this.startAnimation(target, viewport, options)
  }

  /** Animate camera focus/zoom; viewport size and zoom limits stay authoritative. */
  animateViewport(
    target: Pick<ViewportPartial, 'center' | 'zoom'>,
    options: GraphAnimationOptions = {}
  ): GraphAnimationHandle {
    this.assertActive()
    return this.startAnimation(
      null,
      updateViewport(this.viewport, target),
      options
    )
  }

  private startAnimation(
    target: LayoutResult | null,
    viewport: ViewportState,
    options: GraphEngineLayoutAnimationOptions
  ): GraphAnimationHandle {
    const cameraIntent = ++this.viewportGeneration
    viewport = this.constrainCamera(viewport)
    const owner =
      target === null
        ? this.positionOwnerSequence
        : ++this.positionOwnerSequence
    this.simulation?.cancel('animation-started')
    this.animation?.cancel()
    if (target !== null) this.cancelActiveLayoutRuns('superseded')
    this.assertActive()
    if (
      owner !== this.positionOwnerSequence ||
      cameraIntent !== this.viewportGeneration
    )
      throw new Error('Animation start was superseded reentrantly.')
    const source = this.viewSnapshot()
    const initialViewport = this.viewport
    const starts = new Map(
      source.nodes.map((node) => [node.key, node.position ?? { x: 0, y: 0 }])
    )
    for (const position of options.fromPositions ?? [])
      starts.set(position.key, { ...position.position })
    const interpolate = (a: number, b: number, progress: number): number =>
      a * (1 - progress) + b * progress
    let releaseMotion: (() => void) | undefined
    const hasMovement =
      viewport.zoom !== initialViewport.zoom ||
      viewport.center.x !== initialViewport.center.x ||
      viewport.center.y !== initialViewport.center.y ||
      target?.positions.some((position) => {
        const start = starts.get(position.key)!
        return (
          start.x !== position.position.x || start.y !== position.position.y
        )
      }) === true
    const clear = (schedule = true): void => {
      releaseMotion?.()
      releaseMotion = undefined
      if (this.animation !== controller) return
      this.animation = null
      this.animationPositions = null
      this.renderSnapshotCache = null
      this.invalidateRegion('positions-changed')
      if (!this.destroyed && schedule) this.scheduleRenderIfMounted('layout')
    }
    const controller = createAnimationController(options, {
      frame: (progress) => {
        const state = this.viewRuntime.getState()
        if (
          this.destroyed ||
          this.animation !== controller ||
          cameraIntent !== this.viewportGeneration ||
          state.status !== 'current' ||
          state.snapshot.sourceVersion !== source.sourceVersion ||
          !sameViewIdentity(state.snapshot.view, source.view)
        ) {
          controller.cancel()
          return
        }
        if (hasMovement && progress > 0 && progress < 1 && !releaseMotion)
          releaseMotion = this.acquireMotion(
            target === null ? 'camera-animation' : 'layout-animation'
          )
        if (
          this.animation !== controller ||
          cameraIntent !== this.viewportGeneration
        ) {
          const release = releaseMotion
          releaseMotion = undefined
          try {
            release?.()
          } finally {
            controller.cancel()
          }
          return
        }
        if (target !== null) {
          this.animationPositions = new Map(
            target.positions.map((position) => {
              const from = starts.get(position.key)!
              const point = Object.freeze({
                x: interpolate(from.x, position.position.x, progress),
                y: interpolate(from.y, position.position.y, progress)
              })
              validateLayoutNodePosition(point, position.id)
              return [position.key, point]
            })
          )
        }
        this.viewport = this.constrainCamera(
          updateViewport(this.viewport, {
            center: {
              x: interpolate(
                initialViewport.center.x,
                viewport.center.x,
                progress
              ),
              y: interpolate(
                initialViewport.center.y,
                viewport.center.y,
                progress
              )
            },
            zoom: interpolate(initialViewport.zoom, viewport.zoom, progress)
          })
        )
        this.renderSnapshotCache = null
        this.invalidateRegion('position-frame')
        if (this.mounted) this.render()
      },
      complete: () => {
        clear(false)
        if (target !== null) this.applyLayoutResult(target)
      },
      cancel: () => clear()
    })
    this.animation = controller
    controller.start()
    return controller
  }

  /** Start an explicit, version-guarded simulation transaction. Core stays canonical until commit. */
  startSimulation(
    source: SimulationSource<NodeData, EdgeData>,
    options: GraphSimulationOptions = {}
  ): GraphSimulationHandle {
    this.assertActive()
    if (
      !source ||
      typeof source.name !== 'string' ||
      typeof source.createSession !== 'function'
    )
      throw new TypeError('Invalid simulation source.')
    if (options.preview !== undefined && typeof options.preview !== 'boolean')
      throw new TypeError('Simulation preview must be a boolean.')
    const preview = options.preview !== false
    if (preview && (!this.mounted || !this.renderer))
      throw new Error(
        'Simulation preview requires a mounted renderer; choose preview:false for headless execution.'
      )
    const fixedIds = new Set(
      [
        ...(options.fixedNodeIds ?? []),
        ...(options.controlledNodeIds ?? [])
      ].map((id) => {
        if (
          typeof id !== 'string' &&
          (typeof id !== 'number' || !Number.isFinite(id))
        )
          throw new TypeError(
            'Simulation pin IDs must be strings or finite numbers.'
          )
        return String(id)
      })
    )
    const owner = ++this.positionOwnerSequence
    this.simulation?.cancel('superseded')
    this.animation?.cancel()
    this.cancelActiveLayoutRuns('superseded')
    this.assertActive()
    if (owner !== this.positionOwnerSequence)
      throw new Error('Simulation start was superseded reentrantly.')
    const snapshot = this.viewSnapshot()
    const fixedNodes: LayoutNodePosition[] = snapshot.nodes
      .filter((node) => fixedIds.has(node.key))
      .map((node) => {
        if (node.position === null)
          throw new Error('Fixed simulation nodes require canonical positions.')
        validateLayoutNodePosition(node.position, node.id)
        return Object.freeze({
          id: node.id,
          key: node.key,
          position: node.position
        })
      })
    const locked = new Set(fixedNodes.map((node) => node.key))
    const generation = this.layoutGeometryGeneration
    const geometry = this.layoutGeometry ?? this.createLayoutGeometry()
    const runId = ++this.layoutRunSequence
    const commitState = {
      entered: false,
      expected: null as number | null,
      synthetic: false,
      version: snapshot.sourceVersion
    }
    const readCommit = (): { committed: boolean; appliedVersion?: number } => {
      const sourcePublished =
        commitState.entered &&
        commitState.expected !== null &&
        this.store.getVersion() >= commitState.expected
      const committed = sourcePublished || commitState.synthetic
      return {
        committed,
        ...(committed
          ? {
              appliedVersion: sourcePublished
                ? commitState.expected!
                : commitState.version
            }
          : {})
      }
    }
    let releaseMotion: (() => void) | undefined
    const release = (): void => {
      const owned = releaseMotion
      releaseMotion = undefined
      owned?.()
    }
    const controller: SimulationController = createSimulationController(
      source,
      snapshot,
      { geometry, fixedNodes },
      options,
      {
        valid: () => {
          const state = this.viewRuntime.getState()
          return (
            !this.destroyed &&
            (!preview || this.mounted) &&
            this.simulation === controller &&
            this.store.getVersion() === snapshot.sourceVersion &&
            this.layoutGeometryGeneration === generation &&
            state.status === 'current' &&
            sameViewIdentity(state.snapshot.view, snapshot.view)
          )
        },
        publish: (frame, moving) => {
          if (!preview) return
          if (moving && !releaseMotion) {
            const acquired = this.acquireMotion('simulation')
            if (this.simulation !== controller) {
              acquired()
              return
            }
            releaseMotion = acquired
          }
          if (this.simulation !== controller) return
          this.simulationPositions = new Map(
            frame.positions.map((node) => [node.key, node.position])
          )
          this.renderSnapshotCache = null
          this.invalidateRegion('position-frame')
          if (this.mounted) this.render()
        },
        clear: () => {
          if (this.simulation !== controller) return
          this.simulationPositions = null
          // The shared input controller observes this ownership boundary before
          // accepting another move/up from a pointer held across stop/cancel.
          if (this.interaction.draggingNodeId !== null)
            this.interaction = mergeInteractionRenderState({
              ...this.interaction,
              draggingNodeId: null
            })
          this.renderSnapshotCache = null
          this.invalidateRegion('positions-changed')
          if (!this.destroyed) this.scheduleRenderIfMounted('layout')
        },
        releaseMotion: release,
        commitState: readCommit,
        commit: (frame) => {
          const result: LayoutResult = {
            positions: frame.positions.filter((node) => !locked.has(node.key)),
            bounds: null
          }
          this.simulationCommit = commitState
          this.simulationApplyingResult = result
          try {
            this.applyLayoutResult(result)
          } catch (error) {
            // Core observers run after publication and can prevent graph:changed.
            // Refresh from actual state; never restore the captured source snapshot.
            if (
              !this.destroyed &&
              this.viewSnapshot().sourceVersion !== this.store.getVersion()
            ) {
              this.layoutGeometry = null
              this.layoutGeometryGeneration++
              this.clearLayoutArtifacts()
              const refreshed = this.viewRuntime.refresh(this.store.snapshot())
              this.finishViewRefresh('source', refreshed)
            }
            throw error
          } finally {
            if (this.simulationCommit === commitState)
              this.simulationCommit = null
            if (this.simulationApplyingResult === result)
              this.simulationApplyingResult = null
          }
        },
        event: (type, value) => {
          const base = {
            runId,
            simulationName: source.name,
            snapshotVersion: snapshot.sourceVersion
          }
          if (type === 'started')
            this.emitLifecycle({ type: 'simulation:started', ...base })
          else if (type === 'progress')
            this.emitLifecycle({
              type: 'simulation:progress',
              ...base,
              progress: value as GraphSimulationProgress
            })
          else {
            if (this.simulation === controller) this.simulation = null
            this.nodeDragGroup?.isCurrent()
            this.emitLifecycle({
              type: 'simulation:terminal',
              ...base,
              result: value as GraphSimulationResult
            })
          }
        }
      }
    )
    this.simulationPreview = preview
    this.simulation = controller
    controller.start()
    return controller
  }

  /** Bounded CSS-center capture for the shared optional region-selection controller. */
  captureRegionSelection(
    options: { readonly limits?: GraphRegionLimits } = {}
  ): GraphRegionCaptureStart {
    this.assertActive()
    if (this.regionBlocked) return { ok: false, reason: 'unmounted' }
    const limits = resolveGraphRegionLimits(options.limits),
      owner = ++this.regionOwner
    this.regionScope?.end('replaced')
    if (this.regionOwner !== owner) return { ok: false, reason: 'superseded' }
    const generation = this.regionGeneration,
      sourceVersion = this.store.getVersion(),
      viewRevision = this.nodeDragViewRevision,
      viewport = this.viewport
    if (
      viewport.width <= 0 ||
      viewport.height <= 0 ||
      viewport.width > limits.maxSurfaceDimension ||
      viewport.height > limits.maxSurfaceDimension
    )
      return { ok: false, reason: 'surface-budget' }
    if (
      this.interaction.selectedNodeIds.length +
        this.interaction.selectedEdgeIds.length >
      limits.maxSelectionIds
    )
      return { ok: false, reason: 'selection-budget' }
    const state = this.viewRuntime.getState()
    if (
      state.status !== 'current' ||
      state.snapshot.sourceVersion !== sourceVersion
    )
      return { ok: false, reason: 'stale-view' }
    const view = this.viewSnapshot()
    if (
      view.nodes.length > limits.maxNodes ||
      view.edges.length > limits.maxEdges
    )
      return { ok: false, reason: 'capture-budget' }
    const snapshot = this.createRenderSnapshot()
    const nodes: GraphRegionNode[] = [],
      edges: GraphRegionEdge[] = [],
      keys = new Set<string>(),
      omissions: Record<string, number> = {}
    const omit = (reason: string) => {
      omissions[reason] = (omissions[reason] ?? 0) + 1
    }
    for (const [index, node] of snapshot.nodes.entries()) {
      if (!node.style.visible || node.style.opacity <= 0) {
        omit('hidden-node')
        continue
      }
      const point = worldToScreen(viewport, node.position)
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        omit('unprojectable-node')
        continue
      }
      if (
        point.x < 0 ||
        point.y < 0 ||
        point.x > viewport.width ||
        point.y > viewport.height
      ) {
        omit('outside-surface-node')
        continue
      }
      keys.add(node.key)
      nodes.push(
        Object.freeze({
          id: node.id,
          key: node.key,
          point: Object.freeze({ ...point }),
          kind:
            view.provenance.nodes[index]?.kind === 'source'
              ? 'source'
              : 'synthetic'
        })
      )
    }
    for (const [index, edge] of snapshot.edges.entries()) {
      if (
        !edge.style.visible ||
        edge.style.opacity <= 0 ||
        !keys.has(edge.sourceKey) ||
        !keys.has(edge.targetKey)
      ) {
        omit('ineligible-edge')
        continue
      }
      edges.push(
        Object.freeze({
          id: edge.id,
          key: edge.key,
          sourceKey: edge.sourceKey,
          targetKey: edge.targetKey,
          kind:
            view.provenance.edges[index]?.kind === 'source'
              ? 'source'
              : 'synthetic'
        })
      )
    }
    const viewId = view.view?.id,
      viewVersion = view.view?.version
    const valid = () =>
      !this.destroyed &&
      this.regionOwner === owner &&
      this.regionGeneration === generation &&
      this.store.getVersion() === sourceVersion &&
      this.nodeDragViewRevision === viewRevision &&
      sameRegionViewport(viewport, this.viewport) &&
      this.viewRuntime.getState().status === 'current' &&
      this.viewRuntime.snapshot().view?.id === viewId &&
      this.viewRuntime.snapshot().view?.version === viewVersion
    if (!valid()) return { ok: false, reason: 'owner-changed' }
    const context = createRegionContext(
      Object.freeze({
        viewport,
        selection: Object.freeze({
          selectedNodeIds: Object.freeze([...this.interaction.selectedNodeIds]),
          selectedEdgeIds: Object.freeze([...this.interaction.selectedEdgeIds])
        }),
        nodes: Object.freeze(nodes),
        edges: Object.freeze(edges),
        omissions: Object.freeze(omissions)
      }),
      {
        valid,
        release: (context) => {
          if (this.regionScope === context) this.regionScope = null
        }
      }
    )
    this.regionScope = context
    return { ok: true, context }
  }

  private invalidateRegion(reason: string): void {
    this.regionGeneration++
    this.regionScope?.end(reason)
  }

  private publishWithRegionInvalidation(
    reason: string,
    publish: () => void
  ): void {
    const previous = this.regionScope
    this.regionGeneration++
    const errors: unknown[] = []
    try {
      publish()
    } catch (error) {
      errors.push(error)
    }
    try {
      previous?.end(reason)
    } catch (error) {
      errors.push(error)
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1)
      throw new AggregateError(errors, 'Region publication cleanup failed.')
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  startNodeDragGroup(
    options: GraphNodeDragGroupOptions
  ): GraphNodeDragGroupStart {
    this.assertActive()
    options = { ...options }

    dragGroupLimits(options)
    if (this.simulation && !this.simulationPreview)
      return { ok: false, reason: 'simulation-preview-disabled' }
    const owner = ++this.nodeDragSequence
    this.nodeDragGroup?.end('replaced')
    const simulation = this.simulation,
      styles = this.styleRules,
      viewRevision = this.nodeDragViewRevision
    let frozen = false,
      positionOwner = this.positionOwnerSequence
    const valid = () =>
      !this.destroyed &&
      this.nodeDragSequence === owner &&
      this.simulation === simulation &&
      this.styleRules === styles &&
      this.nodeDragViewRevision === viewRevision &&
      this.positionOwnerSequence === positionOwner &&
      (!frozen ||
        (this.interaction.draggingNodeId !== null &&
          String(this.interaction.draggingNodeId) === String(options.anchorId)))
    const result = createNodeDragGroup(
      {
        snapshot: () => this.createRenderSnapshot(),
        sourceVersion: () => this.store.getVersion(),
        sourceKey: (key, index) => {
          const provenance = this.viewSnapshot().provenance.nodes[index]
          return (
            provenance?.kind === 'source' &&
            provenance.visibleKey === key &&
            this.store.getNode(key) !== undefined
          )
        },
        canDrag: (id) => this.canDragNode(id),
        selection: () => this.interaction.selectedNodeIds,
        valid,
        freeze: (anchor) => {
          this.setInteractionState({
            ...this.interaction,
            draggingNodeId: anchor
          })
          frozen = true
          positionOwner = this.positionOwnerSequence
        },
        acquire: (session) => {
          if (!valid()) return false
          this.nodeDragGroup = session
          return true
        },
        release: (session) => {
          if (this.nodeDragGroup !== session) return
          this.nodeDragGroup = null
          if (this.simulation === simulation) simulation?.endDrag()
          if (
            this.interaction.draggingNodeId !== null &&
            String(this.interaction.draggingNodeId) === String(options.anchorId)
          )
            this.setInteractionState({
              ...this.interaction,
              draggingNodeId: null
            })
        },
        publish: (members) => {
          if (!valid()) throw new Error('Drag group position owner changed.')
          if (simulation)
            return simulation.dragMany(
              members.map((member) => ({
                id: member.id,
                key: member.key,
                position: member.position
              }))
            )
          const previousExpectedDrag = this.expectedDragPositionVersion
          this.expectedDragPositionVersion = this.store.getVersion() + 1
          try {
            this.store.updateNodePositions(
              members.map((member) => ({
                id: member.id,
                position: member.position
              }))
            )
          } finally {
            this.expectedDragPositionVersion = previousExpectedDrag
          }
          return true
        }
      },
      options
    )
    if (
      !result.ok &&
      frozen &&
      this.nodeDragSequence === owner &&
      this.nodeDragGroup === null &&
      this.interaction.draggingNodeId !== null &&
      String(this.interaction.draggingNodeId) === String(options.anchorId)
    )
      this.setInteractionState({ ...this.interaction, draggingNodeId: null })
    return result
  }

  /** Input-host hook: controlled/fixed nodes are rejected before a drag begins. */
  canDragNode(id: GraphId): boolean {
    return this.simulation?.canDrag(id) ?? true
  }

  /** Shared input host writes preview while a simulation owns the position transaction. */
  updateNodePosition(id: GraphId, position: Point): void {
    this.assertActive()
    if (this.simulation) this.simulation.drag(id, position)
    else this.store.updateNodePosition(id, position)
  }

  applyLayoutResult(
    result: LayoutResult,
    options: GraphEngineLayoutOptions = {}
  ): GraphEngineLayoutApplication {
    this.assertActive()
    this.cancelLayoutPreviews('superseded')
    const ownSimulationCommit =
      this.simulationCommit !== null && this.simulationApplyingResult === result
    const ownLayout =
      this.publishingLayoutRun?.applyingResult === result
        ? this.publishingLayoutRun
        : null
    if (ownLayout) delete ownLayout.applyingResult
    this.simulationApplyingResult = null
    const owner =
      ownSimulationCommit || ownLayout !== null
        ? this.positionOwnerSequence
        : ++this.positionOwnerSequence
    if (ownLayout && (ownLayout.terminal || ownLayout.positionOwner !== owner))
      throw new Error('Layout publication lost position ownership.')
    if (!ownSimulationCommit) this.simulation?.cancel('layout-applied')
    this.animation?.cancel()
    this.assertActive()
    if (owner !== this.positionOwnerSequence)
      throw new Error('Layout application was superseded reentrantly.')
    const snapshotBefore = this.viewSnapshot()
    const geometryBefore = this.layoutGeometry
    const geometryGeneration = this.layoutGeometryGeneration
    validateLayoutResultForView(result, snapshotBefore)
    const artifactUpdates = validateLayoutArtifacts(
      result,
      snapshotBefore,
      geometryBefore
    )
    validateResultProvenance(result, geometryBefore)
    validateGeometryAwareBounds(result, snapshotBefore)
    const nextViewport = this.fitViewportAfterLayout(
      this.viewport,
      result,
      options
    )

    let appliedVersion = snapshotBefore.version
    const previousExpectedPositionVersion = this.expectedLayoutPositionVersion
    this.publishWithRegionInvalidation('layout-published', () => {
      this.renderSuppressionDepth += 1
      this.viewportGeneration++
      this.viewport = this.constrainCamera(nextViewport)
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
        this.expectedLayoutPositionVersion =
          sourcePositions.length === 0 ? null : snapshotBefore.version + 1
        if (ownSimulationCommit && this.simulationCommit !== null) {
          this.simulationCommit.expected = this.expectedLayoutPositionVersion
          this.simulationCommit.version = snapshotBefore.version
        }
        this.viewRuntime.applySyntheticPositions(syntheticPositions)
        if (ownSimulationCommit && this.simulationCommit !== null) {
          this.simulationCommit.synthetic = syntheticPositions.length > 0
          this.simulationCommit.entered = sourcePositions.length > 0
        }
        if (owner !== this.positionOwnerSequence || ownLayout?.terminal)
          throw new Error('Layout publication was superseded before commit.')
        if (ownLayout) ownLayout.commitEntered = true
        appliedVersion = this.store.updateNodePositions(sourcePositions).version
        if (sourcePositions.length === 0 && syntheticPositions.length > 0) {
          const refreshed = this.viewRuntime.refresh(this.store.snapshot())
          this.finishViewRefresh('source', refreshed)
        }

        if (
          geometryBefore !== null &&
          owner === this.positionOwnerSequence &&
          !this.destroyed &&
          this.snapshot().version === appliedVersion &&
          this.layoutGeometryGeneration === geometryGeneration &&
          this.layoutGeometry === geometryBefore &&
          isCurrentViewIdentity(
            this.viewRuntime.getState(),
            snapshotBefore.view
          )
        ) {
          this.layoutGeometry =
            result.positions.length > 0
              ? rebaseLayoutGeometry(geometryBefore, appliedVersion)
              : geometryBefore
          this.layoutArtifacts = applyArtifactUpdates(
            this.layoutArtifacts,
            artifactUpdates,
            this.layoutGeometry.provenance
          )
          this.renderSnapshotCache = null
        } else if (
          geometryBefore !== null &&
          owner === this.positionOwnerSequence &&
          this.layoutGeometry === geometryBefore &&
          !isCurrentViewIdentity(
            this.viewRuntime.getState(),
            snapshotBefore.view
          )
        ) {
          this.invalidateLayoutGeometry()
        }
      } finally {
        this.expectedLayoutPositionVersion = previousExpectedPositionVersion
        this.renderSuppressionDepth -= 1
        if (this.renderSuppressionDepth === 0) this.flushDeferredRenderReasons()
      }

      this.scheduleRenderIfMounted('layout')
    })

    return Object.freeze({
      result,
      appliedNodeCount: result.positions.length,
      appliedVersion,
      bounds: result.bounds,
      viewport: this.viewport
    })
  }

  async runLayout(
    options: GraphEngineLayoutOptions = {}
  ): Promise<GraphEngineLayoutRun | null> {
    return this.executeLayout(this.layout, options)
  }

  /** Scalar ownership stamp; also safe to inspect after destruction. */
  getPositionRevision(): number {
    return this.positionOwnerSequence
  }

  /** Cancel only this Engine's current jobs; canonical publications remain. */
  cancelPositionWork(): number {
    this.assertActive()
    this.positionWorkCancellation++
    const owner = ++this.positionOwnerSequence
    const layoutIntent = this.layoutRequestIntent
    const runs = [...this.activeLayoutRuns.values()]
    const simulation = this.simulation
    const animation = this.animation
    const errors: unknown[] = []
    const attempt = (cleanup: () => void) => {
      try {
        cleanup()
      } catch (error) {
        errors.push(error)
      }
    }
    // Capture before callbacks: a reentrant successor never joins this cleanup.
    for (const run of runs) {
      if (!run.commitEntered)
        attempt(() => this.cancelLayoutRun(run, 'cancelled'))
    }
    attempt(() => simulation?.cancel('superseded'))
    attempt(() => animation?.cancel())
    if (errors.length)
      throw new AggregateError(errors, 'Position work cancellation failed.')
    this.assertActive()
    if (this.positionOwnerSequence !== owner)
      throw new GraphLayoutOwnershipError(owner, this.positionOwnerSequence)
    if (this.layoutRequestIntent !== layoutIntent)
      throw new Error(
        'Position work cancellation was superseded by a newer layout request.'
      )
    return owner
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
    this.assertActive()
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
    if (fit) fitBounds(this.viewport, null, fit === true ? {} : fit)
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
    if (expected !== undefined && expected !== this.positionOwnerSequence)
      throw new GraphLayoutOwnershipError(expected, this.positionOwnerSequence)
    const request: ScopedLayoutRequest = {
      runId: ++this.layoutRunSequence,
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
          if (binding.engine.positionOwnerSequence === run.positionOwner)
            binding.engine.positionOwnerSequence++
        } else binding.engine.cancelLayoutRun(run, 'cancelled')
      }
    })
  }

  private async executeLayout(
    layout: GraphEngineLayout<NodeData, EdgeData> | undefined,
    options: GraphEngineScopedLayoutOptions,
    request?: ScopedLayoutRequest
  ): Promise<GraphEngineLayoutRun | null> {
    this.layoutRequestIntent++
    const cancellation = this.positionWorkCancellation
    if (this.dispatchingLifecycle) {
      await Promise.resolve()
    }
    this.assertActive()
    if (cancellation !== this.positionWorkCancellation)
      throw new Error('Layout run was cancelled before execution.')
    if (request?.cancelled)
      throw new Error('Layout run was cancelled before execution.')
    if (request && request.runId !== this.layoutRunSequence)
      throw new Error('Layout run was superseded before execution.')
    if (
      options.expectedPositionRevision !== undefined &&
      options.expectedPositionRevision !== this.positionOwnerSequence
    )
      throw new GraphLayoutOwnershipError(
        options.expectedPositionRevision,
        this.positionOwnerSequence
      )
    const owner = ++this.positionOwnerSequence
    this.simulation?.cancel('layout-started')
    this.animation?.cancel()
    this.assertActive()
    if (owner !== this.positionOwnerSequence)
      throw new Error('Layout start was superseded reentrantly.')

    if (!layout) {
      return null
    }

    const runId = request?.runId ?? (this.layoutRunSequence += 1)
    if (request) {
      this.cancelLayoutRunsBefore(runId)
      if (owner !== this.positionOwnerSequence)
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
      const before = this.layoutGeometryGeneration
      const measured = this.createLayoutGeometry(options.measureNodes)
      if (
        owner !== this.positionOwnerSequence ||
        snapshotVersion !== this.store.getVersion() ||
        before !== this.layoutGeometryGeneration ||
        !isCurrentViewIdentity(this.viewRuntime.getState(), snapshot.view)
      )
        throw new Error('Layout measurement was superseded reentrantly.')
      this.setLayoutGeometry(measured)
      if (owner !== this.positionOwnerSequence)
        throw new Error(
          'Layout measurement installation was superseded reentrantly.'
        )
    }
    if (
      this.nodeMeasurements.size &&
      this.layoutGeometry === null &&
      (nodeGeometryCapability !== 'ignored' || wantsArtifacts)
    )
      this.setLayoutGeometry(this.createLayoutGeometry())
    const geometry =
      nodeGeometryCapability === 'ignored' && !wantsArtifacts
        ? undefined
        : this.layoutGeometry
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
    if (owner !== this.positionOwnerSequence)
      throw new Error('Layout preparation was superseded reentrantly.')
    const geometryGeneration = this.layoutGeometryGeneration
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
    this.activeLayoutRuns.set(runId, run)
    try {
      this.emitLifecycle({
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
      const current = this.viewRuntime.getState()
      if (snapshotVersion !== this.store.getVersion()) this.staleLayoutRun(run)
      else if (
        current.status === 'stale' ||
        !sameViewIdentity(current.snapshot.view, snapshot.view)
      )
        this.staleLayoutRun(run, this.store.getVersion(), 'view-changed')
      else if (this.layoutGeometryGeneration !== geometryGeneration)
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
      if (!run.terminal && owner !== this.positionOwnerSequence)
        this.cancelLayoutRun(run, 'superseded')

      if (run.terminal) {
        return run.cancellation
      }

      if (this.destroyed) {
        this.cancelLayoutRun(run, 'destroyed')
        return run.cancellation
      }

      if (this.snapshot().version !== snapshotVersion) {
        this.staleLayoutRun(run)
        return run.cancellation
      }
      if (this.layoutGeometryGeneration !== geometryGeneration) {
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

      const currentView = this.viewRuntime.getState()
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
        validateLayoutArtifacts(result, snapshot, this.layoutGeometry)
        validateResultProvenance(result, this.layoutGeometry)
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
        this.previewRun = run
        this.previewPositions = new Map(
          result.positions.map((p) => [p.key, Object.freeze({ ...p.position })])
        )
        this.renderSnapshotCache = null
        this.invalidateRegion('positions-changed')
        if (run.terminal || this.positionOwnerSequence !== owner) {
          if (!run.terminal) this.cancelLayoutRun(run, 'superseded')
          return run.cancellation
        }
        run.preview.present(snapshotVersion, result.positions, snapshot.view)
        this.scheduleRenderIfMounted('layout')
        await Promise.race([run.preview.decision, run.cancellation])
        this.assertActive()
        if (
          run.terminal ||
          this.positionOwnerSequence !== owner ||
          this.store.getVersion() !== snapshotVersion ||
          this.layoutGeometryGeneration !== geometryGeneration ||
          !isCurrentViewIdentity(this.viewRuntime.getState(), run.view)
        ) {
          if (!run.terminal) this.cancelLayoutRun(run, 'superseded')
          return run.cancellation
        }
      }

      // This is the commit boundary. Core position events occur inside the
      // publication below and describe an already-applied atomic update.
      this.activeLayoutRuns.delete(runId)
      this.publishingLayoutRun = run
      run.applyingResult = result
      let application: GraphEngineLayoutApplication
      try {
        application = this.applyLayoutResult(result, options)
      } catch (error) {
        this.finishLayoutError(run, error)
        throw error
      } finally {
        delete run.applyingResult
        this.publishingLayoutRun = null
      }

      if (run.preview) {
        const restoreOwner = run.positionOwner
        const restoreVersion = application.appliedVersion
        const restoreView = run.view
        const restoreGeometry = geometryGeneration
        const positions = restorePositions
        run.preview.applied(() => {
          this.assertActive()
          if (positions === null)
            throw new Error(
              'Cannot restore: a previewed node had no previous position.'
            )
          if (
            this.positionOwnerSequence !== restoreOwner ||
            this.store.getVersion() !== restoreVersion ||
            this.layoutGeometryGeneration !== restoreGeometry ||
            !isCurrentViewIdentity(this.viewRuntime.getState(), restoreView)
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
      this.finishPendingDestroyLifecycle()

      return Object.freeze({
        ...application,
        layoutName: run.layoutName
      })
    } catch (error) {
      if (!run.terminal) {
        this.finishLayoutError(run, error)
      }
      this.finishPendingDestroyLifecycle()
      throw error
    }
  }

  onLifecycle<TType extends GraphEngineLifecycleEvent['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEngineLifecycleEvent, { type: TType }>
    ) => void
  ): Unsubscribe {
    this.assertActive()
    const listeners = this.lifecycleListenersByType.get(type) ?? new Map()
    const listener = handler as GraphEngineLifecycleListener
    this.lifecycleListenersByType.set(type, listeners)
    return subscribeLifecycle(listeners, listener, () => {
      if (listeners.size === 0) this.lifecycleListenersByType.delete(type)
    })
  }

  onAnyLifecycle(handler: GraphEngineLifecycleListener): Unsubscribe {
    this.assertActive()
    return subscribeLifecycle(this.anyLifecycleListeners, handler)
  }

  on<TType extends GraphEvent<NodeData, EdgeData>['type']>(
    type: TType,
    handler: (
      event: Extract<GraphEvent<NodeData, EdgeData>, { type: TType }>
    ) => void
  ): Unsubscribe {
    this.assertActive()

    return this.trackCleanup(this.store.on(type, handler))
  }

  onAny(handler: (event: GraphEvent<NodeData, EdgeData>) => void): Unsubscribe {
    this.assertActive()

    return this.trackCleanup(this.store.onAny(handler))
  }

  private finishViewRefresh(
    reason: GraphViewRefreshReason,
    result: GraphViewRefreshResult<NodeData, EdgeData>
  ): void {
    if (result.ok && !this.isCurrentViewSnapshot(result.snapshot)) {
      this.finishViewRefreshBody(reason, result)
      return
    }
    this.publishWithRegionInvalidation('view-changed', () =>
      this.finishViewRefreshBody(reason, result)
    )
  }

  private finishViewRefreshBody(
    reason: GraphViewRefreshReason,
    result: GraphViewRefreshResult<NodeData, EdgeData>
  ): void {
    if (result.ok) {
      if (this.destroyed) return
      const current = this.isCurrentViewSnapshot(result.snapshot)
      if (current && reason !== 'source') this.nodeDragViewRevision++
      if (current && this.nodeMeasurements.size) {
        const validMeasurementKeys = new Set(
          [...this.snapshot().nodes, ...result.snapshot.nodes].map(
            (node) => node.key
          )
        )
        if (this.nodeMeasurements.prune(validMeasurementKeys))
          this.invalidateNodeMeasurementGeometry()
      }
      // Layout terminal observers can publish a newer view or destroy the
      // engine before this refresh reaches its interaction bookkeeping.
      if (this.isCurrentViewSnapshot(result.snapshot))
        this.reconcileSyntheticInteraction(result.snapshot)
      if (this.destroyed) return
      if (reason !== 'source' || result.snapshot.view !== undefined) {
        this.emitLifecycle({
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
      if (!this.isCurrentViewSnapshot(result.snapshot)) return
      this.scheduleRenderIfMounted(
        result.snapshot.view === undefined ? 'graph' : 'view'
      )
      if (reason !== 'source' && this.isCurrentViewSnapshot(result.snapshot))
        this.nodeDragGroup?.end('view-changed')
      return
    }

    if (reason !== 'source') this.nodeDragViewRevision++
    this.emitLifecycle({
      type: 'view:error',
      reason,
      attemptedSourceVersion: result.attemptedSourceVersion,
      lastCommittedSourceVersion: result.lastCommittedSnapshot.sourceVersion,
      error: result.error
    })
    if (this.destroyed) {
      return
    }
    if (this.viewRuntime.getState().status === 'stale') {
      this.cancelPendingRender()
      this.deferredRenderReasons.clear()
    }
    if (reason !== 'source') this.nodeDragGroup?.end('view-changed')
  }

  private isCurrentViewSnapshot(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>
  ): boolean {
    if (this.destroyed) return false
    const state = this.viewRuntime.getState()
    return state.status === 'current' && state.snapshot === snapshot
  }

  private reconcileSyntheticInteraction(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>
  ): void {
    const previous = this.syntheticInteractionMembership
    const next = collectSyntheticMembership(snapshot.provenance)
    const keep = (id: GraphId | null): boolean =>
      id === null ||
      !previous.has(String(id)) ||
      previous.get(String(id)) === next.get(String(id))
    this.syntheticInteractionMembership = next
    if (
      [
        ...this.interaction.selectedNodeIds,
        ...this.interaction.selectedEdgeIds,
        ...this.interaction.highlightedNodeIds,
        ...this.interaction.highlightedEdgeIds,
        this.interaction.focusedNodeId,
        this.interaction.focusedEdgeId,
        this.interaction.hoveredNodeId,
        this.interaction.hoveredEdgeId,
        this.interaction.draggingNodeId
      ].some((id) => !keep(id))
    )
      this.interaction = mergeInteractionRenderState({
        ...this.interaction,
        selectedNodeIds: this.interaction.selectedNodeIds.filter(keep),
        selectedEdgeIds: this.interaction.selectedEdgeIds.filter(keep),
        highlightedNodeIds: this.interaction.highlightedNodeIds.filter(keep),
        highlightedEdgeIds: this.interaction.highlightedEdgeIds.filter(keep),
        focusedNodeId: keep(this.interaction.focusedNodeId)
          ? this.interaction.focusedNodeId
          : null,
        focusedEdgeId: keep(this.interaction.focusedEdgeId)
          ? this.interaction.focusedEdgeId
          : null,
        hoveredNodeId: keep(this.interaction.hoveredNodeId)
          ? this.interaction.hoveredNodeId
          : null,
        hoveredEdgeId: keep(this.interaction.hoveredEdgeId)
          ? this.interaction.hoveredEdgeId
          : null,
        draggingNodeId: keep(this.interaction.draggingNodeId)
          ? this.interaction.draggingNodeId
          : null
      })
  }

  private trackCleanup(cleanup: Unsubscribe): Unsubscribe {
    const unsubscribe = unsubscribeOnce(() => {
      this.cleanups.delete(unsubscribe)
      cleanup()
    })
    this.cleanups.add(unsubscribe)
    return unsubscribe
  }

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error('GraphEngine has been destroyed.')
    }
  }

  private rendererFrameCapability(): GraphRendererFrameCapability | undefined {
    if (this.frameGetterFailed) return undefined
    this.frameCandidate = undefined
    let capability: GraphRendererFrameCapability | undefined
    try {
      capability = this.renderer?.frame
    } catch (error) {
      this.frameGetterFailed = true
      throw error
    }
    this.frameCandidate = capability
    if (capability === undefined || capability === this.failedFrameCapability)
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

  private failRendererFrame(
    error: unknown,
    capability: GraphRendererFrameCapability | undefined
  ): void {
    if (capability !== undefined && this.failedFrameCapability === capability)
      return
    if (capability !== undefined) this.failedFrameCapability = capability
    const previous = this.handlingFrameFailure
    this.handlingFrameFailure = true
    this.deferredRenderReasons.delete('renderer-frame')
    try {
      if (capability && typeof capability.onError === 'function')
        capability.onError(error)
    } catch {
      // Preserve the first scheduling/paint failure if the failure hook throws.
    } finally {
      this.handlingFrameFailure = previous
    }
  }

  private scheduleRenderIfMounted(
    reason: GraphEngineRenderReason,
    allowFrame = true
  ): void {
    if (this.rendering || this.renderSuppressionDepth > 0) {
      this.deferredRenderReasons.add(reason)
      if (this.handlingFrameFailure || !allowFrame)
        this.deferredFrameSuppressed = true
      return
    }

    if (this.destroyed || !this.mounted || this.renderer === undefined) {
      return
    }

    if (this.pendingRender !== null) {
      this.pendingRender.reasons.add(reason)
      return
    }

    const pending: PendingRender = {
      handle: null,
      assigned: false,
      allowFrame: allowFrame && !this.handlingFrameFailure,
      reasons: new Set([reason])
    }
    this.pendingRender = pending
    let capability: GraphRendererFrameCapability | undefined
    let requesting = true,
      synchronous = false
    try {
      capability = pending.allowFrame
        ? this.rendererFrameCapability()
        : undefined
      pending.handle = this.renderScheduler.schedule((timeMs) => {
        if (requesting && capability !== undefined) {
          synchronous = true
          return
        }
        if (this.pendingRender !== pending) {
          return
        }

        this.pendingRender = null

        if (this.destroyed || !this.mounted) {
          return
        }

        let frame: GraphRenderFrame | undefined
        try {
          if (pending.allowFrame && capability !== undefined) {
            const time =
              timeMs === undefined
                ? this.renderScheduler.now
                  ? this.renderScheduler.now()
                  : typeof performance !== 'undefined'
                    ? performance.now()
                    : Date.now()
                : timeMs
            if (typeof time !== 'number' || !Number.isFinite(time))
              throw new TypeError('Renderer frame clock must be finite.')
            frame = Object.freeze({ timeMs: time })
          }
          this.renderNow(
            'scheduled',
            [...pending.reasons],
            frame,
            pending.allowFrame
          )
        } catch (error) {
          this.failRendererFrame(error, capability)
          throw error
        }
      })
      pending.assigned = true
      requesting = false
      if (synchronous) {
        if (this.pendingRender === pending) this.pendingRender = null
        try {
          this.renderScheduler.cancel(pending.handle)
        } catch {
          /* The synchronous-callback violation remains the primary failure. */
        }
        throw new TypeError(
          'Renderer frame scheduler callbacks must be asynchronous.'
        )
      }
    } catch (error) {
      requesting = false
      if (this.pendingRender === pending) {
        this.pendingRender = null
      }
      this.failRendererFrame(error, capability ?? this.frameCandidate)
      throw error
    }
    this.emitLifecycle({
      type: 'render:scheduled',
      reason,
      snapshotVersion: this.snapshot().version
    })
  }

  private cancelPendingRender(): readonly GraphEngineRenderReason[] {
    if (this.pendingRender === null) {
      return []
    }

    const pending = this.pendingRender
    this.pendingRender = null
    if (pending.assigned) {
      try {
        this.renderScheduler.cancel(pending.handle as GraphEngineRenderHandle)
      } catch (error) {
        let capability: GraphRendererFrameCapability | undefined
        try {
          capability = this.rendererFrameCapability()
        } catch {
          /* Capability failure cannot replace the original cancellation error. */
        }
        this.failRendererFrame(error, capability)
        throw error
      }
    }

    return [...pending.reasons]
  }

  private renderNow(
    mode: GraphEngineRenderMode,
    reasons: readonly GraphEngineRenderReason[],
    frame?: GraphRenderFrame,
    allowFrame = true
  ): void {
    if (this.renderer === undefined) {
      return
    }

    const renderReasons = Object.freeze([...new Set(reasons)])
    const snapshotVersion = this.snapshot().version
    const mountedAtStart = this.mounted
    const animationAtStart = this.animation
    const simulationAtStart = this.simulation
    let capability: GraphRendererFrameCapability | undefined
    this.rendering = true
    let frameFailed = false
    try {
      // Preserve the lifecycle boundary that verifies source snapshot access
      // before deriving renderer state.
      this.snapshot()
      const snapshot = this.createRenderSnapshot()
      this.emitLifecycle({
        type: 'render:before',
        mode,
        reasons: renderReasons,
        snapshotVersion
      })

      if (this.destroyed || (mountedAtStart && !this.mounted)) {
        return
      }
      if (animationAtStart !== null && animationAtStart !== this.animation)
        return
      if (simulationAtStart !== null && simulationAtStart !== this.simulation)
        return

      capability = allowFrame ? this.rendererFrameCapability() : undefined
      if (frame !== undefined && capability !== undefined)
        this.renderer.render(snapshot, frame)
      else this.renderer.render(snapshot)

      if (this.destroyed) {
        return
      }

      this.emitLifecycle({
        type: 'render:after',
        mode,
        reasons: renderReasons,
        snapshotVersion
      })
      if (
        allowFrame &&
        capability !== undefined &&
        this.mounted &&
        !this.destroyed &&
        this.renderer.frame === capability
      ) {
        const demand = capability.needsFrame()
        if (typeof demand !== 'boolean')
          throw new TypeError(
            'Renderer frame demand must return a boolean synchronously.'
          )
        if (demand) {
          if (
            this.renderScheduler === defaultRenderScheduler &&
            typeof globalThis.requestAnimationFrame !== 'function'
          )
            throw new Error(
              'Continuous renderer frames require a browser frame clock or an injected scheduler.'
            )
          this.scheduleRenderIfMounted('renderer-frame')
        }
      }
    } catch (error) {
      frameFailed = true
      this.failRendererFrame(error, capability ?? this.frameCandidate)
      if (!this.destroyed) {
        try {
          this.emitLifecycle({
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
      this.finishRendererFrame(frameFailed)
    }
  }

  private finishRendererFrame(failed: boolean): void {
    this.rendering = false
    if (!failed) {
      this.flushDeferredRenderReasons()
      return
    }
    try {
      this.flushDeferredRenderReasons()
    } catch {
      /* Preserve the first failure after cleaning the owned scheduling slot. */
    }
  }

  private flushDeferredRenderReasons(): void {
    if (this.rendering || this.renderSuppressionDepth > 0) {
      return
    }

    const deferredReasons = [...this.deferredRenderReasons]
    const allowFrame = !this.deferredFrameSuppressed
    this.deferredFrameSuppressed = false
    this.deferredRenderReasons.clear()
    for (const reason of deferredReasons) {
      this.scheduleRenderIfMounted(reason, allowFrame)
    }
  }

  private resizeRenderer(size: ViewportSize): void {
    const previousViewport = this.viewport
    this.viewportGeneration++
    this.viewport = this.constrainCamera(updateViewport(this.viewport, size))
    if (!sameRegionViewport(previousViewport, this.viewport))
      this.invalidateRegion('camera-changed')
    this.renderer?.resize({
      width: this.viewport.width,
      height: this.viewport.height
    })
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
      positionOwner: this.positionOwnerSequence,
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
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.preview) this.cancelLayoutRun(run, reason)
    }
  }

  private cancelActiveLayoutRuns(reason: 'superseded' | 'destroyed'): void {
    for (const run of [...this.activeLayoutRuns.values()]) {
      this.cancelLayoutRun(run, reason)
    }
  }

  private cancelLayoutRunsBefore(runId: number): void {
    for (const run of [...this.activeLayoutRuns.values()]) {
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
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.snapshotVersion !== currentVersion) {
        this.staleLayoutRun(run, currentVersion)
      }
    }
  }

  private invalidateActiveLayoutsForViewChange(): void {
    this.simulation?.cancel('view-changed')
    const state = this.viewRuntime.getState()
    const currentView =
      state.status === 'current' ? state.snapshot.view : undefined
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (
        state.status === 'stale' ||
        !sameViewIdentity(run.view, currentView)
      ) {
        this.staleLayoutRun(run, this.snapshot().version, 'view-changed')
      }
    }
  }

  private invalidateActiveLayoutsForGeometryChange(): void {
    this.simulation?.cancel('geometry-changed')
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.geometryGeneration !== this.layoutGeometryGeneration) {
        this.staleLayoutRun(run, this.snapshot().version, 'geometry-changed')
      }
    }
  }

  private clearLayoutArtifacts(): void {
    this.layoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
    this.renderSnapshotCache = null
  }

  private invalidateLayoutGeometry(): void {
    for (const run of [...this.activeLayoutRuns.values()]) {
      if (run.preview)
        this.staleLayoutRun(run, this.store.getVersion(), 'geometry-changed')
    }
    this.simulation?.cancel('geometry-changed')
    this.animation?.cancel()
    this.clearLayoutArtifacts()
    if (this.layoutGeometry === null) return
    this.layoutGeometry = null
    this.layoutGeometryGeneration += 1
  }

  private invalidateNodeMeasurementGeometry(): void {
    this.layoutGeometry = null
    this.layoutGeometryGeneration++
    this.clearLayoutArtifacts()
    this.invalidateActiveLayoutsForGeometryChange()
    this.scheduleRenderIfMounted('manual')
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
    this.activeLayoutRuns.delete(run.runId)
    const clearPreview = this.previewRun === run
    if (clearPreview) {
      this.previewRun = null
      this.previewPositions = null
      this.renderSnapshotCache = null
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
      if (clearPreview && !this.destroyed)
        this.scheduleRenderIfMounted('layout')
    }
    const controller = run.abortController
    delete run.abortController
    if (controller === undefined || !abort) {
      try {
        this.emitLifecycle(event)
      } finally {
        schedulePreview()
      }
      return
    }
    // Claim terminal state and release ownership before app-owned abort listeners.
    // A reentrant destroy must wait for this terminal before engine:destroyed.
    this.terminatingLayoutDepth++
    try {
      try {
        controller.abort()
      } catch (error) {
        this.reportLifecycleObserverError(error, event)
      } finally {
        this.emitLifecycle(event)
      }
    } finally {
      this.terminatingLayoutDepth--
      try {
        this.finishPendingDestroyLifecycle()
      } finally {
        schedulePreview()
      }
    }
  }

  private emitLifecycle(event: GraphEngineLifecycleEvent): void {
    const frozenEvent = Object.freeze(event) as GraphEngineLifecycleEvent
    this.lifecycleEventQueue.push({
      event: frozenEvent,
      deliverAfterDestroy: this.destroyed
    })
    if (this.dispatchingLifecycle) {
      return
    }

    this.dispatchingLifecycle = true
    try {
      while (this.lifecycleEventQueue.length > 0) {
        const queued = this.lifecycleEventQueue.shift()
        if (queued === undefined) {
          break
        }
        const listeners = this.lifecycleListenersByType.get(queued.event.type)

        for (const listener of [
          ...(listeners?.keys() ?? []),
          ...this.anyLifecycleListeners.keys()
        ]) {
          try {
            listener(queued.event)
          } catch (error) {
            this.reportLifecycleObserverError(error, queued.event)
          }

          if (this.destroyLifecycleFinished && !queued.deliverAfterDestroy) {
            break
          }
        }

        if (queued.event.type === 'engine:destroyed') {
          for (const subscriptions of this.lifecycleListenersByType.values()) {
            for (const unsubscribe of subscriptions.values()) unsubscribe()
          }
          for (const unsubscribe of this.anyLifecycleListeners.values())
            unsubscribe()
          this.lifecycleListenersByType.clear()
          this.anyLifecycleListeners.clear()
          this.lifecycleEventQueue.length = 0
          break
        }
      }
    } finally {
      this.dispatchingLifecycle = false
      this.finishPendingDestroyLifecycle()
    }
  }

  private reportLifecycleObserverError(
    error: unknown,
    event: GraphEngineLifecycleEvent
  ): void {
    if (this.lifecycleObserverErrorHandler !== undefined) {
      try {
        this.lifecycleObserverErrorHandler(error, event)
        return
      } catch (observerErrorHandlerError) {
        reportUnhandledLifecycleObserverError(observerErrorHandlerError)
        return
      }
    }

    reportUnhandledLifecycleObserverError(error)
  }

  private finishPendingDestroyLifecycle(): void {
    if (
      !this.destroyLifecyclePending ||
      this.publishingLayoutRun !== null ||
      this.terminatingLayoutDepth > 0 ||
      this.dispatchingLifecycle
    ) {
      return
    }

    this.destroyLifecyclePending = false
    this.finishDestroyLifecycle()
  }

  private finishDestroyLifecycle(): void {
    this.destroyLifecycleFinished = true
    this.emitLifecycle({
      type: 'engine:destroyed',
      snapshotVersion: this.snapshot().version
    })
  }

  private observeContainer(container: HTMLElement): void {
    this.disconnectResizeObserver()

    const observer = this.resizeObserverFactory?.((size) => {
      if (this.destroyed || !this.mounted) {
        return
      }

      this.resizeToContainer(container, size)
    })

    if (observer === null || observer === undefined) {
      return
    }

    observer.observe(container)
    this.resizeObserver = observer
  }

  /**
   * Fit the canvas to an observed container size without feeding back into
   * it (ADR 0073). The canvas stays in normal flow. When the container also
   * holds other in-flow content and has no definite height (for example only
   * `min-height`), a canvas as tall as the container makes the container
   * taller again, so a ResizeObserver would grow it every frame. After
   * resizing, any growth of the container that the canvas itself caused is
   * given back by shrinking the canvas, which keeps the observed size stable.
   */
  private resizeToContainer(container: HTMLElement, size: ViewportSize): void {
    const beforeWidth = container.clientWidth
    const beforeHeight = container.clientHeight
    this.resize(size)
    if (this.destroyed || !this.mounted) return

    const grownWidth = container.clientWidth - beforeWidth
    const grownHeight = container.clientHeight - beforeHeight
    if (!(grownWidth > 0.5) && !(grownHeight > 0.5)) return

    const fitted = {
      width: grownWidth > 0.5 ? size.width - grownWidth : size.width,
      height: grownHeight > 0.5 ? size.height - grownHeight : size.height
    }
    if (isUsableViewportSize(fitted)) this.resize(fitted)
  }

  private disconnectResizeObserver(): void {
    const observer = this.resizeObserver
    this.resizeObserver = null
    observer?.disconnect()
  }

  private evaluateStyles(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>,
    rules: ResolvedGraphStyleRules<NodeData, EdgeData>
  ): EvaluatedStyles {
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError('Style evaluation is reentrant.')
    this.evaluatingStyles = true
    const checkCurrent = (): void => {
      if (
        this.destroyed ||
        this.store.getVersion() !== snapshot.sourceVersion ||
        this.viewSnapshot() !== snapshot
      )
        throw new GraphStyleEvaluationError(
          'Graph, view or lifecycle changed during style evaluation; callbacks must be pure.'
        )
    }
    try {
      const result = evaluateStyleRules(snapshot, rules, checkCurrent)
      checkCurrent()
      return result
    } finally {
      this.evaluatingStyles = false
    }
  }

  private getEvaluatedStyles(
    snapshot: GraphViewSnapshot<NodeData, EdgeData>
  ): EvaluatedStyles {
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot read resolved styles reentrantly.'
      )
    if (
      this.styleEvaluation?.view === snapshot &&
      this.styleEvaluation.rules === this.styleRules
    ) {
      if (this.styleEvaluation.result instanceof GraphStyleEvaluationError)
        throw this.styleEvaluation.result
      return this.styleEvaluation.result
    }
    try {
      const result = this.evaluateStyles(snapshot, this.styleRules)
      this.styleEvaluation = { view: snapshot, rules: this.styleRules, result }
      return result
    } catch (cause) {
      const error =
        cause instanceof GraphStyleEvaluationError
          ? cause
          : new GraphStyleEvaluationError('Style evaluation failed.', {}, cause)
      if (!this.destroyed) {
        // An impure callback may already have advanced the source/view. Cache
        // against that resulting view to stop its scheduled render retry from
        // invoking the same callback and creating a mutation/render feedback loop.
        const current = this.viewRuntime.getState()
        this.styleEvaluation = {
          view: current.status === 'current' ? current.snapshot : snapshot,
          rules: this.styleRules,
          result: error
        }
      }
      throw error
    }
  }

  private createArtifactRepairSnapshot(): RenderSnapshot<NodeData, EdgeData> {
    const input = this.viewSnapshot()
    const render = this.createRenderSnapshot(input)
    const styles = this.getEvaluatedStyles(input)
    const nodes = render.nodes.map((node) => ({
      ...node,
      style: resolveNodeStyle({
        id: node.id,
        theme: this.theme,
        attributes: node.attributes,
        baseStyle: styles.nodes.get(node.key)?.node
      })
    }))
    const edges = render.edges.map((edge) => ({
      ...edge,
      style: resolveEdgeStyle({
        id: edge.id,
        theme: this.theme,
        attributes: edge.attributes,
        baseStyle: styles.edges.get(edge.key)?.edge
      })
    }))
    return {
      ...render,
      nodes,
      edges,
      interaction: render.interaction,
      labels: createRenderLabels(
        nodes,
        edges,
        this.theme,
        DEFAULT_INTERACTION_RENDER_STATE,
        this.interactionStyles,
        styles,
        this.additionalLabels
      )
    }
  }

  private createRenderSnapshot(
    snapshot = this.viewSnapshot()
  ): RenderSnapshot<NodeData, EdgeData> {
    if (this.evaluatingStyles)
      throw new GraphStyleEvaluationError(
        'Style evaluation cannot read resolved styles reentrantly.'
      )
    this.displayDecision = resolveDisplayDetail(
      this.displayDetail,
      {
        zoom: this.viewport.zoom,
        visibleNodeCount: snapshot.nodes.length,
        visibleEdgeCount: snapshot.edges.length,
        moving: this.motionOwners.size > 0
      },
      this.displayDecision
    )
    if (
      this.renderSnapshotCache?.view === snapshot &&
      this.renderSnapshotCache.interaction === this.interaction
    ) {
      if (this.renderSnapshotCache.viewport !== this.viewport) {
        this.renderSnapshotCache = {
          ...this.renderSnapshotCache,
          viewport: this.viewport,
          snapshot: freezeRenderSnapshot({
            ...this.renderSnapshotCache.snapshot,
            viewport: this.viewport,
            displayDetail: this.displayDecision
          })
        }
      }
      return this.renderSnapshotCache.snapshot
    }
    const interaction = projectInteraction(this.interaction, snapshot)
    const styles = this.getEvaluatedStyles(snapshot)
    const nodePositions = new Map<string, WorldPoint>()
    const renderNodes = new Map<string, RenderNode<NodeData>>()
    const nodes = snapshot.nodes.map((node): RenderNode<NodeData> => {
      const position =
        this.previewPositions?.get(node.key) ??
        this.simulationPositions?.get(node.key) ??
        this.animationPositions?.get(node.key) ??
        node.position ??
        Object.freeze({ x: 0, y: 0 })
      const style = resolveNodeStyle({
        id: node.id,
        theme: this.theme,
        baseStyle: styles.nodes.get(node.key)?.node,
        attributes: node.attributes,
        interaction,
        interactionStyles: this.interactionStyles
      })

      nodePositions.set(node.key, position)
      const measurement = this.nodeMeasurements.get(node.key)

      const renderNode: RenderNode<NodeData> = Object.freeze({
        id: node.id,
        key: node.key,
        position,
        radius: measurement
          ? Math.max(measurement.width, measurement.height) / 2
          : style.radius,
        ...(measurement ? { boundary: 'rectangle' as const } : {}),
        size: Object.freeze(
          measurement
            ? { width: measurement.width, height: measurement.height }
            : {
                width: style.radius * 2,
                height: style.radius * 2
              }
        ),
        label: node.label,
        data: node.data,
        attributes: node.attributes,
        needsLayout: node.needsLayout,
        style
      })
      renderNodes.set(node.key, renderNode)
      return renderNode
    })
    const routes = new Map(
      this.previewPositions === null &&
        this.animationPositions === null &&
        this.simulationPositions === null
        ? this.layoutArtifacts.edgeRoutes?.map((route) => [route.key, route])
        : []
    )
    const placements = new Map(
      this.previewPositions === null &&
        this.animationPositions === null &&
        this.simulationPositions === null
        ? this.layoutArtifacts.labelPlacements?.map((label) => [
            label.id,
            label.center
          ])
        : []
    )
    const edgeProvenance = new Map(
      snapshot.provenance.edges
        .filter((item) => item.kind === 'aggregate')
        .map((item) => [item.visibleKey, item.sourceEdgeKeys])
    )
    const originalEdges = new Map(
      edgeProvenance.size
        ? this.store.snapshot().edges.map((edge) => [edge.key, edge] as const)
        : []
    )
    const edges = snapshot.edges.map((edge): RenderEdge<EdgeData> => {
      const style = resolveEdgeStyle({
        id: edge.id,
        theme: this.theme,
        baseStyle: styles.edges.get(edge.key)?.edge,
        attributes: edge.attributes,
        interaction,
        interactionStyles: this.interactionStyles
      })

      const anchorSource = renderNodes.get(edge.sourceKey)
      const anchorTarget = renderNodes.get(edge.targetKey)
      const anchors: ReturnType<typeof resolveEdgeAnchors> =
        this.edgeAnchors === null ||
        edgeProvenance.has(edge.key) ||
        anchorSource === undefined ||
        anchorTarget === undefined
          ? {}
          : resolveEdgeAnchors(this.edgeAnchors, {
              edge,
              source: anchorSource,
              target: anchorTarget
            })

      return Object.freeze({
        id: edge.id,
        key: edge.key,
        sourceId: edge.source,
        targetId: edge.target,
        sourceKey: edge.sourceKey,
        targetKey: edge.targetKey,
        sourcePoint: nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
        targetPoint: nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 },
        label: edge.label,
        data: edge.data,
        attributes: edge.attributes,
        directed: edge.directed,
        ...(edgeProvenance.has(edge.key)
          ? {
              provenance: Object.freeze({
                sourceEdges: Object.freeze(
                  edgeProvenance.get(edge.key)!.map((key) => {
                    const source = originalEdges.get(key)
                    if (!source)
                      throw new Error(
                        'Visible edge provenance references a missing source edge.'
                      )
                    return Object.freeze({ id: source.id, key: source.key })
                  })
                )
              })
            }
          : {}),
        ...(anchors.waypoints
          ? {
              route: Object.freeze([
                nodePositions.get(edge.sourceKey) ?? { x: 0, y: 0 },
                ...anchors.waypoints,
                nodePositions.get(edge.targetKey) ?? { x: 0, y: 0 }
              ])
            }
          : routes.has(edge.key)
            ? { route: routes.get(edge.key)!.points }
            : {}),
        ...(anchors.sourceAnchor ? { sourceAnchor: anchors.sourceAnchor } : {}),
        ...(anchors.targetAnchor ? { targetAnchor: anchors.targetAnchor } : {}),
        style
      })
    })

    const renderSnapshot = freezeRenderSnapshot<NodeData, EdgeData>({
      displayDetail: this.displayDecision,
      viewport: this.viewport,
      nodes,
      edges,
      labels: createRenderLabels(
        nodes,
        edges,
        this.theme,
        interaction,
        this.interactionStyles,
        styles,
        this.additionalLabels
      ).map((label) => {
        const layoutCenter = placements.get(String(label.id))
        return layoutCenter === undefined ? label : { ...label, layoutCenter }
      }),
      theme: this.theme,
      interaction,
      version: snapshot.sourceVersion,
      sourceVersion: snapshot.sourceVersion,
      ...(snapshot.view === undefined ? {} : { view: snapshot.view })
    })
    this.renderSnapshotCache = {
      view: snapshot,
      viewport: this.viewport,
      interaction: this.interaction,
      snapshot: renderSnapshot
    }
    return renderSnapshot
  }
}

function projectInteraction<NodeData, EdgeData>(
  interaction: InteractionRenderState,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): InteractionRenderState {
  if (snapshot.view === undefined) {
    return interaction
  }
  if (
    snapshot.provenance.nodes.some((provenance) => provenance.kind === 'group')
  )
    return projectGroupedInteraction(interaction, snapshot)
  const nodeIds = new Set(snapshot.nodes.map((node) => node.id))
  const edgeIds = new Set(snapshot.edges.map((edge) => edge.id))
  return Object.freeze({
    hoveredNodeId:
      interaction.hoveredNodeId !== null &&
      nodeIds.has(interaction.hoveredNodeId)
        ? interaction.hoveredNodeId
        : null,
    hoveredEdgeId:
      interaction.hoveredEdgeId !== null &&
      edgeIds.has(interaction.hoveredEdgeId)
        ? interaction.hoveredEdgeId
        : null,
    selectedNodeIds: Object.freeze(
      interaction.selectedNodeIds.filter((id) => nodeIds.has(id))
    ),
    selectedEdgeIds: Object.freeze(
      interaction.selectedEdgeIds.filter((id) => edgeIds.has(id))
    ),
    focusedNodeId:
      interaction.focusedNodeId !== null &&
      nodeIds.has(interaction.focusedNodeId)
        ? interaction.focusedNodeId
        : null,
    focusedEdgeId:
      interaction.focusedEdgeId !== null &&
      edgeIds.has(interaction.focusedEdgeId)
        ? interaction.focusedEdgeId
        : null,
    highlightedNodeIds: Object.freeze(
      interaction.highlightedNodeIds.filter((id) => nodeIds.has(id))
    ),
    highlightedEdgeIds: Object.freeze(
      interaction.highlightedEdgeIds.filter((id) => edgeIds.has(id))
    ),
    draggingNodeId:
      interaction.draggingNodeId !== null &&
      nodeIds.has(interaction.draggingNodeId)
        ? interaction.draggingNodeId
        : null
  })
}

function addPickProvenance<NodeData, EdgeData>(
  picked: PickResult<NodeData, EdgeData> | null,
  snapshot: GraphViewSnapshot<NodeData, EdgeData>
): GraphViewPickResult<NodeData, EdgeData> | null {
  if (picked?.type === 'node') {
    const provenance = snapshot.provenance.nodes.find(
      (item) => item.visibleKey === picked.node.key
    )
    if (provenance === undefined) return null
    return Object.freeze({ ...picked, provenance })
  }
  if (picked?.type === 'edge') {
    const provenance = snapshot.provenance.edges.find(
      (item) => item.visibleKey === picked.edge.key
    )
    if (provenance === undefined) return null
    return Object.freeze({ ...picked, provenance })
  }
  return picked
}

function sameViewIdentity(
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

function subscribeLifecycle(
  listeners: Map<GraphEngineLifecycleListener, Unsubscribe>,
  listener: GraphEngineLifecycleListener,
  prune?: () => void
): Unsubscribe {
  const existing = listeners.get(listener)
  if (existing !== undefined) return existing
  const unsubscribe = unsubscribeOnce(() => {
    listeners.delete(listener)
    prune?.()
  })
  listeners.set(listener, unsubscribe)
  return unsubscribe
}

function unsubscribeOnce(cleanup: Unsubscribe | undefined): Unsubscribe {
  return () => {
    const pending = cleanup
    cleanup = undefined
    pending?.()
  }
}

function currentViewIdentity<NodeData, EdgeData>(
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

function validateFitOptions(options: GraphEngineFitOptions): void {
  if (
    options.extent !== undefined &&
    options.extent !== 'positions' &&
    options.extent !== 'rendered'
  )
    throw new TypeError('Fit extent must be "positions" or "rendered".')
}

/** Conservative screen-pixel block of a node label hung below its node. */
function estimateNodeLabelBlock(
  label: RenderLabel,
  nodeStrokeWidth: number
): {
  width: number
  height: number
} {
  const style = label.style
  const lineHeight = style.lineHeight ?? style.fontSize * 1.25
  // Engine has no text metrics; 0.6em per character covers common UI fonts.
  const natural = Array.from(label.text).length * style.fontSize * 0.6
  const lines =
    style.maxWidth !== undefined && natural > style.maxWidth
      ? Math.min(
          Math.ceil(natural / style.maxWidth),
          style.maxLines ?? Infinity
        )
      : 1
  const width = Math.min(natural, style.maxWidth ?? natural)
  const background = (style.backgroundPadding ?? 0) * 2
  const offsetY = Math.max(0, label.screenOffset?.y ?? 0)
  // Gap below the body covers the Canvas label anchor before and after VIS-04
  // (#354): half the node outline plus max(5, 0.4em), which is never smaller
  // than the earlier max(4, 0.25em). The halo uses VIS-04's default width,
  // max(3, fontSize / 3). A larger renderer `nodeGap` is not visible here.
  const gap =
    Math.max(0, nodeStrokeWidth) / 2 + Math.max(5, style.fontSize * 0.4)
  const halo = Math.max(3, style.fontSize / 3)
  return {
    width: width + background + halo + 2 * Math.abs(label.screenOffset?.x ?? 0),
    height: gap + lines * lineHeight + background + halo + offsetY
  }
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

function validateResultProvenance(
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

function validateGeometryAwareBounds<NodeData, EdgeData>(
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

const defaultRenderScheduler: GraphEngineRenderScheduler = {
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

function createDefaultResizeObserver(
  callback: (size: ViewportSize) => void
): GraphEngineResizeObserver | null {
  if (typeof globalThis.ResizeObserver !== 'function') {
    return null
  }

  return new globalThis.ResizeObserver((entries) => {
    const entry = entries[0]

    if (entry === undefined || !isUsableViewportSize(entry.contentRect)) {
      return
    }

    callback({
      width: entry.contentRect.width,
      height: entry.contentRect.height
    })
  })
}

function readContainerSize(
  container: HTMLElement,
  fallback: ViewportSize
): ViewportSize {
  const clientSize = {
    width: container.clientWidth,
    height: container.clientHeight
  }

  if (isUsableViewportSize(clientSize)) {
    return clientSize
  }

  const bounds = container.getBoundingClientRect?.()

  if (bounds !== undefined && isUsableViewportSize(bounds)) {
    return {
      width: bounds.width,
      height: bounds.height
    }
  }

  return {
    width: fallback.width,
    height: fallback.height
  }
}

function isUsableViewportSize(size: ViewportSize): boolean {
  return (
    Number.isFinite(size.width) &&
    Number.isFinite(size.height) &&
    size.width > 0 &&
    size.height > 0
  )
}

function hasViewportSizeChanged(
  previousViewport: ViewportState,
  nextViewport: ViewportState
): boolean {
  return (
    previousViewport.width !== nextViewport.width ||
    previousViewport.height !== nextViewport.height
  )
}

function validateLayoutResultForView<NodeData, EdgeData>(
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

function validateLayoutNodePosition(position: Point, nodeId: GraphId): void {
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

export function createGraphEngine<NodeData = unknown, EdgeData = unknown>(
  options: GraphEngineOptions<NodeData, EdgeData> = {}
): GraphEngine<NodeData, EdgeData> {
  return new GraphEngine(options)
}

function reportUnhandledLifecycleObserverError(error: unknown): void {
  const reporter = (
    globalThis as typeof globalThis & {
      reportError?: (reportedError: unknown) => void
    }
  ).reportError

  if (typeof reporter === 'function') {
    reporter.call(globalThis, error)
    return
  }

  queueMicrotask(() => {
    throw error
  })
}

function throwDestroyErrors(errors: readonly unknown[]): void {
  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, 'GraphEngine destroy failed.')
  }
}

function createRenderLabels<NodeData, EdgeData>(
  nodes: readonly RenderNode<NodeData>[],
  edges: readonly RenderEdge<EdgeData>[],
  theme: ResolvedTheme,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet,
  styles: EvaluatedStyles,
  additionalLabels: readonly AdditionalLabel[]
): readonly RenderLabel[] {
  const labels: RenderLabel[] = []

  for (const node of nodes) {
    if (node.label === undefined || !node.style.visible) {
      continue
    }

    const style = resolveLabelStyle({
      ownerType: 'node',
      ownerId: node.id,
      theme,
      baseStyle: styles.nodes.get(node.key)?.label,
      attributes: node.attributes,
      interaction,
      interactionStyles
    })

    if (!style.visible) {
      continue
    }

    labels.push({
      id: `node:${node.key}:label`,
      ownerType: 'node',
      ownerId: node.id,
      ownerKey: node.key,
      text: node.label,
      position: node.position,
      style
    })
  }

  for (const edge of edges) {
    if (edge.label === undefined || !edge.style.visible) {
      continue
    }

    const style = resolveLabelStyle({
      ownerType: 'edge',
      ownerId: edge.id,
      theme,
      baseStyle: styles.edges.get(edge.key)?.label,
      attributes: edge.attributes,
      interaction,
      interactionStyles
    })

    if (!style.visible) {
      continue
    }

    labels.push({
      id: `edge:${edge.key}:label`,
      ownerType: 'edge',
      ownerId: edge.id,
      ownerKey: edge.key,
      text: edge.label,
      position: {
        x: (edge.sourcePoint.x + edge.targetPoint.x) / 2,
        y: (edge.sourcePoint.y + edge.targetPoint.y) / 2
      },
      style
    })
  }

  if (additionalLabels.length > 0) {
    const nodeOwners = new Map(nodes.map((node) => [node.id, node]))
    const edgeOwners = new Map(edges.map((edge) => [edge.id, edge]))
    for (const label of additionalLabels) {
      const owner =
        label.ownerType === 'node'
          ? nodeOwners.get(label.ownerId)
          : edgeOwners.get(label.ownerId)
      if (!owner || !owner.style.visible) continue
      const base =
        label.ownerType === 'node'
          ? styles.nodes.get(owner.key)?.label
          : styles.edges.get(owner.key)?.label
      const style = resolveLabelStyle({
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        theme,
        baseStyle: base,
        style: label.style,
        attributes: owner.attributes,
        interaction,
        interactionStyles
      })
      if (!style.visible) continue
      const position =
        'position' in owner
          ? owner.position
          : {
              x: (owner.sourcePoint.x + owner.targetPoint.x) / 2,
              y: (owner.sourcePoint.y + owner.targetPoint.y) / 2
            }
      labels.push({
        id: label.id,
        ownerType: label.ownerType,
        ownerId: label.ownerId,
        ownerKey: owner.key,
        text: label.text,
        position,
        style,
        ...(label.pathAnchor === undefined
          ? {
              screenOffset: label.screenOffset ?? Object.freeze({ x: 0, y: 0 })
            }
          : { pathAnchor: label.pathAnchor })
      })
    }
  }
  return labels
}

// View snapshots with unchanged topology share their provenance object, so
// position-only refreshes reuse the membership instead of rescanning it.
const syntheticMembershipCache = new WeakMap<
  GraphViewSnapshot['provenance'],
  ReadonlyMap<string, string>
>()

function collectSyntheticMembership(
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

export { installGraphExtension } from './extensions.js'
export type {
  GraphExtension,
  GraphExtensionContext,
  GraphExtensionHandle
} from './extensions.js'
