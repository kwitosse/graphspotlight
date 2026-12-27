import {
  computed,
  defineComponent,
  h,
  shallowRef,
  watch,
  type PropType,
  type ShallowRef,
  type StyleValue
} from 'vue'
import {
  attachGraphContextMenu,
  attachGraphDetails,
  attachGraphFilter,
  attachGraphHiddenNote,
  attachGraphLoading,
  attachGraphNeighborhood,
  attachGraphPopover,
  attachGraphSearch,
  attachGraphStylePicker,
  type GraphContextMenuOptions,
  type GraphContextMenuTexts,
  type GraphDetailsOptions,
  type GraphDetailsPosition,
  type GraphDetailsTexts,
  type GraphEngine,
  type GraphFilterHandle,
  type GraphFilterHidden,
  type GraphFilterOptions,
  type GraphFilterRanges,
  type GraphFilterTexts,
  type GraphHiddenItems,
  type GraphHiddenNoteOptions,
  type GraphHiddenNoteTexts,
  type GraphItem,
  type GraphLoadingOptions,
  type GraphLoadingTexts,
  type GraphNeighborhoodDirection,
  type GraphNeighborhoodOptions,
  type GraphPopoverOptions,
  type GraphPopoverSide,
  type GraphPopoverTexts,
  type GraphSearchControlOptions,
  type GraphSearchHandle,
  type GraphSearchTexts,
  type GraphStyleChoice,
  type GraphStylePickerHandle,
  type GraphStylePickerOptions,
  type GraphStylePickerTexts
} from '@graphspotlight/engine'
import type { GraphId } from '@graphspotlight/core'

import { GraphPanel, type GraphPanelPosition } from './controls.js'
import type { GraphExpose } from './graph.js'
import { graphHosts, useGraphView } from './view.js'

/* eslint-disable @typescript-eslint/no-explicit-any -- Vue components are not generic at runtime. */
type Engine = GraphEngine<any, any>
type Item = GraphItem<any, any>
type SearchOptions = GraphSearchControlOptions<any, any>
type FilterOptions = GraphFilterOptions<any, any>
type PickerOptions = GraphStylePickerOptions<any, any>
type DetailsOptions = GraphDetailsOptions<any, any>
type MenuOptions = GraphContextMenuOptions<any, any>
type PopoverOptions = GraphPopoverOptions<any, any>

const viewProp = {
  /**
   * Only needed outside `Graph`: the view from its `ready` event. The control
   * then stays where you put it.
   */
  view: { type: Object as PropType<GraphExpose<any, any> | null> }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

interface Handle<Options> {
  (): void
  update(options: Options): void
}

/** Connects a control of the engine with the lifetime of a component. */
function useControl<Options, Attached extends Handle<Options>>(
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

/** An element for the engine to fill, in a corner of the graph. */
function placed(
  host: ShallowRef<HTMLElement | null>,
  position: Placement,
  view: unknown,
  style = 'z-index:102'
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
        'display:flex;max-height:calc(100% - 24px)'
      )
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
        ? placed(
            host,
            'bottom-left',
            props.view,
            'right:12px;width:fit-content;margin:0 auto'
          )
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
 * Opens your entries on a right click, a long press, the menu key or Shift+F10.
 * Put it in the slot of `Graph`. Use either this or the `contextMenu` event.
 *
 * @experimental
 */
export const GraphContextMenu = /* @__PURE__ */ defineComponent({
  name: 'GraphContextMenu',
  props: {
    ...viewProp,
    /**
     * The entries for a node, an edge or the background. Without entries, the
     * browser shows its own menu.
     */
    items: {
      type: Function as PropType<MenuOptions['items']>,
      required: true
    },
    /** Translate the names that screen readers announce. */
    labels: { type: Object as PropType<GraphContextMenuTexts> }
  },
  setup(props) {
    const { host } = useControl<MenuOptions, Handle<MenuOptions>>(
      props,
      () => ({ items: props.items, labels: props.labels }),
      (engine, options) => attachGraphContextMenu(engine, options)
    )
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
  setup(props) {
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
        fitToView: props.fitToView
      }),
      (engine, options) => attachGraphNeighborhood(engine, options)
    )
    return () => h('div', { ref: host, hidden: true })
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
    /** Translate the text. */
    labels: { type: Object as PropType<GraphLoadingTexts> }
  },
  setup(props, { slots }) {
    const { host } = useControl<
      GraphLoadingOptions,
      Handle<GraphLoadingOptions>
    >(
      props,
      () => ({ delayMs: props.delayMs, labels: props.labels }),
      (engine, options, element) => attachGraphLoading(element, engine, options)
    )
    return () =>
      h('div', [
        h('div', { ref: host, style: 'visibility:hidden' }, slots.default?.())
      ])
  }
})
