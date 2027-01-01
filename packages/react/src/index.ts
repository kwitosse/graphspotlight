// Lets a React Server Component, for example a Next.js page, render these
// components. Without it the server evaluates client-only React APIs and fails.
'use client'

import * as React from 'react'
export { useGraphSelector, useGraphExtension } from './hooks.js'
export type {
  GraphSelectorOptions,
  GraphExtensionHookOptions
} from './hooks.js'
export { GraphResultList } from './result-list.js'
export type { GraphResultListProps } from './result-list.js'

import { selectionProposals } from './companion.js'
export { GraphCompanion } from './companion.js'
export type { GraphCompanionProps } from './companion.js'

export { createReactHtmlNodeLayer } from './html-nodes.js'
export type {
  GraphHtmlReactRoot,
  ReactHtmlNodeLayerOptions
} from './html-nodes.js'
export {
  createReactEdgeOverlayLayer,
  type ReactEdgeOverlayLayerOptions,
  type ReactEdgeOverlayVisual
} from './edge-overlays.js'

import {
  toggleClicked,
  useGraphStructure,
  useStructureLayers,
  type GraphStructure,
  type GraphStructureProps
} from './structure.js'
export type { GraphGroupBackground, GraphStructureProps } from './structure.js'

import {
  GraphViewContext,
  graphViewInternals,
  reportMissingLayers
} from './view.js'
export { useGraphView } from './view.js'

export { GraphControls, GraphMinimap, GraphPanel } from './controls.js'
export { GraphLegend } from './legend.js'
export type { GraphLegendProps } from './legend.js'
export {
  GraphChanges,
  GraphAnalysis,
  GraphContextMenu,
  GraphDescription,
  GraphDetails,
  GraphExpand,
  GraphMergedEdges,
  GraphFilter,
  GraphGrid,
  GraphHiddenNote,
  GraphHistory,
  GraphLoading,
  GraphNeighborhood,
  GraphNotes,
  GraphLayoutPicker,
  GraphSavedViews,
  GraphPathFinder,
  GraphPatternFinder,
  GraphPopover,
  GraphSearch,
  GraphGroupPicker,
  GraphStylePicker,
  GraphTable,
  GraphToolbar
} from './explore.js'
export type {
  GraphChangesProps,
  GraphChangesRef,
  GraphAnalysisProps,
  GraphAnalysisRef,
  GraphContextMenuProps,
  GraphContextMenuRef,
  GraphMenuEntry,
  GraphMenuItem,
  GraphSubmenu,
  GraphDescriptionProps,
  GraphDetailsProps,
  GraphExpandProps,
  GraphMergedEdgesProps,
  GraphExpandRef,
  GraphMergedEdgesRef,
  GraphFilterProps,
  GraphGridProps,
  GraphHiddenNoteProps,
  GraphHistoryProps,
  GraphHistoryRef,
  GraphLoadingProps,
  GraphNeighborhoodProps,
  GraphNotesProps,
  GraphNotesRef,
  GraphLayoutPickerProps,
  GraphLayoutPickerRef,
  GraphSavedViewsProps,
  GraphSavedViewsRef,
  GraphPathFinderProps,
  GraphPathFinderRef,
  GraphPatternFinderProps,
  GraphPatternFinderRef,
  GraphPopoverProps,
  GraphSearchProps,
  GraphGroupPickerProps,
  GraphStylePickerProps,
  GraphTableProps,
  GraphToolbarProps
} from './explore.js'
export { GraphEdgeContent, GraphEdgeLine } from './edge-content.js'
export type {
  GraphEdgeContentProps,
  GraphEdgeLineProps
} from './edge-content.js'
export type {
  GraphEdgeContentItem,
  GraphEdgeLineItem
} from '@graphspotlight/engine'
export type { SkippedEdge } from '@graphspotlight/core'
export {
  bridgeHiddenNodes,
  getExpandMenuItems,
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems,
  getGroupMenuItems,
  getHideMenuItems
} from '@graphspotlight/engine'
export type {
  GraphExpandTexts,
  GraphFilterFacet,
  GraphFilterHidden,
  GraphFilterRange,
  GraphFilterRanges,
  GraphHiddenItems,
  GraphHistoryChange,
  GraphHistoryPart,
  GraphHistoryState,
  GraphHistoryStep,
  GraphItem,
  GraphItemIds,
  GraphMenuTarget,
  GraphNeighborRequest,
  GraphMergedEdge,
  GraphMergeMenuTexts,
  GraphSelectField,
  GraphSelectMenuOptions,
  GraphDownloadMenuOptions,
  GraphDownloadMenuTexts,
  GraphSelectMenuTexts,
  GraphNeighborhoodDirection,
  GraphNeighborhoodFocus,
  GraphNeighbors,
  GraphNoPathReason,
  GraphPath,
  GraphConnection,
  GraphConnectNodes,
  GraphChangeKind,
  GraphChangeSet,
  GraphChangesTexts,
  GraphChangesVersion,
  GraphNotesSort,
  GraphNotesTexts,
  GraphNamedView,
  GraphLayoutChoice,
  GraphLayoutName,
  GraphLayoutPickerTexts,
  GraphSavedViewsTexts,
  GraphPathFinderChange,
  GraphPatternField,
  GraphPatternFinderChange,
  GraphPatternFinderTarget,
  GraphPatternMatch,
  GraphPatternShape,
  GraphPopoverSide,
  GraphAnalysisAnswer,
  GraphAnalysisChange,
  GraphAnalysisQuestion,
  GraphStyleChoice,
  GraphGroupField,
  GraphGroupingChoice,
  GraphGroupMenuTexts,
  GraphGroupPickerTexts,
  GraphOwnGroup,
  GraphStyleField,
  GraphSummary,
  GraphTableEdgeColumn,
  GraphTableNodeColumn,
  GraphTableSort,
  GraphTableValue,
  GraphViewProjection
} from '@graphspotlight/engine'
export type {
  GraphAnnotation,
  GraphAnnotationAnchor,
  GraphAnnotations,
  GraphNoteState,
  GraphNoteType
} from '@graphspotlight/renderer'
export { createGraphAnnotations } from '@graphspotlight/renderer/internal'
export { GraphEventTimeline } from './event-timeline.js'
export type {
  GraphEventTimelineProps,
  GraphEventTimelineRef
} from './event-timeline.js'
export type {
  GraphEventTimelineSort,
  GraphEventTimelineTexts
} from '@graphspotlight/event-timeline'
export { GraphTimeline } from './timeline.js'
export type { GraphTimelineProps, GraphTimelineRef } from './timeline.js'
export type {
  GraphItemTime,
  GraphLegendItem,
  GraphLegendScale,
  GraphLegendSection,
  GraphTime,
  GraphTimeSpan
} from '@graphspotlight/engine'
export type {
  GraphControlLabels,
  GraphControlsProps,
  GraphMinimapProps,
  GraphPanelPosition,
  GraphPanelProps
} from './controls.js'

import {
  type GraphEvent,
  type GraphId,
  type Point,
  type RawGraph,
  type RawGraphInput,
  type SkippedEdge,
  skipInvalidEdges
} from '@graphspotlight/core'
import {
  createNewNodeFollower,
  type GraphNewNodeFollower,
  createGraphEngine,
  createGraphPositionMemory,
  frameInitialGraph,
  startInitialLayout,
  type GraphEdgeAnchorResolver,
  type GraphEngine,
  type GraphEngineFitOptions,
  type GraphEngineLayoutOptions,
  type GraphEngineLayoutRun,
  type GraphEngineViewportAnimationOptions,
  type GraphFollowNewNodesOptions,
  type GraphOverviewOptions,
  type GraphPositionMemory,
  type GraphStyleRules,
  type GraphViewFilter,
  type GraphViewGroup,
  type GraphViewGrouping,
  type GraphViewProjection,
  type GraphDescriptionHandle,
  type GraphDescriptionOptions,
  type GraphRowPath,
  type GraphRowTarget,
  type GraphViewportChangeSource,
  type ViewNodeProvenance
} from '@graphspotlight/engine'
import {
  hasNoPlaces,
  holdView,
  releaseView,
  startDataUpdate,
  cardLayoutOptions,
  createNodeContentStore,
  type NodeContentStore,
  centerGraphOnNode,
  attachHiddenDescription,
  createGraphPins,
  createSkippedEdgeReport,
  warn,
  fillParent,
  isArranging,
  onLayoutFit,
  placeAfterFailure,
  reportFailedDataFilters,
  roomOptions,
  runGraphLayout,
  clearViewForGraph,
  updateGraphPresentation,
  moveGraphCamera,
  type GraphPresentation,
  type ParentFill,
  withGroupBoxes
} from '@graphspotlight/engine/internal'
import {
  OnDemandCanvasGraphRenderer,
  SlimCanvasGraphRenderer,
  createViewport,
  exportGraphImage,
  exportGraphSvg,
  fitBounds,
  screenToWorld,
  worldToScreen,
  graphScreenPoint
} from '@graphspotlight/renderer/internal'
import type { MinimapLayerRegistrar } from '@graphspotlight/layer-minimap'
import type {
  HighlightNeighborsTrigger,
  NeighborhoodHighlightMode,
  GraphInputController,
  GraphContextMenuEvent as InteractionContextMenuEvent,
  GraphInputDragEvent,
  GraphInputDragLifecycleEvent,
  GraphInputDoubleClickZoomEvent,
  GraphInputPolicy,
  GraphNodeDoubleClickEvent,
  GraphItemListHandle,
  GraphItemListOptions,
  GraphListConnection,
  GraphListGroup,
  GraphListItem,
  GraphPointerInput,
  GraphRegionEvent,
  HoverState,
  HoverTarget,
  HighlightStateInput,
  SelectionState,
  SelectionStateInput
} from '@graphspotlight/interactions'
import {
  attachGraphItemList,
  createGraphInputController,
  contextMenuEventFromPick,
  isGraphInputTarget,
  isGraphGestureEscape,
  clickEventFromPick,
  clearSelection,
  createHoverState,
  createHighlightState,
  createSelectionState,
  hoverTargetFromPick,
  highlightToInteractionRenderState,
  selectionToInteractionRenderState,
  updateHoverFromPick,
  createGraphSourceUpdates,
  type GraphSourceUpdates,
  isGraphKeyTarget,
  handleGraphPointerDown,
  createGraphHoverEffects,
  prepareInput,
  handleGraphWheel,
  attachSharedScroll,
  DEFAULT_INPUT_POLICY,
  resolveGraphInputPolicy,
  graphTouchAction,
  isGraphWheelTarget,
  type GraphHoverEffects
} from '@graphspotlight/interactions/internal'
import type {
  CustomGraphLayout,
  GraphLayout,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import { isSameLayoutConfiguration } from '@graphspotlight/layouts/runtime'
import type {
  CanvasGraphRenderer,
  AutomaticLabelOptions,
  CanvasVisualsOptions,
  GraphImageExport,
  GraphImageExportOptions,
  GraphSvgExport,
  GraphSvgExportOptions,
  GraphRenderer,
  InteractionStyleInput,
  InteractionStyleMode,
  PickResult,
  LabelHit,
  RenderThemeInput,
  ScreenPoint,
  ViewportPartial,
  ViewportState,
  WorldPoint
} from '@graphspotlight/renderer'

import {
  createTooltipStore,
  GraphTooltip,
  type GraphTooltipRender,
  type TooltipStore
} from './tooltip.js'
import {
  NodeContent,
  useNodeContentLook,
  type GraphNodeRender
} from './node-content.js'
export type { GraphTooltipRender } from './tooltip.js'
export type { GraphNodeRender } from './node-content.js'
export { GraphRow } from './rows.js'
export type { GraphRowProps } from './rows.js'
export type {
  GraphNodeContent,
  GraphRowPath,
  GraphRowTarget
} from '@graphspotlight/engine'
export type { GraphTooltipItem } from '@graphspotlight/interactions'

export type GraphRendererFactory<NodeData, EdgeData> = () => GraphRenderer<
  NodeData,
  EdgeData
>

export type GraphInteractionOptions = GraphInputPolicy

import type { GraphRegionProposal } from '@graphspotlight/renderer'
export type GraphSelectionInput = SelectionStateInput
export type GraphSelectionState = SelectionState
export type GraphHoverTarget = HoverTarget
export type { GraphItemListOptions }
export type { GraphEngine } from './engine.js'
// Types that the props use, so that an app needs no second import.
export type {
  GraphEngineFitOptions,
  GraphFollowNewNodesOptions,
  GraphOverviewOptions,
  GraphId,
  GraphImageExportOptions,
  GraphSvgExport,
  GraphSvgExportOptions,
  CustomGraphLayout,
  GraphLayout,
  GraphListConnection,
  GraphListGroup,
  GraphListItem,
  GraphStyleRules,
  GraphViewFilter,
  GraphViewGroup,
  GraphViewportChangeSource,
  HighlightNeighborsTrigger,
  NeighborhoodHighlightMode,
  RawGraph,
  RawGraphInput
}
export type GraphUpdatePolicy = 'auto' | 'relayout' | 'preserve'

export interface GraphNodeClickEvent<
  NodeData = unknown
> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  /** The `data` of the node in your graph. */
  readonly data: NodeData | undefined
  /** Set when the node stands for a closed group. */
  readonly groupId?: string
}

export interface GraphEdgeClickEvent<
  EdgeData = unknown
> extends GraphPointerEventBase {
  readonly edgeId: GraphId
  /** The `data` of the edge in your graph. */
  readonly data: EdgeData | undefined
}

export type { GraphNodeDoubleClickEvent }
export type GraphCanvasClickEvent = GraphPointerEventBase

export interface GraphNodeDragEvent<
  NodeData = unknown
> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: NodeData | undefined
  readonly position: Point
  readonly previousPosition: Point | null
  readonly group?: GraphInputDragEvent<NodeData>['group']
  /**
   * Only at the end of a drag that something interrupted, for example `escape`
   * or a second finger. `position` is where the node is now.
   */
  readonly cancelReason?: string
}

/** Observe threshold-based drags independently of the legacy pointer callbacks. */
export type GraphNodeDragLifecycleEvent<NodeData = unknown> =
  GraphNodeDragEvent<NodeData> &
    (
      | { readonly phase: 'started' | 'completed' }
      | { readonly phase: 'cancelled'; readonly reason: string }
    )

export interface GraphPointerEventBase {
  /** Set when the pointer was on a label. */
  readonly label?: LabelHit
  /** In CSS pixels from the top left corner of the graph. */
  readonly screenPoint: ScreenPoint
  /** The same point in the coordinates that node positions use. */
  readonly worldPoint: WorldPoint
  /** The camera at that moment. */
  readonly viewport: ViewportState
  readonly nativeEvent: PointerEvent | MouseEvent | WheelEvent
}

export type GraphContextMenuEvent<
  NodeData = unknown,
  EdgeData = unknown
> = InteractionContextMenuEvent<NodeData, EdgeData> & {
  readonly nativeEvent: MouseEvent | KeyboardEvent
}

// Infer data types from `graph`, so that an untyped layout cannot widen them.
type FromGraph<Data> = [Data][Data extends unknown ? 0 : never]

export interface GraphProps<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphStructureProps {
  /**
   * Content above the drawing, such as `GraphControls`, `GraphMinimap` or your
   * own `GraphPanel`.
   */
  readonly children?: React.ReactNode
  /**
   * Nodes with a unique `id`, edges with `source` and `target`. Your own record
   * goes in `data`. Keep the reference stable: a new object loads the data again.
   */
  readonly graph: RawGraphInput<NodeData, EdgeData>
  /**
   * What an invalid edge does, for example one that points to a missing node.
   * `error`, the default, rejects the whole graph. `skip` draws the rest and
   * lists the skipped edges in `onEdgesSkipped`.
   */
  readonly invalidEdges?: 'error' | 'skip'
  /**
   * Called with the edges that `invalidEdges="skip"` left out of a new graph, and
   * with an empty list once a later graph has none. Each names its `id`,
   * `source`, `target` and what is wrong. Without this prop, the console tells.
   */
  readonly onEdgesSkipped?: (edges: readonly SkippedEdge[]) => void
  /**
   * Draws every node as your own React content, for example a card with a
   * button. The graph measures the content, keeps the cards apart in the layout
   * and ends the edges at their border. Drag, click and hover work on the whole
   * card except on its buttons, links and fields. Content that changes updates
   * in place and moves nothing.
   *
   * It runs inside your component, so state and context work as usual. Closed
   * groups stay drawn nodes. An exported image shows a box with the name of the
   * node in place of a card. Needs the Canvas renderer.
   *
   * The camera frames the cards at the start and after a layout, unless you
   * pass `viewport`, `defaultViewport` or `fitToViewOnLayout={false}`.
   */
  readonly renderNode?: GraphNodeRender<NodeData>
  /**
   * The selected `GraphRow` in a card of `renderNode`, or null for none. Its path
   * is highlighted instead of `highlight`. When set, the app decides: a click
   * only calls `onSelectedRowChange`. Without it, the graph keeps track itself.
   */
  readonly selectedRow?: GraphRowTarget | null
  /**
   * What a new `graph` object does. By default nothing moves if it connects the
   * same nodes as before. Otherwise the graph is arranged again, and the camera
   * keeps what a person zoomed or panned to. `relayout` always arranges the graph
   * again and may frame it again. `preserve` keeps all known positions and places
   * new nodes next to their neighbors. Use it for live data.
   */
  readonly graphUpdatePolicy?: GraphUpdatePolicy
  /**
   * Positions the nodes. When omitted and no node has a position, a force
   * layout arranges the graph so that nodes do not stack at the origin.
   * Pass `null` to leave placement to the application.
   *
   * A built-in layout with unchanged options keeps the current arrangement, so
   * `layout={createForceLayout()}` is safe inline. Memoize layouts that take
   * callbacks: a new callback counts as a new layout and runs again.
   */
  readonly layout?: CustomGraphLayout<
    FromGraph<NodeData>,
    FromGraph<EdgeData>
  > | null
  /**
   * Options for every layout run, for example `{ measureNodes: { padding: 12
   * } }`, so that the layout leaves room for large nodes.
   */
  readonly layoutOptions?: GraphEngineLayoutOptions
  /**
   * Brings the graph into view after a layout. Without a layout, it does so
   * once when the graph is first shown. `false` leaves the camera alone, and
   * a `viewport` or `defaultViewport` wins.
   */
  readonly fitToViewOnLayout?: boolean | GraphEngineFitOptions
  /**
   * Moves the camera when a data update adds nodes that are not in view, as
   * little as needed and never closer. It pauses when a person pans or zooms,
   * and continues after a `fitToView()`. Off by default. A `viewport` or a
   * layout that fits the graph wins.
   */
  readonly followNewNodes?: boolean | GraphFollowNewNodesOptions
  /**
   * Moves nodes aside, animated, when another one needs the room. This happens
   * when a card or node grows, and they go back when it shrinks again. With
   * `graphUpdatePolicy="preserve"`, it also happens when a new node finds no free
   * place near its neighbors with clear edges. Nodes with a `position` in `graph`
   * stay then. Pinned nodes always stay. Off by default.
   */
  readonly makeRoom?: boolean
  /**
   * Whether a large graph starts as an overview of closed groups that people can
   * open. By default, a graph of more than 2,000 nodes does when `Graph` arranges
   * it and the app passes no groups and no pinned nodes. `false` always draws
   * every node. `true`, or an object that says by what to group, already makes
   * groups from 200 nodes on.
   */
  readonly overview?: boolean | GraphOverviewOptions<NodeData>
  /**
   * Nodes that keep their place in every layout and update. People can still
   * drag them. The graph takes over a list with other ids than before. People
   * can change the pins in between, so store what `onPinnedNodesChange` reports
   * to keep both in line.
   */
  readonly pinnedNodeIds?: readonly GraphId[]
  /** Pins each node that someone drags or moves with the keyboard. */
  readonly pinOnDrag?: boolean
  /**
   * After someone moves a node, routes its edges again, and those that it now
   * covers. It needs a layout with edge routes, such as the hierarchical one.
   * Pass router options to change the distances. Off by default.
   */
  readonly rerouteOnDrag?: boolean | ObstacleRouterOptions
  /** Changing the theme restyles the graph and keeps positions and camera. */
  readonly theme?: RenderThemeInput
  /**
   * Styles nodes, edges and labels from their data. Changes apply in place.
   * Keep the reference stable, for example with `useMemo`.
   */
  readonly styleRules?: GraphStyleRules<NodeData, EdgeData>
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors?: GraphEdgeAnchorResolver<NodeData, EdgeData> | null
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position. Keep the reference stable.
   */
  readonly viewFilters?: readonly GraphViewFilter<NodeData, EdgeData>[]
  /**
   * Connects visible nodes that are linked through hidden ones. Pass
   * `bridgeHiddenNodes()` for all of them. Keep the reference stable.
   */
  readonly viewProjection?: GraphViewProjection
  /** The look of selected, highlighted, hovered and dimmed items. */
  readonly interactionStyles?: InteractionStyleInput
  /**
   * `replace` drops the built-in feedback and uses only `interactionStyles`.
   * With it, highlighted edges keep their own color unless you set one.
   */
  readonly interactionStyleMode?: InteractionStyleMode
  /** Nodes and edges to highlight. Everything else is dimmed. */
  readonly highlight?: HighlightStateInput
  /**
   * Moves the camera whenever it changes. People can still move it, so store
   * what `onViewportChange` reports to keep both in line.
   */
  readonly viewport?: ViewportPartial
  /** The first camera. The graph is then not fitted into view on its own. */
  readonly defaultViewport?: ViewportPartial
  /**
   * The selected nodes and edges. When set, the app decides: a click only
   * calls `onSelectionChange`, and the picture follows this prop.
   */
  readonly selection?: GraphSelectionInput
  /** What is selected at first when the graph keeps track itself. */
  readonly defaultSelection?: GraphSelectionInput
  /**
   * What input does, for example `{ wheelAction: 'page' }`. Options that you
   * leave out keep their default. `false` turns all input off.
   */
  readonly interactive?: boolean | GraphInteractionOptions
  /**
   * Show a pointer over nodes and edges and a grabbing cursor while panning.
   * Defaults to true unless `style.cursor` is set.
   */
  readonly cursorFeedback?: boolean
  /**
   * Highlight the neighbors of the hovered node and dim everything else.
   * `true` uses direct neighbors in both directions.
   */
  readonly highlightNeighbors?: boolean | NeighborhoodHighlightMode
  /**
   * Which node `highlightNeighbors` follows. `selection` keeps the neighbors of
   * the selected nodes highlighted. `both` also follows the pointer. Defaults to
   * `hover`.
   */
  readonly highlightNeighborsOn?: HighlightNeighborsTrigger
  /**
   * Show a tooltip beside the hovered node or at the hovered edge. `true` shows
   * its label, unless a node already shows it in full. A function returns your
   * own content, or null for no tooltip.
   */
  readonly tooltip?: boolean | GraphTooltipRender<NodeData, EdgeData>
  /** Focus the graph without scrolling when it accepts a pointer down. Defaults to true. */
  readonly focusOnPointerDown?: boolean
  /**
   * When and how the default Canvas renderer draws labels. By default, labels
   * that would cover each other are hidden until you zoom in.
   * `{ mode: 'all' }` always draws all of them. With a `rendererFactory`, pass
   * these options to that renderer instead. To draw no labels at all, set
   * `theme={{ label: { visible: false } }}`.
   */
  readonly labels?: AutomaticLabelOptions
  /** Custom visuals for the default Canvas renderer. */
  readonly visuals?: CanvasVisualsOptions<NodeData, EdgeData>
  /**
   * Draws the graph with another renderer, for example WebGL. Keep the
   * function stable, because a new one builds the graph view again.
   */
  readonly rendererFactory?: GraphRendererFactory<NodeData, EdgeData>
  /**
   * Classes for the element around the drawing. Without a size of its own, the
   * graph fills its parent. The graph stays blank when neither the graph nor its
   * parent has a height.
   */
  readonly className?: string
  /** Styles for the element around the drawing. A height here wins. */
  readonly style?: React.CSSProperties
  /** Names the graph for screen readers. Defaults to `Graph visualization`. */
  readonly ariaLabel?: string
  /**
   * Defaults to a named group, or to an image when `itemList` is off. An
   * explicit `img` turns the item list off, because an image has no readable
   * content.
   */
  readonly role?: 'img' | 'group'
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. On by default. Pass texts to translate it, or `false` when the app
   * provides its own keyboard access.
   */
  readonly itemList?: boolean | GraphItemListOptions<NodeData, EdgeData>
  /**
   * Describes the graph in a few sentences for screen readers: how much there is,
   * its groups, the most connected nodes and the longest chain. The text follows
   * filters and groups. On by default. Pass `text` to write your own, or `false`
   * for none. `GraphDescription` shows it to everyone.
   */
  readonly description?: boolean | GraphDescriptionOptions
  /**
   * Pass `0` with `itemList={false}` when your app handles keys on the graph,
   * so that Tab reaches it. Without the list, the graph is otherwise a tab stop
   * only for the keys that open the context menu.
   */
  readonly tabIndex?: number
  /**
   * Called when the graph is mounted, with the same methods as the `ref`. It
   * is called again after a new `rendererFactory`.
   */
  readonly onReady?: (api: GraphRef<NodeData, EdgeData>) => void
  /**
   * Every change of the graph data, such as added nodes or moved positions.
   */
  readonly onGraphEvent?: (event: GraphEvent<NodeData, EdgeData>) => void
  /** `source` tells who moved the camera. */
  readonly onViewportChange?: (
    viewport: ViewportState,
    source?: GraphViewportChangeSource
  ) => void
  /** Reports double-click zoom start, completion or cancellation. */
  readonly onDoubleClickZoomLifecycle?: (
    event: GraphInputDoubleClickZoomEvent
  ) => void
  /** Reports why a captured pan was cancelled. */
  readonly onPanCancel?: (reason: string) => void
  /**
   * Someone selected something else. After a drawn selection, `proposal`
   * tells whether it still fits the current graph.
   */
  readonly onSelectionChange?: (
    selection: GraphSelectionState,
    proposal?: GraphRegionProposal
  ) => void
  /**
   * Someone selected a `GraphRow` or none. `path` names all rows, nodes and edges
   * that lead to it and that it leads to.
   */
  readonly onSelectedRowChange?: (
    row: GraphRowTarget | null,
    path: GraphRowPath | null
  ) => void
  /** Someone pinned or unpinned nodes. Receives all pinned nodes. */
  readonly onPinnedNodesChange?: (pinnedNodeIds: readonly GraphId[]) => void
  /**
   * The progress of a selection that someone draws with the pointer, so that
   * you can show its outline. Needs `interactive.regionSelection`.
   */
  readonly onRegionChange?: (event: GraphRegionEvent) => void
  /** The node or edge under the pointer, or null when it leaves. */
  readonly onHoverChange?: (target: GraphHoverTarget | null) => void
  /** A click or tap on a node, with your own record in `data`. */
  readonly onNodeClick?: (event: GraphNodeClickEvent<NodeData>) => void
  /** Follows two `onNodeClick` calls. Needs the `click` interaction. */
  readonly onNodeDoubleClick?: (
    event: GraphNodeDoubleClickEvent<NodeData>
  ) => void
  /** A click or tap on an edge, with your own record in `data`. */
  readonly onEdgeClick?: (event: GraphEdgeClickEvent<EdgeData>) => void
  /** A click on the empty background. */
  readonly onCanvasClick?: (event: GraphCanvasClickEvent) => void
  /** Requests host-owned actions. Call `nativeEvent.preventDefault()` to suppress the browser menu. */
  readonly onContextMenu?: (
    event: GraphContextMenuEvent<NodeData, EdgeData>
  ) => void
  /** Someone starts to drag a node. */
  readonly onNodeDragStart?: (event: GraphNodeDragEvent<NodeData>) => void
  /** Each move of a dragged node. `position` is its new place. */
  readonly onNodeDrag?: (event: GraphNodeDragEvent<NodeData>) => void
  /**
   * Follows every `onNodeDragStart` once. After a cancelled drag, `cancelReason`
   * is set and `position` is the current one. It is not called when new graph
   * data or an unmount stops the drag; `onNodeDragLifecycle` reports those too.
   */
  readonly onNodeDragEnd?: (event: GraphNodeDragEvent<NodeData>) => void
  /** Starts after the movement threshold and always reports a terminal outcome. */
  readonly onNodeDragLifecycle?: (
    event: GraphNodeDragLifecycleEvent<NodeData>
  ) => void
  /**
   * Several selected nodes could not be dragged together, for example because
   * there are more than `interactive.maxDragNodes`.
   */
  readonly onDragGroupReject?: (reason: string) => void
  /**
   * A long press on a touch screen. `target` is the node or edge under the
   * finger, or null.
   */
  readonly onLongPress?: (
    event: GraphPointerEventBase & {
      readonly target: PickResult<NodeData, EdgeData> | null
    }
  ) => void
  /**
   * Reports invalid data and failed layouts. The last valid graph stays on
   * screen. Without this prop, the error goes to the console.
   */
  readonly onError?: (error: unknown) => void
}

export interface GraphCenterOptions extends GraphEngineViewportAnimationOptions {
  /** Defaults to the current zoom. */
  readonly zoom?: number
  /**
   * Opens the closed groups and branches around the node first. With
   * `collapsedGroupIds` or `collapsedNodeIds`, the graph asks for the change
   * through `onCollapsedGroupsChange` or `onCollapsedNodesChange`.
   */
  readonly reveal?: boolean
}

export interface GraphRef<NodeData = unknown, EdgeData = unknown> {
  /**
   * The engine behind the graph, for everything that has no prop. Null while
   * the graph is not mounted.
   */
  getEngine(): GraphEngine<NodeData, EdgeData> | null
  /** The renderer, for example to add layers or edge editing. */
  getRenderer(): CanvasGraphRenderer<NodeData, EdgeData> | null
  /** The element of the graph, which receives pointer and key events. */
  getElement(): HTMLElement | null
  /** The current camera. Null while the graph is not mounted. */
  getViewport(): ViewportState | null
  /** Moves the camera at once. Values that you leave out stay as they are. */
  setViewport(viewport: ViewportPartial): ViewportState | null
  /**
   * Brings the whole graph into view, with a small margin. If you pass options,
   * add `extent: 'rendered'` to frame whole nodes and labels, not only centers.
   */
  fitToView(options?: GraphEngineFitOptions): ViewportState | null
  /**
   * Moves the camera to a visible node. Pass `durationMs` to animate it.
   * Returns false when the node is hidden, unknown or has no position.
   */
  centerOnNode(nodeId: GraphId, options?: GraphCenterOptions): boolean
  /** Exports the graph as an image. Null while the graph is not mounted. */
  exportImage(options?: GraphImageExportOptions): GraphImageExport | null
  /**
   * Exports the graph as an SVG document in `svg`, for print and design tools.
   * Null while the graph is not mounted. Throws when the renderer cannot do it.
   */
  exportSvg(options?: GraphSvgExportOptions): GraphSvgExport | null
  /**
   * Arranges the nodes again. Without a `layout` prop, the automatic layout runs
   * and can move every node. Resolves with null when there is nothing to
   * arrange or when `layout` is null.
   */
  runLayout(
    options?: GraphEngineLayoutOptions
  ): Promise<GraphEngineLayoutRun | null>
  /**
   * Forgets where nodes were, so that nodes that come back are placed like
   * new ones. Only matters with `graphUpdatePolicy="preserve"`.
   */
  clearPositionMemory(): void
  /** Draws the graph again. Props and data changes do this on their own. */
  render(): void
  /**
   * The selected IDs. They stay selected when the graph no longer contains them,
   * so a node that comes back is selected again.
   */
  getSelection(): GraphSelectionState
  /** Replaces the selection and calls `onSelectionChange`. */
  setSelection(selection: GraphSelectionInput): GraphSelectionState
  /** Selects nothing and calls `onSelectionChange`. */
  clearSelection(): GraphSelectionState
}

export type GraphComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphProps<NodeData, EdgeData> &
    React.RefAttributes<GraphRef<NodeData, EdgeData>>
) => React.ReactElement | null

/** The props after `useGraphStructure` has added what groups and trees need. */
interface ResolvedProps<NodeData, EdgeData> extends GraphProps<
  NodeData,
  EdgeData
> {
  readonly viewGroups?: GraphViewGrouping
}

interface Runtime<NodeData, EdgeData> {
  active: boolean
  readonly engine: GraphEngine<NodeData, EdgeData>
  readonly renderer: GraphRenderer<NodeData, EdgeData>
  visuals?: CanvasVisualsOptions<NodeData, EdgeData>
  labels?: AutomaticLabelOptions
  readonly positionMemory: GraphPositionMemory
  selection: SelectionState
  hover: HoverState
  hoverPick: PickResult<NodeData, EdgeData> | null
  contextMenuAnchor?: {
    readonly type: 'node' | 'edge'
    readonly id: GraphId
    readonly point: WorldPoint
  }
  input: GraphInputController
  presentation: GraphPresentation<NodeData, EdgeData>
  /** Shared by all runtimes of one component. */
  readonly initialLayout: { started: boolean }
  hoverEffects: GraphHoverEffects<NodeData, EdgeData>
  /** Props the engine currently reflects. */
  layout: GraphProps<NodeData, EdgeData>['layout']
  theme: RenderThemeInput | undefined
  interactionStyles: InteractionStyleInput | undefined
  interactionStyleMode: InteractionStyleMode | undefined
  /** Identifies the pending layout run started for the props. */
  layoutRun: object | null
  readonly onLayoutSettled: (
    layout: GraphProps<NodeData, EdgeData>['layout']
  ) => void
  sourceUpdates?: GraphSourceUpdates<NodeData, EdgeData>
  readonly follower: GraphNewNodeFollower
  readonly structure: {
    readonly current: GraphStructure<NodeData, EdgeData>
  }
  /** The layout work started for the props. Never rejects. */
  work: Promise<void>
  /** A node to center on once its group or branch is open. */
  pendingCenter?: {
    readonly nodeId: GraphId
    readonly options: GraphCenterOptions
  }
  /** The cards of `renderNode`, which can have rows. */
  readonly cards: NodeContentStore<NodeData>
  /** Continues with the first layout once the cards have their sizes. */
  awaitCards?: () => void
  /** Set when the graph's own positions decide the first camera. */
  framing?: { readonly pending: boolean }
  /** The camera before and after framing, to frame again with group boxes. */
  framed?: { readonly before: ViewportState; readonly after: ViewportState }
}

type ResolvedInteractionOptions = Required<GraphInputPolicy>

// Refresh callback props before parent layout effects in a browser. Inspect
// the realm without invoking a window/document getter in SSR consumers.
const useCommittedEffect =
  Object.prototype.toString.call(globalThis) === '[object Window]'
    ? React.useLayoutEffect
    : React.useEffect

function GraphInner<NodeData = unknown, EdgeData = unknown>(
  givenProps: GraphProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphRef<NodeData, EdgeData>>,
  DefaultRenderer: typeof SlimCanvasGraphRenderer
): React.ReactElement {
  const lastGraphRef = React.useRef<RawGraphInput<NodeData, EdgeData> | null>(
    null
  )
  const checked = React.useMemo(
    () =>
      givenProps.invalidEdges === 'skip'
        ? skipInvalidEdges(givenProps.graph)
        : { graph: givenProps.graph, skippedEdges: [] },
    [givenProps.graph, givenProps.invalidEdges]
  )
  // An app that loads its data again has none for a moment. The graph stays.
  const ownProps = {
    ...givenProps,
    graph: checked.graph ?? lastGraphRef.current ?? givenProps.graph
  }
  const structure = useGraphStructure(ownProps)
  const hasCards = ownProps.renderNode !== undefined
  const props: ResolvedProps<NodeData, EdgeData> = {
    ...ownProps,
    ...useNodeContentLook(
      hasCards,
      ownProps.visuals,
      ownProps.styleRules,
      ownProps.theme
    ),
    viewFilters: structure.viewFilters,
    viewGroups: structure.viewGroups
  }
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const runtimeRef = React.useRef<Runtime<NodeData, EdgeData> | null>(null)
  const latestPropsRef = React.useRef(props)
  const structureRef = React.useRef(structure)
  const cardsRef = React.useRef<NodeContentStore<NodeData> | null>(null)
  cardsRef.current ??= createNodeContentStore<NodeData>()
  const cards = cardsRef.current
  const positionMemoryRef = React.useRef<GraphPositionMemory | null>(null)
  const retiredSelectionRef = React.useRef<{
    graph: RawGraphInput<NodeData, EdgeData> | null
    selection: SelectionState
  } | null>(null)
  const initialLayoutRef = React.useRef({ started: false })
  const [pins] = React.useState(() =>
    createGraphPins<NodeData>((ids) =>
      latestPropsRef.current.onPinnedNodesChange?.(ids)
    )
  )
  const preservedViewportRef = React.useRef<ViewportState | null>(null)
  // The last layout that finished. A run cut short by a remount starts again.
  const settledLayoutRef = React.useRef<{
    layout: GraphProps<NodeData, EdgeData>['layout']
  } | null>(null)
  const tooltipStoreRef = React.useRef<TooltipStore<NodeData, EdgeData> | null>(
    null
  )
  tooltipStoreRef.current ??= createTooltipStore()
  const tooltipStore = tooltipStoreRef.current

  if (positionMemoryRef.current === null) {
    positionMemoryRef.current = createGraphPositionMemory()
  }

  useCommittedEffect(() => {
    latestPropsRef.current = props
    structureRef.current = structure
    const runtime = runtimeRef.current

    if (runtime !== null) {
      graphRuntimeProps.set(runtime, props)
    }
  }, [props])

  const [reportSkippedEdges] = React.useState(createSkippedEdgeReport)
  React.useEffect(() => {
    if (checked.graph)
      reportSkippedEdges(
        checked.skippedEdges,
        latestPropsRef.current.onEdgesSkipped
      )
  }, [checked])

  // Before the engine mounts, so that it starts with the final size.
  const fillRef = React.useRef<ParentFill | null>(null)
  useCommittedEffect(() => {
    const container = containerRef.current
    if (container === null) return undefined
    // A strict content security policy drops the style of server HTML.
    if (container.style?.touchAction === '')
      container.style.touchAction =
        props.style?.touchAction ?? touchActionOf(props.interactive)
    const fill = (fillRef.current = fillParent(container))
    return () => {
      fillRef.current = null
      fill.dispose()
    }
  }, [])
  useCommittedEffect(() => fillRef.current?.update())
  const sharedScrollRef = React.useRef<ReturnType<
    typeof attachSharedScroll
  > | null>(null)
  React.useEffect(() => sharedScrollRef.current?.sync())

  React.useImperativeHandle(
    ref,
    () => createGraphRef(runtimeRef, latestPropsRef, containerRef),
    []
  )

  // Input that the engine rejects at first can be repaired with new props.
  const failedRef = React.useRef(false)
  const [attempt, retry] = React.useState(0)
  React.useEffect(() => {
    if (failedRef.current) retry((count) => count + 1)
  }, [
    props.graph,
    props.layout,
    props.theme,
    props.styleRules,
    props.viewFilters,
    props.viewProjection,
    props.viewGroups
  ])

  React.useEffect(() => {
    const container = containerRef.current

    if (container === null) {
      return undefined
    }

    const retired = retiredSelectionRef.current
    retiredSelectionRef.current = null
    const preserveUpdates = props.graphUpdatePolicy === 'preserve'
    const keepSelection =
      preserveUpdates && retired !== null && retired.graph === props.graph
    const initialSelection = createSelectionState(
      props.selection ??
        (keepSelection ? retired.selection : props.defaultSelection)
    )
    const positionMemory = positionMemoryRef.current!
    let firstLayout: boolean
    let framesGraph: boolean
    let renderer: GraphRenderer<NodeData, EdgeData>
    let engine: GraphEngine<NodeData, EdgeData>
    let initialGraph: typeof props.graph
    try {
      renderer =
        props.rendererFactory?.() ??
        new DefaultRenderer({ visuals: props.visuals, labels: props.labels })
      if (props.rendererFactory && (props.visuals || props.labels))
        warn((texts) =>
          texts.warnUnusedDrawing(props.visuals ? 'visuals' : 'labels')
        )
      firstLayout = awaitsFirstLayout(positionMemory, props.graph, props.layout)
      initialGraph =
        preserveUpdates && !firstLayout
          ? positionMemory.prepare(props.graph, { groups: props.viewGroups })
          : props.graph
      const preservedViewport = preserveUpdates
        ? preservedViewportRef.current
        : null
      framesGraph =
        props.viewport === undefined &&
        props.defaultViewport === undefined &&
        preservedViewport === null
      engine = createGraphEngine({
        graph: initialGraph,
        renderer,
        layout: props.layout ?? undefined,
        viewport:
          props.viewport !== undefined
            ? createViewport(props.viewport)
            : (preservedViewport ?? createViewport(props.defaultViewport)),
        theme: props.theme,
        interaction: highlightToInteractionRenderState(
          createHighlightState(props.highlight),
          selectionToInteractionRenderState(initialSelection)
        ),
        interactionStyles: props.interactionStyles,
        interactionStyleMode: props.interactionStyleMode,
        styleRules: props.styleRules,
        edgeAnchors: props.edgeAnchors,
        viewFilters: props.viewFilters,
        viewGroups: props.viewGroups,
        viewProjection: props.viewProjection,
        ...pins.engineOptions(props)
      })
    } catch (error) {
      failedRef.current = true
      handleError(error, latestPropsRef.current)
      return () => {
        failedRef.current = false
      }
    }
    const runtime: Runtime<NodeData, EdgeData> = {
      active: true,
      engine,
      renderer,
      visuals: props.visuals,
      labels: props.labels,
      positionMemory,
      selection: initialSelection,
      hover: createHoverState(),
      hoverPick: null,
      input: null as unknown as GraphInputController,
      presentation: presentationProps(props),
      initialLayout: initialLayoutRef.current,
      hoverEffects: createGraphHoverEffects(
        container,
        engine,
        () => {
          const current = latestPropsRef.current
          return {
            cursorFeedback:
              current.cursorFeedback ?? current.style?.cursor === undefined,
            highlightNeighbors: current.highlightNeighbors,
            highlightNeighborsOn: current.highlightNeighborsOn,
            tooltip: Boolean(current.tooltip)
          }
        },
        {
          onTooltip: (item, place, look) =>
            tooltipStore.set(
              item && look
                ? { item, place, look, graph: engine.viewSnapshot() }
                : null
            ),
          showsDefaultText: () => latestPropsRef.current.tooltip === true
        }
      ),
      layout: props.layout,
      theme: props.theme,
      interactionStyles: props.interactionStyles,
      interactionStyleMode: props.interactionStyleMode,
      layoutRun: null,
      cards,
      follower: createNewNodeFollower(engine),
      structure: structureRef,
      work: Promise.resolve(),
      onLayoutSettled: (layout) => {
        settledLayoutRef.current = { layout }
      }
    }
    const stopEvents = engine.onAny((event) => {
      latestPropsRef.current.onGraphEvent?.(event)
    })
    const detachPins = pins.attach(engine)
    const graphCleanup = () => {
      stopEvents()
      detachPins()
    }

    runtimeRef.current = runtime
    graphRuntimeProps.set(runtime, latestPropsRef.current)
    runtime.input = createRuntimeInput(runtime, container)
    runtime.sourceUpdates = createGraphSourceUpdates(engine, runtime.input, {
      // Preparing only fills in missing positions. Without any, the engine
      // already holds this graph and normalizing it again is wasted work.
      initialGraph:
        initialGraph === props.graph ||
        props.graph.nodes.every((node) => node.position !== undefined)
          ? undefined
          : props.graph,
      isCurrent: (graph) =>
        runtime.active && latestProps(runtime).graph === graph,
      preparePreservedGraph(graph, live) {
        positionMemory.capture(live, runtime.engine.getNodeSizes())
        return awaitsFirstLayout(
          positionMemory,
          graph,
          latestProps(runtime).layout
        )
          ? graph
          : positionMemory.prepare(graph, {
              groups: latestPropsRef.current.viewGroups,
              view: runtime.engine.viewSnapshot(),
              ...roomOptions(
                runtime.engine,
                latestProps(runtime).graph,
                latestProps(runtime).makeRoom
              )
            })
      },
      onPublished: (graph) => {
        lastGraphRef.current = graph
      },
      onDeferredError: (error) => handleError(error, latestProps(runtime))
    })
    lastGraphRef.current = props.graph
    onLayoutFit(engine, (viewport) => {
      if (runtime.active)
        latestPropsRef.current.onViewportChange?.(viewport, 'layout')
    })
    const removeWheel = listenRuntimeWheel(runtime.input, container)
    const sharedScroll = attachSharedScroll(
      container,
      () => resolveInteractionOptions(latestPropsRef.current.interactive),
      (target) => isGraphWheelTarget(container, target)
    )
    sharedScrollRef.current = sharedScroll

    function retireRuntime(hostDestroyed: boolean) {
      if (!runtime.active) return
      runtime.active = false
      runtime.sourceUpdates?.dispose()
      if (runtimeRef.current === runtime) {
        if (!hostDestroyed) {
          retiredSelectionRef.current = {
            graph: lastGraphRef.current,
            selection: runtime.selection
          }
        }
        runtimeRef.current = null
        lastGraphRef.current = null
        if (hostDestroyed) settledLayoutRef.current = null
      }
      const errors: unknown[] = []
      const release = (cleanup: () => void) => {
        try {
          cleanup()
        } catch (error) {
          errors.push(error)
        }
      }
      if (
        !hostDestroyed &&
        latestPropsRef.current.graphUpdatePolicy === 'preserve'
      ) {
        release(() => {
          positionMemory.capture(runtime.engine.snapshot())
          // Nothing was on screen yet, so the next engine frames the graph.
          preservedViewportRef.current = runtime.framing?.pending
            ? null
            : runtime.engine.getViewport()
        })
      }
      release(offDestroy)
      release(removeWheel)
      release(() => sharedScroll.dispose())
      release(() => runtime.follower.dispose())
      release(() => runtime.input.dispose({ hostDestroyed }))
      release(() => runtime.hoverEffects.dispose())
      release(graphCleanup)
      graphRuntimeProps.delete(runtime)
      if (!hostDestroyed) release(() => runtime.engine.destroy())
      if (errors.length === 1) throw errors[0]
      if (errors.length > 1)
        throw new AggregateError(errors, 'React graph cleanup failed.')
    }
    const offDestroy = engine.onLifecycle('engine:destroyed', () =>
      retireRuntime(true)
    )
    reportFailedDataFilters(engine, (error) =>
      handleError(error, latestPropsRef.current)
    )

    try {
      engine.mount(container)
      if (runtime.active && framesGraph) {
        const before = engine.getViewport()
        runtime.framing = frameInitialGraph(engine, {
          ...layoutOptionsForProps(props),
          afterLayout: props.layout != null
        })
        const after = engine.getViewport()
        if (after !== before) runtime.framed = { before, after }
      }
      if (runtime.active) {
        latestPropsRef.current.onReady?.(
          createGraphRef(runtimeRef, latestPropsRef, containerRef)
        )
      }
      // A layout that the app started in onReady replaces the `layout` prop.
      if (runtime.active && !isArranging(engine)) {
        const settled = settledLayoutRef.current
        if (
          !preserveUpdates ||
          firstLayout ||
          settled === null ||
          !isSameLayoutConfiguration(settled.layout, props.layout)
        ) {
          const start = () =>
            void runLayoutForProps(runtime, latestPropsRef.current)
          // The first layout needs to know how large the cards are.
          if (hasCards && layersOf(renderer)) runtime.awaitCards = start
          else start()
        }
      }
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }

    return () => retireRuntime(false)
  }, [props.rendererFactory, attempt])

  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (runtime === null || runtime.theme === props.theme) return
    runtime.theme = props.theme
    try {
      if (runtime.engine.setTheme(props.theme) && runtime.layoutRun !== null) {
        // The pending run may have measured the old node sizes.
        cancelLayoutForProps(runtime)
        void runLayoutForProps(runtime, latestPropsRef.current)
      }
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.theme])

  React.useEffect(() => {
    try {
      pins.update({
        pinnedNodeIds: props.pinnedNodeIds,
        pinOnDrag: props.pinOnDrag,
        rerouteOnDrag: props.rerouteOnDrag,
        makeRoom: props.makeRoom,
        overview: props.overview
      })
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [
    props.pinnedNodeIds,
    props.pinOnDrag,
    props.rerouteOnDrag,
    props.makeRoom,
    props.overview
  ])

  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (
      runtime === null ||
      (runtime.interactionStyles === props.interactionStyles &&
        runtime.interactionStyleMode === props.interactionStyleMode)
    )
      return
    runtime.interactionStyles = props.interactionStyles
    runtime.interactionStyleMode = props.interactionStyleMode
    try {
      runtime.engine.setInteractionStyles(
        props.interactionStyles ?? {},
        props.interactionStyleMode
      )
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.interactionStyles, props.interactionStyleMode])

  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (
      runtime === null ||
      props.rendererFactory !== undefined ||
      !(runtime.renderer instanceof DefaultRenderer) ||
      runtime.visuals === props.visuals
    )
      return
    try {
      runtime.renderer.setVisuals(props.visuals ?? {})
      runtime.visuals = props.visuals
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.rendererFactory, props.visuals])

  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (
      runtime === null ||
      props.rendererFactory !== undefined ||
      !(runtime.renderer instanceof DefaultRenderer) ||
      // Plain values, so an object written inline does not draw again each time.
      JSON.stringify(runtime.labels) === JSON.stringify(props.labels)
    )
      return
    try {
      runtime.renderer.setLabels(props.labels)
      runtime.labels = props.labels
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.rendererFactory, props.labels])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null) return
    const graphChanged = lastGraphRef.current !== props.graph
    const layoutChanged = !isSameLayoutConfiguration(
      runtime.layout,
      props.layout
    )
    try {
      let preserve = props.graphUpdatePolicy === 'preserve'
      if (layoutChanged) releaseView(runtime.engine)
      else if (graphChanged)
        preserve =
          startDataUpdate(
            runtime.engine,
            props.graph,
            props,
            props.layout != null
          ) === 'places'
      if (runtime.layout !== props.layout) {
        runtime.layout = props.layout
        runtime.engine.setLayout(props.layout ?? undefined)
      }
      if (layoutChanged) cancelLayoutForProps(runtime)
      if (!graphChanged) runtime.sourceUpdates?.discardPending()
      if (graphChanged)
        runtime.positionMemory.capture(runtime.engine.snapshot())
      const firstLayout =
        graphChanged &&
        awaitsFirstLayout(runtime.positionMemory, props.graph, props.layout)
      if (graphChanged)
        runtime.presentation = clearViewForGraph(
          runtime.engine,
          runtime.presentation,
          props,
          props.graph
        )
      // A new layout starts from the source graph, like a new graph does. One
      // that animates starts from what is on the screen.
      const updated =
        graphChanged ||
        (layoutChanged && !preserve && !props.layoutOptions?.animate)
          ? runtime.sourceUpdates?.updateGraph(
              props.graph,
              preserve ? 'preserve' : 'replace'
            )
          : undefined
      const interruptsLayout =
        updated === 'applied' && runtime.layoutRun !== null
      // The new graph ends this run. That is not a failure to report.
      if (interruptsLayout) runtime.layoutRun = null
      const runsLayout =
        layoutChanged ||
        interruptsLayout ||
        ((!preserve || firstLayout) && updated === 'applied')
      if (graphChanged || layoutChanged)
        updatePresentation(runtime, latestPropsRef.current, !runsLayout)
      if (runsLayout)
        void runLayoutForProps(
          runtime,
          latestPropsRef.current,
          false,
          // The positions of the old layout are no reason to keep them.
          layoutChanged && hasNoPlaces(props.graph)
        )
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.graph, props.graphUpdatePolicy, props.layout])

  const { collapsedNodeIds } = structure
  const appliedCollapseRef = React.useRef(collapsedNodeIds)
  React.useEffect(() => {
    const runtime = runtimeRef.current
    const previous = appliedCollapseRef.current
    appliedCollapseRef.current = collapsedNodeIds
    if (runtime === null) return
    // A tree that got smaller or larger is arranged again by its own layout.
    const rearranges =
      previous !== collapsedNodeIds &&
      props.layout != null &&
      props.rearrangeOnCollapse !== false
    const anchor =
      rearranges && !awaitsFirstPlacement(runtime)
        ? changedNode(previous ?? [], collapsedNodeIds ?? [])
        : undefined
    updatePresentation(runtime, latestPropsRef.current, !rearranges)
    if (rearranges)
      runtime.work = rearrangeAround(runtime, latestPropsRef.current, anchor)
    const pending = runtime.pendingCenter
    delete runtime.pendingCenter
    if (pending)
      void runtime.work.then(() => {
        if (runtime.active)
          centerRuntime(runtime, latestPropsRef.current, pending)
      })
  }, [
    props.styleRules,
    props.edgeAnchors,
    props.viewFilters,
    props.viewGroups,
    props.viewProjection,
    collapsedNodeIds
  ])

  // A camera that the app controls cannot follow anything.
  const followNewNodes = props.viewport === undefined && props.followNewNodes
  React.useEffect(() => {
    runtimeRef.current?.follower.update(followNewNodes)
  }, [followNewNodes, props.rendererFactory, attempt])

  const selectsRegions = Boolean(
    resolveInteractionOptions(props.interactive).regionSelection
  )
  React.useEffect(
    () => prepareInput({ regionSelection: selectsRegions && {} }),
    [selectsRegions]
  )

  const hasHover = resolveInteractionOptions(props.interactive).hover
  const hasTooltip = Boolean(props.tooltip)
  // The pointer can rest on an item while its feedback is turned on or off.
  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (!runtime?.hoverPick) return
    if (!hasHover) {
      runtime.input.pointerLeave()
      runtime.hoverEffects.hideTooltip()
      return
    }
    const pick = runtime.hoverPick
    runtime.hoverEffects.hover(null)
    runtime.hoverEffects.hover(pick)
  }, [
    hasHover,
    hasTooltip,
    props.highlightNeighbors,
    props.highlightNeighborsOn
  ])

  // A drawn frame also updates the highlight that follows the selection.
  const neighborsFollow = `${props.highlightNeighbors} ${props.highlightNeighborsOn}`
  const appliedNeighborsRef = React.useRef(neighborsFollow)
  React.useEffect(() => {
    if (appliedNeighborsRef.current === neighborsFollow) return
    appliedNeighborsRef.current = neighborsFollow
    runtimeRef.current?.engine.invalidateRender()
  }, [neighborsFollow])

  // Nothing else ends the hover of an item that disappears under the pointer.
  React.useEffect(() => {
    const runtime = runtimeRef.current
    const { hoveredNodeId, hoveredEdgeId } = runtime?.hover ?? {}
    const id = String(hoveredNodeId ?? hoveredEdgeId ?? '')
    if (!runtime || id === '') return
    const { nodes, edges } = runtime.engine.viewSnapshot()
    const items = hoveredNodeId != null ? nodes : edges
    if (!items.some(({ key }) => key === id)) runtime.input.pointerLeave()
  }, [props.graph, props.viewFilters, props.viewGroups])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null || props.viewport === undefined) {
      return
    }

    try {
      const camera = withoutHostSize(containerRef.current, props.viewport)
      const before = runtime.engine.getViewport()
      if (matchesViewportPatch(before, camera)) return
      const viewport = runtime.engine.setViewport(camera)
      // A value outside the zoom limits never matches, but changes nothing.
      if (matchesViewportPatch(before, viewport)) return
      latestPropsRef.current.onViewportChange?.(viewport, 'app')
    } catch (error) {
      handleError(error, latestPropsRef.current)
    }
  }, [props.viewport])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null || props.selection === undefined) {
      return
    }

    setRuntimeSelection(runtime, props.selection, latestPropsRef.current, false)
  }, [props.selection])

  React.useEffect(() => {
    const runtime = runtimeRef.current

    if (runtime === null) return

    runtime.engine.setInteractionState(
      highlightToInteractionRenderState(
        createHighlightState(props.highlight),
        runtime.engine.getInteractionState()
      )
    )
  }, [props.highlight])

  const hasItemList = props.role !== 'img' && props.itemList !== false
  const itemListRef = React.useRef<GraphItemListHandle<
    NodeData,
    EdgeData
  > | null>(null)
  // Runs after the runtime effect with the same dependencies.
  React.useEffect(() => {
    const runtime = runtimeRef.current
    const container = containerRef.current
    // Test renderers can supply a host without a document.
    if (!hasItemList || !runtime || !container?.ownerDocument) return undefined
    const handle = attachGraphItemList(
      container,
      runtime.engine,
      {
        policy: () =>
          resolveInteractionOptions(latestProps(runtime).interactive),
        onSelectionChange: (selection) =>
          selectRuntimeTarget(runtime, selection),
        onViewportChange: (viewport) => reportUserMove(runtime, viewport)
      },
      latestPropsRef.current.itemList
    )
    itemListRef.current = handle
    return () => {
      if (itemListRef.current === handle) itemListRef.current = null
      handle()
    }
  }, [hasItemList, props.rendererFactory, attempt])

  const hasDescription = props.description !== false
  const descriptionRef = React.useRef<GraphDescriptionHandle | null>(null)
  const descriptionOptions = (): GraphDescriptionOptions => ({
    onError: (error) => handleError(error, latestPropsRef.current),
    // Nothing comes from a boolean.
    ...(props.description as GraphDescriptionOptions | undefined)
  })
  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (hasDescription && runtime)
      return (descriptionRef.current = attachHiddenDescription(
        runtime.engine,
        descriptionOptions()
      ))
    return undefined
  }, [hasDescription, props.rendererFactory, attempt])
  React.useEffect(() => {
    descriptionRef.current?.update(descriptionOptions())
  }, [props.description])

  // Everything that belongs to one engine. Matches the runtime effect.
  const engineKey = [props.rendererFactory, attempt]
  useStructureLayers(
    () => {
      const runtime = runtimeRef.current
      return (
        runtime && {
          engine: runtime.engine,
          layers: layersOf(runtime.renderer)
        }
      )
    },
    props,
    structure,
    engineKey
  )

  React.useEffect(() => {
    const runtime = runtimeRef.current
    if (!hasCards || !runtime) return
    const { engine } = runtime
    const start = () => {
      const begin = runtime.awaitCards
      delete runtime.awaitCards
      begin?.()
    }
    const layers = layersOf(runtime.renderer)
    if (!layers) {
      reportMissingLayers('renderNode', latestPropsRef.current.onError)
      return start()
    }
    const framed = runtime.framed
    return cards.connect(
      engine as unknown as GraphEngine<NodeData, unknown>,
      layers as MinimapLayerRegistrar<NodeData, unknown>,
      (first) => {
        if (!runtime.active) return
        const props = latestPropsRef.current
        if (!first) {
          // The layout of new data did not know how large its cards are.
          if (props.graphUpdatePolicy !== 'preserve') {
            holdView(engine, props)
            void runLayoutForProps(runtime, props, true)
          }
          return
        }
        // Nodes with positions of their own were framed without their cards.
        if (framed && engine.getViewport() === framed.after) {
          engine.setViewport(framed.before)
          runtime.framing = frameInitialGraph(
            engine,
            layoutOptionsForProps(props)
          )
          if (runtime.framing.pending) engine.setViewport(framed.after)
        }
        start()
      }
    )
  }, [...engineKey, hasCards])

  // Without dependencies: new data, filters and highlights change the path.
  React.useEffect(() => {
    if (!hasCards) return
    const { selectedRow, onSelectedRowChange, highlight, interactive } = props
    const { shape = 'line' } = props.theme?.edge ?? {}
    cards.updateRows({
      selectedRow,
      onSelectedRowChange,
      highlight,
      isCurved: shape !== 'line',
      selectable: resolveInteractionOptions(interactive).selection,
      onReveal(viewport) {
        const runtime = runtimeRef.current
        if (runtime) reportUserMove(runtime, viewport)
      }
    })
  })

  // The first frame came before the boxes around groups, so make room for them.
  React.useEffect(() => {
    const runtime = runtimeRef.current
    const framed = runtime?.framed
    if (!runtime || !framed) return
    delete runtime.framed
    const { engine } = runtime
    if (
      // Cards frame the graph again themselves, once they have their sizes.
      hasCards ||
      structure.viewGroups === undefined ||
      props.groupBackground === false ||
      engine.getViewport() !== framed.after
    )
      return
    engine.setViewport(framed.before)
    runtime.framing = frameInitialGraph(
      engine,
      layoutOptionsForProps(latestPropsRef.current)
    )
    if (runtime.framing.pending) engine.setViewport(framed.after)
  }, engineKey)

  const hasChildren = React.Children.count(props.children) > 0
  const isPlacedParent = hasChildren || hasCards
  const [view, setView] = React.useState<GraphRef | null>(null)
  React.useEffect(() => {
    if (!isPlacedParent) return
    // Panels and cards are placed relative to the graph.
    const container = containerRef.current
    const style =
      container?.ownerDocument?.defaultView?.getComputedStyle(container)
    if (style?.position === 'static') container!.style.position = 'relative'
    // A new object tells the children about a new engine.
    setView(
      createGraphRef(runtimeRef, latestPropsRef, containerRef) as GraphRef
    )
  }, [...engineKey, isPlacedParent])

  React.useEffect(() => {
    if (runtimeRef.current) itemListRef.current?.update(props.itemList)
  }, [props.itemList, props.interactive])

  const pointerInput = (
    event: React.PointerEvent<HTMLDivElement>
  ): GraphPointerInput => ({
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    button: event.button,
    buttons: event.buttons,
    isPrimary: event.isPrimary,
    point: screenPointFromEvent(event),
    allowed: isGraphInputTarget(
      event.currentTarget,
      event.target ?? event.currentTarget
    ),
    nativeEvent: event.nativeEvent,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey
  })
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const input = runtimeRef.current?.input
    if (!input) return
    cards.press(event.target)
    handleGraphPointerDown(
      event.currentTarget,
      input,
      pointerInput(event),
      () => event.preventDefault(),
      props.focusOnPointerDown
    )
  }
  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (runtimeRef.current?.input.pointerMove(pointerInput(event)))
      event.preventDefault()
  }
  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (runtimeRef.current?.input.pointerUp(pointerInput(event)))
      event.preventDefault()
  }
  const handlePointerCancel = (event: React.PointerEvent<HTMLDivElement>) =>
    runtimeRef.current?.input.pointerCancel(event.pointerId)
  const handlePointerLeave = () => runtimeRef.current?.input.pointerLeave()

  // An image cannot contain controls.
  const hasControls =
    isPlacedParent ||
    ((Boolean(props.collapsible) || props.groups !== undefined) &&
      props.collapseControls !== false)
  const surface = {
    ref: containerRef,
    role: props.role ?? (hasItemList || hasControls ? 'group' : 'img'),
    'aria-label': props.ariaLabel ?? 'Graph visualization',
    // The item list is the tab stop. Without it, only the menu keys work here.
    // Presses and focus() reach the graph in every case.
    tabIndex: props.tabIndex ?? (!hasItemList && props.onContextMenu ? 0 : -1),
    className: props.className,
    style: {
      touchAction: touchActionOf(props.interactive),
      ...props.style
    },
    onPointerMove: handlePointerMove,
    onPointerDown: handlePointerDown,
    onPointerUp: handlePointerUp,
    onPointerLeave: handlePointerLeave,
    onPointerCancel: handlePointerCancel,
    onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (
        !event.defaultPrevented &&
        isGraphInputTarget(event.currentTarget, event.target) &&
        runtimeRef.current?.input.doubleClick(
          screenPointFromEvent(event),
          event.shiftKey,
          event.nativeEvent
        )
      )
        event.preventDefault()
    },
    onContextMenu:
      props.onContextMenu &&
      ((event: React.MouseEvent<HTMLDivElement>) => {
        const runtime = runtimeRef.current
        if (
          !runtime ||
          event.defaultPrevented ||
          !isGraphInputTarget(event.currentTarget, event.target)
        )
          return
        dispatchContextMenu(
          runtime,
          event.nativeEvent,
          screenPointFromEvent(event)
        )
        if (event.nativeEvent.defaultPrevented) event.preventDefault()
      }),
    onKeyDown:
      props.onContextMenu &&
      ((event: React.KeyboardEvent<HTMLDivElement>) => {
        const runtime = runtimeRef.current
        if (
          !runtime ||
          !isGraphKeyTarget(event.currentTarget, event.target) ||
          event.defaultPrevented ||
          event.repeat ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return
        if (
          event.key !== 'ContextMenu' &&
          !(event.shiftKey && event.key === 'F10')
        )
          return
        dispatchContextMenu(runtime, event.nativeEvent)
        if (event.nativeEvent.defaultPrevented) event.preventDefault()
      }),
    onLostPointerCapture: (event: React.PointerEvent<HTMLDivElement>) =>
      runtimeRef.current?.input.pointerCancel(
        event.pointerId,
        'lost-pointer-capture'
      ),
    onKeyDownCapture: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (
        isGraphGestureEscape(event.nativeEvent) &&
        runtimeRef.current?.input.cancelGesture('escape')
      ) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
  }
  return React.createElement(
    'div',
    surface,
    ownProps.renderNode &&
      React.createElement(NodeContent<NodeData>, {
        store: cards,
        render: ownProps.renderNode
      }),
    props.tooltip
      ? React.createElement(GraphTooltip<NodeData, EdgeData>, {
          store: tooltipStore,
          render: props.tooltip
        })
      : null,
    hasChildren &&
      React.createElement(
        GraphViewContext.Provider,
        { value: view },
        props.children
      )
  )
}

function layersOf<NodeData, EdgeData>(
  renderer: GraphRenderer<NodeData, EdgeData>
): MinimapLayerRegistrar<NodeData, EdgeData> | null {
  return 'addLayer' in renderer
    ? (renderer as unknown as MinimapLayerRegistrar<NodeData, EdgeData>)
    : null
}

/** The first node that was opened or closed. */
function changedNode(
  previous: readonly GraphId[],
  next: readonly GraphId[]
): GraphId | undefined {
  const before = new Set(previous.map(String))
  const after = new Set(next.map(String))
  return (
    next.find((id) => !before.has(String(id))) ??
    previous.find((id) => !after.has(String(id)))
  )
}

function awaitsFirstPlacement<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>
): boolean {
  return runtime.engine.viewSnapshot().nodes.every((node) => !node.position)
}

function reportUserMove<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  viewport: ViewportState
): void {
  runtime.follower.pause()
  latestProps(runtime).onViewportChange?.(viewport, 'user')
}

function centerRuntime<NodeData, EdgeData>(
  { engine }: Runtime<NodeData, EdgeData>,
  props: GraphProps<NodeData, EdgeData>,
  target: NonNullable<Runtime<NodeData, EdgeData>['pendingCenter']>
): boolean {
  return centerGraphOnNode(engine, target.nodeId, target.options, (viewport) =>
    props.onViewportChange?.(viewport, 'app')
  )
}

/** Runs the layout again and keeps one node where it is on the screen. */
async function rearrangeAround<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  props: ResolvedProps<NodeData, EdgeData>,
  nodeId: GraphId | undefined
): Promise<void> {
  const place = () =>
    runtime.active && nodeId !== undefined
      ? runtime.engine
          .viewSnapshot()
          .nodes.find(({ key }) => key === String(nodeId))?.position
      : undefined
  const before = place()
  const camera = runtime.engine.getViewport()
  cancelLayoutForProps(runtime)
  if (!before) return runLayoutForProps(runtime, props)
  await runLayoutForProps(runtime, { ...props, fitToViewOnLayout: false })
  const after = place()
  if (!after || (after.x === before.x && after.y === before.y)) return
  const { center, zoom } = runtime.engine.getViewport()
  // The app or a person moved the camera during the layout. That move wins.
  if (
    zoom !== camera.zoom ||
    center.x !== camera.center.x ||
    center.y !== camera.center.y
  )
    return
  const viewport = moveGraphCamera(runtime.engine, {
    center: {
      x: center.x + after.x - before.x,
      y: center.y + after.y - before.y
    }
  })
  latestProps(runtime).onViewportChange?.(viewport, 'layout')
}

// The pure annotations let bundlers drop the component an app does not import,
// together with its renderer.

/**
 * Draws an interactive graph from nodes and edges. It fills the element around
 * it, which needs a height, unless `className` or `style` give it a size. Without a `layout` and without positions, a force layout arranges
 * the nodes.
 */
export const Graph = /* @__PURE__ */ createGraphComponent(
  OnDemandCanvasGraphRenderer
)

/**
 * `Graph` for apps that want a smaller download. It draws with
 * `SlimCanvasGraphRenderer`, so image and SVG export, edge flow, style
 * transitions and edge crossing jumps are not available. Everything else
 * works as in `Graph`.
 */
export const SlimGraph = /* @__PURE__ */ createGraphComponent(
  SlimCanvasGraphRenderer
)

function createGraphComponent(
  DefaultRenderer: typeof SlimCanvasGraphRenderer
): GraphComponent {
  return React.forwardRef(function Graph(
    props: GraphProps,
    ref: React.ForwardedRef<GraphRef>
  ) {
    return GraphInner(props, ref, DefaultRenderer)
  }) as GraphComponent
}

/**
 * A stored viewport also holds the size the graph had back then. A host with a
 * size of its own keeps that, because nothing would correct the drawing later.
 */
function withoutHostSize(
  container: HTMLElement | null,
  viewport: ViewportPartial
): ViewportPartial {
  if (!container?.clientWidth || !container.clientHeight) return viewport
  const { center, zoom, minZoom, maxZoom } = viewport
  return { center, zoom, minZoom, maxZoom }
}

function matchesViewportPatch(
  current: ViewportState,
  patch: ViewportPartial
): boolean {
  const center = patch.center ?? current.center
  return (
    Object.is(patch.width ?? current.width, current.width) &&
    Object.is(patch.height ?? current.height, current.height) &&
    Object.is(patch.zoom ?? current.zoom, current.zoom) &&
    Object.is(patch.minZoom ?? current.minZoom, current.minZoom) &&
    Object.is(patch.maxZoom ?? current.maxZoom, current.maxZoom) &&
    Object.is(center.x, current.center.x) &&
    Object.is(center.y, current.center.y)
  )
}

function createGraphRef<NodeData, EdgeData>(
  runtimeRef: React.MutableRefObject<Runtime<NodeData, EdgeData> | null>,
  latestPropsRef: React.MutableRefObject<GraphProps<NodeData, EdgeData>>,
  containerRef: React.RefObject<HTMLElement>
): GraphRef<NodeData, EdgeData> {
  const view: GraphRef<NodeData, EdgeData> = {
    getEngine() {
      return runtimeRef.current?.engine ?? null
    },
    getRenderer() {
      const renderer = runtimeRef.current?.renderer
      return renderer && layersOf(renderer)
        ? (renderer as CanvasGraphRenderer<NodeData, EdgeData>)
        : null
    },
    getElement() {
      return runtimeRef.current && containerRef.current
    },
    getViewport() {
      return runtimeRef.current?.engine.getViewport() ?? null
    },
    setViewport(viewport) {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return null
      }

      const nextViewport = runtime.engine.setViewport(
        withoutHostSize(containerRef.current, viewport)
      )
      latestPropsRef.current.onViewportChange?.(nextViewport, 'app')

      return nextViewport
    },
    fitToView(options) {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return null
      }

      const viewport =
        !options || options.extent === 'rendered' || options.nodeIds
          ? runtime.engine.fitToView(options)
          : runtime.engine.setViewport(
              fitBounds(
                runtime.engine.getViewport(),
                runtime.presentation.viewFilters === undefined
                  ? runtime.engine.snapshot().bounds
                  : runtime.engine.viewSnapshot().bounds,
                options
              )
            )
      if (!options?.nodeIds) runtime.follower.resume()
      latestPropsRef.current.onViewportChange?.(viewport, 'app')

      return viewport
    },
    centerOnNode(nodeId, options = {}) {
      const runtime = runtimeRef.current
      if (runtime === null) return false
      delete runtime.pendingCenter
      const props = latestPropsRef.current
      if (centerRuntime(runtime, props, { nodeId, options })) return true
      const { engine } = runtime
      if (!options.reveal || !engine.store.getNode(nodeId)) return false
      runtime.pendingCenter = { nodeId, options }
      if (runtime.structure.current.reveal(nodeId, engine.snapshot().edges))
        return true
      delete runtime.pendingCenter
      return false
    },
    exportImage(options) {
      const runtime = runtimeRef.current
      return runtime && exportGraphImage(runtime.renderer, options)
    },
    exportSvg(options) {
      const runtime = runtimeRef.current
      return runtime && exportGraphSvg(runtime.renderer, options)
    },
    runLayout(options) {
      const runtime = runtimeRef.current
      if (runtime === null) return Promise.resolve(null)
      const props = latestPropsRef.current
      return runGraphLayout(
        runtime.engine,
        props.layout,
        props.layout === undefined ? automaticOptions(props, options) : options
      ).then((result) => {
        if (props.layout === undefined && result)
          runtime.initialLayout.started = true
        if (runtime.active)
          runtime.positionMemory.capture(runtime.engine.snapshot())
        return result
      })
    },
    clearPositionMemory() {
      runtimeRef.current?.positionMemory.clear()
    },
    render() {
      runtimeRef.current?.engine.render()
    },
    getSelection() {
      return runtimeRef.current?.selection ?? createSelectionState()
    },
    setSelection(selection) {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return createSelectionState(selection)
      }

      return setRuntimeSelection(
        runtime,
        selection,
        latestPropsRef.current,
        true
      )
    },
    clearSelection() {
      const runtime = runtimeRef.current

      if (runtime === null) {
        return createSelectionState()
      }

      const update = clearSelection(runtime.selection)

      return setRuntimeSelection(
        runtime,
        update.state,
        latestPropsRef.current,
        true
      )
    }
  }
  graphViewInternals.set(view, {
    get layers() {
      const runtime = runtimeRef.current
      return runtime && (layersOf(runtime.renderer) as MinimapLayerRegistrar)
    },
    onViewportChange(viewport) {
      const runtime = runtimeRef.current
      if (runtime) reportUserMove(runtime, viewport)
    },
    reportMissingLayers: (feature) =>
      reportMissingLayers(feature, latestPropsRef.current.onError),
    onError: (error) => handleError(error, latestPropsRef.current)
  })
  selectionProposals.set(view, (selection) => {
    const runtime = runtimeRef.current
    if (runtime === null) return
    const props = latestProps(runtime)
    if (props.selection === undefined)
      setRuntimeSelection(runtime, selection, props, true)
    else props.onSelectionChange?.(createSelectionState(selection))
  })
  return view
}

/** Preserve keeps positions. A graph without any still needs its first layout. */
function awaitsFirstLayout(
  memory: GraphPositionMemory,
  graph: RawGraphInput<unknown, unknown>,
  layout: unknown
): boolean {
  return layout !== null && memory.size === 0 && hasNoPlaces(graph)
}

function runLayoutForProps<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  props: GraphProps<NodeData, EdgeData>,
  revealed = false,
  anew = false
): Promise<void> {
  return (runtime.work = arrangeForProps(runtime, props, revealed, anew))
}

async function arrangeForProps<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  props: GraphProps<NodeData, EdgeData>,
  revealed: boolean,
  anew: boolean
): Promise<void> {
  // This run takes over from one that still waits for the cards.
  delete runtime.awaitCards
  if (props.layout === null) {
    runtime.onLayoutSettled(null)
    return
  }

  const run = {}
  runtime.layoutRun = run
  const { initialLayout } = runtime
  const rearrange = initialLayout.started
  initialLayout.started = false
  try {
    if (props.layout === undefined) {
      const job = startInitialLayout(runtime.engine, {
        ...automaticOptions(props),
        rearrange: anew || (revealed && rearrange)
      })
      if (job !== undefined) {
        initialLayout.started = true
        await job.finished
      }
    } else {
      await finishLayout(runtime, run, props)
    }
    if (!runtime.active) return
    runtime.positionMemory.capture(runtime.engine.snapshot())
    if (runtime.layoutRun === run) runtime.onLayoutSettled(props.layout)
  } catch (error) {
    // A newer run for changed props replaced this one on purpose.
    if (runtime.active && runtime.layoutRun === run)
      handleError(error, latestProps(runtime))
  } finally {
    if (runtime.layoutRun === run) runtime.layoutRun = null
  }
}

/**
 * Runs the `layout` prop to its end. It starts again when the data or a node
 * size changes underneath, and gives way when the app starts its own layout or
 * a person drags a node. A graph without any place gets the automatic layout
 * when this one fails.
 */
async function finishLayout<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  run: object,
  props: GraphProps<NodeData, EdgeData>
): Promise<void> {
  const options = layoutOptionsForProps(props)
  let runId: number | undefined
  let interrupted: 'layout:stale' | 'layout:cancelled' | undefined
  const stopListening = runtime.engine.onAnyLifecycle((event) => {
    if (event.type === 'layout:started') runId ??= event.runId
    else if (
      (event.type === 'layout:stale' || event.type === 'layout:cancelled') &&
      event.runId === runId
    )
      interrupted = event.type
  })
  try {
    do {
      runId = interrupted = undefined
      try {
        await runtime.engine.runLayout(options)
      } catch (error) {
        if (!runtime.active || runtime.layoutRun !== run) throw error
        if (interrupted === undefined) {
          placeAfterFailure(runtime.engine, automaticOptions(props))
          throw error
        }
      }
    } while (interrupted === 'layout:stale')
  } finally {
    stopListening()
  }
}

function cancelLayoutForProps<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>
): void {
  if (runtime.layoutRun === null) return
  runtime.layoutRun = null
  runtime.engine.cancelPositionWork()
}

function presentationProps<NodeData, EdgeData>(
  props: ResolvedProps<NodeData, EdgeData>
): GraphPresentation<NodeData, EdgeData> {
  const { styleRules, edgeAnchors, viewFilters, viewGroups, viewProjection } =
    props
  return { styleRules, edgeAnchors, viewFilters, viewGroups, viewProjection }
}

function updatePresentation<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  props: ResolvedProps<NodeData, EdgeData>,
  mayRunLayout: boolean
): void {
  const previous = runtime.presentation
  runtime.presentation = presentationProps(props)
  const { needsLayout, errors } = updateGraphPresentation(
    runtime.engine,
    previous,
    runtime.presentation
  )
  if (needsLayout && mayRunLayout) {
    void runLayoutForProps(runtime, props, true)
  }
  for (const error of errors) handleError(error, props)
}

/** The automatic layout frames its result unless the app owns the camera. */
function automaticOptions<NodeData, EdgeData>(
  props: GraphProps<NodeData, EdgeData>,
  options?: GraphEngineLayoutOptions
): GraphEngineLayoutOptions {
  const hostOwnsCamera =
    props.viewport !== undefined || props.defaultViewport !== undefined
  return {
    ...(hostOwnsCamera && { fitToView: false }),
    ...layoutOptionsForProps(props),
    ...options
  }
}

function layoutOptionsForProps<NodeData, EdgeData>(
  props: GraphProps<NodeData, EdgeData>
): GraphEngineLayoutOptions | undefined {
  const { layoutOptions, fitToViewOnLayout: fitToView, renderNode } = props
  if (fitToView === undefined && !renderNode) return layoutOptions
  const appOwnsCamera =
    props.viewport !== undefined || props.defaultViewport !== undefined
  return {
    ...(renderNode && cardLayoutOptions(appOwnsCamera)),
    ...layoutOptions,
    ...(fitToView !== undefined && { fitToView })
  }
}

function listenRuntimeWheel(
  input: GraphInputController,
  surface: HTMLDivElement
): () => void {
  const wheel = (event: WheelEvent) => handleGraphWheel(surface, input, event)
  surface.addEventListener('wheel', wheel, { passive: false })
  return () => surface.removeEventListener('wheel', wheel)
}

function createRuntimeInput<N, E>(
  runtime: Runtime<N, E>,
  container: HTMLDivElement
): GraphInputController {
  const event = (
    input: GraphPointerInput,
    viewport = runtime.engine.getViewport()
  ): GraphPointerEventBase => ({
    screenPoint: input.point,
    worldPoint: screenToWorld(viewport, input.point),
    viewport,
    nativeEvent: input.nativeEvent!
  })
  const dragEvent = (
    drag: GraphInputDragEvent<N>,
    viewport?: ViewportState
  ): GraphNodeDragEvent<N> => ({
    ...event(drag.input, viewport),
    nodeId: drag.nodeId,
    data: drag.data,
    position: drag.position,
    previousPosition: drag.previousPosition,
    ...(drag.group ? { group: drag.group } : {}),
    ...(drag.cancelReason && { cancelReason: drag.cancelReason })
  })
  return createGraphInputController(runtime.engine, runtime.renderer, {
    surface: container,
    policy: () => {
      const props = latestProps(runtime),
        policy = withGroupBoxes(
          resolveInteractionOptions(props.interactive),
          props.groupBackground
        )
      return {
        ...policy,
        longPressMs: props.onLongPress === undefined ? 0 : policy.longPressMs
      }
    },
    onCapture(id, active) {
      if (active) container.setPointerCapture?.(id)
      else {
        if (!container.hasPointerCapture || container.hasPointerCapture(id))
          container.releasePointerCapture?.(id)
        runtime.sourceUpdates?.captureReleased()
      }
    },
    onViewportChange(viewport) {
      runtime.hoverEffects.hideTooltip()
      reportUserMove(runtime, viewport)
    },
    onPanLifecycle: (event) =>
      runtime.hoverEffects.pan(event.phase === 'started'),
    get onDoubleClickZoomLifecycle() {
      return latestProps(runtime).onDoubleClickZoomLifecycle
    },
    get onNodeDoubleClick() {
      return latestProps(runtime).onNodeDoubleClick
    },
    onPanCancel: (reason) => latestProps(runtime).onPanCancel?.(reason),
    onHoverChange: (pick) => updateRuntimeHover(runtime, pick),
    onClick(pick, input) {
      if (pick === null) return
      handleRuntimeClick(runtime, pick, input.nativeEvent!)
      if (runtime.active)
        runtime.cards.click(pick.type === 'node' ? pick.nodeId : null)
    },
    onSelectionChange: (selection, proposal) =>
      selectRuntimeTarget(runtime, selection, proposal),
    selectionControlled: () => latestProps(runtime).selection !== undefined,
    onRegionChange: (event) => latestProps(runtime).onRegionChange?.(event),
    onDragStart: (input) =>
      latestProps(runtime).onNodeDragStart?.(dragEvent(input)),
    onDrag: (input) => latestProps(runtime).onNodeDrag?.(dragEvent(input)),
    onDragEnd: (input) =>
      latestProps(runtime).onNodeDragEnd?.(dragEvent(input)),
    get onDragLifecycle() {
      const observe = latestProps(runtime).onNodeDragLifecycle
      return (
        observe &&
        ((input: GraphInputDragLifecycleEvent<N>) =>
          observe({
            ...dragEvent(input, input.viewport),
            ...(input.phase === 'cancelled'
              ? { phase: input.phase, reason: input.reason }
              : { phase: input.phase })
          }))
      )
    },
    onDragGroupReject: (reason) =>
      latestProps(runtime).onDragGroupReject?.(reason),
    onLongPress: (pick, input) =>
      latestProps(runtime).onLongPress?.({ ...event(input), target: pick })
  })
}

function setRuntimeSelection<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  selection: GraphSelectionInput,
  props: GraphProps<NodeData, EdgeData>,
  notify: boolean,
  proposal?: GraphRegionProposal
): GraphSelectionState {
  runtime.selection = createSelectionState(selection)
  runtime.engine.setInteractionState(
    selectionToInteractionRenderState(
      runtime.selection,
      runtime.engine.getInteractionState()
    )
  )

  if (notify) {
    if (proposal) props.onSelectionChange?.(runtime.selection, proposal)
    else props.onSelectionChange?.(runtime.selection)
  }

  return runtime.selection
}

function updateRuntimeHover<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  pick: PickResult<NodeData, EdgeData> | null
): void {
  const update = updateHoverFromPick(runtime.hover, pick)

  runtime.hover = update.state
  runtime.hoverPick = pick
  runtime.hoverEffects.hover(pick)
  latestProps(runtime).onHoverChange?.(hoverTargetFromPick(pick))
}

function groupOf(pick: object): { readonly groupId?: string } {
  const { provenance } = pick as { provenance?: ViewNodeProvenance }
  return provenance?.kind === 'group' ? { groupId: provenance.groupId } : {}
}

function handleRuntimeClick<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  pick: PickResult<NodeData, EdgeData>,
  event: PointerEvent
): void {
  const click = clickEventFromPick(pick, runtime.engine.getViewport())

  if (click === null) {
    return
  }

  const props = latestProps(runtime)
  if (props.collapseOnClick && click.type !== 'edge:clicked')
    toggleClicked(runtime.structure.current, props, runtime.engine, {
      worldPoint: click.worldPoint,
      ...(click.type === 'node:clicked' && {
        nodeId: click.nodeId,
        ...groupOf(pick)
      })
    })

  runtime.contextMenuAnchor =
    pick.type === 'node' || pick.type === 'edge'
      ? {
          type: pick.type,
          id: pick.type === 'node' ? pick.nodeId : pick.edgeId,
          point: pick.worldPoint
        }
      : undefined

  const base = {
    screenPoint: click.screenPoint,
    worldPoint: click.worldPoint,
    viewport: click.viewport,
    nativeEvent: event
  }
  const label = click.label && { label: click.label }

  if (click.type === 'node:clicked')
    latestProps(runtime).onNodeClick?.({
      ...base,
      ...label,
      nodeId: click.nodeId,
      data: click.node.data,
      ...groupOf(pick)
    })
  else if (click.type === 'edge:clicked')
    latestProps(runtime).onEdgeClick?.({
      ...base,
      ...label,
      edgeId: click.edgeId,
      data: click.edge.data
    })
  else latestProps(runtime).onCanvasClick?.(base)
}

function dispatchContextMenu<N, E>(
  runtime: Runtime<N, E>,
  nativeEvent: MouseEvent | KeyboardEvent,
  point?: ScreenPoint
) {
  const viewport = runtime.engine.getViewport()
  const fallback = {
    x: Math.min(16, viewport.width / 2),
    y: Math.min(16, viewport.height / 2)
  }
  const anchor = runtime.contextMenuAnchor
  const at =
    point ?? (anchor ? worldToScreen(viewport, anchor.point) : fallback)
  const inside =
    at.x >= 0 && at.y >= 0 && at.x < viewport.width && at.y < viewport.height
  const focused = point ? null : runtime.engine.pickFocused()
  let picked =
    focused ?? (point || (anchor && inside) ? runtime.engine.pick(at) : null)
  if (!point && !focused) {
    const matchesAnchor =
      (picked?.type === 'node' &&
        anchor?.type === 'node' &&
        picked.nodeId === anchor.id) ||
      (picked?.type === 'edge' &&
        anchor?.type === 'edge' &&
        picked.edgeId === anchor.id)
    if (!matchesAnchor)
      picked = {
        type: 'canvas',
        screenPoint: fallback,
        worldPoint: screenToWorld(viewport, fallback)
      }
  }
  const event = contextMenuEventFromPick(picked, viewport, {
    trigger: point ? 'pointer' : 'keyboard'
  })
  if (event) latestProps(runtime).onContextMenu?.({ ...event, nativeEvent })
}

function selectRuntimeTarget<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>,
  selection: GraphSelectionInput,
  proposal?: GraphRegionProposal
): void {
  const props = latestProps(runtime)

  if (!resolveInteractionOptions(props.interactive).selection) {
    return
  }
  runtime.cards
    .currentRows()
    ?.nodesSelected(createSelectionState(selection).selectedNodeIds)

  if (props.selection !== undefined) {
    if (proposal)
      props.onSelectionChange?.(createSelectionState(selection), proposal)
    else props.onSelectionChange?.(createSelectionState(selection))
    return
  }

  setRuntimeSelection(runtime, selection, props, true, proposal)
}

function screenPointFromEvent(
  event: React.MouseEvent<HTMLDivElement>
): ScreenPoint {
  return graphScreenPoint(event.currentTarget, event)
}

function touchActionOf(
  input: GraphProps['interactive']
): ReturnType<typeof graphTouchAction> {
  return graphTouchAction(resolveInteractionOptions(input))
}

function resolveInteractionOptions(
  input: GraphProps['interactive']
): ResolvedInteractionOptions {
  return { ...DEFAULT_INPUT_POLICY, ...resolveGraphInputPolicy(input) }
}

function latestProps<NodeData, EdgeData>(
  runtime: Runtime<NodeData, EdgeData>
): GraphProps<NodeData, EdgeData> {
  return graphRuntimeProps.get(runtime) as GraphProps<NodeData, EdgeData>
}

function handleError<NodeData, EdgeData>(
  error: unknown,
  props: GraphProps<NodeData, EdgeData>
): void {
  if (props.onError !== undefined) {
    props.onError(error)
    return
  }

  // Throwing here would unmount the whole React root.
  console.error(error)
}

const graphRuntimeProps = new WeakMap<object, unknown>()
