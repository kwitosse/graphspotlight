/**
 * Angular graph component and its building blocks.
 *
 * @packageDocumentation
 * @experimental
 */
import type { ElementRef } from '@angular/core'
import {
  afterNextRender,
  computed,
  contentChild,
  Component,
  type OnDestroy,
  effect,
  inject,
  input,
  NgZone,
  output,
  signal,
  untracked,
  viewChild,
  type OutputEmitterRef
} from '@angular/core'
import {
  skipInvalidEdges,
  type GraphEvent,
  type GraphId,
  type RawGraphInput,
  type SkippedEdge
} from '@graphspotlight/core'
import {
  createNewNodeFollower,
  type GraphNewNodeFollower,
  type GraphRowPath,
  type GraphRowTarget,
  createGraphEngine,
  createGraphPositionMemory,
  frameInitialGraph,
  startInitialLayout,
  createGraphStructure,
  type GraphCenterOptions,
  type GraphCollapseChange,
  type GraphDescriptionHandle,
  type GraphDescriptionOptions,
  type GraphEdgeAnchorResolver,
  type GraphEngine,
  type GraphEngineFitOptions,
  type GraphEngineLayoutOptions,
  type GraphFollowNewNodesOptions,
  type GraphOverviewOptions,
  type GraphGroupBackgroundOptions,
  type GraphStyleRules,
  type GraphTreeTraversal,
  type GraphViewFilter,
  type GraphViewProjection,
  type GraphViewGroup
} from '@graphspotlight/engine'
import {
  attachHiddenDescription,
  awaitsFirstLayout,
  cardLayoutOptions,
  cardRules,
  cardTheme,
  cardVisuals,
  createNodeCardHost,
  missingLayersError,
  type NodeCardGroup,
  hasNoPlaces,
  holdView,
  releaseView,
  startDataUpdate,
  centerGraphOnNode,
  createGraphPins,
  createSkippedEdgeReport,
  finishLayout,
  isArranging,
  onLayoutFit,
  getGraphLayers,
  reportFailedDataFilters,
  roomOptions,
  clearViewForGraph,
  updateGraphPresentation,
  updateGraphViewport,
  type GraphPresentation,
  withGroupBoxes
} from '@graphspotlight/engine/internal'
import type {
  GraphCanvasClickEvent,
  GraphContextMenuRequest,
  GraphEdgeClickEvent,
  GraphNodeClickEvent,
  GraphNodeDoubleClickEvent,
  GraphInputDoubleClickZoomEvent,
  GraphNodeDragEvent,
  GraphNodeDragLifecycleEvent,
  GraphDomInputHandle,
  GraphItemListHandle,
  GraphItemListOptions,
  GraphInputPolicy,
  GraphLongPressEvent,
  GraphRegionEvent,
  HighlightStateInput,
  HoverTarget,
  SelectionState,
  SelectionStateInput
} from '@graphspotlight/interactions'
import {
  attachGraphInput,
  attachGraphItemList,
  createGraphInputEvents,
  createHighlightState,
  createLongPressEvent,
  createSelectionState,
  highlightToInteractionRenderState,
  resolveGraphInputPolicy,
  selectionToInteractionRenderState,
  type GraphHoverEffectOptions
} from '@graphspotlight/interactions/internal'
import type {
  CustomGraphLayout,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import { isSameLayoutConfiguration } from '@graphspotlight/layouts/runtime'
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
import {
  createComponentRenderer,
  createViewport,
  exportGraphImage,
  exportGraphSvg
} from '@graphspotlight/renderer/internal'

import { GRAPH_ENGINE, graphHosts } from './host.js'
import { GraphNodeDirective, NodeCardsComponent } from './node-cards.js'
import { countListeners } from './outputs.js'

// Types that the inputs use, so that an app needs no second import.
export type {
  GraphId,
  RawGraph,
  RawGraphInput,
  SkippedEdge
} from '@graphspotlight/core'
export type {
  GraphCenterOptions,
  GraphEngineFitOptions,
  GraphEngineLayoutOptions,
  GraphStyleRules,
  GraphViewFilter,
  GraphViewGroup,
  GraphViewProjection
} from '@graphspotlight/engine'
export type {
  GraphListConnection,
  GraphListGroup,
  GraphListItem,
  GraphTooltipContent,
  GraphTooltipItem,
  HighlightNeighborsTrigger,
  HighlightStateInput,
  NeighborhoodHighlightMode,
  SelectionState
} from '@graphspotlight/interactions'
export type {
  GraphImageExport,
  GraphImageExportOptions,
  GraphSvgExport,
  GraphSvgExportOptions,
  RenderThemeInput
} from '@graphspotlight/renderer'
export { GraphControlsComponent } from './controls.js'
export { injectGraphEngine } from './host.js'
export type { GraphEngine } from './engine.js'
export { GraphLegendComponent } from './legend.js'
export { GraphMinimapComponent } from './minimap.js'
export {
  GraphNodeDirective,
  GraphRowDirective,
  type GraphNodeTemplateContext
} from './node-cards.js'
export type {
  GraphEdgeContentItem,
  GraphEdgeLineItem,
  GraphNodeContent,
  GraphRowPath,
  GraphRowTarget
} from '@graphspotlight/engine'
export { GraphPanelComponent, type GraphPanelPosition } from './panel.js'
export { GraphEventTimelineComponent } from './event-timeline.js'
export type {
  GraphEventTimelineSort,
  GraphEventTimelineTexts
} from '@graphspotlight/event-timeline'
export { GraphResultListComponent } from './result-list.js'
export { GraphTimelineComponent } from './timeline.js'
export type { GraphContextMenuContext } from './explore.js'
export {
  GraphEdgeContentComponent,
  GraphEdgeDirective,
  GraphEdgeLineComponent,
  GraphEdgeLineDirective,
  type GraphEdgeLineTemplateContext,
  type GraphEdgeTemplateContext
} from './edge-content.js'
export {
  GraphChangesComponent,
  GraphAnalysisComponent,
  GraphContextMenuComponent,
  GraphDescriptionComponent,
  GraphDetailsComponent,
  GraphExpandComponent,
  GraphFilterComponent,
  GraphHiddenNoteComponent,
  GraphHistoryComponent,
  GraphLoadingComponent,
  GraphMergedEdgesComponent,
  GraphGridComponent,
  GraphGroupPickerComponent,
  GraphNeighborhoodComponent,
  GraphNotesComponent,
  GraphLayoutPickerComponent,
  GraphSavedViewsComponent,
  GraphPathFinderComponent,
  GraphPatternFinderComponent,
  GraphPopoverComponent,
  GraphSearchComponent,
  GraphStylePickerComponent,
  GraphTableComponent,
  GraphToolbarComponent
} from './explore.js'
export {
  bridgeHiddenNodes,
  getExpandMenuItems,
  getGroupMenuItems,
  getHideMenuItems,
  getMergeMenuItems,
  getDownloadMenuItems,
  getSelectMenuItems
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
  GraphMenuEntry,
  GraphMenuItem,
  GraphMenuTarget,
  GraphMergedEdge,
  GraphMergeMenuTexts,
  GraphSelectField,
  GraphSelectMenuOptions,
  GraphDownloadMenuOptions,
  GraphDownloadMenuTexts,
  GraphSelectMenuTexts,
  GraphNeighborRequest,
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
  GraphSubmenu,
  GraphSummary,
  GraphTableEdgeColumn,
  GraphTableNodeColumn,
  GraphTableSort,
  GraphTableValue
} from '@graphspotlight/engine'
export type {
  GraphAnnotation,
  GraphAnnotationAnchor,
  GraphAnnotations,
  GraphNoteState,
  GraphNoteType
} from '@graphspotlight/renderer'
export { createGraphAnnotations } from '@graphspotlight/renderer/internal'
export type {
  GraphItemTime,
  GraphLegendItem,
  GraphLegendScale,
  GraphLegendSection,
  GraphTime,
  GraphTimeSpan
} from '@graphspotlight/engine'
export type {
  GraphCanvasClickEvent,
  GraphContextMenuRequest as GraphContextMenuEvent,
  GraphEdgeClickEvent,
  GraphLongPressEvent,
  GraphNodeClickEvent,
  GraphNodeDoubleClickEvent,
  GraphInputDoubleClickZoomEvent,
  GraphNodeDragEvent,
  GraphNodeDragLifecycleEvent,
  GraphRegionEvent,
  ExplorationTarget,
  GraphResultListRow,
  GraphResultListState
} from '@graphspotlight/interactions'

/**
 * The graph runs outside the Angular zone, so that pointer moves do not check
 * the whole app. Its listeners have to run inside, or a template with plain
 * fields does not show what they changed.
 */
function listenInZone<T>(target: OutputEmitterRef<T>, zone: NgZone): void {
  const { subscribe } = target
  target.subscribe = (listener) =>
    subscribe.call(target, (value: T) => zone.run(() => listener(value)))
}

/**
 * Angular standalone component for an application-owned graph.
 *
 * @experimental
 */
@Component({
  selector: 'graphspotlight-graph',
  standalone: true,
  imports: [NodeCardsComponent],
  template: `<div
    #surface
    role="region"
    [attr.aria-label]="ariaLabel()"
    [attr.tabindex]="itemList() === false && menuListeners() > 0 ? 0 : -1"
    style="position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0;"
  >
    @if (nodeTemplate(); as node) {
      <graphspotlight-node-cards
        [host]="cardHost"
        [groups]="nodeCards()"
        [template]="node.template"
      />
    }
    <ng-content />
  </div>`,
  styles: [':host { display: block; width: 100%; height: 100%; }'],
  providers: [
    {
      provide: GRAPH_ENGINE,
      useFactory: () => inject(GraphComponent).mountedEngine
    }
  ]
})
export class GraphComponent implements OnDestroy {
  // The component is not generic. `any` lets an app pass values that are typed
  // with its own records, such as `GraphStyleRules<Service>`.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  readonly graph = input.required<RawGraphInput<any, any>>()
  /**
   * What an invalid edge does, for example one that points to a missing node.
   * `error`, the default, rejects the whole graph. `skip` draws the rest and
   * lists the skipped edges in `edgesSkipped`.
   */
  readonly invalidEdges = input<'error' | 'skip'>('error')
  /**
   * What a new `graph` object does. By default nothing moves if it connects the
   * same nodes as before. Otherwise the graph is arranged again, and the camera
   * keeps what a person zoomed or panned to. `relayout` always arranges the graph
   * again and may frame it again. `preserve` keeps all known positions and places
   * new nodes next to their neighbors. Use it for live data.
   */
  readonly graphUpdatePolicy = input<'auto' | 'relayout' | 'preserve'>('auto')
  /**
   * A layout that your app owns. The component runs it and never disposes it.
   * A built-in layout with unchanged options does not run again. `null` leaves
   * placement to the application. Use either this or `createLayout`, which wins
   * when both are set.
   */
  readonly layout = input<CustomGraphLayout<any, any> | null>()
  /**
   * Creates a layout owned by this mounted component. When omitted and no node
   * has a position, a force layout arranges the graph. Pass `null` to leave
   * placement to the application.
   */
  readonly createLayout = input<
    (() => CustomGraphLayout<any, any> & { dispose?(): void }) | null
  >()
  /**
   * Options for every layout run, for example `{ measureNodes: { padding: 12 } }`
   * so that a geometry-aware layout leaves room for large nodes.
   */
  readonly layoutOptions = input<GraphEngineLayoutOptions>()
  /**
   * Brings the graph into view after a layout, and when a graph with its own
   * positions is loaded. Pass `extent: 'rendered'` to make room for the labels
   * and the full size of the nodes, or `false` to leave the camera alone.
   */
  readonly fitToViewOnLayout = input<boolean | GraphEngineFitOptions>()
  /**
   * Moves the camera when a data update adds nodes that are not in view, as
   * little as needed and never closer. It pauses when a person pans or zooms,
   * and continues after `engine.fitToView()`. Off by default. A `viewport` or a
   * layout that fits the graph wins.
   */
  readonly followNewNodes = input<boolean | GraphFollowNewNodesOptions>(false)
  /**
   * Moves nodes aside, animated, when another one needs the room. This happens
   * when a card or node grows, and they go back when it shrinks again. With
   * `graphUpdatePolicy` set to `preserve`, it also happens when a new node finds
   * no free place near its neighbors with clear edges. Nodes with a `position` in
   * `graph` stay then. Pinned nodes always stay. Off by default.
   */
  readonly makeRoom = input(false)
  /**
   * Whether a large graph starts as an overview of closed groups that people can
   * open. By default, a graph of more than 2,000 nodes does when `Graph` arranges
   * it and the app passes no groups and no pinned nodes. `false` always draws
   * every node. `true`, or an object that says by what to group, already makes
   * groups from 200 nodes on.
   */
  readonly overview = input<boolean | GraphOverviewOptions>()
  /**
   * Nodes that keep their place in every layout and update. People can still
   * drag them. The graph takes over a list with other ids than before. People
   * can change the pins in between, so use `[(pinnedNodeIds)]` to keep both in
   * line.
   */
  readonly pinnedNodeIds = input<readonly GraphId[]>()
  /** Pins each node that someone drags or moves with the keyboard. */
  readonly pinOnDrag = input(false)
  /**
   * After someone moves a node, routes its edges again, and those that it now
   * covers. It needs a layout with edge routes, such as the hierarchical one.
   * Pass router options to change the distances. Off by default.
   */
  readonly rerouteOnDrag = input<boolean | ObstacleRouterOptions>(false)
  /** Changing the theme restyles the graph and keeps positions and camera. */
  readonly theme = input<RenderThemeInput>()
  /**
   * The selected `graphspotlightRow` in a card, or null for none. Its path is
   * highlighted instead of `highlight`. When set, the app decides. Use
   * `[(selectedRow)]` to keep it in your state.
   */
  readonly selectedRow = input<GraphRowTarget | null>()
  /** The look of selected, highlighted, hovered and dimmed items. */
  readonly interactionStyles = input<InteractionStyleInput>()
  /** `replace` drops the built-in feedback and uses only `interactionStyles`. */
  readonly interactionStyleMode = input<InteractionStyleMode>()
  /** Nodes and edges to highlight. The rest is dimmed. */
  readonly highlight = input<HighlightStateInput>()
  /**
   * The selected nodes and edges. Use `[(selection)]` to keep them in your
   * state. When set, the app decides and changes are only proposed.
   */
  readonly selection = input<SelectionStateInput>()
  /** What is selected at first when the graph keeps track itself. */
  readonly defaultSelection = input<SelectionStateInput>()
  /**
   * Moves the camera whenever it changes. People can still move it. Use
   * `[(viewport)]` to keep both in line.
   */
  readonly viewport = input<ViewportPartial>()
  /** The first camera. A layout then does not move it to fit the graph. */
  readonly defaultViewport = input<ViewportPartial>()
  /**
   * When and how the default Canvas renderer draws labels. By default, labels
   * that would cover each other are hidden until you zoom in.
   * `{ mode: 'all' }` always draws all of them. With a `rendererFactory`, pass
   * these options to that renderer instead.
   */
  readonly labels = input<AutomaticLabelOptions>()
  /** Your own drawings for nodes and edges, for the default Canvas renderer. */
  readonly visuals = input<CanvasVisualsOptions<any, any>>()
  /**
   * Draws the graph with another renderer, for example WebGL. Keep the function
   * in a field, because a new one creates the graph again.
   */
  readonly rendererFactory = input<() => GraphRenderer<any, any>>()
  /** Styles nodes, edges and labels from their data. Changes apply in place. */
  readonly styleRules = input<GraphStyleRules<any, any>>()
  /** Attaches edges at your own points, for example ports. */
  readonly edgeAnchors = input<GraphEdgeAnchorResolver<any, any> | null>()
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position.
   */
  readonly viewFilters = input<readonly GraphViewFilter<any, any>[]>()
  /**
   * Connects visible nodes that are linked through hidden ones. Pass
   * `bridgeHiddenNodes()` for all of them.
   */
  readonly viewProjection = input<GraphViewProjection>()
  /**
   * Named sets of nodes, drawn as boxes. Set `parentId` to put a group inside
   * another one. A node can belong directly to one group only.
   */
  readonly groups = input<readonly GraphViewGroup[]>()
  /**
   * Closed groups. Each is drawn as one node, and its connections to the
   * outside are merged. Use `[(collapsedGroupIds)]` to keep them in your state.
   */
  readonly collapsedGroupIds = input<readonly string[]>()
  /** Groups that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedGroupIds = input<readonly string[]>()
  /** The boxes behind open groups. `false` draws none. */
  readonly groupBackground = input<boolean | GraphGroupBackgroundOptions>(true)
  /**
   * Lets people close the branches of a tree. Every node with children gets a
   * button. `true` means that edges point from parent to child. Use `incoming`
   * when they point from child to parent. The layout from `createLayout` runs
   * again after each change, and the node that was pressed stays in place.
   */
  readonly collapsible = input<boolean | GraphTreeTraversal>(false)
  /**
   * Nodes whose branches are closed. Use `[(collapsedNodeIds)]` to keep them in
   * your state.
   */
  readonly collapsedNodeIds = input<readonly GraphId[]>()
  /** Nodes that are closed at first when the graph keeps track itself. */
  readonly defaultCollapsedNodeIds = input<readonly GraphId[]>()
  /**
   * The buttons that open and close groups and branches. Pass `false` when the
   * app has its own.
   */
  readonly collapseControls = input(true)
  /**
   * Also opens and closes on a click on the item itself: the box of an open
   * group, the node of a closed group, or a node with children when the graph
   * is `collapsible`.
   */
  readonly collapseOnClick = input(false)
  /**
   * Whether opening or closing a branch runs your layout again. Pass `false` to
   * leave the other nodes where they are.
   */
  readonly rearrangeOnCollapse = input(true)
  /**
   * What input does, for example `{ wheelAction: 'page' }`. `false` turns all
   * input off.
   */
  readonly interactive = input<GraphInputPolicy, boolean | GraphInputPolicy>(
    {},
    { transform: resolveGraphInputPolicy }
  )
  /** Show a pointer over nodes and edges. Defaults to true. */
  readonly cursorFeedback = input(true)
  /**
   * Focus the graph without scrolling when someone presses on it. Pass `false`
   * to leave the focus where it is, for example in a search field.
   */
  readonly focusOnPointerDown = input(true)
  /** Highlight the neighbors of the hovered node and dim everything else. */
  readonly highlightNeighbors =
    input<GraphHoverEffectOptions['highlightNeighbors']>()
  /**
   * Which node `highlightNeighbors` follows. `selection` keeps the neighbors of
   * the selected nodes highlighted. `both` also follows the pointer. Defaults to
   * `hover`.
   */
  readonly highlightNeighborsOn =
    input<GraphHoverEffectOptions['highlightNeighborsOn']>()
  /**
   * Show a tooltip beside the hovered node or at the hovered edge. `true` shows
   * its label, unless a node already shows it in full. A function returns your
   * own text or element, or null for no tooltip.
   */
  readonly tooltip = input<GraphHoverEffectOptions<any, any>['tooltip']>()
  readonly ariaLabel = input('Graph')
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. Pass texts to translate it, or `false` when the app provides its
   * own keyboard access.
   */
  readonly itemList = input<boolean | GraphItemListOptions<any, any>>(true)
  /**
   * Describes the graph in a few sentences for screen readers: how much there is,
   * its groups, the most connected nodes and the longest chain. The text follows
   * filters and groups. Pass `text` to write your own, or `false` for none.
   * `graphspotlight-description` shows it to everyone.
   */
  readonly description = input<boolean | GraphDescriptionOptions>(true)

  readonly ready = output<GraphEngine<any, any>>()
  readonly graphEvent = output<GraphEvent<any, any>>()
  readonly nodeClick = output<GraphNodeClickEvent<any>>()
  /** Follows two `nodeClick` events. */
  readonly nodeDoubleClick = output<GraphNodeDoubleClickEvent<any>>()
  readonly edgeClick = output<GraphEdgeClickEvent<any>>()
  /** A click on the empty background. */
  readonly canvasClick = output<GraphCanvasClickEvent>()
  readonly hoverChange = output<HoverTarget>()
  readonly nodeDragStart = output<GraphNodeDragEvent<any>>()
  readonly nodeDrag = output<GraphNodeDragEvent<any>>()
  readonly nodeDragEnd = output<GraphNodeDragEvent<any>>()
  /**
   * The start and the end of each drag. It also reports a drag that new data
   * or the end of the graph stops, unlike `nodeDragEnd`.
   */
  readonly nodeDragLifecycle = output<GraphNodeDragLifecycleEvent<any>>()
  /** Someone was moving the camera, and something interrupted it. Says why. */
  readonly panCancel = output<string>()
  /**
   * The start and the end of a zoom after a double click, which
   * `interactive.doubleClickZoom` turns on. `phase` says whether it was cancelled.
   */
  readonly doubleClickZoomLifecycle = output<GraphInputDoubleClickZoomEvent>()
  /**
   * A right click, a long press or the menu key, with the node or edge under
   * it. Call `nativeEvent.preventDefault()` to suppress the browser menu.
   */
  readonly contextMenu = output<GraphContextMenuRequest<any, any>>()
  /** A touch that stays in place. The `longPressMs` policy sets how long. */
  readonly longPress = output<GraphLongPressEvent<any, any>>()
  /** A drag of a group that cannot start, with the reason. */
  readonly dragGroupReject = output<string>()
  /** Reports each step of a region selection, see `regionSelection`. */
  readonly regionChange = output<GraphRegionEvent>()
  readonly selectionChange = output<SelectionState>()
  /** Someone selected a `graphspotlightRow` or none. */
  readonly selectedRowChange = output<GraphRowTarget | null>()
  /**
   * Follows `selectedRowChange` with all rows, nodes and edges that lead to the
   * row or that it leads to.
   */
  readonly selectedRowPathChange = output<GraphRowPath | null>()
  readonly pinnedNodeIdsChange = output<readonly GraphId[]>()
  readonly collapsedGroupIdsChange = output<readonly string[]>()
  readonly collapsedNodeIdsChange = output<readonly GraphId[]>()
  readonly viewportChange = output<ViewportState>()
  /**
   * Called with the edges that `invalidEdges="skip"` left out of a new graph, and
   * with an empty list once a later graph has none. Each names its `id`,
   * `source`, `target` and what is wrong. Without a listener, the console tells.
   */
  readonly edgesSkipped = output<readonly SkippedEdge[]>()
  readonly error = output<unknown>()

  /* eslint-enable @typescript-eslint/no-explicit-any */

  /** The template that draws the nodes. */
  protected readonly nodeTemplate = contentChild(GraphNodeDirective)
  private readonly hasCards = computed(() => this.nodeTemplate() !== undefined)
  protected readonly nodeCards = signal<readonly NodeCardGroup[]>([])
  protected readonly cardHost = createNodeCardHost((groups) =>
    this.nodeCards.set(groups)
  )
  /** The first layout needs to know how large the cards are. */
  private readonly waitsForCards = signal(false)
  private readonly shownRules = computed(() =>
    this.hasCards() ? cardRules(this.styleRules()) : this.styleRules()
  )
  private readonly shownVisuals = computed(() =>
    this.hasCards() ? cardVisuals(this.visuals()) : this.visuals()
  )
  private readonly shownTheme = computed(() =>
    this.hasCards() ? cardTheme(this.theme()) : this.theme()
  )

  private readonly surface =
    viewChild.required<ElementRef<HTMLDivElement>>('surface')
  private readonly engine = signal<GraphEngine | null>(null)
  private readonly input = signal<GraphDomInputHandle | null>(null)
  /** @internal For `injectGraphEngine`. */
  readonly mountedEngine = this.engine.asReadonly()
  private readonly zone = inject(NgZone)
  // An inline layout with the same options is still the same layout.
  private readonly ownLayout = computed(() => this.layout(), {
    equal: isSameLayoutConfiguration
  })
  private readonly errorListeners = countListeners(this.error)
  private readonly skippedEdgeListeners = countListeners(this.edgesSkipped)
  private readonly reportSkippedEdges = createSkippedEdgeReport()
  private readonly checked = computed(() =>
    this.invalidEdges() === 'skip'
      ? skipInvalidEdges(this.graph())
      : { graph: this.graph(), skippedEdges: [] }
  )
  /** Without the item list, the menu keys need a tab stop of their own. */
  protected readonly menuListeners = countListeners(this.contextMenu)
  private readonly longPressListeners = countListeners(this.longPress)
  private keptGraph: RawGraphInput | undefined
  /** An app that loads its data again has none for a moment. The graph stays. */
  private readonly shownGraph = computed(() => {
    this.keptGraph = this.checked().graph ?? this.keptGraph
    return this.keptGraph!
  })
  /** The `graph` input that was handled last. A drag can delay showing it. */
  private appliedGraph: RawGraphInput | undefined
  private applied: GraphPresentation = {}
  // What these inputs were when the engine took them over.
  private appliedTheme: RenderThemeInput | undefined
  private appliedStyles: readonly unknown[] = []
  private appliedHighlight: HighlightStateInput | undefined
  private updateDrawing:
    ReturnType<typeof createComponentRenderer>['update'] | undefined
  private appliedFactory: (() => GraphRenderer) | undefined
  private readonly positionMemory = createGraphPositionMemory()
  private readonly pins = createGraphPins<unknown>((ids) =>
    this.pinnedNodeIdsChange.emit(ids)
  )
  private run: { cancel(): void; dispose(): void } | undefined
  /** A layout is still running, so the nodes may have no final place. */
  private arranging = false
  private arrangedEngine: GraphEngine | undefined
  private arrangedLayout: readonly unknown[] = []
  /** Set while a new renderer takes over what the old one showed. */
  private restored = false
  private keptViewport: ViewportState | null = null
  private keptSelection: SelectionState | undefined
  private follower: GraphNewNodeFollower | undefined
  private renderer: GraphRenderer | null = null
  /** Set when the graph's own positions decide the first camera. */
  private framing: { readonly pending: boolean } | undefined
  /** `failed` when the engine rejected the first inputs. */
  private state: 'waiting' | 'started' | 'failed' | 'destroyed' = 'waiting'
  private stop: (() => void) | undefined
  private readonly layoutRequest = signal(0)
  private handledLayoutRequest = 0
  private readonly isDescribed = computed(() => this.description() !== false)
  private readonly descriptionOptions = computed(
    (): GraphDescriptionOptions => {
      const given = this.description()
      return {
        onError: (error) => this.report(error),
        ...(typeof given === 'object' && given)
      }
    }
  )
  private readonly descriptionHandle = signal<GraphDescriptionHandle | null>(
    null
  )
  private readonly hasItemList = computed(() => this.itemList() !== false)
  private readonly listHandle = signal<GraphItemListHandle | null>(null)
  // The initial layout placed the nodes, so it may place revealed ones too.
  private rearrange = false
  // Changes when someone opens or closes a group or branch of its own.
  private readonly ownCollapse = signal(0)
  /** The next layout keeps the node in place whose branch was pressed. */
  private collapse: GraphCollapseChange | undefined
  private readonly structure = createGraphStructure({
    onChange: () => this.ownCollapse.update((count) => count + 1),
    onCollapsedGroupsChange: (ids) => this.collapsedGroupIdsChange.emit(ids),
    onCollapsedNodesChange: (ids) => this.collapsedNodeIdsChange.emit(ids),
    onError: (error) => this.report(error)
  })

  constructor() {
    for (const target of [
      this.ready,
      this.graphEvent,
      this.nodeClick,
      this.nodeDoubleClick,
      this.edgeClick,
      this.canvasClick,
      this.hoverChange,
      this.nodeDragStart,
      this.nodeDrag,
      this.nodeDragEnd,
      this.nodeDragLifecycle,
      this.panCancel,
      this.doubleClickZoomLifecycle,
      this.contextMenu,
      this.longPress,
      this.dragGroupReject,
      this.regionChange,
      this.selectionChange,
      this.selectedRowChange,
      this.selectedRowPathChange,
      this.collapsedGroupIdsChange,
      this.collapsedNodeIdsChange,
      this.viewportChange,
      this.edgesSkipped,
      this.error
    ])
      listenInZone(target as OutputEmitterRef<unknown>, this.zone)
    afterNextRender(() => this.start())

    effect(() => {
      const factory = this.rendererFactory()
      // Input that the engine rejects at first can be repaired with new values.
      const inputs = [
        this.shownGraph(),
        this.createLayout(),
        this.ownLayout(),
        this.theme(),
        this.styleRules(),
        this.viewFilters(),
        this.viewProjection(),
        this.groups()
      ]
      untracked(() => {
        const replaced =
          this.state === 'started' && factory !== this.appliedFactory
        if (!replaced && !(inputs && this.state === 'failed')) return
        this.stop?.()
        this.zone.runOutsideAngular(() => this.start())
      })
    })

    effect((onCleanup) => {
      const engine = this.engine()
      if (!engine || !this.hasItemList()) return
      const handle = untracked(() =>
        attachGraphItemList(
          this.surface().nativeElement,
          engine,
          {
            policy: () => this.interactive(),
            onSelectionChange: (selection) => this.select(engine, selection),
            onViewportChange: (viewport) => this.reportUserMove(viewport)
          },
          this.itemList()
        )
      )
      this.listHandle.set(handle)
      onCleanup(() => {
        this.listHandle.set(null)
        handle()
      })
    })

    // New texts must not replace the list, which can have the focus.
    // The help text also depends on what input is allowed.
    effect(() => {
      this.interactive()
      this.listHandle()?.update(this.itemList())
    })

    effect((onCleanup) => {
      const engine = this.engine()
      if (!engine || !this.isDescribed()) return
      const handle = untracked(() =>
        this.zone.runOutsideAngular(() =>
          attachHiddenDescription(engine, this.descriptionOptions())
        )
      )
      this.descriptionHandle.set(handle)
      onCleanup(() => {
        this.descriptionHandle.set(null)
        handle()
      })
    })
    effect(() => {
      this.descriptionHandle()?.update(this.descriptionOptions())
    })

    // The browser reads the touch style before a touch begins.
    effect(() => {
      const input = this.input()
      const { hover } = this.interactive()
      input?.syncTouchAction()
      if (hover === false) untracked(() => input?.controller.pointerLeave())
    })

    effect(() => {
      // A camera that the app controls cannot follow anything.
      const options = this.viewport() === undefined && this.followNewNodes()
      if (this.engine()) untracked(() => this.follower?.update(options))
    })

    // A drawn frame also updates the highlight that follows the selection.
    let appliedNeighbors: string | undefined
    effect(() => {
      const next = `${this.highlightNeighbors()} ${this.highlightNeighborsOn()}`
      const changed =
        appliedNeighbors !== undefined && next !== appliedNeighbors
      appliedNeighbors = next
      if (changed) untracked(() => this.engine()?.invalidateRender())
    })

    effect(() => {
      const engine = this.engine()
      const inputs = [
        this.shownGraph(),
        this.createLayout(),
        this.ownLayout(),
        this.layoutRequest()
      ]
      if (engine && inputs && !this.waitsForCards())
        untracked(() => this.arrange(engine))
    })

    effect((onCleanup) => {
      const engine = this.engine()
      if (!engine || !this.hasCards()) return
      untracked(() => {
        const layers = graphHosts.get(engine)?.layers
        if (!layers) {
          this.report(missingLayersError('graphspotlightNode'))
          return
        }
        const disconnect = this.zone.runOutsideAngular(() =>
          this.cardHost.connect(
            engine,
            layers,
            this.surface().nativeElement,
            (isFirst) => {
              if (isFirst) this.waitsForCards.set(false)
              // The layout of new data did not know how large its cards are.
              else if (!this.preserves()) {
                holdView(engine, this.updateProps())
                this.layoutRequest.update((count) => count + 1)
              }
            }
          )
        )
        onCleanup(() => {
          this.waitsForCards.set(false)
          disconnect()
        })
      })
    })

    effect(() => {
      const { graph, skippedEdges } = this.checked()
      if (!graph) return
      untracked(() =>
        this.reportSkippedEdges(
          skippedEdges,
          this.skippedEdgeListeners() > 0
            ? (edges) => this.edgesSkipped.emit(edges)
            : undefined
        )
      )
    })

    effect(() => {
      const props = this.pinProps()
      untracked(() => {
        try {
          this.pins.update(props)
        } catch (error) {
          this.report(error)
        }
      })
    })

    effect(() => {
      const drawing = { labels: this.labels(), visuals: this.shownVisuals() }
      if (!this.engine()) return
      untracked(() => {
        try {
          this.updateDrawing?.(drawing)
        } catch (error) {
          this.report(error)
        }
      })
    })

    effect(() => {
      const engine = this.engine()
      const theme = this.shownTheme()
      if (!engine || theme === this.appliedTheme) return
      this.appliedTheme = theme
      untracked(() => {
        try {
          // A running layout may have measured the old node sizes.
          if (engine.setTheme(theme) && this.arranging)
            this.layoutRequest.update((count) => count + 1)
        } catch (error) {
          this.report(error)
        }
      })
    })

    effect(() => {
      const engine = this.engine()
      const styles = this.interactionStyles()
      const mode = this.interactionStyleMode()
      const [oldStyles, oldMode] = this.appliedStyles
      if (!engine || (styles === oldStyles && mode === oldMode)) return
      this.appliedStyles = [styles, mode]
      untracked(() => {
        try {
          engine.setInteractionStyles(styles ?? {}, mode)
        } catch (error) {
          this.report(error)
        }
      })
    })

    effect(() => {
      const engine = this.engine()
      const selection = this.selection()
      if (engine && selection)
        untracked(() => this.showSelection(engine, selection))
    })

    effect(() => {
      const engine = this.engine()
      const highlight = this.highlight()
      if (!engine || highlight === this.appliedHighlight) return
      this.appliedHighlight = highlight
      untracked(() =>
        engine.setInteractionState(
          highlightToInteractionRenderState(
            createHighlightState(highlight),
            engine.getInteractionState()
          )
        )
      )
    })

    // After the highlight of the app, because the path of a row replaces it.
    effect(() => {
      if (!this.engine() || !this.hasCards()) return
      const { shape = 'line' } = this.theme()?.edge ?? {}
      const rows = {
        selectedRow: this.selectedRow(),
        onSelectedRowChange: (
          row: GraphRowTarget | null,
          path: GraphRowPath | null
        ) => {
          this.selectedRowChange.emit(row)
          this.selectedRowPathChange.emit(path)
        },
        highlight: this.highlight(),
        isCurved: shape !== 'line',
        selectable: this.interactive().selection !== false,
        onReveal: (viewport: ViewportState) => this.reportUserMove(viewport)
      }
      untracked(() => this.cardHost.updateRows(rows))
    })

    effect(() => {
      const engine = this.engine()
      const viewport = this.viewport()
      if (!engine || !viewport) return
      untracked(() => {
        try {
          const changed = updateGraphViewport(engine, viewport)
          if (changed) this.viewportChange.emit(changed)
        } catch (error) {
          this.report(error)
        }
      })
    })

    effect(() => {
      const engine = this.engine()
      this.presentation()
      if (!engine) return
      untracked(() => {
        const needsLayout = this.updatePresentation(engine)
        const change = this.structure.takeCollapseChange()
        // A tree that got smaller or larger is arranged again by its own layout.
        if (change && (this.createLayout() ?? this.ownLayout()))
          this.collapse = change
        if (needsLayout || this.collapse)
          this.layoutRequest.update((count) => count + 1)
      })
    })
  }

  /**
   * Moves the camera to a visible node. Pass `durationMs` to animate it.
   * Returns false when the node is hidden, unknown or has no position.
   */
  centerOnNode(nodeId: GraphId, options?: GraphCenterOptions): boolean {
    const engine = this.engine()
    return (
      engine !== null &&
      centerGraphOnNode(engine, nodeId, options, (viewport) =>
        this.viewportChange.emit(viewport)
      )
    )
  }

  /** @internal Outputs still work here, but not in a callback of `DestroyRef`. */
  ngOnDestroy(): void {
    this.state = 'destroyed'
    this.stop?.()
  }

  /** Exports the graph as an image. Null while the graph is not mounted. */
  exportImage(options?: GraphImageExportOptions): GraphImageExport | null {
    return this.renderer && exportGraphImage(this.renderer, options)
  }

  /**
   * Exports the graph as an SVG document in `svg`, for print and design tools.
   * Null while the graph is not mounted. Throws when the renderer cannot do it.
   */
  exportSvg(options?: GraphSvgExportOptions): GraphSvgExport | null {
    return this.renderer && exportGraphSvg(this.renderer, options)
  }

  fitToView(options?: GraphEngineFitOptions): ViewportState | null {
    const viewport = this.engine()?.fitToView(options) ?? null
    if (viewport) this.viewportChange.emit(viewport)
    return viewport
  }

  private report(error: unknown): void {
    if (this.errorListeners() > 0) this.error.emit(error)
    else console.error(error)
  }

  private pinProps() {
    return {
      pinnedNodeIds: this.pinnedNodeIds(),
      pinOnDrag: this.pinOnDrag(),
      rerouteOnDrag: this.rerouteOnDrag(),
      makeRoom: this.makeRoom(),
      overview: this.overview()
    }
  }

  private presentation(): GraphPresentation {
    this.ownCollapse()
    return {
      styleRules: this.shownRules(),
      edgeAnchors: this.edgeAnchors(),
      viewProjection: this.viewProjection(),
      ...this.structure.update({
        viewFilters: this.viewFilters(),
        groups: this.groups(),
        collapsedGroupIds: this.collapsedGroupIds(),
        defaultCollapsedGroupIds: this.defaultCollapsedGroupIds(),
        groupBackground: this.groupBackground(),
        collapsible: this.collapsible(),
        collapsedNodeIds: this.collapsedNodeIds(),
        defaultCollapsedNodeIds: this.defaultCollapsedNodeIds(),
        collapseControls: this.collapseControls(),
        collapseOnClick: this.collapseOnClick(),
        rearrangeOnCollapse: this.rearrangeOnCollapse()
      })
    }
  }

  private updatePresentation(engine: GraphEngine): boolean {
    const previous = this.applied
    this.applied = this.presentation()
    const { needsLayout, errors } = updateGraphPresentation(
      engine,
      previous,
      this.applied
    )
    for (const error of errors) this.report(error)
    return needsLayout
  }

  private showSelection(
    engine: GraphEngine,
    selection: SelectionStateInput
  ): SelectionState {
    const next = createSelectionState(selection)
    engine.setInteractionState(
      selectionToInteractionRenderState(next, engine.getInteractionState())
    )
    return next
  }

  private select(engine: GraphEngine, selection: SelectionState): void {
    this.cardHost.nodesSelected(createSelectionState(selection).selectedNodeIds)
    this.selectionChange.emit(
      this.selection() === undefined
        ? this.showSelection(engine, selection)
        : createSelectionState(selection)
    )
  }

  private reportUserMove(viewport: ViewportState): void {
    this.follower?.pause()
    this.viewportChange.emit(viewport)
  }

  private appOwnsCamera(): boolean {
    return this.viewport() !== undefined || this.defaultViewport() !== undefined
  }

  private preserves(): boolean {
    return this.graphUpdatePolicy() === 'preserve'
  }

  private updateProps(): Parameters<typeof holdView>[1] {
    return {
      graphUpdatePolicy: this.graphUpdatePolicy(),
      viewport: this.viewport(),
      defaultViewport: this.defaultViewport(),
      fitToViewOnLayout: this.fitToViewOnLayout(),
      layoutOptions: this.layoutOptions()
    }
  }

  private awaitsLayout(graph: RawGraphInput): boolean {
    const createLayout = this.createLayout()
    return (
      (createLayout === undefined ? this.ownLayout() : createLayout) !== null &&
      awaitsFirstLayout(this.positionMemory, graph)
    )
  }

  private stopLayout(): void {
    const { run } = this
    this.run = undefined
    this.arranging = false
    try {
      run?.cancel()
    } finally {
      run?.dispose()
    }
  }

  private start(): void {
    if (this.state === 'destroyed') return
    const surface = this.surface().nativeElement
    const graph = this.shownGraph()
    const theme = this.shownTheme()
    const viewport = this.viewport()
    const highlight = this.highlight()
    const interactionStyles = this.interactionStyles()
    const interactionStyleMode = this.interactionStyleMode()
    const camera = this.keptViewport
    let renderer: GraphRenderer
    let engine: GraphEngine
    this.keptViewport = null
    this.framing = undefined
    this.state = 'started'
    this.appliedFactory = this.rendererFactory()
    try {
      const own = createComponentRenderer(this.appliedFactory, {
        labels: this.labels(),
        visuals: this.shownVisuals()
      })
      renderer = own.renderer
      this.updateDrawing = own.update
      this.applied = this.presentation()
      this.appliedTheme = theme
      this.appliedStyles = [interactionStyles, interactionStyleMode]
      this.appliedHighlight = highlight
      engine = createGraphEngine({
        graph:
          this.preserves() && !this.awaitsLayout(graph)
            ? this.positionMemory.prepare(graph, {
                groups: this.applied.viewGroups
              })
            : graph,
        renderer,
        viewport:
          viewport === undefined
            ? (camera ?? createViewport(this.defaultViewport()))
            : createViewport(viewport),
        theme,
        interaction: highlightToInteractionRenderState(
          createHighlightState(highlight),
          selectionToInteractionRenderState(
            createSelectionState(
              this.selection() ?? this.keptSelection ?? this.defaultSelection()
            )
          )
        ),
        interactionStyles,
        interactionStyleMode,
        ...this.applied,
        ...this.pins.engineOptions(this.pinProps())
      })
    } catch (error) {
      this.state = 'failed'
      this.report(error)
      return
    }
    this.keptSelection = undefined
    this.appliedGraph = graph
    reportFailedDataFilters(engine, (error) => this.report(error))
    const follower = (this.follower = createNewNodeFollower(engine))
    const { interactive, cursorFeedback, focusOnPointerDown, tooltip } = this
    const { highlightNeighbors, highlightNeighborsOn } = this
    const detach = attachGraphInput(surface, engine, renderer, {
      // Without a menu or a listener, a long press stays a click.
      policy: () => {
        const policy = withGroupBoxes(interactive(), this.groupBackground())
        return this.menuListeners() + this.longPressListeners() > 0
          ? policy
          : { ...policy, longPressMs: 0 }
      },
      get cursorFeedback() {
        return cursorFeedback()
      },
      get focusOnPointerDown() {
        return focusOnPointerDown()
      },
      get highlightNeighbors() {
        return highlightNeighbors()
      },
      get highlightNeighborsOn() {
        return highlightNeighborsOn()
      },
      get tooltip() {
        return tooltip()
      },
      ...(this.preserves() && { initialGraph: graph }),
      preparePreservedGraph: (graph, live) => {
        this.positionMemory.capture(live, engine.getNodeSizes())
        return this.awaitsLayout(graph)
          ? graph
          : this.positionMemory.prepare(graph, {
              groups: this.presentation().viewGroups,
              view: engine.viewSnapshot(),
              ...roomOptions(engine, this.shownGraph(), this.makeRoom())
            })
      },
      onDeferredGraphUpdateError: (error) => this.report(error),
      ...createGraphInputEvents(engine, {
        onNodeClick: (event) => {
          this.structure.click(event)
          this.nodeClick.emit(event)
          this.cardHost.click(event.nodeId)
        },
        onEdgeClick: (event) => {
          this.edgeClick.emit(event)
          this.cardHost.click(null)
        },
        onCanvasClick: (event) => {
          this.structure.click(event)
          this.canvasClick.emit(event)
          this.cardHost.click(null)
        },
        onHoverChange: (target) => this.hoverChange.emit(target),
        onNodeDragStart: (event) => this.nodeDragStart.emit(event),
        onNodeDrag: (event) => this.nodeDrag.emit(event),
        onNodeDragEnd: (event) => this.nodeDragEnd.emit(event),
        onNodeDragLifecycle: (event) => this.nodeDragLifecycle.emit(event)
      }),
      onContextMenu: (event) => this.contextMenu.emit(event),
      onLongPress: (target, input) =>
        this.longPress.emit(createLongPressEvent(engine, target, input)),
      onDragGroupReject: (reason) => this.dragGroupReject.emit(reason),
      onPanCancel: (reason) => this.panCancel.emit(reason),
      onDoubleClickZoomLifecycle: (event) =>
        this.doubleClickZoomLifecycle.emit(event),
      onRegionChange: (event) => this.regionChange.emit(event),
      onSelectionChange: (selection) => this.select(engine, selection),
      onNodeDoubleClick: (event) => this.nodeDoubleClick.emit(event),
      onViewportChange: (viewport) => this.reportUserMove(viewport)
    })
    onLayoutFit(engine, (viewport) => this.viewportChange.emit(viewport))
    const unsubscribe = engine.onAny((event) => this.graphEvent.emit(event))
    const detachPins = this.pins.attach(engine)
    let unmountStructure: (() => void) | undefined
    const dispose = () => {
      this.stop = undefined
      this.input.set(null)
      this.engine.set(null)
      this.renderer = null
      this.restored =
        this.preserves() &&
        !this.arranging &&
        !this.framing?.pending &&
        this.positionMemory.size > 0
      try {
        this.stopLayout()
        follower.dispose()
        unmountStructure?.()
        unsubscribe()
        detachPins()
        detach()
      } finally {
        engine.destroy()
      }
    }
    try {
      engine.mount(surface)
      const layers = getGraphLayers(renderer)
      graphHosts.set(engine, {
        layers,
        onViewportChange: (viewport) => this.reportUserMove(viewport),
        onSelectionChange: (selection) =>
          this.select(engine, createSelectionState(selection)),
        onError: (error) => this.report(error)
      })
      unmountStructure = this.structure.mount(engine, layers)
      this.stop = () => {
        // A new renderer continues where this one stops.
        if (this.preserves()) {
          this.positionMemory.capture(engine.snapshot())
          // Nothing was on screen yet, so the next engine frames the graph.
          this.keptViewport = this.framing?.pending
            ? null
            : engine.getViewport()
          const { selectedNodeIds, selectedEdgeIds } =
            engine.getInteractionState()
          this.keptSelection = createSelectionState({
            selectedNodeIds,
            selectedEdgeIds
          })
        }
        dispose()
      }
      this.input.set(detach)
      this.renderer = renderer
      this.waitsForCards.set(this.hasCards() && layers !== null)
      this.engine.set(engine)
      this.ready.emit(engine)
      // A layout that the app started has the sizes of the cards or needs none.
      if (isArranging(engine)) this.waitsForCards.set(false)
    } catch (error) {
      dispose()
      this.report(error)
    }
  }

  /** Shows a new graph or layout, and arranges the nodes where that needs it. */
  private arrange(engine: GraphEngine): void {
    const graph = this.shownGraph()
    const createLayout = this.createLayout()
    const layoutInput = this.ownLayout()
    const request = this.layoutRequest()
    const first = this.arrangedEngine !== engine
    const requested = request !== this.handledLayoutRequest
    const layoutChanged =
      this.arrangedLayout[0] !== createLayout ||
      this.arrangedLayout[1] !== layoutInput
    let update: ReturnType<typeof startDataUpdate> | undefined
    if (layoutChanged) releaseView(engine)
    else if (!first && this.appliedGraph !== graph)
      update = startDataUpdate(
        engine,
        graph,
        this.updateProps(),
        (createLayout ?? layoutInput) != null
      )
    const preserve = update ? update === 'places' : this.preserves()
    let needsLayout =
      !preserve || (first && !this.restored) || requested || layoutChanged
    // The positions of an old layout are no reason to keep them.
    const anew = !first && layoutChanged && hasNoPlaces(graph)
    try {
      if (this.appliedGraph !== graph) {
        this.applied = clearViewForGraph(
          engine,
          this.applied,
          this.presentation(),
          graph
        )
        if (preserve) {
          this.positionMemory.capture(engine.snapshot())
          if (this.awaitsLayout(graph)) needsLayout = true
          if (this.input()?.updateGraph(graph) === 'applied' && this.arranging)
            needsLayout = true
        } else {
          // The dragged node can be gone or somewhere else.
          this.input()?.controller.pointerCancel(undefined, 'graph-updated')
          engine.loadGraph(graph)
          this.rearrange = false
        }
        this.appliedGraph = graph
        if (this.updatePresentation(engine)) needsLayout = true
        this.structure.takeCollapseChange()
        this.collapse = undefined
      }
      // A rejected graph skips this, so that the next one makes up for it.
      this.arrangedEngine = engine
      this.arrangedLayout = [createLayout, layoutInput]
      this.handledLayoutRequest = request
      this.restored = false
      if (!needsLayout) return
      // A layout that the app started on `ready` replaces the `layout` input.
      if (first && isArranging(engine)) return
      this.stopLayout()
      const change = this.collapse
      this.collapse = undefined
      const { fitToView, ...layoutOptions } = {
        ...(this.hasCards() && cardLayoutOptions(this.appOwnsCamera())),
        ...this.layoutOptions()
      }
      const fit =
        this.fitToViewOnLayout() ??
        fitToView ??
        (this.appOwnsCamera() ? false : undefined)
      const created = createLayout?.()
      const layout =
        created ?? (createLayout === undefined ? layoutInput : null)
      let current = true
      const run = {
        cancel() {
          current = false
        },
        dispose: () => created?.dispose?.()
      }
      this.run = run
      let finished: Promise<unknown> | undefined
      if (layout) {
        this.rearrange = false
        finished = finishLayout(
          engine,
          () => {
            const job = engine.startLayout(layout, {
              ...layoutOptions,
              fitToView: change?.hasAnchor ? false : (fit ?? true)
            })
            run.cancel = () => {
              current = false
              job.cancel()
            }
            return job.finished
          },
          () => current,
          {
            ...layoutOptions,
            ...(fit !== undefined && { fitToView: fit })
          }
        )
      } else if (layout === undefined) {
        const job = startInitialLayout(engine, {
          ...layoutOptions,
          rearrange: this.rearrange || anew,
          ...(fit !== undefined && { fitToView: fit })
        })
        if (job) {
          this.rearrange = true
          finished = job.finished
          run.cancel = () => {
            current = false
            job.cancel()
          }
        }
      }
      if (finished) {
        this.arranging = true
        void finished
          .then(() => {
            const viewport = current && change?.restoreAnchor()
            if (viewport) this.viewportChange.emit(viewport)
          })
          .catch((error: unknown) => {
            if (current) this.report(error)
          })
          .finally(() => {
            if (current) this.arranging = false
          })
      } else if (
        update !== 'view' &&
        !this.appOwnsCamera() &&
        ((first && preserve) ||
          (!requested &&
            engine.snapshot().nodes.some(({ position }) => position)))
      ) {
        // Waits while the graph is empty or has no size, for example in a
        // hidden tab.
        this.framing = frameInitialGraph(engine, { fitToView: fit ?? true })
      }
    } catch (error) {
      this.report(error)
    }
  }
}
