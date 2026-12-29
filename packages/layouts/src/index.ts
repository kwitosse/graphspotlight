/**
 * CPU graph layouts, layout contracts and Worker protocol helpers. Browser
 * Worker adapters live on `@graphspotlight/layouts/browser`.
 *
 * @packageDocumentation
 * @mergeModuleWith <project>
 */
export {
  ConstrainedDagLayout,
  createConstrainedDagLayout,
  DagConstraintError
} from './constrained-dag.js'
export type {
  DagConstraints,
  ConstrainedDagLayoutOptions,
  ConstrainedDagDiagnostics
} from './constrained-dag.js'

export { ForceAccessorError } from './force-accessors.js'
export type {
  ForceAccessors,
  ForceNodeContext,
  ForceEdgeContext
} from './force-accessors.js'
export { createForceSimulation } from './force-simulation.js'
export type {
  BrowserWorkerForceSimulationOptions,
  ForceSimulationWorkerRequest,
  ForceSimulationWorkerResponse,
  SimulationWorkerLike
} from './browser-simulation.js'
export type { ForceSimulationOptions } from './force-simulation.js'
export { validateSimulationFrame } from './simulation.js'
export type {
  SimulationFrame,
  SimulationStep,
  SimulationContext,
  SimulationSession,
  SimulationSource
} from './simulation.js'
export { createLayoutAbortError, isLayoutAbortError } from './abort-error.js'
export type { LayoutAbortError, LayoutAbortReason } from './abort-error.js'
export { createInitialLayout } from './initial.js'
export type { InitialLayoutOptions } from './initial.js'
export { createAutoLayout } from './auto.js'
export type {
  AutoLayout,
  AutoLayoutOptions,
  AutoLayoutReason,
  AutoLayoutReport
} from './auto.js'
export { createTidyLayout } from './tidy.js'
export type { TidyLayout, TidyLayoutOptions, TidyLayoutReport } from './tidy.js'
export { createTidyPartsLayout } from './tidy-parts.js'
export type {
  TidyPartsLayout,
  TidyPartsLayoutOptions,
  TidyPartsReport
} from './tidy-parts.js'
export { createGroupedLayout } from './grouped.js'
export type { GroupedLayoutOptions } from './grouped.js'
export { TreeLayout, createTreeLayout } from './tree.js'
export type {
  TreeLayoutOptions,
  TreeLayoutDirection,
  TreeTraversal,
  TreeLayoutDiagnostics,
  TreeComponentDiagnostic
} from './tree.js'
export {
  RadialLayout,
  ConcentricLayout,
  createRadialLayout,
  createConcentricLayout
} from './radial.js'
export type {
  RadialLayoutOptions,
  ConcentricLayoutOptions,
  RadialLayoutDiagnostics,
  RadialComponentDiagnostic,
  RadialRingDiagnostic,
  RadialTraversal
} from './radial.js'
export type { SiblingOrder } from './sibling-order.js'
export type { StructuralLayoutOptions } from './structural.js'
export { packCircles } from './circle-packing.js'
export type {
  CirclePackItem,
  CirclePackSpacing,
  PackedCircle
} from './circle-packing.js'
export { CirclePackLayout, createCirclePackLayout } from './circle-pack.js'
export type {
  CirclePackLayoutOptions,
  CirclePackLayoutDiagnostics
} from './circle-pack.js'

export {
  LocalInsertionLayout,
  LocalInsertionFailure,
  DEFAULT_LOCAL_INSERTION_LIMITS,
  createLocalInsertionLayout
} from './local-insertion.js'
export type {
  LocalInsertionOptions,
  LocalInsertionLimits,
  LocalInsertionReport,
  LocalInsertionStatus,
  LocalInsertionComponentReport
} from './local-insertion.js'

export { IncrementalLayout, createIncrementalLayout } from './incremental.js'
export type {
  IncrementalLayoutOptions,
  IncrementalLayoutRegion
} from './incremental.js'

export {
  CircularLayout,
  DEFAULT_CIRCULAR_LAYOUT_RADIUS,
  createCircularLayout
} from './circular.js'

export type {
  CircularLayoutDirection,
  CircularLayoutOptions,
  ResolvedCircularLayoutOptions
} from './circular.js'

export {
  DEFAULT_FORCE_LAYOUT_CENTER_STRENGTH,
  DEFAULT_FORCE_LAYOUT_CHARGE_STRENGTH,
  DEFAULT_FORCE_LAYOUT_COLLISION_RADIUS,
  DEFAULT_FORCE_LAYOUT_ITERATIONS,
  DEFAULT_FORCE_LAYOUT_LINK_DISTANCE,
  DEFAULT_FORCE_LAYOUT_SEED,
  ForceLayout,
  createForceLayout
} from './force.js'

export type {
  ForceLayoutBaseOptions,
  ForceLayoutOptions,
  ForceLayoutSpacing,
  ResolvedForceLayoutOptions
} from './force.js'

export type {
  BrowserForceLayoutRequest,
  BrowserForceLayoutResponse,
  BrowserWorkerFactory,
  BrowserWorkerForceLayoutOptions,
  BrowserWorkerLike
} from './browser-worker.js'

export {
  DEFAULT_GRID_LAYOUT_CELL_HEIGHT,
  DEFAULT_GRID_LAYOUT_CELL_WIDTH,
  GridLayout,
  createGridLayout
} from './grid.js'

export type { GridLayoutOptions, ResolvedGridLayoutOptions } from './grid.js'

export {
  DEFAULT_HIERARCHICAL_LAYOUT_DIRECTION,
  DEFAULT_HIERARCHICAL_LAYOUT_EDGE_SPACING,
  DEFAULT_HIERARCHICAL_LAYOUT_NODE_SPACING,
  DEFAULT_HIERARCHICAL_LAYOUT_RANK_SPACING,
  HierarchicalLayout,
  createHierarchicalLayout
} from './hierarchical.js'

export type {
  HierarchicalLayoutDirection,
  HierarchicalLayoutEdgeRouting,
  HierarchicalLayoutOptions,
  ResolvedHierarchicalLayoutOptions
} from './hierarchical.js'
export { findLayoutRuleConflicts } from './rule-conflicts.js'
export type { LayoutPins, LayoutRuleConflict } from './rule-conflicts.js'

export {
  DEFAULT_MEASURED_NO_OVERLAP_ITERATIONS,
  DEFAULT_MEASURED_NO_OVERLAP_PAIR_CHECKS_PER_NODE,
  DEFAULT_NO_OVERLAP_ITERATIONS,
  DEFAULT_NO_OVERLAP_MINIMUM_DISTANCE,
  MINIMUM_MEASURED_NO_OVERLAP_PAIR_CHECKS,
  applyMeasuredNoOverlap,
  applyNoOverlap
} from './no-overlap.js'

export type {
  MeasuredNoOverlapDiagnostics,
  MeasuredNoOverlapOptions,
  MeasuredNoOverlapResult,
  MeasuredNoOverlapStatus,
  NoOverlapOptions
} from './no-overlap.js'

export { WorkerLayout, createWorkerLayout } from './worker.js'

export type {
  BrowserLayoutWorkerOwnership,
  BrowserWorkerIncrementalLayoutOptions,
  BrowserWorkerLayout,
  BrowserWorkerLayoutOptions
} from './browser-layout-worker.js'

export {
  LAYOUT_WORKER_PROTOCOL,
  createLayoutInputFromWorkerDto,
  createLayoutWorkerInput,
  isLayoutWorkerResponse,
  serveLayoutWorker
} from './worker-protocol.js'

export type {
  LayoutWorkerCancelMessage,
  LayoutWorkerEdgeDto,
  LayoutWorkerFields,
  LayoutWorkerHandler,
  LayoutWorkerInput,
  LayoutWorkerInputOptions,
  LayoutWorkerNodeDto,
  LayoutWorkerPlainValue,
  LayoutWorkerRequestMessage,
  LayoutWorkerResponseMessage,
  LayoutWorkerRunControl,
  LayoutWorkerRunMessage,
  LayoutWorkerScalar,
  LayoutWorkerScope,
  LayoutWorkerSnapshotDto
} from './worker-protocol.js'

export {
  freezeLayoutGeometryProvenance,
  freezeLayoutGeometrySnapshot
} from './geometry.js'

export type {
  WorkerLayoutOptions,
  WorkerLayoutRequest,
  WorkerLayoutTransport
} from './worker.js'

export { isSameLayoutConfiguration } from './types.js'
export type {
  CustomGraphLayout,
  CustomLayoutNodePosition,
  CustomLayoutResult,
  LayoutArtifactRequest,
  LayoutArtifactUpdate,
  LayoutCapabilities,
  LayoutEdgeRoute,
  LayoutGeometryProvenance,
  LayoutGeometrySnapshot,
  LayoutLabelGeometry,
  LayoutLabelOwnerType,
  LayoutLabelPlacement,
  LayoutNodeGeometry,
  LayoutOutputRequest,
  LayoutClosedGroup,
  LayoutGroup,
  LayoutPadding,
  LayoutRevision,
  LayoutRunContext,
  LayoutSize,
  LayoutViewIdentity,
  GraphLayout,
  LayoutInput,
  LayoutNodePosition,
  LayoutResult
} from './types.js'

export { applyComponentPacking } from './component-packing.js'
export type {
  ComponentPackingOptions,
  ComponentPackingResult,
  PackedComponent
} from './component-packing.js'

export type { SharedLine, SharedLines } from './shared-lines.js'
export { ObstacleRouter, createObstacleRouter } from './obstacle-router.js'
export { isRightAngledPicture, rerouteEdges } from './reroute.js'
export { resolveObstacleRouterOptions } from './obstacle-router-options.js'
export type {
  ObstaclePortSide,
  ObstaclePortSides,
  ObstacleRouterOptions,
  ResolvedObstacleRouterOptions
} from './obstacle-router-options.js'
export type {
  ObstacleRoutingContext,
  ObstacleEdgeDiagnostic,
  ObstacleRoutingDiagnostics
} from './obstacle-router.js'

export { diagnoseLayout } from './diagnostics.js'
export type {
  LayoutDiagnosticsOptions,
  LayoutDiagnosticsInput,
  LayoutDiagnosticStatus,
  LayoutDiagnosticExample,
  LayoutDiagnosticRule,
  LayoutDisplacementDiagnostic,
  LayoutDiagnosticsReport
} from './diagnostics.js'

export {
  StableIncrementalLayout,
  StableIncrementalFailure,
  createStableIncrementalLayout,
  DEFAULT_STABLE_INCREMENTAL_LIMITS
} from './stable-incremental.js'
export type {
  StableIncrementalLayoutOptions,
  StableIncrementalLimits,
  StableIncrementalBaseline,
  StableIncrementalReport
} from './stable-incremental.js'

export {
  LayoutPipeline,
  LayoutPipelineFailure,
  createLayoutPipeline
} from './pipeline.js'
export type {
  PipelineConstraintKind,
  LayoutPipelineConstraints,
  LayoutPipelineContext,
  LayoutPipelineStage,
  LayoutPipelineOptions,
  LayoutPipelineStageDiagnostic,
  LayoutPipelineResult
} from './pipeline.js'
export {
  StableHierarchyLayout,
  createStableHierarchyLayout,
  captureHierarchyBaseline
} from './stable-hierarchy.js'
export type {
  HierarchyBaseline,
  HierarchyStabilityOptions,
  StableHierarchyLayoutOptions
} from './stable-hierarchy.js'

export type {
  ArrangementOptions,
  DirectLayout,
  EdgeField,
  LayoutRegion,
  NodeField,
  RegionLayout,
  SteppedLayout
} from './arrangements/arrange.js'
export type {
  ParentOptions,
  TreeArrangementOptions
} from './arrangements/forest.js'
export { createColumnsLayout } from './arrangements/columns.js'
export type { ColumnsLayoutOptions } from './arrangements/columns.js'
export { createLineageLayout } from './arrangements/lineage.js'
export type { LineageLayoutOptions } from './arrangements/lineage.js'
export { createSwimlaneLayout } from './arrangements/swimlanes.js'
export type { SwimlaneLayoutOptions } from './arrangements/swimlanes.js'
export { createLaneTable } from './arrangements/lane-table.js'
export type {
  LaneAxis,
  LaneTable,
  LaneTableState,
  TableLane
} from './arrangements/lane-table.js'
export { createLaneTableLayout } from './arrangements/lane-table-layout.js'
export type {
  LaneTableGeometry,
  LaneTableLayout,
  LaneTableLayoutOptions,
  PlacedLane
} from './arrangements/lane-table-layout.js'
export { createTimelineLayout } from './arrangements/timeline.js'
export type {
  TimelineLayoutOptions,
  TimelineLayout
} from './arrangements/timeline.js'
export { createScatterLayout } from './arrangements/scatter.js'
export type {
  ScatterLayoutOptions,
  ScatterLayout
} from './arrangements/scatter.js'
export {
  createArcLayout,
  createSpiralLayout,
  createHoneycombLayout,
  createSnakeLayout,
  createHiveLayout
} from './arrangements/lines.js'
export type {
  ArcLayoutOptions,
  SpiralLayoutOptions,
  HoneycombLayoutOptions,
  SnakeLayoutOptions,
  HiveLayoutOptions,
  OrderedLayoutOptions
} from './arrangements/lines.js'
export {
  createMindMapLayout,
  createBalloonLayout,
  createIndentedLayout,
  createDendrogramLayout,
  createFishboneLayout
} from './arrangements/trees.js'
export type {
  MindMapLayoutOptions,
  BalloonLayoutOptions,
  IndentedLayoutOptions,
  DendrogramLayoutOptions,
  FishboneLayoutOptions
} from './arrangements/trees.js'
export { createOrganicLayout } from './arrangements/organic.js'
export type {
  OrganicLayoutOptions,
  OrganicShape
} from './arrangements/organic.js'
export { createFamilyTreeLayout } from './arrangements/family-tree.js'
export type { FamilyTreeLayoutOptions } from './arrangements/family-tree.js'
export { createOrgChartLayout } from './arrangements/org-chart.js'
export type {
  OrgChartLayoutOptions,
  TeamPlacement
} from './arrangements/org-chart.js'
export {
  createClusterLayout,
  createTreemapLayout
} from './arrangements/groups.js'
export type {
  ClusterLayoutOptions,
  TreemapLayoutOptions
} from './arrangements/groups.js'
export { createOrthogonalLayout } from './arrangements/orthogonal.js'
export type { OrthogonalLayoutOptions } from './arrangements/orthogonal.js'
export { createSankeyLayout } from './arrangements/flows.js'
export type {
  FlowArc,
  FlowBand,
  FlowLayout,
  FlowRibbon,
  SankeyLayoutOptions
} from './arrangements/flows.js'
export { createChordLayout } from './arrangements/chords.js'
export type { ChordLayoutOptions } from './arrangements/chords.js'
export {
  createStressLayout,
  createForceAtlasLayout
} from './arrangements/distances.js'
export type {
  StressLayoutOptions,
  ForceAtlasLayoutOptions
} from './arrangements/distances.js'
