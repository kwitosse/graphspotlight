import {
  DEFAULT_GROUP_BOX_PADDING,
  type GraphGroupBoxPadding
} from './group-box-padding.js'
import type { EngineMount } from './engine-lifecycle.js'
import type { GraphEngine } from './graph-engine.js'
import type {
  GraphRenderer,
  RenderColorScheme,
  RenderThemeInput,
  ResolvedTheme,
  ResolvedInteractionStyleSet,
  GraphNodeDragGroupSession,
  GraphRegionContext,
  DisplayDetailOptions,
  DisplayDetailDecision,
  ViewportState,
  ViewportConstraints,
  InteractionRenderState,
  GraphRendererFrameCapability,
  RenderSnapshot
} from '@graphspotlight/renderer'
import type {
  GraphEngineFitOptions,
  GraphEngineRenderScheduler,
  GraphEngineResizeObserverFactory
} from './engine-options.js'
import type {
  GraphEngineLifecycleObserverErrorHandler,
  GraphEngineRenderReason
} from './lifecycle.js'
import type { GraphStyleEvaluationError } from './style-rules.js'
import type { ResolvedGraphStyleRules, EvaluatedStyles } from './style-rules.js'
import type { GraphViewRuntime } from './view.js'
import type {
  GraphFilterControl,
  GraphViewSnapshot,
  ViewEdgeProvenance,
  ViewNodeProvenance
} from './view.js'
import { ArrangedNodes } from './arranged-nodes.js'
import type { ClearItems } from './clear-items.js'
import { HiddenItems } from './hidden-items.js'
import { PinnedNodes } from './pins.js'
import type { GrowthRoom } from './growth-room.js'
import type { RerouteHistory, RoutedPicture } from './reroute-edges.js'
import { NodeMeasurementRegistry } from './node-measurements.js'
import type { AdditionalLabel } from './additional-labels.js'
import type { GraphAnimationHandle } from './animation.js'
import type { LayoutTransition } from './layout-transition.js'
import type { GraphViewGrouping } from './grouped-view.js'
import type { Point, RawGraphInput, Unsubscribe } from '@graphspotlight/core'
import type { ActiveLayoutRun } from './engine-layout.js'
import type { SimulationController } from './simulation.js'
import type { OpenNeighbors } from './loaded-neighbors.js'
import type { KnownPart } from './view-parts.js'
import type { AutomaticLook } from './automatic-look.js'
import type { GraphOverviewOptions } from './overview.js'
import type { GraphGroupingControl, GroupPick } from './graph-grouping.js'
import type {
  CustomGraphLayout,
  LayoutEdgeRoute,
  LayoutResult,
  LayoutGeometrySnapshot,
  ResolvedObstacleRouterOptions,
  LayoutNodePosition
} from '@graphspotlight/layouts'
import { RenderRecordCache } from './render-record-cache.js'
import type { RenderSnapshotCache } from './engine-render-snapshot.js'
import type { GraphEdgeAnchorResolver } from './edge-anchors.js'
import { LifecycleEventDispatcher } from './engine-lifecycle-events.js'
import type {
  InteractionStylePalettes,
  PendingRender
} from './engine-rendering.js'
import type { FittedNodes } from './node-size.js'
import {
  type GraphLayoutArtifacts,
  EMPTY_LAYOUT_ARTIFACTS
} from './layout-artifacts.js'

export interface SceneDecoration<NodeData = unknown, EdgeData = unknown> {
  /**
   * Runs for every new picture. Returns the same records where nothing changed,
   * because the renderer compares them.
   */
  apply(
    scene: RenderSnapshot<NodeData, EdgeData>,
    view: GraphViewSnapshot<NodeData, EdgeData>
  ): RenderSnapshot<NodeData, EdgeData>
  /** Whether the graph does not have this item. */
  isExtra(type: 'node' | 'edge', key: string): boolean
}

export class EngineState<NodeData, EdgeData> {
  renderer?: GraphRenderer<NodeData, EdgeData>

  layout?: CustomGraphLayout<NodeData, EdgeData>

  /** What a person chose. It runs in place of any other layout of the graph. */
  chosenLayout?: CustomGraphLayout<NodeData, EdgeData>

  renderScheduler!: GraphEngineRenderScheduler

  resizeObserverFactory!: GraphEngineResizeObserverFactory | null

  lifecycleObserverErrorHandler?: GraphEngineLifecycleObserverErrorHandler

  theme!: ResolvedTheme
  /** Colors and sizes of nodes that nothing else gives a look. */
  look: AutomaticLook | null = null
  /** What the app passed. Without colors, it follows the page. */
  ownTheme: RenderThemeInput | undefined
  /** The look of the page around the graph, known while it is mounted. */
  pageScheme: RenderColorScheme = 'light'
  stopFollowingPage: (() => void) | null = null

  /** The rules of the app, then those of a control. */
  styleRules!: ResolvedGraphStyleRules<NodeData, EdgeData>
  /** Both parts, while a control has rules of its own. */
  controlStyles: {
    readonly app: ResolvedGraphStyleRules<NodeData, EdgeData>
    readonly control: ResolvedGraphStyleRules<NodeData, EdgeData>
  } | null = null

  styleEvaluation: {
    view: GraphViewSnapshot<NodeData, EdgeData>
    rules: ResolvedGraphStyleRules<NodeData, EdgeData>
    result: EvaluatedStyles | GraphStyleEvaluationError
  } | null = null

  evaluatingStyles = false

  styleGeometryRevision = 0

  readonly nodeMeasurements = new NodeMeasurementRegistry()
  /** Nodes measured since the last render snapshot, which is patched then. */
  readonly remeasured = new Set<string>()
  readonly fittedNodes: FittedNodes = new Map()
  /** The fonts that sizes in `layoutGeometry` were measured with. */
  layoutGeometryFonts = 0

  additionalLabels!: readonly AdditionalLabel[]

  interactionStyles!: ResolvedInteractionStyleSet
  /** The theme decides which of them is active. */
  interactionPalettes!: InteractionStylePalettes

  raiseActiveItems = false

  /** Of the group boxes on screen. Edges to a group end at them. */
  groupBoxPadding: Required<GraphGroupBoxPadding> = DEFAULT_GROUP_BOX_PADDING

  readonly hiddenItems = new HiddenItems()

  readonly pins = new PinnedNodes()
  /** Pins what a person moves. */
  pinOnDrag = false
  /** Routes edges again after a person has moved nodes. Null turns it off. */
  rerouteOnDrag: ResolvedObstacleRouterOptions | null = null
  /** Moves nodes aside when one of them grows. Null while that is off. */
  growthRoom: GrowthRoom | null = null
  /** The nodes and sizes for which the layout made its routes. */
  routedFor: RoutedPicture | null = null
  /** The routes since then, for each arrangement of the nodes. */
  reroutes: RerouteHistory | null = null
  /** Old routes with new ends, until the new routes are ready. */
  heldRoutes: ReadonlyMap<string, LayoutEdgeRoute> | null = null

  viewRuntime!: GraphViewRuntime<NodeData, EdgeData>

  syntheticInteractionMembership: ReadonlyMap<
    string,
    ViewNodeProvenance | ViewEdgeProvenance
  > = new Map()

  animation: GraphAnimationHandle | null = null
  cameraAnimationActive = false
  cameraAnimationContinuesOnGraphUpdates = false
  layoutCameraTakeover: ((generation: number) => void) | null = null

  positionWorkCancellation = 0

  animationPositions: ReadonlyMap<string, Point> | null = null
  animationRoutes: ReadonlyMap<string, readonly Point[]> | null = null
  /** Set while the drawing moves to a layout that is already applied. */
  layoutTransition: LayoutTransition | null = null
  /** The last picture on screen. An animated layout starts from it. */
  lastDrawn: RenderSnapshot<NodeData, EdgeData> | null = null
  /** Where nodes without a position wait for an animated layout. */
  heldPlaces: ReadonlyMap<string, Point> | null = null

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

  renderRecords = new RenderRecordCache<NodeData, EdgeData>()

  renderSnapshotCache: RenderSnapshotCache<NodeData, EdgeData> | null = null

  edgeAnchors: GraphEdgeAnchorResolver<NodeData, EdgeData> | null = null

  displayDetail!: Readonly<Required<DisplayDetailOptions>>

  displayDecision?: DisplayDetailDecision

  readonly motionOwners = new Set<object>()

  viewport!: ViewportState

  viewportConstraints!: Readonly<ViewportConstraints> | undefined

  viewportGeneration = 0
  /** Height in pixels that a bar covers at the bottom. Fits leave it free. */
  bottomInset = 0
  /** Elements above the drawing that a fit keeps clear of nodes. */
  readonly covers = new Set<() => HTMLElement | null>()
  /** The last fit. A new inset repeats it while the camera is untouched. */
  lastFit: {
    readonly viewport: ViewportState
    readonly options: GraphEngineFitOptions
    readonly ofLayout: boolean
    /** Repeats the fit only then. */
    readonly when?: () => boolean
  } | null = null
  /**
   * What the next layout does with the camera after new data: it frames the graph,
   * or keeps these nodes where they are on the screen. See `holdView`.
   */
  viewAfterUpdate: 'fit' | ReadonlyMap<string, Point> | null = null
  /**
   * Marks items in the picture and adds others to it, such as the nodes of an
   * earlier version. Layouts, clicks and the data do not know about it.
   */
  decoration: SceneDecoration<NodeData, EdgeData> | null = null
  /** See `setViewPart`. */
  readonly viewParts = new Map<string, KnownPart>()
  /** Adds the neighbors that people opened to a new graph of the app. */
  openNeighbors: OpenNeighbors<NodeData, EdgeData> | null = null
  /** Lets the owner of the groups show those that a person chose, or its own. */
  pickGroups: ((pick: GroupPick | null) => void) | null = null
  /** The groups that a person chose. Set once something offers the choice. */
  grouping: GraphGroupingControl<NodeData, EdgeData> | null = null
  /** See `GraphEngineOptions.overview`. */
  overview: boolean | GraphOverviewOptions<NodeData> | undefined
  /** Another graph came, whose first layout finds new groups. */
  overviewIsOld = false
  stopOverview: (() => void) | null = null
  /** Whether a host still has to show new nodes in their groups. */
  overviewIsLate: (() => boolean) | null = null
  /** The overview for data that is about to arrive. */
  overviewFor:
    | ((
        graph: RawGraphInput<NodeData, EdgeData>
      ) => GraphViewGrouping | undefined)
    | null = null
  /** Show everything while a layout runs, so that it places every item. */
  readonly suspendFilters = new Map<GraphFilterControl, () => void>()
  /** What stays clear while everything else fades, unless items are highlighted. */
  readonly clearItems = new Map<
    GraphFilterControl,
    (view: GraphViewSnapshot<NodeData, EdgeData>) => ClearItems | null
  >()
  /** The view that playback just reached. Its picture blends in. */
  blendedView: object | null = null
  /** The fit of the last layout, while the host has no room for it. */
  fitWhenSized:
    (GraphEngineFitOptions & { readonly when?: () => boolean }) | null = null
  /** Tells a framework binding that a layout moved the camera. */
  onLayoutFit: ((viewport: ViewportState) => void) | null = null
  readonly fitViewportTargets = new WeakSet<object>()
  /** The camera of the last fit that showed the whole graph. */
  wholeGraphViewport: ViewportState | null = null

  interaction!: InteractionRenderState

  readonly cleanups = new Set<Unsubscribe>()

  pendingRender: PendingRender | null = null

  failedFrameCapability: unknown = Symbol('unfailed-renderer-frame')

  frameCandidate!: GraphRendererFrameCapability | undefined

  handlingFrameFailure = false

  frameGetterFailed = false

  deferredFrameSuppressed = false

  readonly deferredRenderReasons = new Set<GraphEngineRenderReason>()

  mountOwner: EngineMount | null = null
  /** Identifies the initial layout that currently hides the drawing. */
  concealment: { skipped: boolean } | null = null

  readonly arrangedTogether = new ArrangedNodes()

  renderSuppressionDepth = 0

  rendering = false

  layoutRunSequence = 0

  layoutRequestIntent = 0

  layoutArtifacts: GraphLayoutArtifacts = EMPTY_LAYOUT_ARTIFACTS
  /** Current routes outlive changes that leave both of their nodes in place. */
  keepsUnmovedRoutes = false
  /** The view that such routes were last compared with. */
  routesCheckedFor: object | null = null
  routesCheckedIn: object | null = null
  /** The layout artifacts without the routes that do not fit this view. */
  shownArtifacts: GraphLayoutArtifacts | null = null

  /** Nodes with an `outward` angle or a `nodeSize` from their layout. */
  arranged: ReadonlyMap<string, LayoutNodePosition> = new Map()

  layoutGeometry: LayoutGeometrySnapshot | null = null
  /** The current geometry, if a layout and not the application asked for it. */
  automaticGeometry: LayoutGeometrySnapshot | null = null

  layoutGeometryGeneration = 0

  expectedLayoutPositionVersion: number | null = null

  expectedDragPositionVersion: number | null = null

  readonly activeLayoutRuns = new Map<number, ActiveLayoutRun>()

  publishingLayoutRun: ActiveLayoutRun | null = null

  terminatingLayoutDepth = 0

  readonly lifecycleEvents = new LifecycleEventDispatcher(this)

  mounted = false

  destroyed = false

  inspectingDiagnostics = false

  constructor(readonly engine: GraphEngine<NodeData, EdgeData>) {}
}
