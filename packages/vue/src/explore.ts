import {
  computed,
  defineComponent,
  h,
  getCurrentInstance,
  isVNode,
  render,
  shallowRef,
  watch,
  type PropType,
  type ShallowRef,
  toRaw,
  type StyleValue,
  type VNode
} from 'vue'
import {
  attachGraphChanges,
  attachGraphAnalysis,
  attachGraphContextMenu,
  attachGraphDescription,
  attachGraphDetails,
  attachGraphExpand,
  attachGraphFilter,
  attachGraphGrid,
  attachGraphGroupPicker,
  attachGraphHiddenNote,
  attachGraphHistory,
  attachGraphLoading,
  attachGraphLayoutPicker,
  attachGraphMergedEdges,
  attachGraphNeighborhood,
  attachGraphNotes,
  attachGraphSavedViews,
  attachGraphPathFinder,
  attachGraphPatternFinder,
  attachGraphPopover,
  attachGraphSearch,
  attachGraphStylePicker,
  attachGraphTable,
  attachGraphToolbar,
  type GraphContextMenuHandle,
  type GraphChangeSet,
  type GraphChangesHandle,
  type GraphChangesOptions,
  type GraphChangesTexts,
  type GraphChangesVersion,
  type GraphAnalysisChange,
  type GraphAnalysisHandle,
  type GraphAnalysisOptions,
  type GraphAnalysisTexts,
  type GraphContextMenuOptions,
  type GraphContextMenuTexts,
  type GraphDescriptionOptions,
  type GraphDetailsOptions,
  type GraphDetailsPosition,
  type GraphDetailsTexts,
  type GraphExpandHandle,
  type GraphExpandOptions,
  type GraphExpandTexts,
  type GraphEngine,
  type GraphFilterHandle,
  type GraphFilterHidden,
  type GraphFilterOptions,
  type GraphFilterRanges,
  type GraphFilterTexts,
  type GraphGridOptions,
  type GraphGroupingChoice,
  type GraphGroupPickerHandle,
  type GraphGroupPickerOptions,
  type GraphGroupPickerTexts,
  type GraphHiddenItems,
  type GraphHiddenNoteOptions,
  type GraphHiddenNoteTexts,
  type GraphHistoryHandle,
  type GraphHistoryOptions,
  type GraphHistoryPart,
  type GraphHistoryState,
  type GraphHistoryTexts,
  type GraphItem,
  type GraphLoadingOptions,
  type GraphLoadingTexts,
  type GraphMenuEntry as EngineMenuEntry,
  type GraphMenuItem as EngineMenuItem,
  type GraphMenuTarget,
  type GraphNeighborhoodDirection,
  type GraphNeighborhoodFocus,
  type GraphMergedEdgesHandle,
  type GraphMergedEdgesOptions,
  type GraphNeighborhoodOptions,
  type GraphPathFinderChange,
  type GraphPathFinderHandle,
  type GraphNamedView,
  type GraphNotesHandle,
  type GraphNotesOptions,
  type GraphLayoutPickerHandle,
  type GraphLayoutPickerOptions,
  type GraphLayoutPickerTexts,
  type GraphSavedViewsHandle,
  type GraphSavedViewsOptions,
  type GraphSavedViewsTexts,
  type GraphPathFinderOptions,
  type GraphPathFinderTexts,
  type GraphPatternFinderChange,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions,
  type GraphPatternFinderTarget,
  type GraphPatternFinderTexts,
  type GraphPopoverOptions,
  type GraphPopoverSide,
  type GraphPopoverTexts,
  type GraphSearchControlOptions,
  type GraphSearchHandle,
  type GraphSearchTexts,
  type GraphStyleChoice,
  type GraphStylePickerHandle,
  type GraphStylePickerOptions,
  type GraphStylePickerTexts,
  type GraphSubmenu as EngineSubmenu,
  type GraphSummary,
  type GraphTableOptions,
  type GraphTableSort,
  type GraphTableTexts,
  type GraphToolbarOptions,
  type GraphToolbarTexts
} from '@graphspotlight/engine'
import {
  isEmptyElement,
  LIST_PANEL_Z_INDEX,
  mapMenuEntries,
  NO_GROUPING,
  PANEL_MAX_HEIGHT
} from '@graphspotlight/engine/internal'
import type { GraphId } from '@graphspotlight/core'
import type {
  GraphAnnotationAnchor,
  GraphAnnotations,
  GraphItemRef
} from '@graphspotlight/renderer'

import { GraphPanel, type GraphPanelPosition } from './controls.js'
import type { GraphExpose } from './graph.js'
import { graphHosts, useGraphView } from './view.js'

/* eslint-disable @typescript-eslint/no-explicit-any -- Vue components are not generic at runtime. */
type Engine = GraphEngine<any, any>
type Item = GraphItem<any, any>
type SearchOptions = GraphSearchControlOptions<any, any>
type FilterOptions = GraphFilterOptions<any, any>
type PickerOptions = GraphStylePickerOptions<any, any>
type LayoutOptions = GraphLayoutPickerOptions<any, any>
type GroupOptions = GraphGroupPickerOptions<any>
type DetailsOptions = GraphDetailsOptions<any, any>
type MenuOptions = GraphContextMenuOptions<any, any>
type MenuTarget = GraphMenuTarget<any, any>
type ExpandOptions = GraphExpandOptions<any, any>
type MergeOptions = GraphMergedEdgesOptions<any>
type PopoverOptions = GraphPopoverOptions<any, any>
type ChangesOptions = GraphChangesOptions<any, any>
type PathOptions = GraphPathFinderOptions<any>
type PatternOptions = GraphPatternFinderOptions<any, any>
type TableOptions = GraphTableOptions<any, any>
type ToolbarOptions = GraphToolbarOptions<any, any>
type AnalysisOptions = GraphAnalysisOptions<any, any>

export const viewProp = {
  /**
   * Only needed outside `Graph`: the view from its `ready` event. The control
   * then stays where you put it.
   */
  view: { type: Object as PropType<GraphExpose<any, any> | null> }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface Handle<Options> {
  (): void
  update(options: Options): void
}

/** Connects a control of the engine with the lifetime of a component. */
export function useControl<Options, Attached extends Handle<Options>>(
  props: { readonly view?: GraphExpose | null },
  options: () => Options,
  attach: (
    engine: Engine,
    options: Options,
    element: HTMLElement
  ) => Attached | undefined
): {
  readonly host: ShallowRef<HTMLElement | null>
  readonly current: () => Attached | null
} {
  const surrounding = useGraphView()
  const engine = computed(() => (props.view ?? surrounding)?.engine ?? null)
  const host = shallowRef<HTMLElement | null>(null)
  let handle: Attached | null = null
  const graph = () => (engine.value ? graphHosts.get(engine.value) : undefined)
  const connected = (): Options => ({
    ...options(),
    onViewportChange: (viewport: Parameters<typeof reportMove>[0]) =>
      reportMove(viewport),
    onSelectionChange: (selection: Parameters<typeof reportSelection>[0]) =>
      reportSelection(selection),
    onError: (error: unknown) => graph()?.onError(error)
  })
  type Host = NonNullable<ReturnType<typeof graph>>
  const reportMove: Host['onViewportChange'] = (viewport) =>
    graph()?.onViewportChange(viewport)
  const reportSelection: Host['onSelectionChange'] = (selection) =>
    graph()?.onSelectionChange(selection)
  watch(
    [host, engine],
    ([element, source], _previous, onCleanup) => {
      if (element === null || source === null) return
      try {
        const attached = attach(source, connected(), element)
        if (!attached) return
        handle = attached
        onCleanup(() => {
          handle = null
          attached()
        })
      } catch (error) {
        graph()?.onError(error)
      }
    },
    { flush: 'post' }
  )
  watch(options, () => handle?.update(connected()))
  return { host, current: () => handle }
}

type Placement = GraphPanelPosition | 'static'

/** The middle of an edge, for a panel in its left corner. */
const CENTERED = 'right:12px;width:fit-content;margin:0 auto'

/** An element for the engine to fill, in a corner of the graph. */
function placed(
  host: ShallowRef<HTMLElement | null>,
  position: Placement,
  view: unknown,
  style = `z-index:${LIST_PANEL_Z_INDEX}`
) {
  const content = () => h('div', { ref: host })
  return position === 'static' || view !== undefined
    ? h('div', content())
    : // An open list covers the details.
      h(GraphPanel, { position, style }, content)
}

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphSearchExpose {
  /** Moves the keyboard focus into the field, for example for a shortcut. */
  focus(): void
}

/**
 * A search field for the graph. Arrow keys and Enter, or a click, choose a
 * result. The graph then selects it and moves to it. Put it in the slot of
 * `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphSearch = /* @__PURE__ */ defineComponent({
  name: 'GraphSearch',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /**
     * More text that finds an item, besides its label and ID. Defaults to the
     * texts and numbers in `data`.
     */
    searchText: { type: Function as PropType<SearchOptions['searchText']> },
    /** Also finds edges. */
    edges: { type: Boolean, default: false },
    /** Results in the list at once. Defaults to 8. */
    maxResults: { type: Number },
    /** Zooms in at least this far when it moves to a result. Defaults to 1. */
    zoom: { type: Number },
    /** Opens the closed groups around a result instead of leading to them. */
    openGroups: { type: Boolean, default: false },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphSearchTexts> }
  },
  emits: {
    /** A person chose this result. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    result: (_item: Item) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<SearchOptions, GraphSearchHandle>(
      props,
      () => ({
        searchText: props.searchText,
        edges: props.edges,
        maxResults: props.maxResults,
        zoom: props.zoom,
        openGroups: props.openGroups,
        labels: props.labels,
        onResult: (item) => emit('result', item)
      }),
      (engine, options, element) => attachGraphSearch(element, engine, options)
    )
    expose({ focus: () => current()?.focus() } satisfies GraphSearchExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphFilterExpose {
  getHidden(): GraphFilterHidden
  setHidden(hidden: GraphFilterHidden): void
  getRanges(): GraphFilterRanges
  setRanges(ranges: GraphFilterRanges): void
}

/**
 * A button that opens lists of the values in your data. Switching a value off
 * hides its nodes or edges, and the others keep their places. Put it in the
 * slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphFilter = /* @__PURE__ */ defineComponent({
  name: 'GraphFilter',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-right' },
    /** One list per entry, with the value of a node or an edge. */
    facets: {
      type: Array as unknown as PropType<FilterOptions['facets']>,
      required: true
    },
    /** Values that start switched off. */
    defaultHidden: { type: Object as PropType<GraphFilterHidden> },
    /** Ranges that start limited, such as `{ Amount: [100, null] }`. */
    defaultRanges: { type: Object as PropType<GraphFilterRanges> },
    /** What happens to filtered items. */
    others: { type: String as PropType<'hide' | 'fade'>, default: 'hide' },
    /**
     * Also filters nodes that lose all of their edges through the filter. Nodes
     * that had none before stay.
     */
    hideUnconnected: { type: Boolean, default: false },
    /** Shows the lists from the start. */
    defaultOpen: { type: Boolean, default: false },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphFilterTexts> }
  },
  emits: {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    hiddenChange: (_hidden: GraphFilterHidden) => true,
    /** The limited ranges. Save them to restore them. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    rangesChange: (_ranges: GraphFilterRanges) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<FilterOptions, GraphFilterHandle>(
      props,
      () => ({
        facets: props.facets,
        defaultHidden: props.defaultHidden,
        defaultRanges: props.defaultRanges,
        others: props.others,
        hideUnconnected: props.hideUnconnected,
        defaultOpen: props.defaultOpen,
        labels: props.labels,
        onHiddenChange: (hidden) => emit('hiddenChange', hidden),
        onRangesChange: (ranges) => emit('rangesChange', ranges)
      }),
      (engine, options, element) => attachGraphFilter(element, engine, options)
    )
    expose({
      getHidden: () => current()?.getHidden() ?? {},
      setHidden: (hidden) => current()?.setHidden(hidden),
      getRanges: () => current()?.getRanges() ?? {},
      setRanges: (ranges) => current()?.setRanges(ranges)
    } satisfies GraphFilterExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphStylePickerExpose {
  getChoice(): GraphStyleChoice
  setChoice(choice: Partial<GraphStyleChoice>): void
}

/**
 * Two menus with which people choose what the colors and sizes in the graph
 * show, each with its legend. Put it in the slot of `Graph`. Works with every
 * renderer.
 *
 * @experimental
 */
export const GraphStylePicker = /* @__PURE__ */ defineComponent({
  name: 'GraphStylePicker',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-right' },
    /** What people can choose. Keep the list outside the template. */
    fields: {
      type: Array as unknown as PropType<PickerOptions['fields']>,
      required: true
    },
    /** Also offers the number of edges at a node, with the ID `connections`. */
    connections: { type: Boolean, default: false },
    /** ID of the field that colors show at first. */
    defaultColorBy: { type: String as PropType<string | null> },
    /** ID of the field that sizes show at first. */
    defaultSizeBy: { type: String as PropType<string | null> },
    /**
     * Colors for the most common values. All other values share a gray.
     * Defaults to six colors that fit the theme.
     */
    colors: { type: Array as unknown as PropType<PickerOptions['colors']> },
    /** Colors of the lowest and the highest number, as `#rrggbb`. */
    gradient: { type: Array as unknown as PropType<PickerOptions['gradient']> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphStylePickerTexts> }
  },
  emits: {
    /** Someone chose another field. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    choiceChange: (_choice: GraphStyleChoice) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<PickerOptions, GraphStylePickerHandle>(
      props,
      () => ({
        fields: props.fields,
        connections: props.connections,
        defaultColorBy: props.defaultColorBy,
        defaultSizeBy: props.defaultSizeBy,
        colors: props.colors,
        gradient: props.gradient,
        labels: props.labels,
        onChoiceChange: (choice) => emit('choiceChange', choice)
      }),
      (engine, options, element) =>
        attachGraphStylePicker(element, engine, options)
    )
    expose({
      getChoice: () =>
        current()?.getChoice() ?? { colorBy: null, sizeBy: null },
      setChoice: (choice) => current()?.setChoice(choice)
    } satisfies GraphStylePickerExpose)
    // A long legend scrolls inside the graph.
    return () =>
      placed(
        host,
        props.position,
        props.view,
        `display:flex;max-height:${PANEL_MAX_HEIGHT}`
      )
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphGroupPickerExpose {
  getGrouping(): GraphGroupingChoice
  setGrouping(grouping: Partial<GraphGroupingChoice>): void
}

/**
 * A menu with which people group the nodes by a field of your data, and by a
 * second one inside of the first. `None` brings the graph back as it was. Add
 * `getGroupMenuItems` to a `GraphContextMenu` for groups from a selection. Put
 * it in the slot of `Graph`. Needs the Canvas renderer.
 *
 * @experimental
 */
export const GraphGroupPicker = /* @__PURE__ */ defineComponent({
  name: 'GraphGroupPicker',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /** What people can group by. Keep the list outside the template. */
    fields: {
      type: Array as unknown as PropType<GroupOptions['fields']>,
      required: true
    },
    /** What is grouped at first, or a choice that you stored. */
    defaultGrouping: { type: Object as PropType<Partial<GraphGroupingChoice>> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphGroupPickerTexts> }
  },
  emits: {
    /** The groups changed, for example to store them. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    groupingChange: (_grouping: GraphGroupingChoice) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<GroupOptions, GraphGroupPickerHandle>(
      props,
      () => ({
        fields: props.fields,
        defaultGrouping: props.defaultGrouping,
        labels: props.labels,
        onGroupingChange: (grouping) => emit('groupingChange', grouping)
      }),
      (engine, options, element) =>
        attachGraphGroupPicker(element, engine, options)
    )
    expose({
      getGrouping: () => current()?.getGrouping() ?? NO_GROUPING,
      setGrouping: (grouping) => current()?.setGrouping(grouping)
    } satisfies GraphGroupPickerExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Tells how many items `hideItems` and `showOnlyItems` have hidden, with buttons
 * to undo and to show all. Without hidden items, it is not visible. Put it in
 * the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphHiddenNote = /* @__PURE__ */ defineComponent({
  name: 'GraphHiddenNote',
  props: {
    ...viewProp,
    /**
     * `bottom` is the middle of the lower edge. `static` leaves it where you put
     * it, for example in a `GraphPanel`.
     */
    position: {
      type: String as PropType<Placement | 'bottom'>,
      default: 'bottom'
    },
    /** Also counts the nodes that filters take away. */
    filtered: { type: Boolean, default: false },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphHiddenNoteTexts> }
  },
  emits: {
    /** What is hidden after each change, for example to store it. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    hiddenItemsChange: (_items: GraphHiddenItems) => true
  },
  setup(props, { emit }) {
    const { host } = useControl<
      GraphHiddenNoteOptions,
      Handle<GraphHiddenNoteOptions>
    >(
      props,
      () => ({
        filtered: props.filtered,
        labels: props.labels,
        onHiddenItemsChange: (items) => emit('hiddenItemsChange', items)
      }),
      (engine, options, element) =>
        attachGraphHiddenNote(element, engine, options)
    )
    return () =>
      props.position === 'bottom'
        ? placed(host, 'bottom-left', props.view, CENTERED)
        : placed(host, props.position, props.view)
  }
})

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
export const GraphDetails = /* @__PURE__ */ defineComponent({
  name: 'GraphDetails',
  props: {
    ...viewProp,
    /** Corner of the graph. */
    position: {
      type: String as PropType<GraphDetailsPosition>,
      default: 'top-right'
    },
    /** Lists the texts and numbers in `data`. Defaults to on without a slot. */
    fields: { type: Boolean, default: undefined },
    /** Lists the neighbors as buttons that lead to them. */
    connections: { type: Boolean, default: true },
    /** Names the neighbors inside closed groups and opens these on a press. */
    openGroups: { type: Boolean, default: false },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphDetailsTexts> }
  },
  emits: {
    /** Null when the panel closes. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    itemChange: (_item: Item | null) => true
  },
  setup(props, { emit, slots }) {
    const item = shallowRef<Item | null>(null)
    const { host } = useControl<DetailsOptions, Handle<DetailsOptions>>(
      props,
      () => ({
        position: props.position,
        fields: props.fields ?? slots.default === undefined,
        connections: props.connections,
        openGroups: props.openGroups,
        labels: props.labels,
        onItemChange(next) {
          item.value = next
          emit('itemChange', next)
        }
      }),
      (engine, options, element) => attachGraphDetails(element, engine, options)
    )
    return () =>
      h(
        'div',
        { style: props.view === undefined ? DETAILS_STYLE : undefined },
        // Hidden until an item is selected.
        h('div', { ref: host, style: 'display:none' }, [
          h('div', item.value ? slots.default?.({ item: item.value }) : [])
        ])
      )
  }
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

/**
 * What a template ref on `GraphContextMenu` gives.
 *
 * @experimental
 */
export interface GraphContextMenuExpose {
  /**
   * Opens the menu for a node or an edge, or for the background with `null`. With
   * `anchor`, such as a button, the menu opens at this element, and a second call
   * closes it. Returns false when no menu is open afterwards.
   */
  open(item: GraphItemRef | null, anchor?: Element): boolean
  close(): void
}

const drawVNode = (icon: VNode) => (place: HTMLElement) => {
  render(icon, place)
  return () => render(null, place)
}

/**
 * Opens your entries on a right click, a long press, the menu key or Shift+F10.
 * Entries can have an icon, a shortcut, a check mark and a submenu. The slot shows
 * your own content above them. Put it in the slot of `Graph`. Use either this or
 * the `contextMenu` event.
 *
 * @experimental
 */
export const GraphContextMenu = /* @__PURE__ */ defineComponent({
  name: 'GraphContextMenu',
  props: {
    ...viewProp,
    /**
     * The entries for a node, an edge or the background. Without entries, the
     * browser shows its own menu. A promise shows a sign until they are there. A
     * key press in the graph also calls it, to find the `shortcut` of an entry.
     */
    items: {
      type: Function as PropType<
        (
          target: MenuTarget,
          engine: Engine
        ) => readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>
      >
    },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphContextMenuTexts> }
  },
  emits: {
    /** What the menu has opened for, and null when it closes. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    openChange: (_target: MenuTarget | null) => true
  },
  setup(props, { emit, expose, slots }) {
    const instance = getCurrentInstance()!
    const target = shallowRef<MenuTarget | null>(null)
    const content = shallowRef<HTMLElement | null>(null)
    const close = () => current()?.close()
    const { host, current } = useControl<MenuOptions, GraphContextMenuHandle>(
      props,
      () => {
        const { items } = props
        return {
          items:
            items &&
            ((target, engine) =>
              mapMenuEntries(items(target, engine), (item) =>
                isVNode(item.icon)
                  ? { ...item, icon: drawVNode(item.icon) }
                  : item
              )),
          content:
            slots.default &&
            ((next) => {
              target.value = next
              // The menu needs to know at once whether there is any content.
              instance.update()
              if (content.value && !isEmptyElement(content.value))
                return content.value
              target.value = null
              return null
            }),
          labels: props.labels,
          onOpenChange(next) {
            if (next === null) target.value = null
            emit('openChange', next)
          }
        }
      },
      (engine, options) => attachGraphContextMenu(engine, options)
    )
    expose({
      open: (item, anchor) => current()?.open(item, anchor) ?? false,
      close
    } satisfies GraphContextMenuExpose)
    // The menu takes the inner element in while it is open.
    return () =>
      h('div', { ref: host, hidden: true }, [
        h(
          'div',
          { ref: content },
          target.value ? slots.default?.({ target: target.value, close }) : []
        )
      ])
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphExpandExpose {
  /** Shows neighbors of a node, or the next part of them. */
  open(nodeId: GraphId): void
  /** Hides the neighbors that no other opened node needs. */
  close(nodeId: GraphId): void
  getOpened(): readonly GraphId[]
}

/**
 * Lets people grow the graph: a button on a node, or a double click, loads its
 * neighbors, shows them beside it and closes them again. Everything else keeps
 * its place. Put it in the slot of `Graph`. The buttons need the Canvas or WebGL renderer.
 *
 * @experimental
 */
export const GraphExpand = /* @__PURE__ */ defineComponent({
  name: 'GraphExpand',
  props: {
    ...viewProp,
    /**
     * Returns the neighbors of a node and the edges to them, for example from your
     * server. All at once or in parts, with `next`.
     */
    load: {
      type: Function as PropType<ExpandOptions['load']>,
      required: true
    },
    /**
     * How many neighbors a node has in all. The button then shows how many are
     * missing.
     */
    neighborCount: {
      type: Function as PropType<ExpandOptions['neighborCount']>
    },
    /** Most nodes that appear in one step. Defaults to 25. */
    pageSize: { type: Number },
    /** `active` stands for the node under the pointer and the selected ones. */
    buttons: {
      type: String as PropType<'active' | 'all' | 'none'>,
      default: 'active'
    },
    /** Opens and closes a node on a double click. */
    doubleClick: { type: Boolean, default: true },
    /** Moves the camera to new nodes outside of the view, only as far as needed. */
    fitToView: { type: Boolean, default: true },
    /** Moves other nodes aside where new ones find no place near their node. */
    makeRoom: { type: Boolean, default: false },
    /** Nodes that are open at first. Read once. */
    defaultOpened: { type: Array as PropType<readonly GraphId[]> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphExpandTexts> }
  },
  emits: {
    /** The opened nodes after each change. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    openedChange: (_nodeIds: readonly GraphId[]) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<ExpandOptions, GraphExpandHandle>(
      props,
      () => ({
        load: props.load,
        neighborCount: props.neighborCount,
        pageSize: props.pageSize,
        buttons: props.buttons,
        doubleClick: props.doubleClick,
        fitToView: props.fitToView,
        makeRoom: props.makeRoom,
        defaultOpened: props.defaultOpened,
        labels: props.labels,
        onOpenedChange: (nodeIds) => emit('openedChange', nodeIds)
      }),
      (engine, options) => attachGraphExpand(engine, options)
    )
    expose({
      open: (nodeId) => current()?.open(nodeId),
      close: (nodeId) => current()?.close(nodeId),
      getOpened: () => current()?.getOpened() ?? []
    } satisfies GraphExpandExpose)
    return () => h('div', { ref: host, hidden: true })
  }
})

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and the camera returns when it ends.
 * Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphNeighborhood = /* @__PURE__ */ defineComponent({
  name: 'GraphNeighborhood',
  props: {
    ...viewProp,
    /**
     * The node in the middle, or a group, which stands for all of its members.
     * `null` shows the whole graph again.
     */
    nodeId: { type: [String, Number, null] as PropType<GraphId | null> },
    /**
     * How many edges away from the node the neighborhood reaches. `Infinity`
     * follows them to the end.
     */
    steps: { type: Number, default: 1 },
    /** `out` finds what the node leads to, `in` what leads to it. */
    direction: {
      type: String as PropType<GraphNeighborhoodDirection>,
      default: 'both'
    },
    /** What happens to everything else. */
    others: { type: String as PropType<'hide' | 'fade'>, default: 'hide' },
    /** Moves the camera to the neighborhood, and back when it ends. */
    fitToView: { type: Boolean, default: true }
  },
  emits: {
    /**
     * A `GraphHistory` went back or forward to another neighborhood. Keep it in
     * your own state.
     */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    focusChange: (_focus: GraphNeighborhoodFocus) => true
  },
  setup(props, { emit }) {
    const { host } = useControl<
      GraphNeighborhoodOptions,
      Handle<GraphNeighborhoodOptions>
    >(
      props,
      () => ({
        nodeId: props.nodeId,
        steps: props.steps,
        direction: props.direction,
        others: props.others,
        fitToView: props.fitToView,
        onFocusChange: (focus) => emit('focusChange', focus)
      }),
      (engine, options) => attachGraphNeighborhood(engine, options)
    )
    return () => h('div', { ref: host, hidden: true })
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphPathFinderExpose {
  /** Opens the panel, for example from a menu entry. */
  open(ends?: {
    readonly sourceId?: GraphId | null
    readonly targetId?: GraphId | null
    readonly moreIds?: readonly GraphId[]
  }): void
  close(): void
}

/**
 * A button that finds the paths between two nodes. People choose both by a click
 * in the graph or by name, and go through the alternatives. The graph fades
 * everything else. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphPathFinder = /* @__PURE__ */ defineComponent({
  name: 'GraphPathFinder',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /**
     * The start. A new value opens the panel. People can choose another one, which
     * `pathChange` reports. The ID of a closed group stands for its members.
     */
    sourceId: { type: [String, Number, null] as PropType<GraphId | null> },
    /** The end, like `sourceId`. */
    targetId: { type: [String, Number, null] as PropType<GraphId | null> },
    /** More nodes to connect with these two. Needs `connect`. */
    moreIds: { type: Array as PropType<readonly GraphId[]> },
    /** `connectNodes` of `@graphspotlight/analytics`, for more than two nodes. */
    connect: { type: Function as PropType<PathOptions['connect']> },
    /**
     * `out` follows the edges in their direction, `in` against it. Edges without a
     * direction count both ways. Defaults to `both`.
     */
    direction: { type: String as PropType<GraphNeighborhoodDirection> },
    /**
     * What an edge costs, a number from 0. The first path is then the one with the
     * least sum instead of the fewest steps.
     */
    weight: { type: Function as PropType<PathOptions['weight']> },
    /** Text for the sum of the weights, for example `12 ms`. */
    formatWeight: { type: Function as PropType<PathOptions['formatWeight']> },
    /** Most edges in a path. Defaults to no limit. */
    maxSteps: { type: Number },
    /** Most paths to go through. Defaults to 10. */
    maxPaths: { type: Number },
    /** Moves the camera to each path. */
    fitToView: { type: Boolean, default: true },
    /**
     * A press on a node of the path opens the closed groups around it. Otherwise it
     * leads to the closed group.
     */
    openGroups: { type: Boolean, default: false },
    /** Shows the panel from the start. */
    defaultOpen: { type: Boolean, default: false },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphPathFinderTexts> }
  },
  emits: {
    /** The start, the end and the path in the graph after each change. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    pathChange: (_change: GraphPathFinderChange) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<PathOptions, GraphPathFinderHandle>(
      props,
      () => ({
        sourceId: props.sourceId,
        targetId: props.targetId,
        moreIds: props.moreIds,
        connect: props.connect,
        direction: props.direction,
        weight: props.weight,
        formatWeight: props.formatWeight,
        maxSteps: props.maxSteps,
        maxPaths: props.maxPaths,
        fitToView: props.fitToView,
        openGroups: props.openGroups,
        defaultOpen: props.defaultOpen,
        labels: props.labels,
        onPathChange: (change) => emit('pathChange', change)
      }),
      (engine, options, element) =>
        attachGraphPathFinder(element, engine, options)
    )
    expose({
      open: (ends) => current()?.open(ends),
      close: () => current()?.close()
    } satisfies GraphPathFinderExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphChangesExpose {
  /** Goes to the next change, and from the last one to the first. */
  next(): void
  previous(): void
  setVersion(version: GraphChangesVersion): void
}

/**
 * Shows what differs between an earlier version and the graph. New, removed and
 * changed items get a color and a sign, and removed ones appear pale at their old
 * place, without entering the data. A list names the old and the new values, and
 * a switch goes back to either version. Put it in the slot of `Graph`. Works with every
 * renderer.
 *
 * @experimental
 */
export const GraphChanges = /* @__PURE__ */ defineComponent({
  name: 'GraphChanges',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /**
     * The earlier version, as data or from `engine.snapshot()`. The graph itself
     * is the later one. Null compares nothing and hides the control. Keep the
     * same object while it is the same version.
     */
    before: {
      type: [Object, null] as PropType<ChangesOptions['before']>,
      default: undefined
    },
    /** What shows first. Defaults to `both`. */
    defaultVersion: { type: String as PropType<GraphChangesVersion> },
    /**
     * What happens to everything that is the same, while both versions show.
     * People can choose another one. Defaults to `fade`.
     */
    defaultUnchanged: {
      type: String as PropType<ChangesOptions['defaultUnchanged']>
    },
    /**
     * Going to a node inside of a closed group opens the group. Otherwise it
     * leads to the closed group.
     */
    openGroups: { type: Boolean, default: false },
    /** Shows the list of all changes from the start. */
    defaultOpen: { type: Boolean, default: false },
    /**
     * The values to compare and to show, by their name. Defaults to everything in
     * `data` and `attributes`. Names, ends and directions always count, places
     * never.
     */
    fields: { type: Function as PropType<ChangesOptions['fields']> },
    /** Text for a value of the data. Undefined uses the default. */
    formatValue: { type: Function as PropType<ChangesOptions['formatValue']> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphChangesTexts> }
  },
  emits: {
    /** What differs, and null while there is nothing to compare. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    changesChange: (_changes: GraphChangeSet | null) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<ChangesOptions, GraphChangesHandle>(
      props,
      () => ({
        before: props.before,
        defaultVersion: props.defaultVersion,
        defaultUnchanged: props.defaultUnchanged,
        openGroups: props.openGroups,
        defaultOpen: props.defaultOpen,
        fields: props.fields,
        formatValue: props.formatValue,
        labels: props.labels,
        onChangesChange: (changes) => emit('changesChange', changes)
      }),
      (engine, options, element) => attachGraphChanges(element, engine, options)
    )
    expose({
      next: () => current()?.next(),
      previous: () => current()?.previous(),
      setVersion: (version) => current()?.setVersion(version)
    } satisfies GraphChangesExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphNotesExpose {
  /** Selects a note and moves the camera to its place. */
  goTo(id: string): void
  /**
   * Opens the form for a new note. Without an anchor, the note goes to the
   * selected node or edge.
   */
  add(anchor?: GraphAnnotationAnchor): void
}

/**
 * Notes on the graph, and a list of all of them. People filter the notes by type
 * and state, sort them, go to their place, write new ones and mark them as done.
 * A press on a note in the graph shrinks it to a badge with its number. Put it
 * in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphNotes = /* @__PURE__ */ defineComponent({
  name: 'GraphNotes',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /**
     * The notes, from `createGraphAnnotations`. Your app keeps them: `subscribe`
     * tells about changes, and `capture` gives them as JSON. Keep the same object.
     */
    notes: { type: Object as PropType<GraphAnnotations>, required: true },
    /** What kinds of notes there are. Without any, nobody has to choose one. */
    types: { type: Array as PropType<GraphNotesOptions['types']> },
    /** Name of the person at the screen. New notes get it as their author. */
    author: { type: String as PropType<GraphNotesOptions['author']> },
    /** People can read and shrink notes, but not change them. */
    readOnly: { type: Boolean, default: false },
    /** Shows the list from the start. */
    defaultOpen: { type: Boolean, default: false },
    /** Which notes show first. Defaults to all of them. */
    defaultState: {
      type: String as PropType<GraphNotesOptions['defaultState']>
    },
    /** Defaults to `number`, the order of the registry. */
    defaultSort: { type: String as PropType<GraphNotesOptions['defaultSort']> },
    /** Going to a node inside of a closed group opens the group. */
    openGroups: { type: Boolean, default: false },
    /** Text for the time of a note. Defaults to the date in the browser language. */
    formatTime: { type: Function as PropType<GraphNotesOptions['formatTime']> },
    /** Only for an app that already shows the same notes with its own layer. */
    layer: { type: Object as PropType<GraphNotesOptions['layer']> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphNotesOptions['labels']> }
  },
  setup(props, { expose }) {
    const { host, current } = useControl<GraphNotesOptions, GraphNotesHandle>(
      props,
      () => ({
        // A reactive copy would not be the same object.
        notes: toRaw(props.notes),
        types: props.types,
        author: props.author,
        readOnly: props.readOnly,
        defaultOpen: props.defaultOpen,
        defaultState: props.defaultState,
        defaultSort: props.defaultSort,
        openGroups: props.openGroups,
        formatTime: props.formatTime,
        layer: props.layer && toRaw(props.layer),
        labels: props.labels
      }),
      (engine, options, element) => attachGraphNotes(element, engine, options)
    )
    expose({
      goTo: (id) => current()?.goTo(id),
      add: (anchor) => current()?.add(anchor)
    } satisfies GraphNotesExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphLayoutPickerExpose {
  /** The ID of the chosen layout, or null for the one of the graph itself. */
  getChoice(): string | null
  /**
   * Arranges the graph with this layout. Null goes back to how the graph looked
   * before. The current choice arranges the graph again.
   */
  setChoice(choice: string | null): Promise<void>
}

/**
 * A list of layouts from which people choose how the graph is arranged, such as
 * from top to bottom or in rings around the selected node. Nodes move to their
 * new places, and `Original` brings back how the graph looked before. New data
 * keeps the chosen layout. Each layout only loads when someone chooses it. Put it
 * in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphLayoutPicker = /* @__PURE__ */ defineComponent({
  name: 'GraphLayoutPicker',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /** What people can choose besides the layout of the graph itself. */
    layouts: { type: Array as PropType<LayoutOptions['layouts']> },
    /** The layout to start with, for example one that you stored. Read once. */
    defaultChoice: { type: String as PropType<string | null> },
    /** Shows the list from the start. */
    defaultOpen: { type: Boolean, default: false },
    /** How a layout runs after someone chose it. */
    layoutOptions: { type: Object as PropType<LayoutOptions['layoutOptions']> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphLayoutPickerTexts> }
  },
  emits: {
    /** Someone chose a layout. Null is the one of the graph. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    choiceChange: (_choice: string | null) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<
      LayoutOptions,
      GraphLayoutPickerHandle
    >(
      props,
      () => ({
        layouts: props.layouts,
        defaultChoice: props.defaultChoice,
        defaultOpen: props.defaultOpen,
        layoutOptions: props.layoutOptions,
        labels: props.labels,
        onChoiceChange: (choice) => emit('choiceChange', choice)
      }),
      (engine, options, element) =>
        attachGraphLayoutPicker(element, engine, options)
    )
    expose({
      getChoice: () => current()?.getChoice() ?? null,
      setChoice: (choice) => current()?.setChoice(choice) ?? Promise.resolve()
    } satisfies GraphLayoutPickerExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphSavedViewsExpose {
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

/**
 * A list of views that people save under a name and open again: closed groups,
 * filters, hidden items, the selection, the places of the nodes and the camera.
 * Your app stores them on `viewsChange`. Put it in the slot of `Graph`. Works
 * with every renderer.
 *
 * @experimental
 */
export const GraphSavedViews = /* @__PURE__ */ defineComponent({
  name: 'GraphSavedViews',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /** The views to start with, for example those that you stored. Read once. */
    defaultViews: { type: Array as PropType<readonly GraphNamedView[]> },
    /** Opens this view once the graph is there. Read once. */
    defaultViewId: { type: String },
    /** Shows the list from the start. */
    defaultOpen: { type: Boolean, default: false },
    /** People can open views, but not change them. */
    readOnly: { type: Boolean, default: false },
    /** Opening a view puts nodes back where they were. */
    positions: { type: Boolean, default: true },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphSavedViewsTexts> }
  },
  emits: {
    /** The views after each change. Store them here. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    viewsChange: (_views: readonly GraphNamedView[]) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<
      GraphSavedViewsOptions,
      GraphSavedViewsHandle
    >(
      props,
      () => ({
        defaultViews: props.defaultViews,
        defaultViewId: props.defaultViewId,
        defaultOpen: props.defaultOpen,
        readOnly: props.readOnly,
        positions: props.positions,
        labels: props.labels,
        onViewsChange: (views) => emit('viewsChange', views)
      }),
      (engine, options, element) =>
        attachGraphSavedViews(element, engine, options)
    )
    expose({
      save: (name) => current()?.save(name) ?? null,
      open: (id) => current()?.open(id) ?? false,
      getViews: () => current()?.getViews() ?? [],
      setViews: (views) => current()?.setViews(views)
    } satisfies GraphSavedViewsExpose)
    return () => placed(host, props.position, props.view)
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphHistoryExpose {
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

/**
 * Buttons that go back and forward through what a person did with the graph:
 * opened groups, filters, a neighborhood, a path, hidden items, selections and
 * moves of the camera. A list names every step. It is independent of the undo of
 * an editor. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphHistory = /* @__PURE__ */ defineComponent({
  name: 'GraphHistory',
  props: {
    ...viewProp,
    /**
     * `top` is the middle of the upper edge. `static` leaves it where you put it,
     * for example in a `GraphPanel`.
     */
    position: {
      type: String as PropType<Placement | 'top'>,
      default: 'top'
    },
    /**
     * What makes a step. Everything else stays as it is when a person goes back.
     * Defaults to all parts. Read once.
     */
    parts: { type: Array as unknown as PropType<readonly GraphHistoryPart[]> },
    /** Most steps to keep. The oldest go first. Defaults to 50. */
    maxSteps: { type: Number },
    /** With the focus on the graph, `<` goes back and `>` goes forward. */
    keys: { type: Boolean, default: true },
    /** Steps that you stored. Restore the view itself first. */
    defaultState: { type: Object as PropType<GraphHistoryState> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphHistoryTexts> }
  },
  emits: {
    /** The steps after each change, for example to store them. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    historyChange: (_state: GraphHistoryState) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<
      GraphHistoryOptions,
      GraphHistoryHandle
    >(
      props,
      () => ({
        parts: props.parts,
        maxSteps: props.maxSteps,
        keys: props.keys,
        defaultState: props.defaultState,
        labels: props.labels,
        onHistoryChange: (state) => emit('historyChange', state)
      }),
      (engine, options, element) => attachGraphHistory(element, engine, options)
    )
    expose({
      back: () => current()?.back() ?? false,
      forward: () => current()?.forward() ?? false,
      goTo: (index) => current()?.goTo(index) ?? false,
      getState: () => current()?.getState() ?? null,
      setState: (state) => current()?.setState(state),
      clear: () => current()?.clear()
    } satisfies GraphHistoryExpose)
    return () =>
      props.position === 'top'
        ? placed(
            host,
            'top-left',
            props.view,
            `z-index:${LIST_PANEL_Z_INDEX};${CENTERED}`
          )
        : placed(host, props.position, props.view)
  }
})

/**
 * Shows the description of the graph in words to everyone. Without it, the graph
 * gives the same text to screen readers only. It follows filters and groups. Put
 * it in the slot of `Graph`, or below the graph with `view`. Works with every renderer.
 *
 * @experimental
 */
export const GraphDescription = /* @__PURE__ */ defineComponent({
  name: 'GraphDescription',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it. */
    position: { type: String as PropType<Placement>, default: 'bottom-left' },
    /** Returns your own text, for example in another language. */
    text: { type: Function as PropType<(summary: GraphSummary) => string> }
  },
  setup(props) {
    const { host } = useControl<
      GraphDescriptionOptions,
      Handle<GraphDescriptionOptions>
    >(
      props,
      () => ({ text: props.text }),
      (engine, options, element) =>
        attachGraphDescription(element, engine, options)
    )
    return () => placed(host, props.position, props.view, 'z-index:100')
  }
})

/**
 * A popover at the selected node or edge, or at the one that `nodeId` or
 * `edgeId` names. It follows its item when the camera or the node moves, and
 * stays inside the graph. Its slot receives `item` and replaces the list of the
 * data. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphPopover = /* @__PURE__ */ defineComponent({
  name: 'GraphPopover',
  props: {
    ...viewProp,
    /**
     * The node that the popover belongs to. `null` closes it. Without `nodeId`
     * and `edgeId`, it belongs to the node or edge that is selected on its own.
     */
    nodeId: { type: [String, Number, null] as PropType<GraphId | null> },
    /** The edge that the popover belongs to. `null` closes it. */
    edgeId: { type: [String, Number, null] as PropType<GraphId | null> },
    /** The preferred side. Without enough room there, it takes another one. */
    side: { type: String as PropType<GraphPopoverSide>, default: 'top' },
    /** Shows the name of the item and a button that closes the popover. */
    header: { type: Boolean, default: true },
    /** Lists the texts and numbers in `data`. Defaults to on without a slot. */
    fields: { type: Boolean, default: undefined },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphPopoverTexts> }
  },
  emits: {
    /** A person closed it. Set `nodeId` or `edgeId` to `null` here. */
    close: () => true,
    /** Null when the popover closes. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    itemChange: (_item: Item | null) => true
  },
  setup(props, { emit, slots }) {
    const item = shallowRef<Item | null>(null)
    const { host } = useControl<PopoverOptions, Handle<PopoverOptions>>(
      props,
      () => ({
        nodeId: props.nodeId,
        edgeId: props.edgeId,
        side: props.side,
        header: props.header,
        fields: props.fields ?? slots.default === undefined,
        labels: props.labels,
        onClose: () => emit('close'),
        onItemChange(next) {
          item.value = next
          emit('itemChange', next)
        }
      }),
      (engine, options, element) => attachGraphPopover(element, engine, options)
    )
    return () =>
      h('div', [
        // Hidden until it has an item.
        h('div', { ref: host, style: 'display:none' }, [
          h('div', item.value ? slots.default?.({ item: item.value }) : [])
        ])
      ])
  }
})

/**
 * A toolbar at everything that is selected, or at the items that `nodeIds` and
 * `edgeIds` name. It takes the same entries as `GraphContextMenu`, follows its
 * items, and stays inside the graph. Alt+F10 leads from the graph to it. The slot
 * gets `items` and comes before the buttons. Put it inside `Graph`. Works with
 * every renderer.
 */
export const GraphToolbar = /* @__PURE__ */ defineComponent({
  name: 'GraphToolbar',
  props: {
    ...viewProp,
    /**
     * The buttons for these items, with the same entries as in a context menu. An
     * entry with an icon shows only the icon and tells its label on hover and
     * focus. An entry with `items` opens a menu.
     */
    items: {
      type: Function as PropType<
        (items: readonly Item[], engine: Engine) => readonly GraphMenuEntry[]
      >
    },
    /** An empty list closes the toolbar. Defaults to what is selected. */
    nodeIds: { type: Array as PropType<readonly GraphId[]> },
    /** The edges that the toolbar belongs to. */
    edgeIds: { type: Array as PropType<readonly GraphId[]> },
    /** The preferred side. Without enough room there, it takes another one. */
    side: { type: String as PropType<GraphPopoverSide>, default: 'top' },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphToolbarTexts> }
  },
  emits: {
    /** An empty list when the toolbar closes. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    itemsChange: (_items: readonly Item[]) => true
  },
  setup(props, { emit, slots }) {
    const shown = shallowRef<readonly Item[]>([])
    const { host } = useControl<ToolbarOptions, Handle<ToolbarOptions>>(
      props,
      () => {
        const { items } = props
        return {
          items:
            items &&
            ((selected, engine) =>
              mapMenuEntries(items(selected, engine), (item) =>
                isVNode(item.icon)
                  ? { ...item, icon: drawVNode(item.icon) }
                  : item
              ) as readonly EngineMenuEntry[]),
          nodeIds: props.nodeIds,
          edgeIds: props.edgeIds,
          side: props.side,
          labels: props.labels,
          onItemsChange(next) {
            shown.value = next
            emit('itemsChange', next)
          }
        }
      },
      (engine, options, element) => attachGraphToolbar(element, engine, options)
    )
    return () =>
      h('div', [
        // Hidden until there are items.
        h('div', { ref: host, style: 'display:none' }, [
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
})

/**
 * Tells people that the graph is on its way while its first layout runs. It
 * appears after a short delay, and only while there is nothing else to see. Its
 * slot replaces the sign and the text. Put it in the slot of `Graph`. Works with
 * every renderer.
 *
 * @experimental
 */
export const GraphLoading = /* @__PURE__ */ defineComponent({
  name: 'GraphLoading',
  props: {
    ...viewProp,
    /** Milliseconds before it appears. Defaults to 300. */
    delayMs: { type: Number },
    /** Milliseconds until a button offers the faster automatic layout. */
    cancelAfterMs: { type: Number },
    /** Translate the text. */
    labels: { type: Object as PropType<GraphLoadingTexts> }
  },
  setup(props, { slots }) {
    const { host } = useControl<
      GraphLoadingOptions,
      Handle<GraphLoadingOptions>
    >(
      props,
      () => ({
        delayMs: props.delayMs,
        cancelAfterMs: props.cancelAfterMs,
        labels: props.labels
      }),
      (engine, options, element) => attachGraphLoading(element, engine, options)
    )
    return () =>
      h('div', [
        h('div', { ref: host, style: 'visibility:hidden' }, slots.default?.())
      ])
  }
})

/**
 * A grid of dots or lines behind the graph. It moves and scales with the camera
 * and stays calm while people zoom. Exports leave it out unless they get
 * `backdrop: true`. Put it in the slot of `Graph`. Works with Canvas and WebGL.
 *
 * @experimental
 */
export const GraphGrid = /* @__PURE__ */ defineComponent({
  name: 'GraphGrid',
  props: {
    ...viewProp,
    /** Defaults to `dots`. */
    pattern: { type: String as PropType<GraphGridOptions['pattern']> },
    /**
     * Distance in graph units, or one for each direction, as in
     * `snapDrag: { grid }`. Defaults to 20.
     */
    size: { type: [Number, Object] as PropType<GraphGridOptions['size']> },
    /** Defaults to the color of edges in the theme. */
    color: { type: String },
    /** From 0 to 1. */
    opacity: { type: Number },
    /** Diameter of a dot or width of a line in CSS pixels. */
    thickness: { type: Number }
  },
  setup(props) {
    const { host } = useControl<GraphGridOptions, Handle<GraphGridOptions>>(
      props,
      () => ({
        pattern: props.pattern,
        size: props.size,
        color: props.color,
        opacity: props.opacity,
        thickness: props.thickness
      }),
      (engine, options) => attachGraphGrid(engine, options)
    )
    return () => h('div', { ref: host, hidden: true })
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphMergedEdgesExpose {
  /** Shows each edge of a line. Takes the id of the line or of an edge in it. */
  open(edgeId: GraphId): void
  /** Draws the edges as one line again. Without an id, all of them. */
  close(edgeId?: GraphId): void
  getOpened(): readonly GraphId[]
}

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number. A double click shows each of them. Your graph
 * stays as it is. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphMergedEdges = /* @__PURE__ */ defineComponent({
  name: 'GraphMergedEdges',
  props: {
    ...viewProp,
    /**
     * Edges with different values get a line of their own, for example one for
     * each kind. Without it, all edges in one direction between two nodes share a
     * line.
     */
    by: { type: Function as PropType<MergeOptions['by']> },
    /**
     * What the width of a line stands for, for example a sum of money. Defaults to
     * the number of edges.
     */
    amount: { type: Function as PropType<MergeOptions['amount']> },
    /**
     * The label of a line, or false for none. Defaults to `Transfer ×12` when all
     * edges have the label `Transfer`, otherwise to `×12`. A function also labels
     * edges that have a line for themselves.
     */
    label: {
      type: [Function, Boolean] as PropType<MergeOptions['label']>,
      // Vue reads a missing boolean as false.
      default: undefined
    },
    /** The `data` of a line, for your style rules, the details and the tooltip. */
    data: { type: Function as PropType<MergeOptions['data']> },
    /**
     * One line for both directions, with an arrowhead at each end that an edge
     * leads to.
     */
    bothWays: { type: Boolean, default: false },
    /** Fewer edges than this stay on their own. Defaults to 2. */
    minEdges: { type: Number },
    /** Wider lines for larger amounts. */
    showAmount: { type: Boolean, default: true },
    /** Opens a line and merges it again on a double click. */
    doubleClick: { type: Boolean, default: true },
    /** Lines that are open at first, as `getOpened` returned them. Read once. */
    defaultOpened: { type: Array as PropType<readonly GraphId[]> }
  },
  emits: {
    /** The ids of the open lines after each change. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    openedChange: (_edgeIds: readonly GraphId[]) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<MergeOptions, GraphMergedEdgesHandle>(
      props,
      () => ({
        by: props.by,
        amount: props.amount,
        label: props.label,
        data: props.data,
        bothWays: props.bothWays,
        minEdges: props.minEdges,
        showAmount: props.showAmount,
        doubleClick: props.doubleClick,
        defaultOpened: props.defaultOpened,
        onOpenedChange: (edgeIds) => emit('openedChange', edgeIds)
      }),
      (engine, options) => attachGraphMergedEdges(engine, options)
    )
    expose({
      open: (edgeId) => current()?.open(edgeId),
      close: (edgeId) => current()?.close(edgeId),
      getOpened: () => current()?.getOpened() ?? []
    } satisfies GraphMergedEdgesExpose)
    return () => h('div', { ref: host, hidden: true })
  }
})

/**
 * A table of the nodes and edges, for a place next to `Graph`. It lists what the
 * graph shows, and both share the selection. People sort by a column, move the
 * camera with a double click, and copy the rows or save them as CSV. It fills
 * its parent. Works with every renderer.
 *
 * @experimental
 */
export const GraphTable = /* @__PURE__ */ defineComponent({
  name: 'GraphTable',
  props: {
    /** The view from the `ready` event of the graph. */
    ...viewProp,
    /**
     * Columns of the node table. Defaults to the name and the texts, numbers and
     * dates in `data`. `false` leaves the table out.
     */
    nodeColumns: {
      type: [Array, Boolean] as PropType<TableOptions['nodeColumns']>,
      default: undefined
    },
    /** Columns of the edge table, like `nodeColumns`. */
    edgeColumns: {
      type: [Array, Boolean] as PropType<TableOptions['edgeColumns']>,
      default: undefined
    },
    /** The table that shows first. Defaults to `nodes`. */
    defaultItems: { type: String as PropType<'nodes' | 'edges'> },
    /** How the first table starts. Defaults to the order of the data. */
    defaultSort: { type: Object as PropType<GraphTableSort> },
    /** Zooms in to at least this value on the way to a single row. Defaults to 1. */
    zoom: { type: Number },
    /** A double click on a node in a closed group opens the group. */
    openGroups: { type: Boolean, default: false },
    /** Name of the saved file. Defaults to `nodes.csv` or `edges.csv`. */
    fileName: { type: String },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphTableTexts> }
  },
  setup(props) {
    const { host } = useControl<TableOptions, Handle<TableOptions>>(
      props,
      () => ({
        nodeColumns: props.nodeColumns,
        edgeColumns: props.edgeColumns,
        defaultItems: props.defaultItems,
        defaultSort: props.defaultSort,
        zoom: props.zoom,
        openGroups: props.openGroups,
        fileName: props.fileName,
        labels: props.labels
      }),
      (engine, options, element) => attachGraphTable(element, engine, options)
    )
    return () => h('div', { style: 'height:100%' }, h('div', { ref: host }))
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphAnalysisExpose {
  /** Asks the question with this ID. Null takes the answer away. */
  ask(questionId: string | null): void
  /** The question that has an answer or is being answered. */
  getQuestion(): string | null
}

/**
 * A menu of questions about the graph, such as which nodes connect the others.
 * The answer colors or sizes the graph, with a legend, one sentence that explains
 * it, and a list that leads to the first ten. It counts only what filters leave
 * visible. Put it in the slot of `Graph`. Works with every renderer.
 *
 * @experimental
 */
export const GraphAnalysis = /* @__PURE__ */ defineComponent({
  name: 'GraphAnalysis',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /**
     * What people can ask, for example `createConnectorsQuestion()` of
     * `@graphspotlight/analytics`. Keep the list outside the template.
     */
    questions: {
      type: Array as unknown as PropType<AnalysisOptions['questions']>,
      required: true
    },
    /** ID of the question that is answered at first. */
    defaultQuestion: { type: String as PropType<string | null> },
    /** Zooms in to at least this value on the way to a single item. Defaults to 1. */
    zoom: { type: Number },
    /**
     * A press on a node in a closed group opens the group. Otherwise it leads to
     * the closed group.
     */
    openGroups: { type: Boolean, default: false },
    /** Translate the texts. The questions have their own. */
    labels: { type: Object as PropType<GraphAnalysisTexts> }
  },
  emits: {
    /** Each new answer, also when the graph has changed. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    answerChange: (_change: GraphAnalysisChange) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<AnalysisOptions, GraphAnalysisHandle>(
      props,
      () => ({
        questions: props.questions,
        defaultQuestion: props.defaultQuestion,
        zoom: props.zoom,
        openGroups: props.openGroups,
        labels: props.labels,
        onAnswerChange: (change) => emit('answerChange', change)
      }),
      (engine, options, element) =>
        attachGraphAnalysis(element, engine, options)
    )
    expose({
      ask: (questionId) => current()?.ask(questionId),
      getQuestion: () => current()?.getQuestion() ?? null
    } satisfies GraphAnalysisExpose)
    // A long answer scrolls. The buttons in the other corners stay free.
    return () =>
      placed(
        host,
        props.position,
        props.view,
        'display:flex;max-height:max(50%, 100% - 160px);max-width:calc(100% - 108px)'
      )
  }
})

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphPatternFinderExpose {
  /** Opens the panel, and searches when there is something to search for. */
  open(target?: GraphPatternFinderTarget): void
  close(): void
}

/**
 * A button that finds all places with the same structure. People select a few
 * nodes, choose what has to be equal, and go through the places. They can also
 * search for shapes such as triangles. Put it inside `Graph`. Works with every
 * renderer.
 *
 * @experimental
 */
export const GraphPatternFinder = /* @__PURE__ */ defineComponent({
  name: 'GraphPatternFinder',
  props: {
    ...viewProp,
    /** `static` leaves it where you put it, for example in a `GraphPanel`. */
    position: { type: String as PropType<Placement>, default: 'top-left' },
    /** `findPatternInSlices` of `@graphspotlight/analytics`. */
    find: {
      type: Function as PropType<PatternOptions['find']>,
      required: true
    },
    /**
     * Shapes that people can search for, for example `createTriangleSearch()` of
     * `@graphspotlight/analytics`.
     */
    shapes: { type: Array as PropType<PatternOptions['shapes']> },
    /** What can have to be equal. Defaults to the fields in your data. */
    fields: { type: Array as PropType<PatternOptions['fields']> },
    /**
     * IDs of the fields that have to be equal at first. Defaults to the kind of the
     * nodes and edges.
     */
    defaultFields: { type: Array as PropType<readonly string[]> },
    /** Most places to find. Defaults to 1000. */
    maxMatches: { type: Number },
    /** Moves the camera to places outside of the view. */
    fitToView: { type: Boolean, default: true },
    /**
     * A press on a node of a place opens the closed groups around it. Otherwise it
     * leads to the closed group.
     */
    openGroups: { type: Boolean, default: false },
    /** Shows the panel from the start. */
    defaultOpen: { type: Boolean, default: false },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphPatternFinderTexts> }
  },
  emits: {
    /** What the panel shows after each change, or null without a search. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    matchChange: (_change: GraphPatternFinderChange | null) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<
      PatternOptions,
      GraphPatternFinderHandle
    >(
      props,
      () => ({
        find: props.find,
        shapes: props.shapes,
        fields: props.fields,
        defaultFields: props.defaultFields,
        maxMatches: props.maxMatches,
        fitToView: props.fitToView,
        openGroups: props.openGroups,
        defaultOpen: props.defaultOpen,
        labels: props.labels,
        onMatchChange: (change) => emit('matchChange', change)
      }),
      (engine, options, element) =>
        attachGraphPatternFinder(element, engine, options)
    )
    expose({
      open: (target) => current()?.open(target),
      close: () => current()?.close()
    } satisfies GraphPatternFinderExpose)
    return () => placed(host, props.position, props.view)
  }
})
