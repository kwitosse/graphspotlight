import type { GraphEngine, ActiveLayoutRun } from './graph-engine.js'
import type {
  GraphRenderer,
  ResolvedTheme,
  ResolvedInteractionStyleSet,
  GraphNodeDragGroupSession,
  GraphRegionContext,
  DisplayDetailOptions,
  DisplayDetailDecision,
  ViewportState,
  ViewportConstraints,
  InteractionRenderState,
  GraphRendererFrameCapability
} from '@graphspotlight/renderer'
import type {
  GraphEngineLayout,
  GraphEngineRenderScheduler,
  GraphEngineResizeObserverFactory,
  GraphEngineResizeObserver
} from './engine-options.js'
import type {
  GraphEngineLifecycleObserverErrorHandler,
  GraphEngineLifecycleEventType,
  GraphEngineLifecycleListener,
  GraphEngineRenderReason
} from './lifecycle.js'
import {
  type ResolvedGraphStyleRules,
  type EvaluatedStyles,
  GraphStyleEvaluationError
} from './style-rules.js'
import {
  type GraphViewSnapshot,
  GraphViewRuntime,
  type GraphViewIdentity
} from './view.js'
import { NodeMeasurementRegistry } from './node-measurements.js'
import type { AdditionalLabel } from './additional-labels.js'
import type { GraphAnimationHandle } from './animation.js'
import type { Point, Unsubscribe } from '@graphspotlight/core'
import type { SimulationController } from './simulation.js'
import type {
  LayoutResult,
  LayoutGeometrySnapshot
} from '@graphspotlight/layouts'
import type { RenderSnapshotCache, PendingRender } from './engine-rendering.js'
import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import type { QueuedLifecycleEvent } from './engine-lifecycle.js'
import {
  type GraphLayoutArtifacts,
  EMPTY_LAYOUT_ARTIFACTS
} from './layout-artifacts.js'

export class EngineState<NodeData, EdgeData> {
  renderer?: GraphRenderer<NodeData, EdgeData>

  layout?: GraphEngineLayout<NodeData, EdgeData>

  renderScheduler!: GraphEngineRenderScheduler

  resizeObserverFactory!: GraphEngineResizeObserverFactory | null

  lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler

  theme!: ResolvedTheme

  styleRules!: ResolvedGraphStyleRules<NodeData, EdgeData>

  styleEvaluation: {
    view: GraphViewSnapshot<NodeData, EdgeData>
    rules: ResolvedGraphStyleRules<NodeData, EdgeData>
    result: EvaluatedStyles | GraphStyleEvaluationError
  } | null = null

  evaluatingStyles = false

  styleGeometryRevision = 0

  readonly nodeMeasurements = new NodeMeasurementRegistry()

  additionalLabels!: readonly AdditionalLabel[]

  interactionStyles!: ResolvedInteractionStyleSet

  viewRuntime!: GraphViewRuntime<NodeData, EdgeData>

  syntheticInteractionMembership: ReadonlyMap<string, string> = new Map<
    string,
    string
  >()

  animation: GraphAnimationHandle | null = null

  positionWorkCancellation = 0

  animationPositions: ReadonlyMap<string, Point> | null = null

  previewRun: ActiveLayoutRun | null = null

  previewPositions: ReadonlyMap<string, Point> | null = null

  simulation: SimulationController | null = null

  simulationPreview = false

  simulationPositions: ReadonlyMap<string, Point> | null = null

  simulationCommit: {
    entered: boolean
    expected: number | null
    synthetic: boolean
    version: number
  } | null = null

  simulationApplyingResult: LayoutResult | null = null

  positionOwnerSequence = 0

  nodeDragGroup: GraphNodeDragGroupSession | null = null

  nodeDragSequence = 0

  nodeDragViewRevision = 0

  regionScope: GraphRegionContext | null = null

  regionGeneration = 0

  regionOwner = 0

  regionBlocked = false

  renderSnapshotCache: RenderSnapshotCache<NodeData, EdgeData> | null = null

  edgeAnchors: GraphEdgeAnchorResolver<NodeData, EdgeData> | null = null

  displayDetail!: Readonly<Required<DisplayDetailOptions>>

  displayDecision?: DisplayDetailDecision

  readonly motionOwners = new Set<object>()

  viewport!: ViewportState

  viewportConstraints!: Readonly<ViewportConstraints> | undefined

  viewportGeneration = 0

  interaction!: InteractionRenderState

  readonly cleanups = new Set<Unsubscribe>()

  readonly lifecycleListenersByType = new Map<
    GraphEngineLifecycleEventType,
    Map<GraphEngineLifecycleListener, Unsubscribe>
  >()

  readonly anyLifecycleListeners = new Map<
    GraphEngineLifecycleListener,
    Unsubscribe
  >()

  readonly lifecycleEventQueue: QueuedLifecycleEvent[] = []

  dispatchingLifecycle = false

  pendingRender: PendingRender | null = null

  failedFrameCapability: unknown = Symbol('unfailed-renderer-frame')

  frameCandidate!: GraphRendererFrameCapability | undefined

  handlingFrameFailure = false

  frameGetterFailed = false

  deferredFrameSuppressed = false

  readonly deferredRenderReasons = new Set<GraphEngineRenderReason>()

  resizeObserver: GraphEngineResizeObserver | null = null

  renderSuppressionDepth = 0

  rendering = false

  layoutRunSequence = 0

  layoutRequestIntent = 0

  layoutArtifacts: GraphLayoutArtifacts = EMPTY_LAYOUT_ARTIFACTS

  layoutGeometry: LayoutGeometrySnapshot | null = null

  layoutGeometryGeneration = 0

  expectedLayoutPositionVersion: number | null = null

  expectedDragPositionVersion: number | null = null

  readonly activeLayoutRuns = new Map<number, ActiveLayoutRun>()

  publishingLayoutRun: ActiveLayoutRun | null = null

  terminatingLayoutDepth = 0

  destroyLifecyclePending = false

  destroyLifecycleFinished = false

  mounted = false

  destroyed = false

  inspectingDiagnostics = false

  invalidateRegion!: (reason: string) => void

  cancelLayoutPreviews!: (reason: 'superseded' | 'cancelled') => void

  cancelActiveLayoutRuns!: (reason: 'superseded' | 'destroyed') => void

  invalidateGeometryForViewChange!: (
    previous: GraphViewIdentity | undefined,
    current: GraphViewIdentity | undefined
  ) => void

  invalidateActiveLayoutsForViewChange!: () => void

  invalidateLayoutGeometry!: () => void

  invalidateActiveLayoutsForGeometryChange!: () => void

  publishWithRegionInvalidation!: (reason: string, publish: () => void) => void

  invalidateNodeMeasurementGeometry!: () => void

  constrainCamera!: (viewport: ViewportState) => ViewportState

  constructor(readonly engine: GraphEngine<NodeData, EdgeData>) {}
}
