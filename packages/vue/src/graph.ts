import {
  defineComponent,
  computed,
  getCurrentInstance,
  h,
  isReactive,
  markRaw,
  onBeforeUnmount,
  onBeforeUpdate,
  onMounted,
  onUpdated,
  provide,
  reactive,
  shallowRef,
  toRaw,
  watch,
  type PropType,
  type SlotsType,
  type StyleValue
} from 'vue'

import {
  skipInvalidEdges,
  type GraphEvent,
  type GraphId,
  type Point,
  type RawGraphInput,
  type SkippedEdge
} from '@graphspotlight/core'
import {
  createNewNodeFollower,
  type GraphNewNodeFollower,
  type GraphNodeContent,
  type GraphRowPath,
  type GraphRowTarget,
  createGraphEngine,
  frameInitialGraph,
  startInitialLayout,
  createGraphPositionMemory,
  createGraphStructure,
  type GraphCollapseChange,
  type GraphDescriptionHandle,
  type GraphDescriptionOptions,
  type GraphEdgeAnchorResolver,
  type GraphEngine,
  type GraphEngineFitOptions,
  type GraphEngineLayoutOptions,
  type GraphEngineLayoutRun,
  type GraphEngineViewportAnimationOptions,
  type GraphFollowNewNodesOptions,
  type GraphOverviewOptions,
  type GraphGroupBackgroundOptions,
  type GraphPositionMemory,
  type GraphStyleRules,
  type GraphTreeTraversal,
  type GraphViewFilter,
  type GraphViewProjection,
  type GraphViewGroup,
  type GraphViewportChangeSource,
  type ViewNodeProvenance
} from '@graphspotlight/engine'
import {
  attachHiddenDescription,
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
  createGraphPins,
  createSkippedEdgeReport,
  fillParent,
  finishLayout,
  isArranging,
  onLayoutFit,
  getGraphLayers,
  roomOptions,
  runGraphLayout,
  reportFailedDataFilters,
  clearViewForGraph,
  updateGraphPresentation,
  type GraphPresentation,
  type ParentFill,
  withGroupBoxes
} from '@graphspotlight/engine/internal'
import type {
  GraphContextMenuRequest,
  GraphInputController,
  GraphInputDoubleClickZoomEvent,
  GraphInputDragEvent,
  GraphInputPolicy,
  GraphNodeDoubleClickEvent,
  GraphItemListHandle,
  GraphItemListOptions,
  GraphPointerInput,
  GraphRegionEvent,
  GraphTooltipContent,
  HighlightStateInput,
  HoverState,
  HoverTarget,
  HighlightNeighborsTrigger,
  NeighborhoodHighlightMode,
  SelectionState,
  SelectionStateInput
} from '@graphspotlight/interactions'
import {
  attachGraphItemList,
  clearSelection,
  clickEventFromPick,
  contextMenuEventFromPick,
  createGraphInputController,
  createHighlightState,
  createHoverState,
  createSelectionState,
  highlightToInteractionRenderState,
  hoverTargetFromPick,
  isGraphGestureEscape,
  isGraphInputTarget,
  selectionToInteractionRenderState,
  updateHoverFromPick,
  createGraphHoverEffects,
  prepareInput,
  createGraphSourceUpdates,
  handleGraphPointerDown,
  handleGraphWheel,
  attachSharedScroll,
  DEFAULT_INPUT_POLICY,
  resolveGraphInputPolicy,
  graphTouchAction,
  isGraphWheelTarget,
  isGraphKeyTarget,
  type GraphHoverEffects,
  type GraphSourceUpdates
} from '@graphspotlight/interactions/internal'
import type {
  CustomGraphLayout,
  ObstacleRouterOptions
} from '@graphspotlight/layouts'
import { isSameLayoutConfiguration } from '@graphspotlight/layouts/runtime'
import type {
  GraphRegionProposal,
  GraphImageExport,
  GraphImageExportOptions,
  GraphSvgExport,
  GraphSvgExportOptions,
  GraphRenderer,
  InteractionStyleInput,
  InteractionStyleMode,
  AutomaticLabelOptions,
  CanvasVisualsOptions,
  LabelHit,
  PickResult,
  RenderThemeInput,
  ScreenPoint,
  ViewportPartial,
  ViewportState,
  WorldPoint
} from '@graphspotlight/renderer'
import {
  createComponentRenderer,
  createViewport,
  exportGraphImage,
  exportGraphSvg,
  fitBounds,
  screenToWorld,
  graphScreenPoint
} from '@graphspotlight/renderer/internal'

import { NodeCards } from './node-cards.js'
import { graphHosts, graphViewKey } from './view.js'

/** @experimental */
export type GraphRendererFactory<
  N = unknown,
  E = unknown
> = () => GraphRenderer<N, E>
/** @experimental */
export type GraphInteractionOptions = GraphInputPolicy
/** @experimental */
export type GraphSelectionInput = SelectionStateInput
/** @experimental */
export type GraphSelectionState = SelectionState
/** @experimental */
export type GraphHoverTarget = HoverTarget
/** @experimental */
export type GraphUpdatePolicy = 'auto' | 'relayout' | 'preserve'

/** @experimental */
export interface GraphPointerEventBase {
  readonly label?: LabelHit
  readonly screenPoint: ScreenPoint
  readonly worldPoint: WorldPoint
  readonly viewport: ViewportState
  readonly nativeEvent: PointerEvent | MouseEvent | WheelEvent
}

/** @experimental */
export interface GraphNodeClickEvent<
  N = unknown
> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: N | undefined
  /** Set when the node stands for a closed group. */
  readonly groupId?: string
}

/** @experimental */
export interface GraphEdgeClickEvent<
  E = unknown
> extends GraphPointerEventBase {
  readonly edgeId: GraphId
  readonly data: E | undefined
}

export type { GraphNodeDoubleClickEvent }

/** @experimental */
export type GraphCanvasClickEvent = GraphPointerEventBase

/**
 * A request for a menu on a node, an edge or the background. Call
 * `nativeEvent.preventDefault()` to suppress the menu of the browser.
 *
 * @experimental
 */
export type GraphContextMenuEvent<
  N = unknown,
  E = unknown
> = GraphContextMenuRequest<N, E>

/** @experimental */
export interface GraphNodeDragEvent<N = unknown> extends GraphPointerEventBase {
  readonly nodeId: GraphId
  readonly data: N | undefined
  readonly position: Point
  readonly previousPosition: Point | null
  readonly group?: GraphInputDragEvent<N>['group']
  /**
   * Only at the end of a drag that something interrupted, for example `escape`
   * or a second finger. `position` is where the node is now.
   */
  readonly cancelReason?: string
}

/**
 * The start and the end of a drag. Every drag that starts also ends, with
 * `completed` or with `cancelled` and the reason.
 *
 * @experimental
 */
export type GraphNodeDragLifecycleEvent<N = unknown> = GraphNodeDragEvent<N> &
  (
    | { readonly phase: 'started' | 'completed' }
    | { readonly phase: 'cancelled'; readonly reason: string }
  )

/** @experimental */
export interface GraphLongPressEvent<
  N = unknown,
  E = unknown
> extends GraphPointerEventBase {
  readonly target: PickResult<N, E> | null
}

/** @experimental */
export interface GraphCenterOptions extends GraphEngineViewportAnimationOptions {
  /** Defaults to the current zoom. */
  readonly zoom?: number
}

/** Tells the types of `ref` and `reactive` that they keep the value as it is. */
type MarkedRaw = ReturnType<typeof markRaw<object>>

/**
 * Imperative handle exposed through a template ref (`ref="graph"`).
 *
 * @experimental
 */
export interface GraphExpose<N = unknown, E = unknown> extends MarkedRaw {
  /** Reactive current engine (null before mount, after unmount or during recreation). */
  readonly engine: GraphEngine<N, E> | null
  getEngine(): GraphEngine<N, E> | null
  getViewport(): ViewportState | null
  setViewport(viewport: ViewportPartial): ViewportState | null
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
  clearPositionMemory(): void
  render(): void
  getSelection(): GraphSelectionState
  setSelection(selection: GraphSelectionInput): GraphSelectionState
  clearSelection(): GraphSelectionState
}

type AnyGraph = RawGraphInput<unknown, unknown>
type AnyEngine = GraphEngine<unknown, unknown>
type AnyRenderer = GraphRenderer<unknown, unknown>
type Drawing = Parameters<
  ReturnType<typeof createComponentRenderer>['update']
>[0]
type AnyPick = PickResult<unknown, unknown>

interface Runtime {
  active: boolean
  readonly engine: AnyEngine
  readonly follower: GraphNewNodeFollower
  readonly renderer: AnyRenderer
  updateDrawing(drawing: Drawing): void
  selection: SelectionState
  hover: HoverState
  input: GraphInputController | null
  sourceUpdates?: GraphSourceUpdates
  presentation: GraphPresentation
  /** Set when the graph's own positions decide the first camera. */
  framing?: { readonly pending: boolean }
  itemList: GraphItemListHandle | null
  hoverEffects: GraphHoverEffects | null
  /** The layout prop the engine currently reflects. */
  layout: CustomGraphLayout<unknown, unknown> | null | undefined
  /** Identifies the pending layout run started for the props. */
  layoutRun: object | null
  /** Set while the first layout waits for the sizes of the cards. */
  awaitCards?: { frame(): void; arrange(): void }
  disconnectCards?: () => void
  readonly cleanups: (() => void)[]
}

/** @experimental */
export function resolveInteractionOptions(
  input: boolean | GraphInteractionOptions | undefined
): Required<GraphInputPolicy> {
  return { ...DEFAULT_INPUT_POLICY, ...resolveGraphInputPolicy(input) }
}

// Vue components are not generic at runtime. Data-typed props and event
// payloads use `any` so typed consumers (`GraphLayout<MyNode>`, handlers taking
// `GraphNodeClickEvent<MyNode>`) bind without casts.
/* eslint-disable @typescript-eslint/no-explicit-any */
const graphProps = {
  /**
   * Nodes with a unique `id`, edges with `source` and `target`. Your own
   * record goes in `data`. A new object loads the data again.
   */
  graph: {
    // Checked by the engine. Vue would complain about data that still loads.
    type: null as unknown as PropType<RawGraphInput<any, any>>,
    required: true as const
  },
  /**
   * What an invalid edge does, for example one that points to a missing node.
   * `error`, the default, rejects the whole graph. `skip` draws the rest and
   * lists the skipped edges in `@edges-skipped`.
   */
  invalidEdges: {
    type: String as PropType<'error' | 'skip'>,
    default: 'error'
  },
  /**
   * What a new `graph` object does. By default nothing moves if it connects the
   * same nodes as before. Otherwise the graph is arranged again, and the camera
   * keeps what a person zoomed or panned to. `relayout` always arranges the graph
   * again and may frame it again. `preserve` keeps all known positions and places
   * new nodes next to their neighbors. Use it for live data.
   */
  graphUpdatePolicy: {
    type: String as PropType<GraphUpdatePolicy>,
    default: 'auto'
  },
  /**
   * Positions the nodes. When omitted and no node has a position, a force
   * layout arranges the graph. Pass `null` to leave placement to the app.
   *
   * A built-in layout with unchanged options keeps the current arrangement.
   * Keep layouts that take callbacks outside the template: a new callback
   * counts as a new layout and runs again.
   */
  layout: {
    type: Object as PropType<CustomGraphLayout<any, any> | null>,
    default: undefined
  },
  /**
   * Options for every layout run, for example `{ measureNodes: { padding: 12
   * } }`, so that the layout leaves room for large nodes.
   */
  layoutOptions: { type: Object as PropType<GraphEngineLayoutOptions> },
  /**
   * Brings the graph into view after a layout. Without a layout, it does so
   * once when the graph is first shown. `false` leaves the camera alone, and
   * a `viewport` or `defaultViewport` wins.
   */
  fitToViewOnLayout: {
    type: [Boolean, Object] as PropType<boolean | GraphEngineFitOptions>,
    default: undefined
  },
  /**
   * Moves the camera when a data update adds nodes that are not in view, as
   * little as needed and never closer. It pauses when a person pans or zooms,
   * and continues after a `fitToView()`. Off by default. A `viewport` or a
   * layout that fits the graph wins.
   */
  followNewNodes: {
    type: [Boolean, Object] as PropType<boolean | GraphFollowNewNodesOptions>,
    default: false
  },
  /** Changing the theme restyles the graph and keeps positions and camera. */
  theme: { type: Object as PropType<RenderThemeInput> },
  /**
   * Styles nodes, edges and labels from their data. Changes apply in place.
   * Keep the reference stable, for example with `computed`.
   */
  styleRules: { type: Object as PropType<GraphStyleRules<any, any>> },
  /** Attaches edges at your own points, for example ports. */
  edgeAnchors: {
    type: Function as PropType<GraphEdgeAnchorResolver<any, any>>
  },
  /**
   * Hides nodes and edges without changing `graph`. The layout runs again when
   * a filter reveals nodes without a position. Keep the reference stable.
   */
  viewFilters: {
    type: Array as PropType<readonly GraphViewFilter<any, any>[]>
  },
  /**
   * Connects visible nodes that are linked through hidden ones. Pass
   * `bridgeHiddenNodes()` for all of them. Keep the reference stable.
   */
  viewProjection: { type: Object as PropType<GraphViewProjection> },
  /**
   * Named sets of nodes, drawn as boxes. Set `parentId` to put a group inside
   * another one. A node can belong directly to one group only.
   */
  groups: { type: Array as PropType<readonly GraphViewGroup[]> },
  /**
   * Closed groups. Each is drawn as one node, and its connections to the
   * outside are merged. Pair with `v-model:collapsed-group-ids`.
   */
  collapsedGroupIds: { type: Array as PropType<readonly string[]> },
  /** Groups that are closed at first when the graph keeps track itself. */
  defaultCollapsedGroupIds: { type: Array as PropType<readonly string[]> },
  /** The boxes behind open groups. `false` draws none. */
  groupBackground: {
    type: [Boolean, Object] as PropType<boolean | GraphGroupBackgroundOptions>,
    default: true
  },
  /**
   * Lets people close the branches of a tree. Every node with children gets a
   * button. `true` means that edges point from parent to child. Use `incoming`
   * when they point from child to parent. A `layout` that you pass runs again
   * after each change, and the node that was pressed stays in place.
   */
  collapsible: {
    type: [Boolean, String] as PropType<boolean | GraphTreeTraversal>,
    default: false
  },
  /**
   * Moves nodes aside, animated, when another one needs the room. This happens
   * when a card or node grows, and they go back when it shrinks again. With
   * `graphUpdatePolicy="preserve"`, it also happens when a new node finds no free
   * place near its neighbors with clear edges. Nodes with a `position` in `graph`
   * stay then. Pinned nodes always stay. Off by default.
   */
  makeRoom: { type: Boolean, default: false },
  /**
   * Whether a large graph starts as an overview of closed groups that people can
   * open. By default, a graph of more than 2,000 nodes does when `Graph` arranges
   * it and the app passes no groups and no pinned nodes. `false` always draws
   * every node. `true`, or an object that says by what to group, already makes
   * groups from 200 nodes on.
   */
  overview: {
    type: [Boolean, Object] as PropType<boolean | GraphOverviewOptions>,
    default: undefined
  },
  /**
   * Nodes that keep their place in every layout and update. People can still
   * drag them. The graph takes over a list with other ids than before. People
   * can change the pins in between, so use `v-model:pinned-node-ids` to keep both
   * in line.
   */
  pinnedNodeIds: { type: Array as PropType<readonly GraphId[]> },
  /** Pins each node that someone drags or moves with the keyboard. */
  pinOnDrag: { type: Boolean, default: false },
  /**
   * After someone moves a node, routes its edges again, and those that it now
   * covers. It needs a layout with edge routes, such as the hierarchical one.
   * Pass router options to change the distances. Off by default.
   */
  rerouteOnDrag: {
    type: [Boolean, Object] as PropType<boolean | ObstacleRouterOptions>,
    default: false
  },
  /**
   * Nodes whose branches are closed. Pair with `v-model:collapsed-node-ids`.
   */
  collapsedNodeIds: { type: Array as PropType<readonly GraphId[]> },
  /** Nodes that are closed at first when the graph keeps track itself. */
  defaultCollapsedNodeIds: { type: Array as PropType<readonly GraphId[]> },
  /**
   * The buttons that open and close groups and branches. Pass `false` when the
   * app has its own.
   */
  collapseControls: { type: Boolean, default: true },
  /**
   * Also opens and closes on a click on the item itself: the box of an open
   * group, the node of a closed group, or a node with children when the graph
   * is `collapsible`.
   */
  collapseOnClick: { type: Boolean, default: false },
  /**
   * Whether opening or closing a branch runs your layout again. Pass `false` to
   * leave the other nodes where they are.
   */
  rearrangeOnCollapse: { type: Boolean, default: true },
  /**
   * The selected `GraphRow` in a card of the `node` slot, or null for none. Its
   * path is highlighted instead of `highlight`. When set, the app decides. Pair
   * with `v-model:selected-row`.
   */
  selectedRow: {
    type: Object as PropType<GraphRowTarget | null>,
    default: undefined
  },
  /** The look of selected, highlighted, hovered and dimmed items. */
  interactionStyles: { type: Object as PropType<InteractionStyleInput> },
  /** `replace` drops the built-in feedback and uses only `interactionStyles`. */
  interactionStyleMode: { type: String as PropType<InteractionStyleMode> },
  /** Nodes and edges to highlight. Everything else is dimmed. */
  highlight: { type: Object as PropType<HighlightStateInput> },
  /**
   * Moves the camera whenever it changes. People can still move it, so store
   * what `viewport-change` reports to keep both in line.
   */
  viewport: { type: Object as PropType<ViewportPartial> },
  /** The first camera. The graph is then not fitted into view on its own. */
  defaultViewport: { type: Object as PropType<ViewportPartial> },
  /** Controlled selection; pair with `v-model:selection`. */
  selection: { type: Object as PropType<GraphSelectionInput> },
  /** What is selected at first when the graph keeps track itself. */
  defaultSelection: { type: Object as PropType<GraphSelectionInput> },
  /**
   * What input does, for example `{ wheelAction: 'page' }`. Options that you
   * leave out keep their default. `false` turns all input off.
   */
  interactive: {
    type: [Boolean, Object] as PropType<boolean | GraphInteractionOptions>,
    default: undefined
  },
  /**
   * Show a pointer over nodes and edges and a grabbing cursor while panning.
   * Defaults to true unless the element has an inline cursor.
   */
  cursorFeedback: { type: Boolean, default: undefined },
  /**
   * Focus the graph without scrolling when someone presses on it. Pass `false`
   * to leave the focus where it is, for example in a search field.
   */
  focusOnPointerDown: { type: Boolean, default: true },
  /** Highlight the neighbors of the hovered node and dim everything else. */
  highlightNeighbors: {
    type: [Boolean, String] as PropType<boolean | NeighborhoodHighlightMode>,
    default: undefined
  },
  /**
   * Which node `highlightNeighbors` follows. `selection` keeps the neighbors of
   * the selected nodes highlighted. `both` also follows the pointer. Defaults to
   * `hover`.
   */
  highlightNeighborsOn: String as PropType<HighlightNeighborsTrigger>,
  /**
   * Show a tooltip beside the hovered node or at the hovered edge. `true` shows
   * its label, unless a node already shows it in full. A function returns your
   * own text or element, or null for no tooltip.
   */
  tooltip: {
    type: [Boolean, Function] as PropType<
      boolean | GraphTooltipContent<any, any>
    >,
    default: undefined
  },
  /**
   * When and how the default Canvas renderer draws labels. By default, labels
   * that would cover each other are hidden until you zoom in.
   * `{ mode: 'all' }` always draws all of them. With a `rendererFactory`, pass
   * these options to that renderer instead.
   */
  labels: { type: Object as PropType<AutomaticLabelOptions> },
  /** Your own drawings for nodes and edges, for the default Canvas renderer. */
  visuals: { type: Object as PropType<CanvasVisualsOptions<any, any>> },
  /**
   * Draws the graph with another renderer, for example WebGL. Keep the
   * function stable, because a new one builds the graph view again.
   */
  rendererFactory: {
    type: Function as PropType<GraphRendererFactory<any, any>>
  },
  /** Names the graph for screen readers. */
  ariaLabel: { type: String, default: 'Graph visualization' },
  /**
   * Visually hidden list of the nodes and edges for keyboard and screen reader
   * users. Pass texts to translate it, or `false` when the app provides its
   * own keyboard access.
   */
  itemList: {
    type: [Boolean, Object] as PropType<
      boolean | GraphItemListOptions<any, any>
    >,
    default: true
  },
  /**
   * Describes the graph in a few sentences for screen readers: how much there is,
   * its groups, the most connected nodes and the longest chain. The text follows
   * filters and groups. Pass `text` to write your own, or `false` for none.
   * `GraphDescription` shows it to everyone.
   */
  description: {
    type: [Boolean, Object] as PropType<boolean | GraphDescriptionOptions>,
    default: true
  }
}

/* eslint-disable @typescript-eslint/no-unused-vars */
const graphEmits = {
  ready: (_api: GraphExpose<any, any>) => true,
  graphEvent: (_event: GraphEvent<any, any>) => true,
  /** `source` tells who moved the camera. */
  viewportChange: (
    _viewport: ViewportState,
    _source?: GraphViewportChangeSource
  ) => true,
  'update:selection': (_selection: GraphSelectionState) => true,
  selectionChange: (
    _selection: GraphSelectionState,
    _proposal?: GraphRegionProposal
  ) => true,
  regionChange: (_event: GraphRegionEvent) => true,
  'update:collapsedGroupIds': (_groupIds: readonly string[]) => true,
  'update:pinnedNodeIds': (_nodeIds: readonly GraphId[]) => true,
  'update:collapsedNodeIds': (_nodeIds: readonly GraphId[]) => true,
  'update:selectedRow': (_row: GraphRowTarget | null) => true,
  /**
   * Someone selected a `GraphRow` or none. `path` names all rows, nodes and edges
   * that lead to it or that it leads to.
   */
  selectedRowChange: (
    _row: GraphRowTarget | null,
    _path: GraphRowPath | null
  ) => true,
  hoverChange: (_target: GraphHoverTarget | null) => true,
  nodeClick: (_event: GraphNodeClickEvent<any>) => true,
  nodeDoubleClick: (_event: GraphNodeDoubleClickEvent<any>) => true,
  edgeClick: (_event: GraphEdgeClickEvent<any>) => true,
  canvasClick: (_event: GraphCanvasClickEvent) => true,
  contextMenu: (_event: GraphContextMenuEvent<any, any>) => true,
  nodeDragStart: (_event: GraphNodeDragEvent<any>) => true,
  nodeDrag: (_event: GraphNodeDragEvent<any>) => true,
  nodeDragEnd: (_event: GraphNodeDragEvent<any>) => true,
  /**
   * The start and the end of each drag. It also reports a drag that new data
   * or the end of the graph stops, unlike `node-drag-end`.
   */
  nodeDragLifecycle: (_event: GraphNodeDragLifecycleEvent<any>) => true,
  /** Someone was moving the camera, and something interrupted it. Says why. */
  panCancel: (_reason: string) => true,
  /**
   * The start and the end of a zoom after a double click, which
   * `interactive.doubleClickZoom` turns on. `phase` says whether it was cancelled.
   */
  doubleClickZoomLifecycle: (_event: GraphInputDoubleClickZoomEvent) => true,
  dragGroupReject: (_reason: string) => true,
  longPress: (_event: GraphLongPressEvent<any, any>) => true,
  /**
   * Called with the edges that `invalid-edges="skip"` left out of a new graph, and
   * with an empty list once a later graph has none. Each names its `id`,
   * `source`, `target` and what is wrong. Without a listener, the console tells.
   */
  edgesSkipped: (_edges: readonly SkippedEdge[]) => true,
  error: (_error: unknown) => true
}
/* eslint-enable @typescript-eslint/no-unused-vars */

type GraphSlots = SlotsType<{
  /** Panels, controls and your own content above the drawing. */
  default: any
  /**
   * Draws every node as your own content, for example a card with a button. The
   * graph measures the content, keeps the cards apart in the layout and ends the
   * edges at their border. Drag, click and hover work on the whole card except
   * on its buttons, links and fields. Closed groups stay drawn nodes. An
   * exported image shows a box with the name of the node in place of a card.
   * Needs the Canvas renderer.
   */
  node: GraphNodeContent<any>
}>
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Thin Vue 3 binding over the Graphora engine. It fills the element around it,
 * which needs a height, unless a class or style gives it a size. It owns one engine per mounted
 * host element, forwards props through public engine/interaction contracts and
 * destroys the engine on unmount. Only a new renderer factory recreates the
 * engine, matching `@graphspotlight/react`.
 *
 * @experimental
 */
export const Graph = /* @__PURE__ */ defineComponent({
  name: 'GraphoraGraph',
  inheritAttrs: true,
  props: graphProps,
  emits: graphEmits,
  slots: Object as GraphSlots,
  setup(props, { emit, expose, slots }) {
    const instance = getCurrentInstance()
    const hasListener = (name: string): boolean => {
      const vnodeProps = instance?.vnode.props as Record<string, unknown> | null
      const listener = vnodeProps?.[name]
      // Vue passes an array when a wrapper adds its own listener.
      return typeof listener === 'function' || Array.isArray(listener)
    }
    const host = shallowRef<HTMLDivElement | null>(null)
    const engine = shallowRef<AnyEngine | null>(null)
    const positionMemory: GraphPositionMemory = createGraphPositionMemory()
    let runtime: Runtime | null = null
    let sharedScroll: ReturnType<typeof attachSharedScroll> | undefined
    /** The graph prop that the engine shows. */
    let lastGraph: AnyGraph | null = null
    let keptGraph: AnyGraph | undefined
    /** An app that loads its data again has none for a moment. The graph stays. */
    const shownGraph = () => {
      keptGraph = checked.value.graph ?? keptGraph
      return keptGraph!
    }
    const checked = computed(() => {
      const { graph } = props
      if (props.invalidEdges !== 'skip') return { graph, skippedEdges: [] }
      // Reading the raw graph keeps changes inside a deep `ref` from loading it again.
      const result = skipInvalidEdges(toRaw(graph))
      if (result.skippedEdges.length === 0) return { ...result, graph }
      return isReactive(graph)
        ? { ...result, graph: reactive(result.graph) as AnyGraph }
        : result
    })
    const reportSkipped = createSkippedEdgeReport()
    const tellSkippedEdges = () => {
      if (checked.value.graph)
        reportSkipped(
          checked.value.skippedEdges,
          hasListener('onEdgesSkipped')
            ? (edges) => emit('edgesSkipped', edges)
            : undefined
        )
    }
    onMounted(tellSkippedEdges)
    watch(checked, tellSkippedEdges)
    /** The graph prop that was handled last. A drag can delay showing it. */
    let handledGraph: AnyGraph | null = null
    let preservedViewport: ViewportState | null = null
    let retiredSelection: SelectionState | null = null
    // The last layout that finished. A run cut short by a new renderer starts again.
    let settledLayout: { layout: typeof props.layout } | null = null
    let unmounted = false
    /** The engine rejected the first inputs. New ones can repair that. */
    let failed = false
    // True while the current positions come from the automatic first layout.
    let initialLayoutStarted = false

    // Layouts such as the Worker ones compare their own state by identity, which
    // fails behind the proxy of a deep `ref` or `data()`.
    const currentLayout = () => toRaw(props.layout)

    const report = (error: unknown, current: Runtime | null) => {
      if (current !== null && !current.active) return
      if (hasListener('onError')) emit('error', error)
      else console.error(error)
    }

    const appOwnsCamera = () =>
      props.viewport !== undefined || props.defaultViewport !== undefined

    const layoutOptions = (): GraphEngineLayoutOptions | undefined =>
      props.fitToViewOnLayout === undefined && !hasCards.value
        ? props.layoutOptions
        : {
            ...(hasCards.value && cardLayoutOptions(appOwnsCamera())),
            ...props.layoutOptions,
            ...(props.fitToViewOnLayout !== undefined && {
              fitToView: props.fitToViewOnLayout
            })
          }

    /** The automatic layout frames its result unless the app owns the camera. */
    const automaticOptions = (
      options?: GraphEngineLayoutOptions
    ): GraphEngineLayoutOptions => ({
      ...(appOwnsCamera() && { fitToView: false }),
      ...layoutOptions(),
      ...options
    })

    const pins = createGraphPins((ids) => emit('update:pinnedNodeIds', ids))

    /** A camera that the app controls cannot follow anything. */
    const followNewNodes = () =>
      props.viewport === undefined && props.followNewNodes

    // Changes when someone opens or closes a group or branch without v-model.
    const ownCollapse = shallowRef(0)
    const structure = createGraphStructure<unknown, unknown>({
      onChange: () => ownCollapse.value++,
      onCollapsedGroupsChange: (ids) => emit('update:collapsedGroupIds', ids),
      onCollapsedNodesChange: (ids) => emit('update:collapsedNodeIds', ids),
      onError: (error) => warnOrEmit(error)
    })

    // Slots are not reactive outside of a render.
    const hasCards = shallowRef(slots.node !== undefined)
    onBeforeUpdate(() => {
      hasCards.value = slots.node !== undefined
    })
    const nodeCards = shallowRef<readonly NodeCardGroup[]>([])
    const cardHost = createNodeCardHost<unknown>((groups) => {
      nodeCards.value = groups
    })
    const styleRules = computed(() =>
      hasCards.value ? cardRules(props.styleRules) : props.styleRules
    )
    const visuals = computed(() =>
      hasCards.value ? cardVisuals(props.visuals) : props.visuals
    )
    const theme = computed(() =>
      hasCards.value ? cardTheme(props.theme) : props.theme
    )

    /** Shows the cards. The first layout waits until they have their sizes. */
    function connectCards(current: Runtime): void {
      const begin = () => {
        const waiting = current.awaitCards
        current.awaitCards = undefined
        waiting?.frame()
        waiting?.arrange()
      }
      const surface = host.value
      if (!hasCards.value || surface === null) return begin()
      const layers = getGraphLayers<unknown, unknown>(current.renderer)
      if (!layers) {
        warnOrEmit(missingLayersError('The node slot'))
        return begin()
      }
      current.disconnectCards = cardHost.connect(
        current.engine,
        layers,
        surface,
        (isFirst) => {
          if (!current.active) return
          if (isFirst) begin()
          // The layout of new data did not know how large its cards are.
          else if (props.graphUpdatePolicy !== 'preserve') {
            holdView(current.engine, props)
            void runPropsLayout(current, true)
          }
        }
      )
      updateRows()
    }

    function updateRows(): void {
      if (!hasCards.value) return
      cardHost.updateRows({
        selectedRow: props.selectedRow,
        onSelectedRowChange(row, path) {
          emit('update:selectedRow', row)
          emit('selectedRowChange', row, path)
        },
        highlight: props.highlight,
        isCurved: (props.theme?.edge?.shape ?? 'line') !== 'line',
        selectable: resolveInteractionOptions(props.interactive).selection,
        onReveal(viewport) {
          if (runtime !== null) reportUserMove(runtime, viewport)
        }
      })
    }

    /** Without a listener, the message goes to the console and the graph stays. */
    function warnOrEmit(error: unknown): void {
      if (hasListener('onError')) emit('error', error)
      else console.warn(error instanceof Error ? error.message : error)
    }

    const presentationProps = (): GraphPresentation => {
      void ownCollapse.value
      return {
        styleRules: styleRules.value,
        edgeAnchors: props.edgeAnchors,
        viewProjection: props.viewProjection,
        ...structure.update(props)
      }
    }

    function updatePresentation(current: Runtime, mayRunLayout: boolean) {
      const previous = current.presentation
      current.presentation = presentationProps()
      const { needsLayout, errors } = updateGraphPresentation(
        current.engine,
        previous,
        current.presentation
      )
      const collapse = structure.takeCollapseChange()
      if (mayRunLayout) {
        // A tree that got smaller or larger is arranged again by its own layout.
        if (collapse && props.layout) void rearrange(current, collapse)
        else if (needsLayout) void runPropsLayout(current, true)
      }
      for (const error of errors) report(error, current)
    }

    /** Runs the layout again and keeps the pressed node where it is. */
    async function rearrange(
      current: Runtime,
      collapse: GraphCollapseChange
    ): Promise<void> {
      cancelPropsLayout(current)
      await runPropsLayout(current, false, collapse.hasAnchor)
      if (!current.active) return
      const viewport = collapse.restoreAnchor()
      if (viewport !== null) emit('viewportChange', viewport, 'layout')
    }

    async function runPropsLayout(
      current: Runtime,
      revealed = false,
      keepCamera = false,
      anew = false
    ): Promise<void> {
      // This run takes over from one that still waits for the cards.
      const waiting = current.awaitCards
      current.awaitCards = undefined
      waiting?.frame()
      const layout = currentLayout()
      if (layout === null) {
        settledLayout = { layout }
        return
      }
      const run = {}
      current.layoutRun = run
      const rearrange = anew || (revealed && initialLayoutStarted)
      initialLayoutStarted = false
      try {
        if (layout === undefined) {
          const job = startInitialLayout(current.engine, {
            ...automaticOptions(),
            rearrange
          })
          if (job !== undefined) {
            initialLayoutStarted = true
            await job.finished
          }
        } else {
          await finishLayout(
            current.engine,
            () =>
              current.engine.runLayout(
                keepCamera
                  ? { ...layoutOptions(), fitToView: false }
                  : layoutOptions()
              ),
            () => current.active && current.layoutRun === run,
            automaticOptions()
          )
        }
        if (!current.active || current.layoutRun !== run) return
        positionMemory.capture(current.engine.snapshot())
        settledLayout = { layout }
      } catch (error) {
        // A newer run for changed props replaced this one on purpose.
        if (current.layoutRun !== run) return
        try {
          report(error, current)
        } catch (unhandled) {
          // An async layout failure without an error listener must not become
          // an unhandled rejection with no owner; surface it like Vue does.
          console.error(unhandled)
        }
      } finally {
        if (current.layoutRun === run) current.layoutRun = null
      }
    }

    function cancelPropsLayout(current: Runtime): void {
      if (current.layoutRun === null) return
      current.layoutRun = null
      current.engine.cancelPositionWork()
    }

    function applySelection(
      current: Runtime,
      selection: GraphSelectionInput,
      notify: boolean,
      proposal?: GraphRegionProposal
    ): GraphSelectionState {
      current.selection = createSelectionState(selection)
      current.engine.setInteractionState(
        selectionToInteractionRenderState(
          current.selection,
          current.engine.getInteractionState()
        )
      )
      if (notify) {
        emit('update:selection', current.selection)
        emit('selectionChange', current.selection, proposal)
      }
      return current.selection
    }

    function proposeSelection(
      current: Runtime,
      selection: GraphSelectionInput,
      proposal?: GraphRegionProposal
    ): void {
      if (!resolveInteractionOptions(props.interactive).selection) return
      cardHost.nodesSelected(createSelectionState(selection).selectedNodeIds)
      if (props.selection !== undefined) {
        const next = createSelectionState(selection)
        emit('update:selection', next)
        emit('selectionChange', next, proposal)
        return
      }
      applySelection(current, selection, true, proposal)
    }

    function pointerEvent(
      current: Runtime,
      input: GraphPointerInput,
      viewport = current.engine.getViewport()
    ): GraphPointerEventBase {
      return {
        screenPoint: input.point,
        worldPoint: screenToWorld(viewport, input.point),
        viewport,
        nativeEvent: input.nativeEvent!
      }
    }

    function dragEvent(
      current: Runtime,
      drag: GraphInputDragEvent<unknown>,
      viewport?: ViewportState
    ): GraphNodeDragEvent {
      return {
        ...pointerEvent(current, drag.input, viewport),
        nodeId: drag.nodeId,
        data: drag.data,
        position: drag.position,
        previousPosition: drag.previousPosition,
        ...(drag.group ? { group: drag.group } : {}),
        ...(drag.cancelReason === undefined
          ? {}
          : { cancelReason: drag.cancelReason })
      }
    }

    function handleClick(current: Runtime, pick: AnyPick, event: PointerEvent) {
      const click = clickEventFromPick(pick, current.engine.getViewport())
      if (click === null) return
      const base = {
        ...(click.label === undefined ? {} : { label: click.label }),
        screenPoint: click.screenPoint,
        worldPoint: click.worldPoint,
        viewport: click.viewport,
        nativeEvent: event
      }
      const { worldPoint } = click
      if (click.type === 'node:clicked') {
        const { nodeId } = click
        structure.click({ nodeId, ...groupOf(pick), worldPoint })
      } else if (click.type !== 'edge:clicked') structure.click({ worldPoint })
      if (click.type === 'node:clicked')
        emit('nodeClick', {
          ...base,
          nodeId: click.nodeId,
          data: click.node.data,
          ...groupOf(pick)
        })
      else if (click.type === 'edge:clicked')
        emit('edgeClick', {
          ...base,
          edgeId: click.edgeId,
          data: click.edge.data
        })
      else
        emit('canvasClick', {
          screenPoint: click.screenPoint,
          worldPoint: click.worldPoint,
          viewport: click.viewport,
          nativeEvent: event
        })
    }

    /** What the menu key means: the focused or selected item, or the graph. */
    function menuTarget(current: Runtime): AnyPick | null {
      const { selectedNodeIds, selectedEdgeIds } = current.selection
      const node = selectedNodeIds.at(-1)
      const edge = selectedEdgeIds.at(-1)
      const focused = current.engine.pickFocused(
        node !== undefined
          ? { type: 'node', id: node }
          : edge !== undefined
            ? { type: 'edge', id: edge }
            : undefined
      )
      if (focused) return focused
      const viewport = current.engine.getViewport()
      const screenPoint = {
        x: Math.min(16, viewport.width / 2),
        y: Math.min(16, viewport.height / 2)
      }
      return {
        type: 'canvas',
        screenPoint,
        worldPoint: screenToWorld(viewport, screenPoint)
      }
    }

    const drawing = (): Drawing => ({
      labels: props.labels,
      visuals: visuals.value
    })

    function attachInput(
      current: Runtime,
      surface: HTMLDivElement
    ): GraphInputController {
      const cursorByDefault = surface.style.cursor === ''
      const effects = createGraphHoverEffects(surface, current.engine, () => ({
        cursorFeedback: props.cursorFeedback ?? cursorByDefault,
        highlightNeighbors: props.highlightNeighbors,
        highlightNeighborsOn: props.highlightNeighborsOn,
        tooltip: props.tooltip
      }))
      current.hoverEffects = effects
      const input = createGraphInputController(
        current.engine,
        current.renderer,
        {
          surface,
          policy: () => {
            const policy = withGroupBoxes(
              resolveInteractionOptions(props.interactive),
              props.groupBackground
            )
            return {
              ...policy,
              longPressMs: hasListener('onLongPress') ? policy.longPressMs : 0
            }
          },
          onCapture(id, active) {
            if (active) surface.setPointerCapture?.(id)
            else if (
              !surface.hasPointerCapture ||
              surface.hasPointerCapture(id)
            )
              surface.releasePointerCapture?.(id)
            if (!active) current.sourceUpdates?.captureReleased()
          },
          onViewportChange(viewport) {
            effects.hideTooltip()
            reportUserMove(current, viewport)
          },
          onPanLifecycle: (event) => effects.pan(event.phase === 'started'),
          onHoverChange(pick) {
            current.hover = updateHoverFromPick(current.hover, pick).state
            effects.hover(pick)
            emit('hoverChange', hoverTargetFromPick(pick))
          },
          onClick(pick, pointer) {
            if (pick === null) return
            handleClick(current, pick, pointer.nativeEvent as PointerEvent)
            if (current.active)
              cardHost.click(pick.type === 'node' ? pick.nodeId : null)
          },
          get onNodeDoubleClick() {
            if (!hasListener('onNodeDoubleClick')) return undefined
            return (event: GraphNodeDoubleClickEvent) =>
              emit('nodeDoubleClick', event)
          },
          onSelectionChange: (selection, proposal) =>
            proposeSelection(current, selection, proposal),
          selectionControlled: () => props.selection !== undefined,
          onRegionChange: (event) => emit('regionChange', event),
          onDragStart: (drag) =>
            emit('nodeDragStart', dragEvent(current, drag)),
          onDrag: (drag) => emit('nodeDrag', dragEvent(current, drag)),
          onDragEnd: (drag) => emit('nodeDragEnd', dragEvent(current, drag)),
          onDragLifecycle: (drag) =>
            emit('nodeDragLifecycle', {
              ...dragEvent(current, drag, drag.viewport),
              ...(drag.phase === 'cancelled'
                ? { phase: drag.phase, reason: drag.reason }
                : { phase: drag.phase })
            }),
          onDragGroupReject: (reason) => emit('dragGroupReject', reason),
          onPanCancel: (reason) => emit('panCancel', reason),
          onDoubleClickZoomLifecycle: (event) =>
            emit('doubleClickZoomLifecycle', event),
          onLongPress: (pick, pointer) =>
            emit('longPress', {
              ...pointerEvent(current, pointer),
              target: pick
            })
        }
      )
      const point = (event: MouseEvent) => graphScreenPoint(surface, event)
      const pointer = (event: PointerEvent): GraphPointerInput => ({
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        button: event.button,
        buttons: event.buttons,
        isPrimary: event.isPrimary,
        point: point(event),
        allowed: isGraphInputTarget(surface, event.target ?? surface),
        nativeEvent: event,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey
      })
      const openMenu = (
        pick: AnyPick | null,
        nativeEvent: MouseEvent | KeyboardEvent
      ) => {
        const event = contextMenuEventFromPick(
          pick,
          current.engine.getViewport(),
          { trigger: 'key' in nativeEvent ? 'keyboard' : 'pointer' }
        )
        if (event) emit('contextMenu', { ...event, nativeEvent })
      }
      // Browsers follow the menu key with a contextmenu event of their own.
      let menuKeyHandled = false
      const listeners: [string, EventListener, AddEventListenerOptions?][] = [
        [
          'contextmenu',
          (event) => {
            const press = event as MouseEvent
            const fromKey = menuKeyHandled
            menuKeyHandled = false
            if (
              (fromKey && press.button !== 2) ||
              !hasListener('onContextMenu') ||
              press.defaultPrevented ||
              !isGraphInputTarget(surface, press.target)
            )
              return
            openMenu(current.engine.pick(point(press)), press)
          }
        ],
        [
          'keydown',
          (event) => {
            const key = event as KeyboardEvent
            menuKeyHandled = false
            if (
              !hasListener('onContextMenu') ||
              !isGraphKeyTarget(surface, key.target) ||
              key.defaultPrevented ||
              key.repeat ||
              key.isComposing ||
              key.altKey ||
              key.ctrlKey ||
              key.metaKey ||
              (key.key !== 'ContextMenu' &&
                !(key.shiftKey && key.key === 'F10'))
            )
              return
            menuKeyHandled = true
            openMenu(menuTarget(current), key)
          }
        ],
        ['pointerdown', () => (menuKeyHandled = false)],
        [
          'pointerdown',
          (event) => {
            // Leaves Control-click on a Mac to the menu.
            handleGraphPointerDown(
              surface,
              input,
              pointer(event as PointerEvent),
              () => event.preventDefault(),
              props.focusOnPointerDown
            )
          }
        ],
        [
          'pointermove',
          (event) => {
            if (input.pointerMove(pointer(event as PointerEvent)))
              event.preventDefault()
          }
        ],
        [
          'pointerup',
          (event) => {
            if (input.pointerUp(pointer(event as PointerEvent)))
              event.preventDefault()
          }
        ],
        [
          'pointercancel',
          (event) => input.pointerCancel((event as PointerEvent).pointerId)
        ],
        [
          'lostpointercapture',
          (event) =>
            input.pointerCancel(
              (event as PointerEvent).pointerId,
              'lost-pointer-capture'
            )
        ],
        [
          'dblclick',
          (event) => {
            const click = event as MouseEvent
            if (
              !click.defaultPrevented &&
              isGraphInputTarget(surface, click.target) &&
              input.doubleClick(point(click), click.shiftKey, click)
            )
              click.preventDefault()
          }
        ],
        ['pointerleave', () => input.pointerLeave()],
        [
          'wheel',
          (event) => handleGraphWheel(surface, input, event as WheelEvent),
          { passive: false }
        ],
        [
          'keydown',
          (event) => {
            if (
              isGraphGestureEscape(event as KeyboardEvent) &&
              input.cancelGesture('escape')
            ) {
              event.preventDefault()
              event.stopPropagation()
            }
          },
          { capture: true }
        ]
      ]
      for (const [type, listener, options] of listeners)
        surface.addEventListener(type, listener, options)
      const shared = attachSharedScroll(
        surface,
        () => resolveInteractionOptions(props.interactive),
        (target) => isGraphWheelTarget(surface, target)
      )
      sharedScroll = shared
      current.cleanups.push(() => shared.dispose())
      current.cleanups.push(() => {
        for (const [type, listener, options] of listeners)
          surface.removeEventListener(type, listener, options)
      })
      return input
    }

    function reportUserMove(current: Runtime, viewport: ViewportState): void {
      current.follower.pause()
      emit('viewportChange', viewport, 'user')
    }

    function attachItemList(current: Runtime): void {
      if (host.value === null || props.itemList === false) return
      current.itemList = attachGraphItemList(
        host.value,
        current.engine,
        {
          policy: () => resolveInteractionOptions(props.interactive),
          onSelectionChange: (selection) =>
            proposeSelection(current, selection),
          onViewportChange: (viewport) => reportUserMove(current, viewport)
        },
        props.itemList
      )
    }

    function detachItemList(current: Runtime): void {
      current.itemList?.()
      current.itemList = null
    }

    function retire(current: Runtime, hostDestroyed: boolean): void {
      if (!current.active) return
      current.active = false
      current.sourceUpdates?.dispose()
      if (runtime === current) {
        if (!hostDestroyed) retiredSelection = current.selection
        runtime = null
        engine.value = null
        lastGraph = null
        if (hostDestroyed) settledLayout = null
      }
      const errors: unknown[] = []
      const release = (cleanup: () => void) => {
        try {
          cleanup()
        } catch (error) {
          errors.push(error)
        }
      }
      if (!hostDestroyed && props.graphUpdatePolicy === 'preserve') {
        release(() => {
          positionMemory.capture(current.engine.snapshot())
          // Nothing was on screen yet, so the next engine frames the graph.
          preservedViewport = current.framing?.pending
            ? null
            : current.engine.getViewport()
        })
      }
      release(() => detachItemList(current))
      for (const cleanup of current.cleanups.splice(0).reverse())
        release(cleanup)
      release(() => current.input?.dispose({ hostDestroyed }))
      release(() => current.hoverEffects?.dispose())
      if (!hostDestroyed) release(() => current.engine.destroy())
      if (errors.length === 1) throw errors[0]
      if (errors.length > 1)
        throw new AggregateError(errors, 'Vue graph cleanup failed.')
    }

    function start(keepSelection: boolean): void {
      const surface = host.value
      if (surface === null || unmounted) return
      const preserve = props.graphUpdatePolicy === 'preserve'
      const selection = createSelectionState(
        props.selection ??
          (keepSelection && retiredSelection !== null
            ? retiredSelection
            : props.defaultSelection)
      )
      retiredSelection = null
      failed = false
      const firstLayout = awaitsFirstLayout(
        positionMemory,
        shownGraph(),
        currentLayout()
      )
      const keptViewport = preserve ? preservedViewport : null
      let current: Runtime | null = null
      try {
        const { renderer, update: updateDrawing } = createComponentRenderer(
          props.rendererFactory as (() => AnyRenderer) | undefined,
          drawing()
        )
        const presentation = presentationProps()
        const created = createGraphEngine<unknown, unknown>({
          graph:
            preserve && !firstLayout
              ? positionMemory.prepare(shownGraph(), {
                  groups: presentation.viewGroups
                })
              : shownGraph(),
          renderer,
          ...pins.engineOptions(props),
          layout: currentLayout() ?? undefined,
          viewport:
            props.viewport !== undefined
              ? createViewport(props.viewport)
              : (keptViewport ?? createViewport(props.defaultViewport)),
          theme: theme.value,
          interaction: highlightToInteractionRenderState(
            createHighlightState(props.highlight),
            selectionToInteractionRenderState(selection)
          ),
          interactionStyles: props.interactionStyles,
          interactionStyleMode: props.interactionStyleMode,
          ...presentation
        })
        const next: Runtime = {
          active: true,
          engine: created,
          renderer,
          updateDrawing,
          selection,
          hover: createHoverState(),
          input: null,
          presentation,
          itemList: null,
          hoverEffects: null,
          layout: currentLayout(),
          layoutRun: null,
          follower: createNewNodeFollower(created),
          cleanups: []
        }
        current = next
        runtime = next
        lastGraph = shownGraph()
        handledGraph = shownGraph()
        next.cleanups.push(() => next.follower.dispose())
        reportFailedDataFilters(created, (error) => report(error, next))
        onLayoutFit(created, (viewport) => {
          if (next.active) emit('viewportChange', viewport, 'layout')
        })
        next.cleanups.push(created.onAny((event) => emit('graphEvent', event)))
        next.cleanups.push(pins.attach(created))
        next.cleanups.push(
          created.onLifecycle('engine:destroyed', () => retire(next, true))
        )
        next.input = attachInput(next, surface)
        next.sourceUpdates = createGraphSourceUpdates(created, next.input, {
          initialGraph: shownGraph(),
          isCurrent: (graph) => next.active && shownGraph() === graph,
          preparePreservedGraph(graph, live) {
            positionMemory.capture(live, created.getNodeSizes())
            return awaitsFirstLayout(positionMemory, graph, currentLayout())
              ? graph
              : positionMemory.prepare(graph, {
                  groups: presentationProps().viewGroups,
                  view: created.viewSnapshot(),
                  ...roomOptions(created, shownGraph(), props.makeRoom)
                })
          },
          onPublished: (graph) => {
            lastGraph = graph
          },
          onDeferredError: (error) => report(error, next)
        })
        // The panels in the slot are placed relative to the graph.
        if (
          surface.ownerDocument.defaultView?.getComputedStyle(surface)
            .position === 'static'
        )
          surface.style.position = 'relative'
        created.mount(surface)
        if (!next.active) return
        const layers = getGraphLayers<unknown, unknown>(renderer)
        graphHosts.set(created, {
          layers,
          onViewportChange: (viewport) => reportUserMove(next, viewport),
          onSelectionChange(selection) {
            if (props.selection === undefined)
              applySelection(next, selection, true)
            else {
              const proposal = createSelectionState(selection)
              emit('update:selection', proposal)
              emit('selectionChange', proposal)
            }
          },
          onError: warnOrEmit
        })
        next.cleanups.push(() => next.disconnectCards?.())
        next.cleanups.push(structure.mount(created, layers))
        const before = created.getViewport()
        const frame = () => {
          if (
            !appOwnsCamera() &&
            keptViewport === null &&
            matchesViewportPatch(created.getViewport(), {
              center: before.center,
              zoom: before.zoom
            })
          )
            next.framing = frameInitialGraph(created, {
              ...layoutOptions(),
              afterLayout: props.layout != null
            })
        }
        if (hasCards.value) next.framing = { pending: true }
        else frame()
        attachItemList(next)
        next.follower.update(followNewNodes())
        engine.value = created
        emit('ready', exposed)
        // A layout that the app started on `ready` replaces the `layout` prop.
        if (!next.active) return
        const isTaken = isArranging(created)
        const arrange = () => {
          if (isTaken) return
          if (
            !preserve ||
            firstLayout ||
            settledLayout === null ||
            !isSameLayoutConfiguration(settledLayout.layout, currentLayout())
          )
            void runPropsLayout(next)
        }
        if (hasCards.value) {
          next.awaitCards = { frame, arrange }
          connectCards(next)
        } else arrange()
      } catch (error) {
        failed = current === null
        report(error, current)
      }
    }

    const api: Omit<GraphExpose<unknown, unknown>, 'engine'> = {
      getEngine: () => runtime?.engine ?? null,
      getViewport: () => runtime?.engine.getViewport() ?? null,
      setViewport(viewport) {
        if (runtime === null) return null
        const next = runtime.engine.setViewport(viewport)
        emit('viewportChange', next, 'app')
        return next
      },
      fitToView(options) {
        if (runtime === null) return null
        const current = runtime.engine
        const next =
          !options || options.extent === 'rendered' || options.nodeIds
            ? current.fitToView(options)
            : current.setViewport(
                fitBounds(
                  current.getViewport(),
                  runtime?.presentation.viewFilters === undefined
                    ? current.snapshot().bounds
                    : current.viewSnapshot().bounds,
                  options
                )
              )
        if (!options?.nodeIds) runtime.follower.resume()
        emit('viewportChange', next, 'app')
        return next
      },
      centerOnNode(nodeId, options = {}) {
        const current = runtime
        if (current === null) return false
        const node = current.engine
          .viewSnapshot()
          .nodes.find(({ key }) => key === String(nodeId))
        if (!node?.position) return false
        const { zoom = current.engine.getViewport().zoom, ...animation } =
          options
        const target = { center: node.position, zoom }
        if (!animation.durationMs)
          emit('viewportChange', current.engine.setViewport(target), 'app')
        else
          void current.engine
            .animateViewport(target, animation)
            .finished.then(({ status }) => {
              if (status === 'completed' && current.active)
                emit('viewportChange', current.engine.getViewport(), 'app')
            })
        return true
      },
      exportImage: (options) =>
        runtime && exportGraphImage(runtime.renderer, options),
      exportSvg: (options) =>
        runtime && exportGraphSvg(runtime.renderer, options),
      runLayout(options) {
        const current = runtime
        if (current === null) return Promise.resolve(null)
        const layout = currentLayout()
        return runGraphLayout(
          current.engine,
          layout,
          layout === undefined ? automaticOptions(options) : options
        ).then((result) => {
          if (layout === undefined && result) initialLayoutStarted = true
          if (current.active) positionMemory.capture(current.engine.snapshot())
          return result
        })
      },
      clearPositionMemory: () => positionMemory.clear(),
      render: () => runtime?.engine.render(),
      getSelection: () => runtime?.selection ?? createSelectionState(),
      setSelection(selection) {
        if (runtime === null) return createSelectionState(selection)
        return applySelection(runtime, selection, true)
      },
      clearSelection() {
        if (runtime === null) return createSelectionState()
        return applySelection(
          runtime,
          clearSelection(runtime.selection).state,
          true
        )
      }
    }
    // Raw, so that an app can keep the view in a deep `ref`.
    const exposed = markRaw({
      ...api,
      get engine() {
        return engine.value
      }
    }) as GraphExpose<unknown, unknown>
    expose(exposed)
    provide(graphViewKey, exposed)

    const touchAction = () =>
      graphTouchAction(resolveInteractionOptions(props.interactive))
    let fill: ParentFill | undefined
    onMounted(() => {
      // Before the engine mounts, so that it starts with the final size.
      if (host.value) {
        // A strict content security policy drops the style of server HTML.
        host.value.style.touchAction ||= touchAction()
        fill = fillParent(host.value)
      }
      start(false)
    })
    onUpdated(() => {
      fill?.update()
      sharedScroll?.sync()
    })
    onBeforeUnmount(() => {
      unmounted = true
      fill?.dispose()
      if (runtime !== null) retire(runtime, false)
    })

    watch(
      () => props.rendererFactory,
      () => {
        const keepSelection =
          props.graphUpdatePolicy === 'preserve' && lastGraph === shownGraph()
        if (runtime !== null) retire(runtime, false)
        start(keepSelection)
      }
    )

    watch(
      () => [
        shownGraph(),
        currentLayout(),
        props.theme,
        props.styleRules,
        props.viewFilters,
        props.viewProjection,
        props.groups
      ],
      () => {
        if (failed) start(false)
      }
    )

    watch(drawing, (next) => {
      const current = runtime
      if (current === null) return
      try {
        current.updateDrawing(next)
      } catch (error) {
        report(error, current)
      }
    })

    watch(theme, (theme) => {
      const current = runtime
      if (current === null) return
      try {
        if (current.engine.setTheme(theme) && current.layoutRun !== null) {
          // The pending run may have measured the old node sizes.
          cancelPropsLayout(current)
          void runPropsLayout(current)
        }
      } catch (error) {
        report(error, current)
      }
    })

    watch(
      () => {
        const { viewFilters, viewGroups } = presentationProps()
        return [
          styleRules.value,
          props.edgeAnchors,
          props.viewProjection,
          viewFilters,
          viewGroups
        ]
      },
      () => {
        // A new graph applies them itself, after the old one is gone.
        if (runtime !== null && handledGraph === shownGraph())
          updatePresentation(runtime, true)
      }
    )

    watch(
      () => [props.interactionStyles, props.interactionStyleMode] as const,
      ([styles, mode]) => {
        const current = runtime
        if (current === null) return
        try {
          current.engine.setInteractionStyles(styles ?? {}, mode)
        } catch (error) {
          report(error, current)
        }
      }
    )

    watch(
      () => [shownGraph(), currentLayout()] as const,
      ([graph, layout]) => {
        const current = runtime
        if (current === null) return
        const graphChanged = lastGraph !== graph
        const layoutChanged = !isSameLayoutConfiguration(current.layout, layout)
        try {
          let preserve = props.graphUpdatePolicy === 'preserve'
          if (layoutChanged) releaseView(current.engine)
          else if (graphChanged)
            preserve =
              startDataUpdate(current.engine, graph, props, layout != null) ===
              'places'
          if (current.layout !== layout) {
            current.layout = layout
            current.engine.setLayout(layout ?? undefined)
          }
          if (layoutChanged) cancelPropsLayout(current)
          handledGraph = graph
          if (!graphChanged) current.sourceUpdates?.discardPending()
          if (graphChanged && preserve)
            positionMemory.capture(current.engine.snapshot())
          const firstLayout =
            graphChanged &&
            preserve &&
            awaitsFirstLayout(positionMemory, graph, layout)
          if (graphChanged || (layoutChanged && !preserve))
            current.presentation = clearViewForGraph(
              current.engine,
              current.presentation,
              presentationProps(),
              graph
            )
          // A new layout starts from the source graph, like a new graph does. One
          // that animates starts from what is on the screen.
          const updated =
            graphChanged ||
            (layoutChanged && !preserve && !props.layoutOptions?.animate)
              ? current.sourceUpdates?.updateGraph(
                  graph,
                  preserve ? 'preserve' : 'replace'
                )
              : undefined
          const interruptsLayout =
            updated === 'applied' && current.layoutRun !== null
          // The new graph ends this run. That is not a failure to report.
          if (interruptsLayout) current.layoutRun = null
          if (updated === 'unchanged') {
            // The app may have changed the records themselves.
            current.engine.refreshStyles()
            current.engine.refreshView()
          }
          const runsLayout =
            layoutChanged ||
            interruptsLayout ||
            ((!preserve || firstLayout) && updated === 'applied')
          if (graphChanged || layoutChanged)
            updatePresentation(current, !runsLayout)
          // The positions of the old layout are no reason to keep them.
          const anew = layoutChanged && hasNoPlaces(graph)
          if (runsLayout) void runPropsLayout(current, false, false, anew)
        } catch (error) {
          report(error, current)
        }
      }
    )

    // A drawn frame also updates the highlight that follows the selection.
    watch(
      () => [props.highlightNeighbors, props.highlightNeighborsOn],
      () => runtime?.engine.invalidateRender()
    )

    watch(
      () => [
        [...(props.pinnedNodeIds ?? [])],
        props.pinOnDrag,
        typeof props.rerouteOnDrag === 'object'
          ? { ...props.rerouteOnDrag }
          : props.rerouteOnDrag,
        props.makeRoom,
        props.overview
      ],
      () => {
        try {
          pins.update(props)
        } catch (error) {
          report(error, runtime)
        }
      }
    )

    watch(followNewNodes, (options) => runtime?.follower.update(options))

    watch(
      () => resolveInteractionOptions(props.interactive).regionSelection,
      (regionSelection) => prepareInput({ regionSelection })
    )

    // These copies also notice when the app changes a reactive object in place.
    watch(
      () =>
        props.viewport && {
          ...props.viewport,
          ...(props.viewport.center && { center: { ...props.viewport.center } })
        },
      (viewport) => {
        const current = runtime
        if (current === null || viewport === undefined) return
        try {
          if (matchesViewportPatch(current.engine.getViewport(), viewport))
            return
          emit('viewportChange', current.engine.setViewport(viewport), 'app')
        } catch (error) {
          report(error, current)
        }
      }
    )

    watch(
      () => props.selection && createSelectionState(props.selection),
      (selection) => {
        if (runtime === null || selection === undefined) return
        applySelection(runtime, selection, false)
      }
    )

    watch(
      () => [props.itemList, props.interactive] as const,
      ([itemList]) => {
        const current = runtime
        if (current === null) return
        if (itemList === false) detachItemList(current)
        else if (current.itemList === null) attachItemList(current)
        else current.itemList.update(itemList)
      },
      // After the host has its new tab stop and role.
      { flush: 'post' }
    )

    const descriptionOptions = (): GraphDescriptionOptions => ({
      onError: warnOrEmit,
      ...(typeof props.description === 'object' && props.description)
    })
    let description: GraphDescriptionHandle | null = null
    watch(
      [engine, () => props.description !== false] as const,
      ([source, isOn], _previous, onCleanup) => {
        if (source === null || !isOn) return
        const attached = attachHiddenDescription(source, descriptionOptions())
        description = attached
        onCleanup(() => {
          description = null
          attached()
        })
      },
      { flush: 'post' }
    )
    watch(
      () => props.description,
      () => description?.update(descriptionOptions())
    )

    watch(
      () => createHighlightState(props.highlight),
      (highlight) => {
        const current = runtime
        if (current === null) return
        current.engine.setInteractionState(
          highlightToInteractionRenderState(
            highlight,
            current.engine.getInteractionState()
          )
        )
      }
    )

    watch(hasCards, () => {
      const current = runtime
      if (current === null) return
      current.disconnectCards?.()
      current.disconnectCards = undefined
      connectCards(current)
    })

    // After the highlight of the app, because the path of a row replaces it.
    watch(
      () => [
        props.selectedRow,
        createHighlightState(props.highlight),
        props.theme,
        props.interactive
      ],
      updateRows
    )

    return () => {
      const children = slots.default?.()
      const content = slots.node
      // An image cannot contain controls.
      const hasControls =
        children !== undefined ||
        content !== undefined ||
        ((Boolean(props.collapsible) || props.groups !== undefined) &&
          props.collapseControls)
      return h(
        'div',
        {
          ref: host,
          role: props.itemList === false && !hasControls ? 'img' : 'group',
          'aria-label': props.ariaLabel,
          // The item list is the tab stop. Apps with their own keys on the graph
          // pass `tabindex="0"`. focus() reaches the graph in every case. Without
          // the list, the menu keys still need a tab stop.
          tabindex:
            props.itemList === false && hasListener('onContextMenu') ? 0 : -1,
          style: {
            touchAction: touchAction()
          } satisfies StyleValue
        },
        content === undefined
          ? children
          : [
              h(NodeCards, {
                key: 'graphspotlight-node-cards',
                host: cardHost,
                groups: nodeCards.value,
                content
              }),
              children
            ]
      )
    }
  }
})

/** @experimental */
export type GraphInstance = InstanceType<typeof Graph> & GraphExpose

function groupOf(pick: object): { readonly groupId?: string } {
  const { provenance } = pick as { provenance?: ViewNodeProvenance }
  return provenance?.kind === 'group' ? { groupId: provenance.groupId } : {}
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

/** Preserve keeps positions. A graph without any still needs its first layout. */
function awaitsFirstLayout(
  memory: GraphPositionMemory,
  graph: AnyGraph,
  layout: unknown
): boolean {
  return layout !== null && memory.size === 0 && hasNoPlaces(graph)
}
