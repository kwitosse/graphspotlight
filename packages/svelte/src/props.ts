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
  GraphExpandOptions,
  GraphFilterHidden,
  GraphFilterOptions,
  GraphFilterRanges,
  GraphFollowNewNodesOptions,
  GraphGroupBackgroundOptions,
  GraphEdgeContentItem,
  GraphEdgeContentOptions,
  GraphEdgeLineItem,
  GraphEdgeLineOptions,
  GraphGridOptions,
  GraphAnalysisChange,
  GraphAnalysisOptions,
  GraphHiddenItems,
  GraphHiddenNoteOptions,
  GraphHistoryOptions,
  GraphHistoryState,
  GraphLegendOptions,
  GraphItem,
  GraphItemControlOptions,
  GraphLoadingOptions,
  GraphMenuTarget,
  GraphNeighborhoodFocus,
  GraphMergedEdgesOptions,
  GraphNeighborhoodOptions,
  GraphNodeContent,
  GraphChangeSet,
  GraphChangesOptions,
  GraphChangesVersion,
  GraphPathFinderChange,
  GraphNamedView,
  GraphNotesOptions,
  GraphLayoutPickerOptions,
  GraphSavedViewsOptions,
  GraphPathFinderOptions,
  GraphPatternFinderChange,
  GraphPatternFinderOptions,
  GraphPatternFinderTarget,
  GraphPopoverOptions,
  GraphToolbarOptions,
  GraphRowPath,
  GraphRowTarget,
  GraphSearchControlOptions,
  GraphGroupingChoice,
  GraphGroupPickerOptions,
  GraphStyleChoice,
  GraphStylePickerOptions,
  GraphStyleRules,
  GraphTableOptions,
  GraphTime,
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
import type { MinimapAppearance } from '@graphspotlight/layer-minimap'
import type {
  CustomGraphLayout,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import type {
  AutomaticLabelOptions,
  GraphAnnotationAnchor,
  CanvasVisualsOptions,
  GraphImageExport,
  GraphImageExportOptions,
  GraphItemRef,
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
   * What a new `graph` object does. `relayout`, the default, arranges and frames
   * the graph again. `preserve` keeps the camera, the selection and all known
   * positions, and places new nodes next to their neighbors. Use it for live
   * data.
   */
  readonly graphUpdatePolicy?: 'relayout' | 'preserve'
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
export interface GraphControlsProps
  extends GraphPanelProps, Omit<GraphControlsOptions, 'onViewportChange'> {
  /** Defaults to `bottom-left`. */
  readonly position?: GraphPanelPosition
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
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

/** @experimental */
export interface GraphLegendProps
  extends
    Omit<GraphPanelProps, 'children'>,
    Omit<GraphLegendOptions<any, any>, 'onError'> {
  /** Defaults to `top-right`. */
  readonly position?: GraphPanelPosition
  /**
   * Only needed outside `Graph`: the engine passed to `onready`. The legend
   * then stays where you put it.
   */
  readonly engine?: GraphEngine<any, any> | null
}

/** @experimental */
export interface GraphTimelineProps extends Omit<
  GraphTimelineOptions<any, any>,
  'onTimeChange' | 'onSpanChange' | 'onPlayingChange' | 'onError'
> {
  /**
   * Only needed outside `Graph`: the engine passed to `onready`. The timeline
   * then stays where you put it.
   */
  readonly engine?: GraphEngine | null
  readonly class?: string
  readonly style?: string
  /**
   * Dates arrive in milliseconds, so use `new Date(time)`. With `selectSpan`,
   * use `onspanChange`.
   */
  readonly ontimeChange?: (time: number) => void
  /** Reports the start and the end with `selectSpan`. Both are included. */
  readonly onspanChange?: (span: readonly [number, number]) => void
  readonly onplayingChange?: (playing: boolean) => void
}

/**
 * What `bind:this` on a `GraphTimeline` gives.
 *
 * @experimental
 */
export interface GraphTimelineExports {
  /** Starts again from the beginning when the end is reached. */
  play(): void
  pause(): void
  isPlaying(): boolean
  /** Null while no item has a time. With `selectSpan`, the end of the span. */
  getTime(): number | null
  setTime(time: GraphTime): void
  /** Null without `selectSpan`, and while no item has a time. */
  getSpan(): readonly [number, number] | null
  /** Does nothing without `selectSpan`. */
  setSpan(span: readonly [GraphTime, GraphTime]): void
}

/** @experimental */
export interface GraphSearchProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphSearchControlOptions<any, any>,
      keyof GraphItemControlOptions | 'onResult'
    > {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** A person chose this result. */
  readonly onresult?: (item: GraphItem<any, any>) => void
}

/**
 * What `bind:this` on a `GraphSearch` gives.
 *
 * @experimental
 */
export interface GraphSearchExports {
  /** Moves the keyboard focus into the field, for example for a shortcut. */
  focus(): void
}

/** @experimental */
export interface GraphFilterProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphFilterOptions<any, any>,
      'onHiddenChange' | 'onRangesChange' | 'onError'
    > {
  /**
   * Defaults to `top-right`. `static` leaves it where you put it, for example
   * in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  readonly onhiddenChange?: (hidden: GraphFilterHidden) => void
  /** The limited ranges. Save them to restore them. */
  readonly onrangesChange?: (ranges: GraphFilterRanges) => void
}

/**
 * What `bind:this` on a `GraphFilter` gives.
 *
 * @experimental
 */
export interface GraphFilterExports {
  getHidden(): GraphFilterHidden
  setHidden(hidden: GraphFilterHidden): void
  getRanges(): GraphFilterRanges
  setRanges(ranges: GraphFilterRanges): void
}

/** @experimental */
export interface GraphStylePickerProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<GraphStylePickerOptions<any, any>, 'onChoiceChange' | 'onError'> {
  /**
   * Defaults to `top-right`. `static` leaves it where you put it, for example
   * in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** Someone chose another field. */
  readonly onchoiceChange?: (choice: GraphStyleChoice) => void
}

/**
 * What `bind:this` on a `GraphStylePicker` gives.
 *
 * @experimental
 */
export interface GraphStylePickerExports {
  getChoice(): GraphStyleChoice
  setChoice(choice: Partial<GraphStyleChoice>): void
}

/** @experimental */
export interface GraphGroupPickerProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<GraphGroupPickerOptions<any>, 'onGroupingChange' | 'onError'> {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** The groups changed, for example to store them. */
  readonly ongroupingChange?: (grouping: GraphGroupingChoice) => void
}

/**
 * What `bind:this` on a `GraphGroupPicker` gives.
 *
 * @experimental
 */
export interface GraphGroupPickerExports {
  getGrouping(): GraphGroupingChoice
  setGrouping(grouping: Partial<GraphGroupingChoice>): void
}

/** @experimental */
export interface GraphHiddenNoteProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<GraphHiddenNoteOptions, 'onHiddenItemsChange'> {
  /**
   * Defaults to `bottom`, the middle of the lower edge. `static` leaves it where
   * you put it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'bottom' | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** What is hidden after each change, for example to store it. */
  readonly onhiddenItemsChange?: (items: GraphHiddenItems) => void
}

/** @experimental */
export interface GraphDetailsProps extends Omit<
  GraphDetailsOptions<any, any>,
  keyof GraphItemControlOptions | 'onItemChange'
> {
  /**
   * Only needed outside `Graph`: the engine passed to `onready`. The panel then
   * stays where you put it.
   */
  readonly engine?: GraphEngine<any, any> | null
  readonly class?: string
  readonly style?: string
  /** Your own content for an item. It replaces the list of its data. */
  readonly children?: Snippet<[GraphItem<any, any>]>
  /** Null when the panel closes. */
  readonly onitemChange?: (item: GraphItem<any, any> | null) => void
}

/** @experimental */
export interface GraphContextMenuProps extends Omit<
  GraphContextMenuOptions<any, any>,
  'content' | 'onOpenChange' | 'onError'
> {
  /** Your own content above the entries. */
  readonly children?: Snippet<[GraphMenuTarget<any, any>, () => void]>
  /** What the menu has opened for, and null when it closes. */
  readonly onopenChange?: (target: GraphMenuTarget<any, any> | null) => void
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
}

/**
 * What `bind:this` on a `GraphContextMenu` gives.
 *
 * @experimental
 */
export interface GraphContextMenuExports {
  /**
   * Opens the menu for a node or an edge, or for the background with `null`. With
   * `anchor`, such as a button, the menu opens at this element, and a second call
   * closes it. Returns false when no menu is open afterwards.
   */
  open(item: GraphItemRef | null, anchor?: Element): boolean
  close(): void
}

/** @experimental */
export interface GraphExpandProps extends Omit<
  GraphExpandOptions<any, any>,
  'onViewportChange' | 'onOpenedChange' | 'onError'
> {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** The opened nodes after each change. */
  readonly onopenedChange?: (nodeIds: readonly GraphId[]) => void
}

/**
 * What `bind:this` on a `GraphExpand` gives.
 *
 * @experimental
 */
export interface GraphExpandExports {
  /** Shows neighbors of a node, or the next part of them. */
  open(nodeId: GraphId): void
  /** Hides the neighbors that no other opened node needs. */
  close(nodeId: GraphId): void
  getOpened(): readonly GraphId[]
}

/** @experimental */
export interface GraphNeighborhoodProps extends Omit<
  GraphNeighborhoodOptions,
  'onViewportChange' | 'onFocusChange' | 'onError'
> {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /**
   * A `GraphHistory` went back or forward to another neighborhood. Keep it in
   * your own state.
   */
  readonly onfocusChange?: (focus: GraphNeighborhoodFocus) => void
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

/** @experimental */
export interface GraphMergedEdgesProps extends Omit<
  GraphMergedEdgesOptions<any>,
  'onOpenedChange' | 'onError'
> {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** The ids of the open lines after each change. */
  readonly onopenedChange?: (edgeIds: readonly GraphId[]) => void
}

/**
 * What `bind:this` on a `GraphMergedEdges` gives.
 *
 * @experimental
 */
export interface GraphMergedEdgesExports {
  /** Shows each edge of a line. Takes the id of the line or of an edge in it. */
  open(edgeId: GraphId): void
  /** Draws the edges as one line again. Without an id, all of them. */
  close(edgeId?: GraphId): void
  getOpened(): readonly GraphId[]
}

/** @experimental */
export interface GraphGridProps extends GraphGridOptions {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
}

/** @experimental */
export interface GraphPathFinderProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphPathFinderOptions<any>,
      keyof GraphItemControlOptions | 'onPathChange' | 'onError'
    > {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** The start, the end and the path in the graph after each change. */
  readonly onpathChange?: (change: GraphPathFinderChange) => void
}

/**
 * What `bind:this` on a `GraphPathFinder` gives.
 *
 * @experimental
 */
export interface GraphPathFinderExports {
  /** Opens the panel, for example from a menu entry. */
  open(ends?: {
    readonly sourceId?: GraphId | null
    readonly targetId?: GraphId | null
    readonly moreIds?: readonly GraphId[]
  }): void
  close(): void
}

/** @experimental */
export interface GraphNotesProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<GraphNotesOptions, keyof GraphItemControlOptions | 'onError'> {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
}

/**
 * What `bind:this` on a `GraphNotes` gives.
 *
 * @experimental
 */
export interface GraphNotesExports {
  /** Selects a note and moves the camera to its place. */
  goTo(id: string): void
  /**
   * Opens the form for a new note. Without an anchor, the note goes to the
   * selected node or edge.
   */
  add(anchor?: GraphAnnotationAnchor): void
}

/** @experimental */
export interface GraphChangesProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphChangesOptions<any, any>,
      keyof GraphItemControlOptions | 'onChangesChange' | 'onError'
    > {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** What differs, and null while there is nothing to compare. */
  readonly onchangesChange?: (changes: GraphChangeSet | null) => void
}

/**
 * What `bind:this` on a `GraphChanges` gives.
 *
 * @experimental
 */
export interface GraphChangesExports {
  /** Goes to the next change, and from the last one to the first. */
  next(): void
  previous(): void
  setVersion(version: GraphChangesVersion): void
}

/** @experimental */
export interface GraphTableProps extends Omit<
  GraphTableOptions<any, any>,
  keyof GraphItemControlOptions | 'onError'
> {
  /** The engine passed to `onready` of the graph. */
  readonly engine?: GraphEngine<any, any> | null
  readonly class?: string
  /** Fills its parent. Without a height there, it is about ten rows high. */
  readonly style?: string
}

/** @experimental */
export interface GraphLayoutPickerProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<GraphLayoutPickerOptions<any, any>, 'onChoiceChange' | 'onError'> {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in a
   * `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine | null
  /** Someone chose a layout. Null is the one of the graph. */
  readonly onchoiceChange?: (choice: string | null) => void
}

/**
 * What `bind:this` on a `GraphLayoutPicker` gives.
 *
 * @experimental
 */
export interface GraphLayoutPickerExports {
  /** The ID of the chosen layout, or null for the one of the graph itself. */
  getChoice(): string | null
  /**
   * Arranges the graph with this layout. Null goes back to how the graph looked
   * before. The current choice arranges the graph again.
   */
  setChoice(choice: string | null): Promise<void>
}

/** @experimental */
export interface GraphSavedViewsProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphSavedViewsOptions,
      keyof GraphItemControlOptions | 'onViewsChange' | 'onError'
    > {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in a
   * `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine | null
  /** The views after each change. Store them here. */
  readonly onviewsChange?: (views: readonly GraphNamedView[]) => void
}

/**
 * What `bind:this` on a `GraphSavedViews` gives.
 *
 * @experimental
 */
export interface GraphSavedViewsExports {
  /**
   * Saves what the graph shows now. Without a name, it gets one such as `View 3`.
   * Null before the first layout is ready.
   */
  save(name?: string): GraphNamedView | null
  /**
   * Shows the graph as it was in this view. Returns false when there is no such
   * view.
   */
  open(id: string): boolean
  getViews(): readonly GraphNamedView[]
  /** Replaces all views, for example with those from your server. */
  setViews(views: readonly GraphNamedView[]): void
}

/** @experimental */
export interface GraphHistoryProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphHistoryOptions,
      keyof GraphItemControlOptions | 'onHistoryChange' | 'onError'
    > {
  /**
   * Defaults to `top`, the middle of the upper edge. `static` leaves it where you
   * put it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'top' | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** The steps after each change, for example to store them. */
  readonly onhistoryChange?: (state: GraphHistoryState) => void
}

/**
 * What `bind:this` on a `GraphHistory` gives.
 *
 * @experimental
 */
export interface GraphHistoryExports {
  /** Returns false when there is no earlier step. */
  back(): boolean
  /** Returns false when there is no later step. */
  forward(): boolean
  /**
   * Goes to the step with this place in the list. The current one shows the graph
   * as it was in this step, for example after `setState`.
   */
  goTo(index: number): boolean
  /** Null while there is no graph. */
  getState(): GraphHistoryState | null
  /** Replaces the steps. The graph itself stays as it is. */
  setState(state: GraphHistoryState): void
  /** Forgets all steps and starts again from what the graph shows now. */
  clear(): void
}

/** @experimental */
export interface GraphDescriptionProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<GraphDescriptionOptions, 'onError'> {
  /** Defaults to `bottom-left`. `static` leaves it where you put it. */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`, for example to show the text below it: the
   * engine passed to `onready`.
   */
  readonly engine?: GraphEngine<any, any> | null
}

/** @experimental */
export interface GraphPopoverProps extends Omit<
  GraphPopoverOptions<any, any>,
  keyof GraphItemControlOptions | 'onClose' | 'onItemChange'
> {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** For the element around the popover. */
  readonly class?: string
  /** Your own content for an item. It replaces the list of its data. */
  readonly children?: Snippet<[GraphItem<any, any>]>
  /** A person closed it. Set `nodeId` or `edgeId` to `null` here. */
  readonly onclose?: () => void
  /** Null when the popover closes. */
  readonly onitemChange?: (item: GraphItem<any, any> | null) => void
}

/** @experimental */
export interface GraphToolbarProps extends Omit<
  GraphToolbarOptions<any, any>,
  'onItemsChange' | 'onError'
> {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** For the element around the toolbar. */
  readonly class?: string
  /** Your own content before the buttons. */
  readonly children?: Snippet<[readonly GraphItem<any, any>[]]>
  /** An empty list when the toolbar closes. */
  readonly onitemsChange?: (items: readonly GraphItem<any, any>[]) => void
}

/** @experimental */
export interface GraphLoadingProps extends GraphLoadingOptions {
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** For the element around the indicator. */
  readonly class?: string
  /** Your own content instead of the sign and the text. */
  readonly children?: Snippet
}

/** @experimental */
export interface GraphPatternFinderProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphPatternFinderOptions<any, any>,
      keyof GraphItemControlOptions | 'onMatchChange' | 'onError'
    > {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** What the panel shows after each change, or null without a search. */
  readonly onmatchChange?: (change: GraphPatternFinderChange | null) => void
}

/**
 * What `bind:this` on a `GraphPatternFinder` gives.
 *
 * @experimental
 */
export interface GraphPatternFinderExports {
  /** Opens the panel, and searches when there is something to search for. */
  open(target?: GraphPatternFinderTarget): void
  close(): void
}

/** @experimental */
export interface GraphAnalysisProps
  extends
    Omit<GraphPanelProps, 'position' | 'children'>,
    Omit<
      GraphAnalysisOptions<any, any>,
      keyof GraphItemControlOptions | 'onAnswerChange' | 'onError'
    > {
  /**
   * Defaults to `top-left`. `static` leaves it where you put it, for example in
   * a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /** Only needed outside `Graph`: the engine passed to `onready`. */
  readonly engine?: GraphEngine<any, any> | null
  /** Each new answer, also when the graph has changed. */
  readonly onanswerChange?: (change: GraphAnalysisChange) => void
}

/**
 * What `bind:this` on a `GraphAnalysis` gives.
 *
 * @experimental
 */
export interface GraphAnalysisExports {
  /** Asks the question with this ID. Null takes the answer away. */
  ask(questionId: string | null): void
  /** The question that has an answer or is being answered. */
  getQuestion(): string | null
}
/* eslint-enable @typescript-eslint/no-explicit-any */
