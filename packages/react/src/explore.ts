import * as React from 'react'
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
  type GraphEngine,
  type GraphExpandHandle,
  type GraphExpandOptions,
  type GraphFilterOptions,
  type GraphGridOptions,
  type GraphGroupPickerOptions,
  type GraphHiddenNoteOptions,
  type GraphHistoryOptions,
  type GraphItem,
  type GraphItemControlOptions,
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
  type GraphStylePickerOptions,
  type GraphTableOptions,
  type GraphToolbarOptions,
  type GraphMenuItem as EngineMenuItem,
  type GraphSubmenu as EngineSubmenu,
  type GraphMenuEntry as EngineMenuEntry
} from '@graphspotlight/engine'
import {
  PANEL_MAX_HEIGHT,
  fitIcon,
  idleAnalysis,
  idleChanges,
  idleContextMenu,
  idleExpand,
  idleHistory,
  idleLayoutPicker,
  idleMergedEdges,
  idleNotes,
  idlePathFinder,
  idlePatternFinder,
  idleSavedViews,
  mapMenuEntries,
  type ControlMethods,
  type HistoryMethods
} from '@graphspotlight/engine/internal'

import {
  useControl,
  useCornerControl,
  useElementControl,
  useMethods,
  type CornerProps,
  type Reports,
  type ViewProps
} from './control.js'
import type { GraphRef } from './index.js'

export interface GraphSearchProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphSearchControlOptions<NodeData, EdgeData>, Reports> {}

/**
 * A search field for the graph. Arrow keys and Enter, or a click, choose a
 * result. The graph then selects it and moves to it. Put it inside `Graph`.
 * Works with every renderer.
 */
export function GraphSearch<NodeData = unknown, EdgeData = unknown>(
  props: GraphSearchProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(props, attachGraphSearch, 'top-left')[0]
}

export interface GraphFilterProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphFilterOptions<NodeData, EdgeData>, Reports> {}

/**
 * A button that opens lists of the values in your data. Switching a value off
 * hides its nodes or edges, and the others keep their places. Put it inside
 * `Graph`. Works with every renderer.
 */
export function GraphFilter<NodeData = unknown, EdgeData = unknown>(
  props: GraphFilterProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(props, attachGraphFilter, 'top-right')[0]
}

export interface GraphStylePickerProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphStylePickerOptions<NodeData, EdgeData>, Reports> {}

// A long legend scrolls inside the graph.
const STYLE_PANEL: React.CSSProperties = {
  zIndex: 100,
  display: 'flex',
  maxHeight: PANEL_MAX_HEIGHT
}

/**
 * Two menus with which people choose what the colors and sizes in the graph
 * show, each with its legend. Keep `fields` outside the component. Put it inside
 * `Graph`. Works with every renderer.
 */
export function GraphStylePicker<NodeData = unknown, EdgeData = unknown>(
  props: GraphStylePickerProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(
    props,
    attachGraphStylePicker,
    'top-right',
    STYLE_PANEL
  )[0]
}

export interface GraphGroupPickerProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphGroupPickerOptions<NodeData>, Reports> {}

/**
 * A menu with which people group the nodes by a field of your data, and by a
 * second one inside of the first. `None` brings the graph back as it was. Add
 * `getGroupMenuItems` to a `GraphContextMenu` for groups from a selection. Keep
 * `fields` outside the component. Put it inside `Graph`. Needs the Canvas
 * renderer.
 */
export function GraphGroupPicker<NodeData = unknown, EdgeData = unknown>(
  props: GraphGroupPickerProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(props, attachGraphGroupPicker, 'top-left')[0]
}

export interface GraphHiddenNoteProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData, 'bottom'>,
    Omit<GraphHiddenNoteOptions, Reports> {}

/**
 * Tells how many items `hideItems` and `showOnlyItems` have hidden, with buttons
 * to undo and to show all. Without hidden items, it is not visible. Put it
 * inside `Graph`. Works with every renderer.
 */
export function GraphHiddenNote<NodeData = unknown, EdgeData = unknown>(
  props: GraphHiddenNoteProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(props, attachGraphHiddenNote, 'bottom')[0]
}

export interface GraphDetailsProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphDetailsOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions
> {
  /**
   * Your own content for an item. It replaces the list of the texts and numbers
   * in `data`, unless `fields` is on.
   */
  readonly children?: (item: GraphItem<NodeData, EdgeData>) => React.ReactNode
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. The panel then
   * stays where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * A panel for the selected node or edge, with its data and its neighbors. It
 * closes with the selection. On phones it sits along the bottom. Put it inside
 * `Graph`. Works with every renderer.
 */
export function GraphDetails<NodeData = unknown, EdgeData = unknown>({
  children,
  view,
  className,
  style,
  ...options
}: GraphDetailsProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const [item, setItem] = React.useState<GraphItem<NodeData, EdgeData> | null>(
    null
  )
  useControl<NodeData, EdgeData, GraphDetailsOptions<NodeData, EdgeData>>(
    view,
    {
      ...options,
      fields: options.fields ?? children === undefined,
      onItemChange(next) {
        setItem(next)
        options.onItemChange?.(next)
      }
    },
    (engine, connected) =>
      attachGraphDetails(element.current!, engine, connected)
  )
  return React.createElement(
    'div',
    {
      className,
      style: {
        ...(view === undefined && {
          position: 'absolute',
          inset: '12px 12px calc(12px + var(--graphspotlight-bottom, 0px))',
          // Above the other controls. Only the panel itself takes the pointer.
          zIndex: 101,
          display: 'flex',
          pointerEvents: 'none'
        }),
        ...style
      }
    },
    React.createElement(
      'div',
      { ref: element, style: { display: 'none' } },
      children && item && React.createElement('div', null, children(item))
    )
  )
}

/** Like the entry of the engine. `icon` also takes an element, such as `<Bin />`. */
export interface GraphMenuItem extends Omit<EngineMenuItem, 'icon'> {
  readonly icon?: EngineMenuItem['icon'] | React.ReactElement
}

/** An entry that opens more entries. A function loads them when it opens. */
export interface GraphSubmenu extends Omit<EngineSubmenu, 'icon' | 'items'> {
  readonly icon?: EngineMenuItem['icon'] | React.ReactElement
  readonly items:
    | readonly GraphMenuEntry[]
    | (() => readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>)
}

/** `separator` draws a line. Empty entries are left out. */
export type GraphMenuEntry =
  GraphMenuItem | GraphSubmenu | 'separator' | false | null | undefined

export interface GraphContextMenuProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphContextMenuOptions<NodeData, EdgeData>,
  'items' | 'content' | 'onError'
> {
  /**
   * The entries for a node, an edge or the background. Without entries, the
   * browser shows its own menu. Pass the engine on to `getHideMenuItems`. A
   * promise shows a sign until the entries are there. A key press in the graph
   * also calls it, to find the `shortcut` of an entry.
   */
  readonly items?: (
    target: GraphMenuTarget<NodeData, EdgeData>,
    engine: GraphEngine<NodeData, EdgeData>
  ) => readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>
  /** Your own content above the entries. Return null for none. */
  readonly children?: (
    target: GraphMenuTarget<NodeData, EdgeData>,
    close: () => void
  ) => React.ReactNode
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

/** What `ref` on a `GraphContextMenu` gives. */
export type GraphContextMenuRef = ControlMethods<GraphContextMenuHandle>

export type GraphContextMenuComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphContextMenuProps<NodeData, EdgeData> &
    React.RefAttributes<GraphContextMenuRef>
) => React.ReactElement | null

/** An icon of the app and the place for it in the menu. */
interface MenuIcon {
  readonly id: number
  readonly icon: React.ReactElement
  readonly place: HTMLElement
}
let menuIcons = 0

/**
 * An icon that React draws. Its place belongs to the engine, so only the outer
 * element stays with React, and it never misses one.
 */
function DrawnIcon({ icon, place }: Omit<MenuIcon, 'id'>): React.ReactElement {
  const host = React.useRef<HTMLSpanElement>(null)
  // Once, because a later render must not bring back an icon that is gone.
  React.useLayoutEffect(() => {
    const element = host.current!
    place.append(element)
    return () => element.remove()
  }, [place])
  React.useLayoutEffect(() => fitIcon(host.current!))
  return React.createElement(
    'div',
    null,
    React.createElement(
      'span',
      { ref: host, style: { display: 'contents' } },
      icon
    )
  )
}
const drawMenuIcons = (icons: readonly MenuIcon[]) =>
  icons.map(({ id, icon, place }) =>
    React.createElement(DrawnIcon, { key: id, icon, place })
  )

function GraphContextMenuInner<NodeData, EdgeData>(
  {
    view,
    items,
    children,
    ...options
  }: GraphContextMenuProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphContextMenuRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const [target, setTarget] = React.useState<GraphMenuTarget<
    NodeData,
    EdgeData
  > | null>(null)
  const [icons, setIcons] = React.useState<readonly MenuIcon[]>([])
  const close = () => handle.current?.close()

  const drawIcon = (icon: React.ReactElement) => (place: HTMLElement) => {
    const id = ++menuIcons
    setIcons((all) => [...all, { id, icon, place }])
    return () => setIcons((all) => all.filter((other) => other.id !== id))
  }
  const handle: React.RefObject<GraphContextMenuHandle<NodeData, EdgeData>> =
    useControl<
      NodeData,
      EdgeData,
      GraphContextMenuOptions<NodeData, EdgeData>,
      GraphContextMenuHandle<NodeData, EdgeData>
    >(
      view,
      {
        ...options,
        items:
          items &&
          ((target, engine) =>
            mapMenuEntries(items(target, engine), (item) =>
              React.isValidElement(item.icon)
                ? { ...item, icon: drawIcon(item.icon) }
                : item
            )),
        content:
          children &&
          ((target) => {
            const content = children(target, close)
            if (content === null || content === undefined || content === false)
              return null
            setTarget(target)
            return element.current
          }),
        onOpenChange(target) {
          if (target === null) setTarget(null)
          options.onOpenChange?.(target)
        }
      },
      attachGraphContextMenu
    )
  useMethods(ref, idleContextMenu, handle)
  // The menu takes the inner elements in while it is open. React only removes the
  // outer ones, so it never misses one.
  return React.createElement(
    'div',
    { hidden: true },
    React.createElement(
      'div',
      { key: 'content', ref: element },
      target && children?.(target, close)
    ),
    drawMenuIcons(icons)
  )
}

/**
 * Opens your entries on a right click, a long press, the menu key or Shift+F10.
 * Entries can have an icon, a shortcut, a check mark and a submenu. Put it inside
 * `Graph`. Use either this or `onContextMenu`.
 */
export const GraphContextMenu = /* @__PURE__ */ React.forwardRef(
  GraphContextMenuInner
) as GraphContextMenuComponent

export interface GraphNeighborhoodProps<NodeData = unknown, EdgeData = unknown>
  extends
    ViewProps<NodeData, EdgeData>,
    Omit<GraphNeighborhoodOptions, Reports> {}

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and the camera returns when it ends.
 * Put it inside `Graph`. Works with every renderer.
 */
export function GraphNeighborhood<NodeData = unknown, EdgeData = unknown>({
  view,
  ...options
}: GraphNeighborhoodProps<NodeData, EdgeData>): null {
  useControl(view, options, attachGraphNeighborhood)
  return null
}

export interface GraphExpandProps<NodeData = unknown, EdgeData = unknown>
  extends
    ViewProps<NodeData, EdgeData>,
    Omit<GraphExpandOptions<NodeData, EdgeData>, Reports> {}

/** What `ref` on a `GraphExpand` gives. */
export type GraphExpandRef = ControlMethods<GraphExpandHandle>

export type GraphExpandComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphExpandProps<NodeData, EdgeData> &
    React.RefAttributes<GraphExpandRef>
) => React.ReactElement | null

/**
 * Lets people grow the graph: a button on a node, or a double click, loads its
 * neighbors, shows them beside it and closes them again. Everything else keeps
 * its place. Put it inside `Graph`. The buttons need the Canvas or WebGL renderer.
 */
export const GraphExpand = /* @__PURE__ */ React.forwardRef(
  function GraphExpand<NodeData, EdgeData>(
    { view, ...options }: GraphExpandProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphExpandRef>
  ) {
    const handle = useControl(view, options, attachGraphExpand)
    useMethods(ref, idleExpand, handle)
    return null
  }
) as GraphExpandComponent

export interface GraphGridProps<NodeData = unknown, EdgeData = unknown>
  extends ViewProps<NodeData, EdgeData>, Omit<GraphGridOptions, Reports> {}

/**
 * A grid of dots or lines behind the graph. It moves and scales with the camera
 * and stays calm while people zoom. Exports leave it out unless they get
 * `backdrop: true`. Put it inside `Graph`. Works with Canvas and WebGL.
 */
export function GraphGrid<NodeData = unknown, EdgeData = unknown>({
  view,
  ...options
}: GraphGridProps<NodeData, EdgeData>): null {
  useControl(view, options, attachGraphGrid)
  return null
}

export interface GraphMergedEdgesProps<NodeData = unknown, EdgeData = unknown>
  extends
    ViewProps<NodeData, EdgeData>,
    Omit<GraphMergedEdgesOptions<EdgeData>, Reports> {}

/** What `ref` on a `GraphMergedEdges` gives. */
export type GraphMergedEdgesRef = ControlMethods<GraphMergedEdgesHandle>

export type GraphMergedEdgesComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphMergedEdgesProps<NodeData, EdgeData> &
    React.RefAttributes<GraphMergedEdgesRef>
) => React.ReactElement | null

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number. A double click shows each of them. Your graph
 * stays as it is. Put it inside `Graph`. Works with every renderer.
 */
export const GraphMergedEdges = /* @__PURE__ */ React.forwardRef(
  function GraphMergedEdges<NodeData, EdgeData>(
    { view, ...options }: GraphMergedEdgesProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphMergedEdgesRef>
  ) {
    const handle = useControl(view, options, attachGraphMergedEdges)
    useMethods(ref, idleMergedEdges, handle)
    return null
  }
) as GraphMergedEdgesComponent

export interface GraphPathFinderProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphPathFinderOptions<EdgeData>, Reports> {}

/** What `ref` on a `GraphPathFinder` gives. */
export type GraphPathFinderRef = ControlMethods<GraphPathFinderHandle>

export type GraphPathFinderComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphPathFinderProps<NodeData, EdgeData> &
    React.RefAttributes<GraphPathFinderRef>
) => React.ReactElement | null

/**
 * A button that finds the paths between two nodes. People choose both by a click
 * in the graph or by name, and go through the alternatives. The graph fades
 * everything else. Put it inside `Graph`. Works with every renderer.
 */
export const GraphPathFinder = /* @__PURE__ */ React.forwardRef(
  function GraphPathFinder<NodeData, EdgeData>(
    props: GraphPathFinderProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphPathFinderRef>
  ) {
    const [element, handle] = useCornerControl(
      props,
      attachGraphPathFinder,
      'top-left'
    )
    useMethods(ref, idlePathFinder, handle)
    return element
  }
) as GraphPathFinderComponent

export interface GraphChangesProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphChangesOptions<NodeData, EdgeData>, Reports> {}

/** What `ref` on a `GraphChanges` gives. */
export type GraphChangesRef = ControlMethods<GraphChangesHandle>

export type GraphChangesComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphChangesProps<NodeData, EdgeData> &
    React.RefAttributes<GraphChangesRef>
) => React.ReactElement | null

/**
 * Shows what differs between an earlier version and the graph. New, removed and
 * changed items get a color and a sign, and removed ones appear pale at their old
 * place, without entering the data. A list names the old and the new values, and
 * a switch goes back to either version. Put it inside `Graph`. Works with every
 * renderer.
 */
export const GraphChanges = /* @__PURE__ */ React.forwardRef(
  function GraphChanges<NodeData, EdgeData>(
    props: GraphChangesProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphChangesRef>
  ) {
    const [element, handle] = useCornerControl(
      props,
      attachGraphChanges,
      'top-left'
    )
    useMethods(ref, idleChanges, handle)
    return element
  }
) as GraphChangesComponent

export interface GraphNotesProps
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- The control reads no data.
  extends CornerProps<any, any>, Omit<GraphNotesOptions, Reports> {}

/** What `ref` on a `GraphNotes` gives. */
export type GraphNotesRef = ControlMethods<GraphNotesHandle>

/**
 * Notes on the graph, and a list of all of them. People filter the notes by type
 * and state, sort them, go to their place, write new ones and mark them as done.
 * A press on a note in the graph shrinks it to a badge with its number. Put it
 * inside `Graph`. Works with every renderer.
 */
export const GraphNotes = /* @__PURE__ */ React.forwardRef<
  GraphNotesRef,
  GraphNotesProps
>(function GraphNotes(props, ref) {
  const [element, handle] = useCornerControl(
    props,
    attachGraphNotes,
    'top-left'
  )
  useMethods(ref, idleNotes, handle)
  return element
})

export interface GraphLayoutPickerProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphLayoutPickerOptions<NodeData, EdgeData>, Reports> {}

/** What `ref` on a `GraphLayoutPicker` gives. */
export type GraphLayoutPickerRef = ControlMethods<GraphLayoutPickerHandle>

type GraphLayoutPickerComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphLayoutPickerProps<NodeData, EdgeData> &
    React.RefAttributes<GraphLayoutPickerRef>
) => React.ReactElement | null

/**
 * A list of layouts from which people choose how the graph is arranged, such as
 * from top to bottom or in rings around the selected node. Nodes move to their
 * new places, and `Original` brings back how the graph looked before. New data
 * keeps the chosen layout. Each layout only loads when someone chooses it. Put it
 * inside `Graph`. Works with every renderer.
 */
export const GraphLayoutPicker = /* @__PURE__ */ React.forwardRef(
  function GraphLayoutPicker<NodeData, EdgeData>(
    props: GraphLayoutPickerProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphLayoutPickerRef>
  ) {
    const [element, handle] = useCornerControl(
      props,
      attachGraphLayoutPicker,
      'top-left'
    )
    useMethods(ref, idleLayoutPicker, handle)
    return element
  }
) as GraphLayoutPickerComponent

export interface GraphSavedViewsProps
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- The control reads no data.
  extends CornerProps<any, any>, Omit<GraphSavedViewsOptions, Reports> {}

/** What `ref` on a `GraphSavedViews` gives. */
export type GraphSavedViewsRef = ControlMethods<GraphSavedViewsHandle>

/**
 * A list of views that people save under a name and open again: closed groups,
 * filters, hidden items, the selection, the places of the nodes and the camera.
 * Your app stores them in `onViewsChange`. Put it inside `Graph`. Works with
 * every renderer.
 */
export const GraphSavedViews = /* @__PURE__ */ React.forwardRef<
  GraphSavedViewsRef,
  GraphSavedViewsProps
>(function GraphSavedViews(props, ref) {
  const [element, handle] = useCornerControl(
    props,
    attachGraphSavedViews,
    'top-left'
  )
  useMethods(ref, idleSavedViews, handle)
  return element
})

export interface GraphHistoryProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData, 'top'>,
    Omit<GraphHistoryOptions, Reports> {}

/** What `ref` on a `GraphHistory` gives. */
export type GraphHistoryRef = HistoryMethods

export type GraphHistoryComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphHistoryProps<NodeData, EdgeData> &
    React.RefAttributes<GraphHistoryRef>
) => React.ReactElement | null

/**
 * Buttons that go back and forward through what a person did with the graph:
 * opened groups, filters, a neighborhood, a path, hidden items, selections and
 * moves of the camera. A list names every step. It is independent of the undo of
 * an editor. Put it inside `Graph`. Works with every renderer.
 */
export const GraphHistory = /* @__PURE__ */ React.forwardRef(
  function GraphHistory<NodeData, EdgeData>(
    props: GraphHistoryProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphHistoryRef>
  ) {
    const [element, handle] = useCornerControl(props, attachGraphHistory, 'top')
    useMethods(ref, idleHistory, handle)
    return element
  }
) as GraphHistoryComponent

export interface GraphDescriptionProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphDescriptionOptions, Reports> {}

const DESCRIPTION_PANEL: React.CSSProperties = { zIndex: 100 }

/**
 * Shows the description of the graph in words to everyone. Without it, `Graph`
 * gives the same text to screen readers only. It follows filters and groups. Put
 * it inside `Graph`, or below it with `view`. Works with every renderer.
 */
export function GraphDescription<NodeData = unknown, EdgeData = unknown>(
  props: GraphDescriptionProps<NodeData, EdgeData>
): React.ReactElement {
  return useCornerControl(
    props,
    attachGraphDescription,
    'bottom-left',
    DESCRIPTION_PANEL
  )[0]
}

export interface GraphPopoverProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphPopoverOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions
> {
  /**
   * Your own content for an item. It replaces the list of the texts and numbers
   * in `data`, unless `fields` is on.
   */
  readonly children?: (item: GraphItem<NodeData, EdgeData>) => React.ReactNode
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  /** For the element around the popover. */
  readonly className?: string
}

/**
 * A popover at the selected node or edge, or at the one that `nodeId` or
 * `edgeId` names. It follows its item when the camera or the node moves, and
 * stays inside the graph. Put it inside `Graph`. Works with every renderer.
 */
export function GraphPopover<NodeData = unknown, EdgeData = unknown>({
  children,
  view,
  className,
  ...options
}: GraphPopoverProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const [item, setItem] = React.useState<GraphItem<NodeData, EdgeData> | null>(
    null
  )
  useControl<NodeData, EdgeData, GraphPopoverOptions<NodeData, EdgeData>>(
    view,
    {
      ...options,
      fields: options.fields ?? children === undefined,
      onItemChange(next) {
        setItem(next)
        options.onItemChange?.(next)
      }
    },
    (engine, connected) =>
      attachGraphPopover(element.current!, engine, connected)
  )
  return React.createElement(
    'div',
    { className },
    React.createElement(
      'div',
      { ref: element, style: { display: 'none' } },
      children && item && React.createElement('div', null, children(item))
    )
  )
}

/** Whether two icons look the same. An app makes new elements each time. */
function isSameIcon(a: React.ReactElement, b: React.ReactElement): boolean {
  const plain = ({ props }: React.ReactElement) =>
    JSON.stringify(
      Object.entries(props as object).filter(
        ([, value]) => typeof value !== 'object' && typeof value !== 'function'
      )
    )
  return a.type === b.type && a.key === b.key && plain(a) === plain(b)
}

export interface GraphToolbarProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphToolbarOptions<NodeData, EdgeData>, 'items' | 'onError'> {
  /**
   * The buttons for these items, with the same entries as in a context menu. An
   * entry with an icon shows only the icon and tells its label on hover and
   * focus. An entry with `items` opens a menu. Without buttons and without
   * content of its own, the toolbar stays away.
   */
  readonly items?: (
    items: readonly GraphItem<NodeData, EdgeData>[],
    engine: GraphEngine<NodeData, EdgeData>
  ) => readonly GraphMenuEntry[]
  /** Your own content before the buttons. */
  readonly children?: (
    items: readonly GraphItem<NodeData, EdgeData>[]
  ) => React.ReactNode
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  /** For the element around the toolbar. */
  readonly className?: string
}

/**
 * A toolbar at everything that is selected, or at the items that `nodeIds` and
 * `edgeIds` name. It takes the same entries as `GraphContextMenu`, follows its
 * items, and stays inside the graph. Alt+F10 leads from the graph to it. Put it
 * inside `Graph`. Works with every renderer.
 */
export function GraphToolbar<NodeData = unknown, EdgeData = unknown>({
  items,
  children,
  view,
  className,
  ...options
}: GraphToolbarProps<NodeData, EdgeData>): React.ReactElement {
  type Items = readonly GraphItem<NodeData, EdgeData>[]
  const element = React.useRef<HTMLDivElement>(null)
  const [shown, setShown] = React.useState<Items>([])
  const [icons, setIcons] = React.useState<readonly MenuIcon[]>([])
  /** One function per label. A new one would draw the button again. */
  const drawn = React.useRef(
    new Map<
      string,
      { icon: React.ReactElement; draw(place: HTMLElement): () => void }
    >()
  )
  const drawIcon = (label: string, icon: React.ReactElement) => {
    const known = drawn.current.get(label)
    if (known && isSameIcon(known.icon, icon)) return known.draw
    const draw = (place: HTMLElement) => {
      const id = ++menuIcons
      setIcons((all) => [...all, { id, icon, place }])
      return () => setIcons((all) => all.filter((other) => other.id !== id))
    }
    drawn.current.set(label, { icon, draw })
    return draw
  }
  useControl<NodeData, EdgeData, GraphToolbarOptions<NodeData, EdgeData>>(
    view,
    {
      ...options,
      items:
        items &&
        ((selected, engine) =>
          mapMenuEntries(items(selected, engine), (item) =>
            React.isValidElement(item.icon)
              ? { ...item, icon: drawIcon(item.label, item.icon) }
              : item
          ) as readonly EngineMenuEntry[]),
      onItemsChange(next) {
        setShown(next)
        options.onItemsChange?.(next)
      }
    },
    (engine, connected) =>
      attachGraphToolbar(element.current!, engine, connected)
  )
  return React.createElement(
    'div',
    { className },
    React.createElement(
      'div',
      { key: 'toolbar', ref: element, style: { display: 'none' } },
      // There from the start, so that it comes before the buttons.
      React.createElement(
        'div',
        { style: { display: 'contents' } },
        shown.length > 0 && children?.(shown)
      )
    ),
    React.createElement(
      'div',
      { key: 'icons', hidden: true },
      drawMenuIcons(icons)
    )
  )
}

export interface GraphLoadingProps<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphLoadingOptions {
  /** Your own content instead of the sign and the text. */
  readonly children?: React.ReactNode
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  /** For the element around the indicator. */
  readonly className?: string
}

/**
 * Tells people that the graph is on its way while its first layout runs. It
 * appears after a short delay, and only while there is nothing else to see. Put
 * it inside `Graph`. Works with every renderer.
 */
export function GraphLoading<NodeData = unknown, EdgeData = unknown>({
  children,
  view,
  className,
  ...options
}: GraphLoadingProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphLoadingOptions>(
    view,
    options,
    (engine, connected) =>
      attachGraphLoading(element.current!, engine, connected)
  )
  return React.createElement(
    'div',
    { className },
    React.createElement(
      'div',
      { ref: element, style: { visibility: 'hidden' } },
      children
    )
  )
}

export interface GraphTableProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphTableOptions<NodeData, EdgeData>, Reports> {
  /** The view passed to `onReady` of the graph. Null until then. */
  readonly view: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  /** Fills its parent. Without a height there, it is about ten rows high. */
  readonly style?: React.CSSProperties
}

/**
 * A table of the nodes and edges, for a place next to `Graph`. It lists what the
 * graph shows, and both share the selection. People sort by a column, move the
 * camera with a double click, and copy the rows or save them as CSV. Works with
 * every renderer.
 */
export function GraphTable<NodeData = unknown, EdgeData = unknown>(
  props: GraphTableProps<NodeData, EdgeData>
): React.ReactElement {
  return useElementControl(props, attachGraphTable, { height: '100%' })[0]
}

export interface GraphAnalysisProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphAnalysisOptions<NodeData, EdgeData>, Reports> {}

/** What `ref` on a `GraphAnalysis` gives. */
export type GraphAnalysisRef = ControlMethods<GraphAnalysisHandle>

export type GraphAnalysisComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphAnalysisProps<NodeData, EdgeData> &
    React.RefAttributes<GraphAnalysisRef>
) => React.ReactElement | null

// A long answer scrolls. The buttons in the other corners stay free.
const ANALYSIS_PANEL: React.CSSProperties = {
  zIndex: 100,
  display: 'flex',
  maxHeight: 'max(50%, 100% - 160px)',
  maxWidth: 'calc(100% - 108px)'
}

/**
 * A menu of questions about the graph, such as which nodes connect the others.
 * The answer colors or sizes the graph, with a legend, one sentence that explains
 * it, and a list that leads to the first ten. It counts only what filters leave
 * visible. Put it inside `Graph`. Works with every renderer.
 */
export const GraphAnalysis = /* @__PURE__ */ React.forwardRef(
  function GraphAnalysis<NodeData, EdgeData>(
    props: GraphAnalysisProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphAnalysisRef>
  ) {
    const [element, handle] = useCornerControl(
      props,
      attachGraphAnalysis,
      'top-left',
      ANALYSIS_PANEL
    )
    useMethods(ref, idleAnalysis, handle)
    return element
  }
) as GraphAnalysisComponent

export interface GraphPatternFinderProps<NodeData = unknown, EdgeData = unknown>
  extends
    CornerProps<NodeData, EdgeData>,
    Omit<GraphPatternFinderOptions<NodeData, EdgeData>, Reports> {}

/** What `ref` on a `GraphPatternFinder` gives. */
export type GraphPatternFinderRef = ControlMethods<GraphPatternFinderHandle>

export type GraphPatternFinderComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphPatternFinderProps<NodeData, EdgeData> &
    React.RefAttributes<GraphPatternFinderRef>
) => React.ReactElement | null

/**
 * A button that finds all places with the same structure. People select a few
 * nodes, choose what has to be equal, and go through the places. They can also
 * search for shapes such as triangles. Put it inside `Graph`. Works with every
 * renderer.
 */
export const GraphPatternFinder = /* @__PURE__ */ React.forwardRef(
  function GraphPatternFinder<NodeData, EdgeData>(
    props: GraphPatternFinderProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphPatternFinderRef>
  ) {
    const [element, handle] = useCornerControl(
      props,
      attachGraphPatternFinder,
      'top-left'
    )
    useMethods(ref, idlePatternFinder, handle)
    return element
  }
) as GraphPatternFinderComponent
