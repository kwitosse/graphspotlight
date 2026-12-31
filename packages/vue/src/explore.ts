import {
  getCurrentInstance,
  h,
  isVNode,
  render,
  shallowRef,
  toRaw,
  type Slots,
  type StyleValue,
  type VNode,
  type VNodeRef
} from 'vue'
import {
  attachGraphAnalysis,
  attachGraphChanges,
  attachGraphContextMenu,
  attachGraphDescription,
  attachGraphDetails,
  attachGraphExpand,
  attachGraphFilter,
  attachGraphGrid,
  attachGraphGroupPicker,
  attachGraphHiddenNote,
  attachGraphHistory,
  attachGraphLayoutPicker,
  attachGraphLoading,
  attachGraphMergedEdges,
  attachGraphNeighborhood,
  attachGraphNotes,
  attachGraphPathFinder,
  attachGraphPatternFinder,
  attachGraphPopover,
  attachGraphSavedViews,
  attachGraphSearch,
  attachGraphStylePicker,
  attachGraphTable,
  attachGraphToolbar,
  type GraphAnalysisHandle,
  type GraphAnalysisOptions,
  type GraphChangesHandle,
  type GraphChangesOptions,
  type GraphContextMenuHandle,
  type GraphContextMenuOptions,
  type GraphDescriptionOptions,
  type GraphDetailsOptions,
  type GraphExpandHandle,
  type GraphExpandOptions,
  type GraphFilterHandle,
  type GraphFilterOptions,
  type GraphGridOptions,
  type GraphGroupPickerHandle,
  type GraphGroupPickerOptions,
  type GraphHiddenNoteOptions,
  type GraphHistoryOptions,
  type GraphItem,
  type GraphLayoutPickerHandle,
  type GraphLayoutPickerOptions,
  type GraphLoadingOptions,
  type GraphMenuTarget,
  type GraphMergedEdgesHandle,
  type GraphMergedEdgesOptions,
  type GraphNeighborhoodOptions,
  type GraphNotesHandle,
  type GraphNotesOptions,
  type GraphPathFinderHandle,
  type GraphPathFinderOptions,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions,
  type GraphPopoverOptions,
  type GraphSavedViewsHandle,
  type GraphSavedViewsOptions,
  type GraphSearchControlOptions,
  type GraphSearchHandle,
  type GraphStylePickerHandle,
  type GraphStylePickerOptions,
  type GraphTableOptions,
  type GraphToolbarOptions,
  type GraphMenuEntry as EngineMenuEntry,
  type GraphMenuItem as EngineMenuItem,
  type GraphSubmenu as EngineSubmenu
} from '@graphspotlight/engine'
import {
  idleAnalysis,
  idleChanges,
  idleContextMenu,
  idleExpand,
  idleFilter,
  idleGroupPicker,
  idleHistory,
  idleLayoutPicker,
  idleMergedEdges,
  idleNotes,
  idlePathFinder,
  idlePatternFinder,
  idleSavedViews,
  idleSearch,
  idleStylePicker,
  isEmptyElement,
  mapMenuEntries,
  PANEL_MAX_HEIGHT,
  type ControlMethods,
  type HistoryMethods
} from '@graphspotlight/engine/internal'

import {
  besideGraph,
  defineControl,
  hiddenAtFirst,
  inCorner,
  inGraph,
  required,
  type Any,
  type Engine,
  type PlacedProps,
  type ViewProps
} from './control.js'

type Item = GraphItem<Any, Any>

/** @experimental */
export type GraphSearchExpose = ControlMethods<GraphSearchHandle>

/**
 * A search field for the graph. Arrow keys and Enter, or a click, choose a
 * result. The graph then selects it and moves to it. Put it in the slot of
 * `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphSearch = /* @__PURE__ */ defineControl<
  GraphSearchControlOptions<Any, Any>,
  PlacedProps,
  GraphSearchExpose
>({
  name: 'GraphSearch',
  idle: idleSearch,
  attach: attachGraphSearch,
  props: { position: String },
  options: {
    searchText: Function,
    edges: Boolean,
    maxResults: Number,
    zoom: Number,
    openGroups: Boolean,
    labels: Object,
    onResult: 'event'
  },
  view: inCorner('top-left')
})

/** @experimental */
export type GraphFilterExpose = ControlMethods<GraphFilterHandle>

/**
 * A button that opens lists of the values in your data. Switching a value off
 * hides its nodes or edges, and the others keep their places. Put it in the
 * slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphFilter = /* @__PURE__ */ defineControl<
  GraphFilterOptions<Any, Any>,
  PlacedProps,
  GraphFilterExpose
>({
  name: 'GraphFilter',
  idle: idleFilter,
  attach: attachGraphFilter,
  props: { position: String },
  options: {
    facets: required(Array),
    defaultHidden: Object,
    defaultRanges: Object,
    others: String,
    hideUnconnected: Boolean,
    defaultOpen: Boolean,
    labels: Object,
    onHiddenChange: 'event',
    onRangesChange: 'event'
  },
  view: inCorner('top-right')
})

/** @experimental */
export type GraphStylePickerExpose = ControlMethods<GraphStylePickerHandle>

/**
 * Two menus with which people choose what the colors and sizes in the graph
 * show, each with its legend. Put it in the slot of `Graph`. Works with every
 * renderer.
 *
 * @experimental
 */
export const GraphStylePicker = /* @__PURE__ */ defineControl<
  GraphStylePickerOptions<Any, Any>,
  PlacedProps,
  GraphStylePickerExpose
>({
  name: 'GraphStylePicker',
  idle: idleStylePicker,
  attach: attachGraphStylePicker,
  props: { position: String },
  options: {
    fields: required(Array),
    connections: Boolean,
    defaultColorBy: String,
    defaultSizeBy: String,
    colors: Array,
    gradient: Array,
    labels: Object,
    onChoiceChange: 'event'
  },
  // A long legend scrolls inside the graph.
  view: inCorner('top-right', `display:flex;max-height:${PANEL_MAX_HEIGHT}`)
})

/** @experimental */
export type GraphGroupPickerExpose = ControlMethods<GraphGroupPickerHandle>

/**
 * A menu with which people group the nodes by a field of your data, and by a
 * second one inside of the first. `None` brings the graph back as it was. Add
 * `getGroupMenuItems` to a `GraphContextMenu` for groups from a selection. Put
 * it in the slot of `Graph`. Needs the Canvas renderer.
 *
 * @experimental
 */
export const GraphGroupPicker = /* @__PURE__ */ defineControl<
  GraphGroupPickerOptions<Any>,
  PlacedProps,
  GraphGroupPickerExpose
>({
  name: 'GraphGroupPicker',
  idle: idleGroupPicker,
  attach: attachGraphGroupPicker,
  props: { position: String },
  options: {
    fields: required(Array),
    defaultGrouping: Object,
    labels: Object,
    onGroupingChange: 'event'
  },
  view: inCorner('top-left')
})

/**
 * Tells how many items `hideItems` and `showOnlyItems` have hidden, with buttons
 * to undo and to show all. Without hidden items, it is not visible. Put it in
 * the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphHiddenNote = /* @__PURE__ */ defineControl<
  GraphHiddenNoteOptions,
  PlacedProps<'bottom'>
>({
  name: 'GraphHiddenNote',
  attach: attachGraphHiddenNote,
  props: { position: String },
  options: {
    filtered: Boolean,
    labels: Object,
    onHiddenItemsChange: 'event'
  },
  view: inCorner('bottom', 'z-index:100')
})

/** @experimental */
export type GraphPathFinderExpose = ControlMethods<GraphPathFinderHandle>

/**
 * A button that finds the paths between two nodes. People choose both by a click
 * in the graph or by name, and go through the alternatives. The graph fades
 * everything else. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphPathFinder = /* @__PURE__ */ defineControl<
  GraphPathFinderOptions<Any>,
  PlacedProps,
  GraphPathFinderExpose
>({
  name: 'GraphPathFinder',
  idle: idlePathFinder,
  attach: attachGraphPathFinder,
  props: { position: String },
  options: {
    sourceId: [String, Number, null],
    targetId: [String, Number, null],
    moreIds: Array,
    connect: Function,
    direction: String,
    weight: Function,
    formatWeight: Function,
    maxSteps: Number,
    maxPaths: Number,
    fitToView: Boolean,
    openGroups: Boolean,
    defaultOpen: Boolean,
    labels: Object,
    onPathChange: 'event'
  },
  view: inCorner('top-left')
})

/** @experimental */
export type GraphPatternFinderExpose = ControlMethods<GraphPatternFinderHandle>

/**
 * A button that finds all places with the same structure. People select a few
 * nodes, choose what has to be equal, and go through the places. They can also
 * search for shapes such as triangles. Put it inside `Graph`. Works with every
 * renderer.
 *
 * @experimental
 */
export const GraphPatternFinder = /* @__PURE__ */ defineControl<
  GraphPatternFinderOptions<Any, Any>,
  PlacedProps,
  GraphPatternFinderExpose
>({
  name: 'GraphPatternFinder',
  idle: idlePatternFinder,
  attach: attachGraphPatternFinder,
  props: { position: String },
  options: {
    find: required(Function),
    shapes: Array,
    fields: Array,
    defaultFields: Array,
    maxMatches: Number,
    fitToView: Boolean,
    openGroups: Boolean,
    defaultOpen: Boolean,
    labels: Object,
    onMatchChange: 'event'
  },
  view: inCorner('top-left')
})

/** @experimental */
export type GraphChangesExpose = ControlMethods<GraphChangesHandle>

/**
 * Shows what differs between an earlier version and the graph. New, removed and
 * changed items get a color and a sign, and removed ones appear pale at their old
 * place, without entering the data. A list names the old and the new values, and
 * a switch goes back to either version. Put it in the slot of `Graph`. Works with every
 * renderer.
 *
 * @experimental
 */
export const GraphChanges = /* @__PURE__ */ defineControl<
  GraphChangesOptions<Any, Any>,
  PlacedProps,
  GraphChangesExpose
>({
  name: 'GraphChanges',
  idle: idleChanges,
  attach: attachGraphChanges,
  props: { position: String },
  options: {
    before: [Object, null],
    defaultVersion: String,
    defaultUnchanged: String,
    openGroups: Boolean,
    defaultOpen: Boolean,
    fields: Function,
    formatValue: Function,
    labels: Object,
    onChangesChange: 'event'
  },
  view: inCorner('top-left')
})

/** @experimental */
export type GraphNotesExpose = ControlMethods<GraphNotesHandle>

/**
 * Notes on the graph, and a list of all of them. People filter the notes by type
 * and state, sort them, go to their place, write new ones and mark them as done.
 * A press on a note in the graph shrinks it to a badge with its number. Put it
 * in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphNotes = /* @__PURE__ */ defineControl<
  GraphNotesOptions,
  PlacedProps,
  GraphNotesExpose
>({
  name: 'GraphNotes',
  idle: idleNotes,
  attach: attachGraphNotes,
  props: { position: String },
  options: {
    notes: required(Object),
    types: Array,
    author: String,
    readOnly: Boolean,
    defaultOpen: Boolean,
    defaultState: String,
    defaultSort: String,
    openGroups: Boolean,
    formatTime: Function,
    layer: Object,
    labels: Object
  },
  view: (props) => ({
    // A reactive copy would not be the same object.
    adapt: (options) => ({
      ...options,
      notes: toRaw(options.notes),
      layer: options.layer && toRaw(options.layer)
    }),
    ...inCorner('top-left')(props)
  })
})

/** @experimental */
export type GraphLayoutPickerExpose = ControlMethods<GraphLayoutPickerHandle>

/**
 * A list of layouts from which people choose how the graph is arranged, such as
 * from top to bottom or in rings around the selected node. Nodes move to their
 * new places, and `Original` brings back how the graph looked before. New data
 * keeps the chosen layout. Each layout only loads when someone chooses it. Put it
 * in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphLayoutPicker = /* @__PURE__ */ defineControl<
  GraphLayoutPickerOptions<Any, Any>,
  PlacedProps,
  GraphLayoutPickerExpose
>({
  name: 'GraphLayoutPicker',
  idle: idleLayoutPicker,
  attach: attachGraphLayoutPicker,
  props: { position: String },
  options: {
    layouts: Array,
    defaultChoice: String,
    defaultOpen: Boolean,
    layoutOptions: Object,
    labels: Object,
    onChoiceChange: 'event'
  },
  view: inCorner('top-left')
})

/** @experimental */
export type GraphSavedViewsExpose = ControlMethods<GraphSavedViewsHandle>

/**
 * A list of views that people save under a name and open again: closed groups,
 * filters, hidden items, the selection, the places of the nodes and the camera.
 * Your app stores them on `viewsChange`. Put it in the slot of `Graph`. Works
 * with every renderer.
 *
 * @experimental
 */
export const GraphSavedViews = /* @__PURE__ */ defineControl<
  GraphSavedViewsOptions,
  PlacedProps,
  GraphSavedViewsExpose
>({
  name: 'GraphSavedViews',
  idle: idleSavedViews,
  attach: attachGraphSavedViews,
  props: { position: String },
  options: {
    defaultViews: Array,
    defaultViewId: String,
    defaultOpen: Boolean,
    readOnly: Boolean,
    positions: Boolean,
    labels: Object,
    onViewsChange: 'event'
  },
  view: inCorner('top-left')
})

/** @experimental */
export type GraphHistoryExpose = HistoryMethods

/**
 * Buttons that go back and forward through what a person did with the graph:
 * opened groups, filters, a neighborhood, a path, hidden items, selections and
 * moves of the camera. A list names every step. It is independent of the undo of
 * an editor. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphHistory = /* @__PURE__ */ defineControl<
  GraphHistoryOptions,
  PlacedProps<'top'>,
  GraphHistoryExpose
>({
  name: 'GraphHistory',
  idle: idleHistory,
  attach: attachGraphHistory,
  props: { position: String },
  options: {
    parts: Array,
    maxSteps: Number,
    keys: Boolean,
    defaultState: Object,
    labels: Object,
    onHistoryChange: 'event'
  },
  view: inCorner('top')
})

/**
 * Shows the description of the graph in words to everyone. Without it, the graph
 * gives the same text to screen readers only. It follows filters and groups. Put
 * it in the slot of `Graph`, or below the graph with `view`. Works with every renderer.
 *
 * @experimental
 */
export const GraphDescription = /* @__PURE__ */ defineControl<
  GraphDescriptionOptions,
  PlacedProps
>({
  name: 'GraphDescription',
  attach: attachGraphDescription,
  props: { position: String },
  options: {
    text: Function
  },
  view: inCorner('bottom-left', 'z-index:100')
})

/** @experimental */
export type GraphAnalysisExpose = ControlMethods<GraphAnalysisHandle>

/**
 * A menu of questions about the graph, such as which nodes connect the others.
 * The answer colors or sizes the graph, with a legend, one sentence that explains
 * it, and a list that leads to the first ten. It counts only what filters leave
 * visible. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphAnalysis = /* @__PURE__ */ defineControl<
  GraphAnalysisOptions<Any, Any>,
  PlacedProps,
  GraphAnalysisExpose
>({
  name: 'GraphAnalysis',
  idle: idleAnalysis,
  attach: attachGraphAnalysis,
  props: { position: String },
  options: {
    questions: required(Array),
    defaultQuestion: String,
    zoom: Number,
    openGroups: Boolean,
    labels: Object,
    onAnswerChange: 'event'
  },
  // A long answer scrolls. The buttons in the other corners stay free.
  view: inCorner(
    'top-left',
    'display:flex;max-height:max(50%, 100% - 160px);max-width:calc(100% - 108px)'
  )
})

/** @experimental */
export type GraphExpandExpose = ControlMethods<GraphExpandHandle>

/**
 * Lets people grow the graph: a button on a node, or a double click, loads its
 * neighbors, shows them beside it and closes them again. Everything else keeps
 * its place. Put it in the slot of `Graph`. The buttons need the Canvas or WebGL renderer.
 *
 * @experimental
 */
export const GraphExpand = /* @__PURE__ */ defineControl<
  GraphExpandOptions<Any, Any>,
  object,
  GraphExpandExpose
>({
  name: 'GraphExpand',
  idle: idleExpand,
  attach: (_element, engine, options) => attachGraphExpand(engine, options),
  options: {
    load: required(Function),
    neighborCount: Function,
    pageSize: Number,
    buttons: String,
    doubleClick: Boolean,
    fitToView: Boolean,
    makeRoom: Boolean,
    defaultOpened: Array,
    labels: Object,
    onOpenedChange: 'event'
  },
  view: inGraph
})

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and the camera returns when it ends.
 * Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphNeighborhood =
  /* @__PURE__ */ defineControl<GraphNeighborhoodOptions>({
    name: 'GraphNeighborhood',
    attach: (_element, engine, options) =>
      attachGraphNeighborhood(engine, options),
    options: {
      nodeId: [String, Number, null],
      steps: Number,
      direction: String,
      others: String,
      fitToView: Boolean,
      onFocusChange: 'event'
    },
    view: inGraph
  })

/**
 * A grid of dots or lines behind the graph. It moves and scales with the camera
 * and stays calm while people zoom. Exports leave it out unless they get
 * `backdrop: true`. Put it in the slot of `Graph`. Works with Canvas and WebGL.
 *
 * @experimental
 */
export const GraphGrid = /* @__PURE__ */ defineControl<GraphGridOptions>({
  name: 'GraphGrid',
  attach: (_element, engine, options) => attachGraphGrid(engine, options),
  options: {
    pattern: String,
    size: [Number, Object],
    color: String,
    opacity: Number,
    thickness: Number
  },
  view: inGraph
})

/** @experimental */
export type GraphMergedEdgesExpose = ControlMethods<GraphMergedEdgesHandle>

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number. A double click shows each of them. Your graph
 * stays as it is. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphMergedEdges = /* @__PURE__ */ defineControl<
  GraphMergedEdgesOptions<Any>,
  object,
  GraphMergedEdgesExpose
>({
  name: 'GraphMergedEdges',
  idle: idleMergedEdges,
  attach: (_element, engine, options) =>
    attachGraphMergedEdges(engine, options),
  options: {
    by: Function,
    amount: Function,
    label: [Function, Boolean],
    data: Function,
    bothWays: Boolean,
    minEdges: Number,
    showAmount: Boolean,
    doubleClick: Boolean,
    defaultOpened: Array,
    onOpenedChange: 'event'
  },
  view: inGraph
})

/**
 * A table of the nodes and edges, for a place next to `Graph`. It lists what the
 * graph shows, and both share the selection. People sort by a column, move the
 * camera with a double click, and copy the rows or save them as CSV. It fills
 * its parent. Works with every renderer.
 *
 * @experimental
 */
export const GraphTable = /* @__PURE__ */ defineControl<
  GraphTableOptions<Any, Any>
>({
  name: 'GraphTable',
  attach: attachGraphTable,
  options: {
    nodeColumns: [Array, Boolean],
    edgeColumns: [Array, Boolean],
    defaultItems: String,
    defaultSort: Object,
    zoom: Number,
    openGroups: Boolean,
    fileName: String,
    labels: Object
  },
  view: besideGraph
})

/**
 * Like the entry of the engine. `icon` also takes a rendered component, such as
 * `h(Bin)`.
 *
 * @experimental
 */
export interface GraphMenuItem extends Omit<EngineMenuItem, 'icon'> {
  readonly icon?: EngineMenuItem['icon'] | VNode
}

/**
 * An entry that opens more entries. A function loads them when it opens.
 *
 * @experimental
 */
export interface GraphSubmenu extends Omit<EngineSubmenu, 'icon' | 'items'> {
  readonly icon?: EngineMenuItem['icon'] | VNode
  readonly items:
    | readonly GraphMenuEntry[]
    | (() => readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>)
}

/**
 * `separator` draws a line. Empty entries are left out.
 *
 * @experimental
 */
export type GraphMenuEntry =
  GraphMenuItem | GraphSubmenu | 'separator' | false | null | undefined

/** @experimental */
export type GraphContextMenuExpose = ControlMethods<GraphContextMenuHandle>

/** Lets the engine show a component as the icon of an entry. */
const withIcon = (
  item: GraphMenuItem | GraphSubmenu
): GraphMenuItem | GraphSubmenu => {
  const { icon } = item
  if (!isVNode(icon)) return item
  return {
    ...item,
    icon(place: HTMLElement) {
      render(icon, place)
      return () => render(null, place)
    }
  }
}

type MenuOptions = Omit<GraphContextMenuOptions<Any, Any>, 'items'> & {
  /**
   * The entries for a node, an edge or the background. Without entries, the
   * browser shows its own menu. A promise shows a sign until they are there. A
   * key press in the graph also calls it, to find the `shortcut` of an entry.
   */
  readonly items?: (
    target: GraphMenuTarget<Any, Any>,
    engine: Engine
  ) => readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>
}

/**
 * Opens your entries on a right click, a long press, the menu key or Shift+F10.
 * Entries can have an icon, a shortcut, a check mark and a submenu. The slot shows
 * your own content above them. Put it in the slot of `Graph`. Use either this or
 * the `contextMenu` event.
 *
 * @experimental
 */
export const GraphContextMenu = /* @__PURE__ */ defineControl<
  GraphContextMenuOptions<Any, Any>,
  object,
  GraphContextMenuExpose,
  { default: { target: GraphMenuTarget<Any, Any>; close: () => void } },
  MenuOptions
>({
  name: 'GraphContextMenu',
  idle: idleContextMenu,
  attach: (_element, engine, options) =>
    attachGraphContextMenu(engine, options),
  options: {
    items: Function,
    content: 'slot',
    labels: Object,
    onOpenChange: 'event'
  },
  view(_props, slots, { close }) {
    const instance = getCurrentInstance()!
    const target = shallowRef<GraphMenuTarget<Any, Any> | null>(null)
    const content = shallowRef<HTMLElement | null>(null)
    const draw = (next: GraphMenuTarget<Any, Any>) => {
      target.value = next
      // The menu needs to know at once whether there is any content.
      instance.update()
      if (content.value && !isEmptyElement(content.value)) return content.value
      target.value = null
      return null
    }
    return {
      adapt: ({ items, onOpenChange, ...options }) => ({
        ...options,
        items:
          items &&
          ((item, engine) => mapMenuEntries(items(item, engine), withIcon)),
        content: slots.default && draw,
        onOpenChange(next) {
          if (next === null) target.value = null
          onOpenChange?.(next)
        }
      }),
      // The menu takes the inner element in while it is open.
      render: (host) =>
        h('div', { ref: host, hidden: true }, [
          h(
            'div',
            { ref: content },
            target.value ? slots.default?.({ target: target.value, close }) : []
          )
        ])
    }
  }
})

/** Shows the slot for the item that the control reports. */
function forItem<
  Options extends {
    readonly fields?: boolean
    onItemChange?(item: Item | null): void
  }
>(slots: Slots, around: (panel: VNode, props: ViewProps) => VNode) {
  const item = shallowRef<Item | null>(null)
  return {
    adapt: (options: Options): Options => ({
      ...options,
      fields: options.fields ?? slots.default === undefined,
      onItemChange(next: Item | null) {
        item.value = next
        options.onItemChange?.(next)
      }
    }),
    render: (host: VNodeRef, props: ViewProps) =>
      around(
        hiddenAtFirst(host, [
          h('div', item.value ? slots.default?.({ item: item.value }) : [])
        ]),
        props
      )
  }
}

const DETAILS_STYLE: StyleValue = {
  position: 'absolute',
  inset: '12px 12px calc(12px + var(--graphspotlight-bottom, 0px))',
  // Above the other controls. Only the panel itself takes the pointer.
  zIndex: 101,
  display: 'flex',
  pointerEvents: 'none'
}

/**
 * A panel for the selected node or edge, with its data and its neighbors. It
 * closes with the selection. On phones it sits along the bottom. Its slot
 * receives `item` and replaces the list of the data. Put it in the slot of
 * `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphDetails = /* @__PURE__ */ defineControl<
  GraphDetailsOptions<Any, Any>,
  object,
  object,
  { default: { item: Item } }
>({
  name: 'GraphDetails',
  attach: attachGraphDetails,
  options: {
    position: String,
    fields: Boolean,
    connections: Boolean,
    openGroups: Boolean,
    labels: Object,
    onItemChange: 'event'
  },
  view: (_props, slots) =>
    forItem(slots, (panel, { view }) =>
      h('div', { style: view === undefined ? DETAILS_STYLE : undefined }, panel)
    )
})

/**
 * A popover at the selected node or edge, or at the one that `nodeId` or
 * `edgeId` names. It follows its item when the camera or the node moves, and
 * stays inside the graph. Its slot receives `item` and replaces the list of the
 * data. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphPopover = /* @__PURE__ */ defineControl<
  GraphPopoverOptions<Any, Any>,
  object,
  object,
  { default: { item: Item } }
>({
  name: 'GraphPopover',
  attach: attachGraphPopover,
  options: {
    nodeId: [String, Number, null],
    edgeId: [String, Number, null],
    side: String,
    header: Boolean,
    fields: Boolean,
    labels: Object,
    onClose: 'event',
    onItemChange: 'event'
  },
  view: (_props, slots) => forItem(slots, (panel) => h('div', [panel]))
})

type ToolbarOptions = Omit<GraphToolbarOptions<Any, Any>, 'items'> & {
  /**
   * The buttons for these items, with the same entries as in a context menu. An
   * entry with an icon shows only the icon and tells its label on hover and
   * focus. An entry with `items` opens a menu.
   */
  readonly items?: (
    items: readonly Item[],
    engine: Engine
  ) => readonly GraphMenuEntry[]
}

/**
 * A toolbar at everything that is selected, or at the items that `nodeIds` and
 * `edgeIds` name. It takes the same entries as `GraphContextMenu`, follows its
 * items, and stays inside the graph. Alt+F10 leads from the graph to it. The slot
 * gets `items` and comes before the buttons. Put it inside `Graph`. Works with
 * every renderer.
 */
export const GraphToolbar = /* @__PURE__ */ defineControl<
  GraphToolbarOptions<Any, Any>,
  object,
  object,
  { default: { items: readonly Item[] } },
  ToolbarOptions
>({
  name: 'GraphToolbar',
  attach: attachGraphToolbar,
  options: {
    items: Function,
    nodeIds: Array,
    edgeIds: Array,
    side: String,
    labels: Object,
    onItemsChange: 'event'
  },
  view(_props, slots) {
    const shown = shallowRef<readonly Item[]>([])
    return {
      adapt: ({ items, onItemsChange, ...options }) => ({
        ...options,
        items:
          items &&
          ((selected, engine) =>
            mapMenuEntries(items(selected, engine), withIcon)),
        onItemsChange(next) {
          shown.value = next
          onItemsChange?.(next)
        }
      }),
      render: (host) =>
        h('div', [
          hiddenAtFirst(host, [
            h(
              'div',
              { style: 'display:contents' },
              shown.value.length > 0
                ? slots.default?.({ items: shown.value })
                : []
            )
          ])
        ])
    }
  }
})

/**
 * Tells people that the graph is on its way while its first layout runs. It
 * appears after a short delay, and only while there is nothing else to see. Its
 * slot replaces the sign and the text. Put it in the slot of `Graph`. Works with
 * every renderer.
 *
 * @experimental
 */
export const GraphLoading = /* @__PURE__ */ defineControl<GraphLoadingOptions>({
  name: 'GraphLoading',
  attach: attachGraphLoading,
  options: { delayMs: Number, cancelAfterMs: Number, labels: Object },
  view: (_props, slots) => ({
    render: (host) =>
      h('div', [
        h('div', { ref: host, style: 'visibility:hidden' }, slots.default?.())
      ])
  })
})
