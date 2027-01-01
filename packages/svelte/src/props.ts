import type { Snippet } from 'svelte'
import type { HTMLAttributes } from 'svelte/elements'
import type {
  GraphEvent,
  GraphId,
  RawGraphInput,
  SkippedEdge
} from '@graphspotlight/core'
import type {
  GraphCenterOptions,
  GraphContextMenuOptions,
  GraphControlsOptions,
  GraphDescriptionOptions,
  GraphDetailsOptions,
  GraphEdgeAnchorResolver,
  GraphEngine,
  GraphEngineFitOptions,
  GraphEngineLayoutOptions,
  GraphAnalysisHandle,
  GraphChangesHandle,
  GraphContextMenuHandle,
  GraphExpandHandle,
  GraphFilterHandle,
  GraphGroupPickerHandle,
  GraphLayoutPickerHandle,
  GraphMergedEdgesHandle,
  GraphNotesHandle,
  GraphPathFinderHandle,
  GraphPatternFinderHandle,
  GraphSavedViewsHandle,
  GraphSearchHandle,
  GraphStylePickerHandle,
  GraphTimelineHandle,
  GraphExpandOptions,
  GraphFilterOptions,
  GraphFollowNewNodesOptions,
  GraphOverviewOptions,
  GraphGroupBackgroundOptions,
  GraphEdgeContentItem,
  GraphEdgeContentOptions,
  GraphEdgeLineItem,
  GraphEdgeLineOptions,
  GraphGridOptions,
  GraphAnalysisOptions,
  GraphHiddenNoteOptions,
  GraphHistoryOptions,
  GraphLegendOptions,
  GraphItem,
  GraphItemControlOptions,
  GraphLoadingOptions,
  GraphMenuTarget,
  GraphMergedEdgesOptions,
  GraphNeighborhoodOptions,
  GraphNodeContent,
  GraphChangesOptions,
  GraphNotesOptions,
  GraphLayoutPickerOptions,
  GraphSavedViewsOptions,
  GraphPathFinderOptions,
  GraphPatternFinderOptions,
  GraphPopoverOptions,
  GraphToolbarOptions,
  GraphRowPath,
  GraphRowTarget,
  GraphSearchControlOptions,
  GraphGroupPickerOptions,
  GraphStylePickerOptions,
  GraphStyleRules,
  GraphTableOptions,
  GraphTimelineOptions,
  GraphTreeTraversal,
  GraphViewFilter,
  GraphViewGroup,
  GraphViewProjection,
  GraphViewportChangeSource
} from '@graphspotlight/engine'
import type {
  GraphCanvasClickEvent,
  GraphContextMenuRequest,
  GraphEdgeClickEvent,
  GraphItemListOptions,
  GraphInputPolicy,
  GraphLongPressEvent,
  GraphNodeClickEvent,
  GraphNodeDoubleClickEvent,
  ExplorationTarget,
  GraphInputDoubleClickZoomEvent,
  GraphNodeDragEvent,
  GraphNodeDragLifecycleEvent,
  GraphRegionEvent,
  GraphResultListState,
  HighlightStateInput,
  HoverTarget,
  SelectionState,
  SelectionStateInput
} from '@graphspotlight/interactions'
import type { GraphHoverEffectOptions } from '@graphspotlight/interactions/internal'
import type {
  ControlMethods,
  HistoryMethods
} from '@graphspotlight/engine/internal'
import type { MinimapAppearance } from '@graphspotlight/layer-minimap'
import type {
  CustomGraphLayout,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import type {
  AutomaticLabelOptions,
  CanvasVisualsOptions,
  GraphImageExport,
  GraphImageExportOptions,
  GraphSvgExport,
  GraphSvgExportOptions,
  GraphRenderer,
  InteractionStyleInput,
  InteractionStyleMode,
  RenderThemeInput,
  ViewportPartial,
  ViewportState
} from '@graphspotlight/renderer'

// Component props are not generic here. `any` lets an app pass values that are
// typed with its own records, such as `GraphStyleRules<Service>`.
/* eslint-disable @typescript-eslint/no-explicit-any */
/** @experimental */
export interface GraphProps {
  readonly graph: RawGraphInput<any, any>
  /**
   * What an invalid edge does, for example one that points to a missing node.
   * `error`, the default, rejects the whole graph. `skip` draws the rest and
   * lists the skipped edges in `onedgesSkipped`.
   */
  readonly invalidEdges?: 'error' | 'skip'
  /**
   * What a new `graph` object does. By default nothing moves if it connects the
   * same nodes as before. Otherwise the graph is arranged again, and the camera
   * keeps what a person zoomed or panned to. `relayout` always arranges the graph
   * again and may frame it again. `preserve` keeps all known positions and places
   * new nodes next to their neighbors. Use it for live data.
   */
  readonly graphUpdatePolicy?: 'auto' | 'relayout' | 'preserve'
  /**
   * A layout that your app owns. The component runs it and never disposes it.
   * A built-in layout with unchanged options does not run again. `null` leaves
   * placement to the application. Use either this or `createLayout`, which wins
   * when both are set.
   */
  readonly layout?: CustomGraphLayout<any, any> | null
  /**
   * Creates a layout owned by this mounted component. When omitted and no node
   * has a position, a force layout arranges the graph. Pass `null` to leave
   * placement to the application.
   */
  readonly createLayout?:
    (() => CustomGraphLayout<any, any> & { dispose?(): void }) | null
  /**
   * Options for every layout run, for example `{ measureNodes: { padding: 12 } }`
   * so that a geometry-aware layout leaves room for large nodes.
   */
  readonly layoutOptions?: GraphEngineLayoutOptions
  /**
   * Brings the graph into view after a layout, and when a graph with its own
   * positions is loaded. Pass `extent: 'rendered'` to make room for the labels
   * and the full size of the nodes, or `false` to leave the camera alone.
   */
  readonly fitToViewOnLayout?: boolean | GraphEngineFitOptions
  /**
   * Moves the camera when a data update adds nodes that are not in view, as
   * little as needed and never closer. It pauses when a person pans or zooms,
   * and continues after `engine.fitToView()`. Off by default. A `viewport` or a
   * layout that fits the graph wins.
   */
  readonly followNewNodes?: boolean | GraphFollowNewNodesOptions
  /**
   * Moves nodes aside, animated, when another one needs the room. This happens
   * when a card or node grows, and they go back when it shrinks again. With
   * `graphUpdatePolicy` set to `preserve`, it also happens when a new node finds
   * no free place near its neighbors with clear edges. Nodes with a `position` in
   * `graph` stay then. Pinned nodes always stay. Off by default.
   */
  readonly makeRoom?: boolean
  /**
   * Whether a large graph starts as an overview of closed groups that people can
   * open. By default, a graph of more than 2,000 nodes does when `Graph` arranges
   * it and the app passes no groups and no pinned nodes. `false` always draws
   * every node. `true`, or an object that says by what to group, already makes
   * groups from 200 nodes on.
   */
  readonly overview?: boolean | GraphOverviewOptions
  /**
   * Nodes that keep their place in every layout and update. People can still
   * drag them. The graph takes over a list with other ids than before. People
   * can change the pins in between, so store what `onpinnedNodesChange`
   * reports to keep both in line.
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
  /** The look of selected, highlighted, hovered and dimmed items. */
  readonly interactionStyles?: InteractionStyleInput
  /** `replace` drops the built-in feedback and uses only `interactionStyles`. */
  readonly interactionStyleMode?: InteractionStyleMode
  /** Nodes and edges to highlight. The rest is dimmed. */
  readonly highlight?: HighlightStateInput
  /**
   * The selected nodes and edges. Use `bind:selection` to keep them in your
   * state, or update it in `onselectionChange`.
   */
  readonly selection?: SelectionStateInput
  /** What is selected at first when the graph keeps track itself. */
  readonly defaultSelection?: SelectionStateInput
  /**
   * Moves the camera whenever it changes. People can still move it. Update the
   * value in `onviewportChange` to keep both in line.
   */
  readonly viewport?: ViewportPartial
  /** The first camera. A layout then does not move it to fit the graph. */
  readonly defaultViewport?: ViewportPartial
  /**
   * When and how the default Canvas renderer draws labels. By default, labels
   * that would cover each other are hidden until you zoom in.
   * `{ mode: 'all' }` always draws all of them. With a `rendererFactory`, pass
   * these options to that renderer instead.
   */
  readonly labels?: AutomaticLabelOptions
  /** Your own drawings for nodes and edges, for the default Canvas renderer. */
  readonly visuals?: CanvasVisualsOptions<any, any>
  /**
   * Draws the graph with another renderer, for example WebGL. Keep the function
   * outside the template, because a new one creates the graph again.
   */
  readonly rendererFactory?: () => GraphRenderer<any, any>
  /** Styles nodes, edges and labels from their data. Changes apply in place. */
  readonly styleRules?: GraphStyleRules<any, any>
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors?: GraphEdgeAnchorResolver<any, any> | null
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position.
   */
  readonly viewFilters?: readonly GraphViewFilter<any, any>[]
  /**
   * Connects visible nodes that are linked through hidden ones. Pass
   * `bridgeHiddenNodes()` for all of them.
   */
  readonly viewProjection?: GraphViewProjection
  /**
   * Named sets of nodes, drawn as boxes. Set `parentId` to put a group inside
   * another one. A node can belong directly to one group only.
   */
  readonly groups?: readonly GraphViewGroup[]
  /**
   * Closed groups. Each is drawn as one node, and its connections to the
   * outside are merged. Update it in `oncollapsedGroupsChange`.
   */
  readonly collapsedGroupIds?: readonly string[]
  /** Groups that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedGroupIds?: readonly string[]
  /** The boxes behind open groups. `false` draws none. */
  readonly groupBackground?: boolean | GraphGroupBackgroundOptions
  /**
   * Lets people close the branches of a tree. Every node with children gets a
   * button. `true` means that edges point from parent to child. Use `incoming`
   * when they point from child to parent. The layout from `createLayout` runs
   * again after each change, and the node that was pressed stays in place.
   */
  readonly collapsible?: boolean | GraphTreeTraversal
  /** Nodes whose branches are closed. Update it in `oncollapsedNodesChange`. */
  readonly collapsedNodeIds?: readonly GraphId[]
  /** Nodes that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedNodeIds?: readonly GraphId[]
  /**
   * The buttons that open and close groups and branches. Pass `false` when the
   * app has its own. Defaults to true.
   */
  readonly collapseControls?: boolean
  /**
   * Also opens and closes on a click on the item itself: the box of an open
   * group, the node of a closed group, or a node with children when the graph
   * is `collapsible`. Off by default.
   */
  readonly collapseOnClick?: boolean
  /**
   * Whether opening or closing a branch runs your layout again. Pass `false` to
   * leave the other nodes where they are. On by default.
   */
  readonly rearrangeOnCollapse?: boolean
  /** `GraphControls`, `GraphMinimap`, `GraphPanel` or your own components. */
  readonly children?: Snippet
  /**
   * Draws every node as your own content, for example a card with a button.
   * Write it as `{#snippet node(item)}` inside `Graph`. The graph measures the
   * content, keeps the cards apart in the layout and ends the edges at their
   * border. Drag, click and hover work on the whole card except on its buttons,
   * links and fields. Closed groups stay drawn nodes. An exported image shows
   * a box with the name of the node in place of a card. Needs the Canvas
   * renderer.
   */
  readonly node?: Snippet<[GraphNodeContent<any>]>
  /**
   * The selected `GraphRow` in a card of `node`, or null for none. Its path is
   * highlighted instead of `highlight`. When set, the app decides. Update it in
   * `onselectedRowChange`.
   */
  readonly selectedRow?: GraphRowTarget | null
  /**
   * What input does, for example `{ wheelAction: 'page' }`. `false` turns all
   * input off.
   */
  readonly interactive?: boolean | GraphInputPolicy
  /** Show a pointer over nodes and edges. Defaults to true. */
  readonly cursorFeedback?: boolean
  /**
   * Focus the graph without scrolling when someone presses on it. Pass `false`
   * to leave the focus where it is, for example in a search field.
   * On by default.
   */
  readonly focusOnPointerDown?: boolean
  /** Highlight the neighbors of the hovered node and dim everything else. */
  readonly highlightNeighbors?: GraphHoverEffectOptions['highlightNeighbors']
  /**
   * Which node `highlightNeighbors` follows. `selection` keeps the neighbors of
   * the selected nodes highlighted. `both` also follows the pointer. Defaults to
   * `hover`.
   */
  readonly highlightNeighborsOn?: GraphHoverEffectOptions['highlightNeighborsOn']
  /**
   * Show a tooltip beside the hovered node or at the hovered edge. `true` shows
   * its label, unless a node already shows it in full. A function returns your
   * own text or element, or null for no tooltip.
   */
  readonly tooltip?: GraphHoverEffectOptions<any, any>['tooltip']
  readonly ariaLabel?: string
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. On by default. Pass texts to translate it, or `false` when the app
   * provides its own keyboard access.
   */
  readonly itemList?: boolean | GraphItemListOptions<any, any>
  /**
   * Describes the graph in a few sentences for screen readers: how much there is,
   * its groups, the most connected nodes and the longest chain. The text follows
   * filters and groups. On by default. Pass `text` to write your own, or `false`
   * for none. `GraphDescription` shows it to everyone.
   */
  readonly description?: boolean | GraphDescriptionOptions
  readonly onready?: (engine: GraphEngine<any, any>) => void
  readonly ongraphEvent?: (event: GraphEvent<any, any>) => void
  readonly onnodeClick?: (event: GraphNodeClickEvent<any>) => void
  /** Follows two `onnodeClick` calls. */
  readonly onnodeDoubleClick?: (event: GraphNodeDoubleClickEvent<any>) => void
  readonly onedgeClick?: (event: GraphEdgeClickEvent<any>) => void
  /** A click on the empty background. */
  readonly oncanvasClick?: (event: GraphCanvasClickEvent) => void
  readonly onhoverChange?: (target: HoverTarget) => void
  readonly onnodeDragStart?: (event: GraphNodeDragEvent<any>) => void
  readonly onnodeDrag?: (event: GraphNodeDragEvent<any>) => void
  readonly onnodeDragEnd?: (event: GraphNodeDragEvent<any>) => void
  /**
   * The start and the end of each drag. It also reports a drag that new data
   * or the end of the graph stops, unlike `onnodeDragEnd`.
   */
  readonly onnodeDragLifecycle?: (
    event: GraphNodeDragLifecycleEvent<any>
  ) => void
  /** Someone was moving the camera, and something interrupted it. Says why. */
  readonly onpanCancel?: (reason: string) => void
  /**
   * The start and the end of a zoom after a double click, which
   * `interactive.doubleClickZoom` turns on. `phase` says whether it was cancelled.
   */
  readonly ondoubleClickZoomLifecycle?: (
    event: GraphInputDoubleClickZoomEvent
  ) => void
  /**
   * A right click, a long press or the menu key, with the node or edge under
   * it. Call `nativeEvent.preventDefault()` to suppress the browser menu.
   */
  readonly oncontextMenu?: (event: GraphContextMenuRequest<any, any>) => void
  /** A touch that stays in place. The `longPressMs` policy sets how long. */
  readonly onlongPress?: (event: GraphLongPressEvent<any, any>) => void
  /** A drag of a group that cannot start, with the reason. */
  readonly ondragGroupReject?: (reason: string) => void
  /** Reports each step of a region selection, see `regionSelection`. */
  readonly onregionChange?: (event: GraphRegionEvent) => void
  readonly onselectionChange?: (selection: SelectionState) => void
  /**
   * Someone selected a `GraphRow` or none. `path` names all rows, nodes and edges
   * that lead to it or that it leads to.
   */
  readonly onselectedRowChange?: (
    row: GraphRowTarget | null,
    path: GraphRowPath | null
  ) => void
  /** Someone pinned or unpinned nodes. Receives all pinned nodes. */
  readonly onpinnedNodesChange?: (pinnedNodeIds: readonly GraphId[]) => void
  readonly oncollapsedGroupsChange?: (groupIds: readonly string[]) => void
  readonly oncollapsedNodesChange?: (nodeIds: readonly GraphId[]) => void
  /** `source` tells who moved the camera. */
  readonly onviewportChange?: (
    viewport: ViewportState,
    source?: GraphViewportChangeSource
  ) => void
  /**
   * Called with the edges that `invalidEdges="skip"` left out of a new graph, and
   * with an empty list once a later graph has none. Each names its `id`,
   * `source`, `target` and what is wrong. Without this prop, the console tells.
   */
  readonly onedgesSkipped?: (edges: readonly SkippedEdge[]) => void
  readonly onerror?: (error: unknown) => void
}

/**
 * What `bind:this` on `Graph` gives you.
 *
 * @experimental
 */
export interface GraphHandle {
  /** The mounted engine, or null before mount and after unmount. */
  getEngine(): GraphEngine<any, any> | null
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
  fitToView(options?: GraphEngineFitOptions): ViewportState | null
}

/** @experimental */
export interface GraphRowProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'id'
> {
  /** Names the row for `sourceRow` and `targetRow`. Unique within its node. */
  readonly id: string
  /** `false` leaves clicks and keys to the card. Defaults to true. */
  readonly selectable?: boolean
  readonly children?: Snippet
}

/** @experimental */
export type GraphPanelPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** @experimental */
export interface GraphPanelProps {
  /** Corner of the graph. Defaults to `top-left`. */
  readonly position?: GraphPanelPosition
  readonly class?: string
  readonly style?: string
  readonly children?: Snippet
}

/** @experimental */
export interface GraphMinimapProps extends Omit<GraphPanelProps, 'children'> {
  /** Defaults to `bottom-right`. */
  readonly position?: GraphPanelPosition
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** Defaults to 180. */
  readonly width?: number
  /** Defaults to 120. */
  readonly height?: number
  /** Accessible name. Defaults to `Graph overview`. */
  readonly label?: string
  /**
   * Colors and node drawing. By default, nodes keep their color and shape, and
   * everything else follows the theme of the graph.
   */
  readonly appearance?: MinimapAppearance<any, any>
}

/** What the graph around a control takes care of. */
type Reports = keyof GraphItemControlOptions | 'onError'

/** The options of the engine, with listeners as Svelte spells them. */
export type ControlOptions<Options> = {
  readonly [
    Name in keyof Omit<
      Options,
      Reports
    > as Name extends `on${infer First}${infer Rest}`
      ? `on${Uncapitalize<First>}${Rest}`
      : Name
  ]: Options[Name]
}

/** @experimental */
export interface GraphControlProps {
  /**
   * Only needed outside `Graph`: the engine passed to `onready`. The control then
   * stays where you put it.
   */
  readonly engine?: GraphEngine<any, any> | null
}
interface StyledProps
  extends GraphControlProps, Pick<GraphPanelProps, 'class' | 'style'> {}
interface CornerProps<Edge extends string = never> extends StyledProps {
  /**
   * Corner of the graph, or `static` to leave the control where you put it, for
   * example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static' | Edge
}

/** @experimental */
export interface GraphControlsProps
  extends
    GraphPanelProps,
    GraphControlProps,
    ControlOptions<GraphControlsOptions> {}

/** @experimental */
export interface GraphLegendProps
  extends
    Omit<GraphPanelProps, 'children'>,
    GraphControlProps,
    ControlOptions<GraphLegendOptions<any, any>> {}

/** @experimental */
export interface GraphTimelineProps
  extends StyledProps, ControlOptions<GraphTimelineOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphTimeline` gives.
 *
 * @experimental
 */
export type GraphTimelineExports = ControlMethods<GraphTimelineHandle>

/** @experimental */
export interface GraphSearchProps
  extends CornerProps, ControlOptions<GraphSearchControlOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphSearch` gives.
 *
 * @experimental
 */
export type GraphSearchExports = ControlMethods<GraphSearchHandle>

/** @experimental */
export interface GraphFilterProps
  extends CornerProps, ControlOptions<GraphFilterOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphFilter` gives.
 *
 * @experimental
 */
export type GraphFilterExports = ControlMethods<GraphFilterHandle>

/** @experimental */
export interface GraphStylePickerProps
  extends CornerProps, ControlOptions<GraphStylePickerOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphStylePicker` gives.
 *
 * @experimental
 */
export type GraphStylePickerExports = ControlMethods<GraphStylePickerHandle>

/** @experimental */
export interface GraphGroupPickerProps
  extends CornerProps, ControlOptions<GraphGroupPickerOptions<any>> {}

/**
 * What `bind:this` on a `GraphGroupPicker` gives.
 *
 * @experimental
 */
export type GraphGroupPickerExports = ControlMethods<GraphGroupPickerHandle>

/** @experimental */
export interface GraphPathFinderProps
  extends CornerProps, ControlOptions<GraphPathFinderOptions<any>> {}

/**
 * What `bind:this` on a `GraphPathFinder` gives.
 *
 * @experimental
 */
export type GraphPathFinderExports = ControlMethods<GraphPathFinderHandle>

/** @experimental */
export interface GraphPatternFinderProps
  extends CornerProps, ControlOptions<GraphPatternFinderOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphPatternFinder` gives.
 *
 * @experimental
 */
export type GraphPatternFinderExports = ControlMethods<GraphPatternFinderHandle>

/** @experimental */
export interface GraphNotesProps
  extends CornerProps, ControlOptions<GraphNotesOptions> {}

/**
 * What `bind:this` on a `GraphNotes` gives.
 *
 * @experimental
 */
export type GraphNotesExports = ControlMethods<GraphNotesHandle>

/** @experimental */
export interface GraphChangesProps
  extends CornerProps, ControlOptions<GraphChangesOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphChanges` gives.
 *
 * @experimental
 */
export type GraphChangesExports = ControlMethods<GraphChangesHandle>

/** @experimental */
export interface GraphLayoutPickerProps
  extends CornerProps, ControlOptions<GraphLayoutPickerOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphLayoutPicker` gives.
 *
 * @experimental
 */
export type GraphLayoutPickerExports = ControlMethods<GraphLayoutPickerHandle>

/** @experimental */
export interface GraphSavedViewsProps
  extends CornerProps, ControlOptions<GraphSavedViewsOptions> {}

/**
 * What `bind:this` on a `GraphSavedViews` gives.
 *
 * @experimental
 */
export type GraphSavedViewsExports = ControlMethods<GraphSavedViewsHandle>

/** @experimental */
export interface GraphAnalysisProps
  extends CornerProps, ControlOptions<GraphAnalysisOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphAnalysis` gives.
 *
 * @experimental
 */
export type GraphAnalysisExports = ControlMethods<GraphAnalysisHandle>

/** @experimental */
export interface GraphHiddenNoteProps
  extends CornerProps<'bottom'>, ControlOptions<GraphHiddenNoteOptions> {}

/** @experimental */
export interface GraphHistoryProps
  extends CornerProps<'top'>, ControlOptions<GraphHistoryOptions> {}

/**
 * What `bind:this` on a `GraphHistory` gives.
 *
 * @experimental
 */
export type GraphHistoryExports = HistoryMethods

/** @experimental */
export interface GraphDescriptionProps
  extends CornerProps, ControlOptions<GraphDescriptionOptions> {}

/** @experimental */
export interface GraphTableProps
  extends StyledProps, ControlOptions<GraphTableOptions<any, any>> {}

/** @experimental */
export interface GraphExpandProps
  extends GraphControlProps, ControlOptions<GraphExpandOptions<any, any>> {}

/**
 * What `bind:this` on a `GraphExpand` gives.
 *
 * @experimental
 */
export type GraphExpandExports = ControlMethods<GraphExpandHandle>

/** @experimental */
export interface GraphNeighborhoodProps
  extends GraphControlProps, ControlOptions<GraphNeighborhoodOptions> {}

/** @experimental */
export interface GraphMergedEdgesProps
  extends GraphControlProps, ControlOptions<GraphMergedEdgesOptions<any>> {}

/**
 * What `bind:this` on a `GraphMergedEdges` gives.
 *
 * @experimental
 */
export type GraphMergedEdgesExports = ControlMethods<GraphMergedEdgesHandle>

/** @experimental */
export interface GraphGridProps
  extends GraphControlProps, ControlOptions<GraphGridOptions> {}

/** @experimental */
export interface GraphDetailsProps
  extends StyledProps, ControlOptions<GraphDetailsOptions<any, any>> {
  /** Your own content for an item. It replaces the list of its data. */
  readonly children?: Snippet<[GraphItem<any, any>]>
}

/** @experimental */
export interface GraphPopoverProps
  extends
    Omit<StyledProps, 'style'>,
    ControlOptions<GraphPopoverOptions<any, any>> {
  /** Your own content for an item. It replaces the list of its data. */
  readonly children?: Snippet<[GraphItem<any, any>]>
}

/** @experimental */
export interface GraphContextMenuProps
  extends
    GraphControlProps,
    Omit<ControlOptions<GraphContextMenuOptions<any, any>>, 'content'> {
  /** Your own content above the entries. */
  readonly children?: Snippet<[GraphMenuTarget<any, any>, () => void]>
}

/**
 * What `bind:this` on a `GraphContextMenu` gives.
 *
 * @experimental
 */
export type GraphContextMenuExports = ControlMethods<GraphContextMenuHandle>

/** @experimental */
export interface GraphToolbarProps
  extends
    Omit<StyledProps, 'style'>,
    ControlOptions<GraphToolbarOptions<any, any>> {
  /** Your own content before the buttons. */
  readonly children?: Snippet<[readonly GraphItem<any, any>[]]>
}

/** @experimental */
export interface GraphLoadingProps
  extends Omit<StyledProps, 'style'>, ControlOptions<GraphLoadingOptions> {
  /** Your own content instead of the sign and the text. */
  readonly children?: Snippet
}

/** @experimental */
export interface GraphEdgeContentProps extends GraphEdgeContentOptions<any> {
  /** Your content for one edge, for example a button. */
  readonly children?: Snippet<[GraphEdgeContentItem<any>]>
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
}

/** @experimental */
export interface GraphEdgeLineProps extends GraphEdgeLineOptions<any> {
  /** Your SVG elements for one edge, for example `<path d={edge.path} />`. */
  readonly children?: Snippet<[GraphEdgeLineItem<any>]>
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
}

/** @experimental */
export interface GraphResultListProps {
  /** The rows, a message and whether the results are ready. */
  readonly state: GraphResultListState
  /** Name of the list for screen readers. */
  readonly label?: string
  readonly class?: string
  readonly style?: string
  /**
   * Gets the node or edge of the pressed row. Without it, the buttons are
   * disabled.
   */
  readonly onactivate?: (target: ExplorationTarget) => void
}

/* eslint-enable @typescript-eslint/no-explicit-any */
