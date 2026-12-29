export {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  readAppNodeSize
} from '@graphspotlight/core'

export { graphScreenPoint } from './surface-point.js'
export { type EdgeAutoPanOptions } from './edge-auto-pan.js'
export type {
  GraphRegionLimits,
  ResolvedGraphRegionLimits,
  GraphRegionSelection,
  GraphRegionNode,
  GraphRegionEdge,
  GraphRegionCaptureData,
  GraphRegionCaptureOptions,
  GraphRegionContext,
  GraphRegionProposal,
  GraphRegionCaptureStart
} from './region-contract.js'
export type {
  GraphGroupDragOptions,
  GraphNodeDragGroupOptions,
  GraphNodeDragGroupMember,
  GraphNodeDragGroupState,
  GraphNodeDragGroupMove,
  GraphNodeDragGroupSession,
  GraphNodeDragGroupStart
} from './drag-group-contract.js'
export {
  createEdgeBundles,
  createEdgeBundlingRenderer
} from './edge-bundling.js'
export type {
  EdgeBundlingOptions,
  EdgeBundlingReport,
  EdgeBundlingResult,
  EdgeBundle,
  EdgeBundleMember,
  EdgeBundlePick,
  EdgeBundlingController
} from './edge-bundling.js'

export {
  createNumericStyleScale,
  createRadiusStyleScale,
  createColorStyleScale,
  createCategoricalStyleScale
} from './scales.js'
export type {
  StyleScale,
  ScaleLegendEntry,
  NumericScaleOptions,
  ColorScaleOptions
} from './scales.js'

export {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  exportGraphImage,
  resolveGraphItemAnchor
} from './contract.js'
export { exportGraphSvg } from './contract.js'
export type {
  GraphSvgExport,
  GraphSvgExportOptions,
  GraphSvgVisualReference
} from './svg-export.js'
export type {
  GraphSvgPaint,
  GraphSvgPrimitive,
  GraphSvgPathCommand
} from './svg-primitives.js'
export {
  SlimCanvasGraphRenderer,
  resolveVisibleLabelIds
} from './canvas-renderer.js'
export { CanvasGraphRenderer } from './full-canvas-renderer.js'
export { OnDemandCanvasGraphRenderer } from './on-demand-canvas-renderer.js'
export {
  resolveEdgeGeometries,
  distanceToEdgePath,
  traceEdgePath,
  type EdgePathGeometry
} from './edge-geometry.js'
export {
  GRAPHORA_STYLE_ATTRIBUTE,
  mergeInteractionRenderState,
  resolveEdgeStyle,
  renderColorScheme,
  resolveInteractionStyles,
  resolveLabelStyle,
  resolveNodeStyle,
  resolveRenderTheme
} from './styles.js'

export type {
  AutomaticLabelOptions,
  SlimCanvasGraphRendererOptions
} from './canvas-renderer.js'
export type { CanvasGraphRendererOptions } from './on-demand-canvas-renderer.js'

export type {
  BuiltInNodeShape,
  BuiltInEdgeShape,
  CanvasPickResult,
  DenseEdgeStyle,
  EdgePickResult,
  GraphImageExport,
  GraphImageAssetFallback,
  GraphImageExportOptions,
  GraphImageExportType,
  GraphRenderer,
  RenderedFitOptions,
  GraphItemRef,
  GraphItemAnchor,
  GraphItemAnchorResult,
  GraphItemLabel,
  GraphBackdrop,
  GraphRenderFrame,
  GraphRendererFrameCapability,
  InteractionRenderState,
  MissPickResult,
  NodePickResult,
  PickResult,
  PickResultBase,
  RenderArrowStyle,
  RenderEdge,
  RenderEdgeSource,
  RenderItemKind,
  RenderLabel,
  EdgeLabelPathAnchor,
  EdgeLabelPathPosition,
  EdgeLabelPathSide,
  RenderNode,
  RenderSize,
  RenderSnapshot,
  RenderViewIdentity,
  ResolvedEdgeStyle,
  LabelPart,
  LabelParts,
  ResolvedLabelStyle,
  ResolvedNodeStyle,
  ResolvedTheme
} from './contract.js'

export type {
  EdgeStyleInput,
  InteractionItemStyleInput,
  InteractionRenderStateInput,
  InteractionStyleInput,
  InteractionStyleMode,
  LabelStyleInput,
  NodeStyleInput,
  RenderColorScheme,
  RenderThemeInput,
  ResolveEdgeStyleInput,
  ResolveLabelStyleInput,
  ResolveNodeStyleInput,
  ResolvedInteractionStyleSet
} from './styles.js'

export {
  DEFAULT_VIEWPORT_PADDING,
  DEFAULT_VIEWPORT_STATE,
  clampViewportZoom,
  clampZoom,
  createViewport,
  createViewportConstraints,
  constrainViewportToBounds,
  fitWorldRectangle,
  fitBounds,
  panBy,
  screenToWorld,
  setViewport,
  worldToScreen,
  zoomAt
} from './viewport.js'

export type {
  FitBoundsOptions,
  ScreenPoint,
  ViewportChangeReason,
  ViewportChangedEvent,
  ViewportEvent,
  ViewportEventBase,
  ViewportFitEvent,
  ViewportPadding,
  ViewportPaddingInput,
  ViewportPannedEvent,
  ViewportPartial,
  ViewportSize,
  ViewportState,
  ViewportConstraints,
  WorldRectangle,
  ViewportZoomedEvent,
  WorldPoint
} from './viewport.js'

export {
  BUILT_IN_NODE_SHAPES,
  BUILT_IN_EDGE_SHAPES,
  NODE_SHAPE_OUTLINES,
  nodeBoundary as nodeBodyBoundary,
  nodeExtent as nodeBodyExtent,
  paintedNodeShape,
  isBuiltInNodeShape,
  isBuiltInEdgeShape
} from './node-shapes.js'
export { strokedEdgeGeometry, trimsEdgeStroke } from './edge-decorations.js'
export { HALO_OPACITY } from './item-painter.js'
export { GRAPHORA_LIGHT_THEME, GRAPHORA_DARK_THEME } from './themes.js'
export {
  createFjordTheme,
  createMeadowTheme,
  createEmberTheme,
  createOrchidTheme,
  createGraphiteTheme,
  type GraphColorTheme
} from './color-themes.js'

export { freezeRenderSnapshot } from './immutable-snapshot.js'

export { createHtmlNodeLayer } from './html-nodes.js'
export {
  createEdgeOverlayLayer,
  edgePathToSvgPath,
  type EdgeOverlayContext,
  type EdgeOverlayContent,
  type EdgeOverlayVisual,
  type EdgeOverlayLayerOptions
} from './edge-overlays.js'
export type {
  HtmlNodeMeasurementHost,
  HtmlNodeCardContext,
  HtmlNodeCard,
  HtmlNodeResizeObserver,
  HtmlNodeLayerOptions
} from './html-nodes.js'

export { createCanvasImageCache } from './image-assets.js'
export type {
  LoadedCanvasImage,
  CanvasImageState,
  CanvasImageAsset,
  CanvasImageCache,
  CanvasImageCacheOptions
} from './image-assets.js'
export {
  createCanvasRingVisual,
  createCanvasIconVisual,
  createCanvasMeterVisual,
  withCanvasNodeBadge,
  createCanvasImageVisual
} from './visual-presets.js'
export type {
  CanvasRingVisualOptions,
  CanvasIconKind,
  CanvasIconVisualOptions,
  CanvasMeterVisualOptions,
  CanvasNodeBadgeOptions,
  CanvasImageVisualOptions
} from './visual-presets.js'

export {
  createCardVisual,
  createMetricCardVisual,
  createFieldCardVisual,
  createProgressCardVisual,
  createProgressRingVisual,
  createActivityRingsVisual,
  createPieVisual,
  createGaugeVisual,
  createBarsVisual,
  createSparklineVisual,
  createRadarVisual,
  createFillLevelVisual,
  createAvatarVisual,
  createHeatTilesVisual,
  createPulseVisual
} from './node-visuals.js'
export type {
  VisualStatus,
  NodeVisualOptions,
  CardVisualOptions,
  MetricCardVisualOptions,
  FieldCardVisualOptions,
  ProgressCardVisualOptions,
  ProgressRingVisualOptions,
  ActivityRingsVisualOptions,
  PieVisualOptions,
  GaugeVisualOptions,
  BarsVisualOptions,
  SparklineVisualOptions,
  RadarVisualOptions,
  FillLevelVisualOptions,
  AvatarVisualOptions,
  HeatTilesVisualOptions,
  PulseVisualOptions
} from './node-visuals.js'
export {
  createGradientEdgeVisual,
  createFlowEdgeVisual,
  createCometEdgeVisual,
  createTaperedEdgeVisual,
  createDoubleEdgeVisual,
  createRoadEdgeVisual,
  createRailEdgeVisual,
  createChevronEdgeVisual,
  createWaveEdgeVisual,
  createProgressEdgeVisual,
  createNeonEdgeVisual
} from './edge-visuals.js'
export type {
  EdgeVisualOptions,
  MovingEdgeVisualOptions,
  GradientEdgeVisualOptions,
  CometEdgeVisualOptions,
  DoubleEdgeVisualOptions,
  RoadEdgeVisualOptions,
  WaveEdgeVisualOptions,
  ProgressEdgeVisualOptions
} from './edge-visuals.js'
export type { VisualPalette } from './visual-marks.js'

export { fitCanvasPixelRatio } from './pixel-ratio.js'
export { warnUndrawableColor } from './color-warning.js'
export { createCanvasEdgeStrokeVisual } from './custom-visuals.js'
export {
  createCanvasEdgePatternVisual,
  type CanvasEdgePattern
} from './edge-pattern.js'
export {
  createWaterpipeEdgeVisual,
  type WaterpipeEdgeOptions
} from './waterpipe.js'
export type {
  CanvasVisualBounds,
  CanvasVisualExportStatus,
  CanvasNodeVisual,
  CanvasEdgeVisual,
  CanvasNodeVisualContext,
  CanvasEdgeVisualContext,
  CanvasNodeBodyPaint,
  CanvasVisualFrame,
  CanvasVisualsOptions
} from './custom-visuals.js'

export {
  pathAnchorCandidates,
  pathAnchorOnPathCandidates,
  placeRenderLabels,
  samplePath
} from './label-placement.js'
export {
  normalizeEdgeCrossingOptions,
  resolveEdgeCrossings,
  edgeCrossingContains
} from './edge-crossings.js'
export { traceEdgeCrossingDisplay } from './edge-paths.js'
export type {
  EdgeCrossingOptions,
  ResolvedEdgeCrossingOptions,
  EdgeCrossingBounds,
  EdgeCrossingBridge,
  EdgeCrossingDisplayPart,
  EdgeCrossingDisplay,
  EdgeCrossingOmission,
  EdgeCrossingReport,
  EdgeCrossingContext,
  EdgeCrossingPathSink
} from './edge-crossings.js'
export { layoutLabelText } from './label-layout.js'
export {
  resolveEdgeDash,
  resolveEdgeMarkerGeometries,
  edgeMarkerContains,
  MAX_EDGE_MARKER_SIZE,
  MAX_STROKE_DASH_ENTRIES,
  MIN_STROKE_DASH_CYCLE
} from './edge-decorations.js'
export type {
  EdgeMarkerGeometry,
  EdgeMarkerBase,
  EdgeMarkerBounds,
  EdgeMarkerPrimitive
} from './edge-decorations.js'
export type { NodeBadge, NodeBadgePosition, NodeLabelFit } from './contract.js'
export type { EdgeMarkerShape, ResolvedEdgeMarkerStyle } from './contract.js'
export { pickRenderLabel } from './label-picking.js'
export type { LabelHit, LabelPickResult } from './contract.js'
export type {
  LabelTextMetrics,
  LabelTextLine,
  LabelTextLayout
} from './label-layout.js'
export {
  resolveRenderLabelLayouts,
  estimateLabelTextMetrics
} from './label-rendering.js'
export type {
  NodeLabelPresentationOptions,
  NodeLabelSizeOptions,
  WorldLabelSizeOptions,
  PositionedRenderLabel,
  RenderLabelLayouts,
  RenderLabelLayoutOptions
} from './label-rendering.js'
export type {
  LabelPlacementOptions,
  LabelPlacementContext,
  LabelRectangle,
  LabelBoundsMeasurer,
  RenderLabelPlacement,
  LabelPlacementReport
} from './label-placement.js'

export { resolveDisplayDetail } from './display-detail.js'
export type {
  DisplayDetailMode,
  DisplayDetailOptions,
  DisplayDetailContext,
  DisplayDetailDecision
} from './display-detail.js'

export type {
  GraphLayer,
  CanvasGraphLayer,
  HtmlGraphLayer,
  GraphLayerHandle,
  GraphLayerCoordinates,
  CanvasLayerOrder,
  GraphLayerBounds,
  GraphLayerContext,
  GraphLayerMountContext
} from './layers.js'

export {
  createGraphAnnotations,
  parseGraphAnnotations,
  GraphAnnotationPublicationError,
  GRAPH_ANNOTATION_WORLD_LIMIT,
  GRAPH_ANNOTATION_OFFSET_LIMIT
} from './annotations.js'
export type {
  GraphAnnotationAnchor,
  GraphAnnotationShape,
  GraphAnnotation,
  GraphAnnotationsDocument,
  GraphAnnotationsState,
  GraphAnnotationLimits,
  GraphNoteState,
  GraphNoteType,
  GraphAnnotations
} from './annotations.js'
export {
  resolveGraphAnnotations,
  createGraphAnnotationLayer
} from './annotation-layer.js'
export type {
  GraphAnnotationView,
  GraphAnnotationProvenance,
  GraphAnnotationContext,
  GraphAnnotationStyle,
  GraphAnnotationMeasure,
  GraphAnnotationStatus,
  GraphAnnotationDistance,
  GraphAnnotationDistanceFormat,
  ResolvedGraphAnnotation,
  ResolvedGraphAnnotationShape,
  GraphAnnotationResolution,
  GraphAnnotationLayer
} from './annotation-layer.js'
export type {
  EdgeFlowSourceContext,
  EdgeFlowOptions,
  EdgeFlowDot,
  EdgeFlowReport
} from './edge-flow.js'

export type {
  StyleTransitionOptions,
  StyleTransitionChannel,
  StyleTransitionPaint,
  StyleTransitionReport
} from './style-transitions.js'

export { type WorldStrokeOptions } from './world-strokes.js'

export { createAtlasTheme, type AtlasTheme } from './atlas.js'

export { createLabelParts, labelPartAt } from './label-parts.js'
export {
  createEdgeBadges,
  type EdgeBadge,
  type EdgeBadgesOptions
} from './edge-badges.js'
export {
  attachEventRings,
  type EventMark,
  type EventMarkLook,
  type EventRings,
  type EventRingsOptions,
  type EventRingsRenderer
} from './event-rings.js'
export {
  addWatermark,
  type WatermarkOptions,
  type WatermarkPosition
} from './watermark.js'
