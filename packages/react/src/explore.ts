import * as React from 'react'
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
  type GraphChangesHandle,
  type GraphChangesOptions,
  type GraphChangesVersion,
  type GraphAnalysisHandle,
  type GraphAnalysisOptions,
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
  type GraphHistoryHandle,
  type GraphHistoryOptions,
  type GraphHistoryState,
  type GraphItem,
  type GraphItemControlOptions,
  type GraphLoadingOptions,
  type GraphMenuEntry as EngineMenuEntry,
  type GraphMenuItem as EngineMenuItem,
  type GraphMenuTarget,
  type GraphMergedEdgesHandle,
  type GraphMergedEdgesOptions,
  type GraphNeighborhoodOptions,
  type GraphPathFinderHandle,
  type GraphNamedView,
  type GraphNotesHandle,
  type GraphNotesOptions,
  type GraphLayoutPickerHandle,
  type GraphLayoutPickerOptions,
  type GraphSavedViewsHandle,
  type GraphSavedViewsOptions,
  type GraphPathFinderOptions,
  type GraphPatternFinderHandle,
  type GraphPatternFinderOptions,
  type GraphPatternFinderTarget,
  type GraphPopoverOptions,
  type GraphSearchControlOptions,
  type GraphStylePickerOptions,
  type GraphSubmenu as EngineSubmenu,
  type GraphTableOptions,
  type GraphToolbarOptions
} from '@graphspotlight/engine'
import {
  fitIcon,
  LIST_PANEL_Z_INDEX,
  mapMenuEntries,
  PANEL_MAX_HEIGHT
} from '@graphspotlight/engine/internal'
import type { GraphId } from '@graphspotlight/core'
import type {
  GraphAnnotationAnchor,
  GraphItemRef
} from '@graphspotlight/renderer'

import { selectionProposals } from './companion.js'
import { GraphPanel, type GraphPanelPosition } from './controls.js'
import type { GraphRef } from './index.js'
import { graphViewInternals, useGraphView } from './view.js'

interface Handle<Options> {
  (): void
  update(options: Options): void
}

/** Connects a control of the engine with the lifetime of a component. */
export function useControl<
  N,
  E,
  Options,
  Attached extends Handle<Options> = Handle<Options>
>(
  viewProp: GraphRef<N, E> | null | undefined,
  options: Options,
  attach: (engine: GraphEngine<N, E>, options: Options) => Attached | undefined
): React.RefObject<Attached> {
  const contextView = useGraphView<N, E>()
  const view = viewProp ?? contextView
  const handleRef = React.useRef<Attached | null>(null)
  const latest = React.useRef({ options, attach })

  const connect = (own: Options): Options => {
    const internals = view && graphViewInternals.get(view)
    const report: GraphItemControlOptions & {
      onError(error: unknown): void
    } = {
      onViewportChange: (viewport) => internals?.onViewportChange(viewport),
      onSelectionChange: (selection) =>
        view && selectionProposals.get(view)?.(selection),
      onError(error) {
        if (internals) internals.onError(error)
        else throw error
      }
    }
    return { ...own, ...report }
  }

  React.useEffect(() => {
    latest.current = { options, attach }
    handleRef.current?.update(connect(options))
  })
  React.useEffect(() => {
    const engine = view?.getEngine()
    if (!engine) return undefined
    try {
      const { options, attach } = latest.current
      const handle = attach(engine, connect(options))
      if (!handle) return undefined
      handleRef.current = handle
      return () => {
        handleRef.current = null
        handle()
      }
    } catch (error) {
      graphViewInternals.get(view!)?.onError(error)
      return undefined
    }
  }, [view])
  return handleRef
}

/** The middle of an edge, for a panel in its left corner. */
const CENTERED: React.CSSProperties = {
  right: 12,
  width: 'fit-content',
  margin: '0 auto'
}

/** An element for the engine to fill, in a corner of the graph. */
function placed<N, E>(
  element: React.RefObject<HTMLDivElement>,
  {
    position,
    view,
    className,
    style
  }: Pick<GraphSearchProps<N, E>, 'position' | 'view' | 'className' | 'style'>
): React.ReactElement {
  const host = React.createElement('div', { ref: element })
  return position === 'static' || view !== undefined
    ? React.createElement('div', { className, style }, host)
    : React.createElement(
        GraphPanel,
        {
          position: position!,
          className,
          // An open list covers the details.
          style: { zIndex: LIST_PANEL_Z_INDEX, ...style }
        },
        host
      )
}

export interface GraphSearchProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphSearchControlOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * A search field for the graph. Arrow keys and Enter, or a click, choose a
 * result. The graph then selects it and moves to it. Put it inside `Graph`.
 * Works with every renderer.
 */
export function GraphSearch<NodeData = unknown, EdgeData = unknown>({
  position = 'top-left',
  view,
  className,
  style,
  ...options
}: GraphSearchProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphSearchControlOptions<NodeData, EdgeData>>(
    view,
    options,
    (engine, connected) =>
      attachGraphSearch(element.current!, engine, connected)
  )
  return placed(element, { position, view, className, style })
}

export interface GraphFilterProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphFilterOptions<NodeData, EdgeData>, 'onError'> {
  /**
   * Corner of the graph. Defaults to `top-right`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * A button that opens lists of the values in your data. Switching a value off
 * hides its nodes or edges, and the others keep their places. Put it inside
 * `Graph`. Works with every renderer.
 */
export function GraphFilter<NodeData = unknown, EdgeData = unknown>({
  position = 'top-right',
  view,
  className,
  style,
  ...options
}: GraphFilterProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphFilterOptions<NodeData, EdgeData>>(
    view,
    options,
    (engine, connected) =>
      attachGraphFilter(element.current!, engine, connected)
  )
  return placed(element, { position, view, className, style })
}

export interface GraphStylePickerProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphStylePickerOptions<NodeData, EdgeData>, 'onError'> {
  /**
   * Corner of the graph. Defaults to `top-right`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * Two menus with which people choose what the colors and sizes in the graph
 * show, each with its legend. Keep `fields` outside the component. Put it inside
 * `Graph`. Works with every renderer.
 */
export function GraphStylePicker<NodeData = unknown, EdgeData = unknown>({
  position = 'top-right',
  view,
  className,
  style,
  ...options
}: GraphStylePickerProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphStylePickerOptions<NodeData, EdgeData>>(
    view,
    options,
    (engine, connected) =>
      attachGraphStylePicker(element.current!, engine, connected)
  )
  // A long legend scrolls inside the graph.
  const inside = position !== 'static' && view === undefined
  return placed(element, {
    position,
    view,
    className,
    style: inside
      ? {
          zIndex: 100,
          display: 'flex',
          maxHeight: PANEL_MAX_HEIGHT,
          ...style
        }
      : style
  })
}

export interface GraphGroupPickerProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphGroupPickerOptions<NodeData>, 'onError'> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * A menu with which people group the nodes by a field of your data, and by a
 * second one inside of the first. `None` brings the graph back as it was. Add
 * `getGroupMenuItems` to a `GraphContextMenu` for groups from a selection. Keep
 * `fields` outside the component. Put it inside `Graph`. Needs the Canvas
 * renderer.
 */
export function GraphGroupPicker<NodeData = unknown, EdgeData = unknown>({
  position = 'top-left',
  view,
  className,
  style,
  ...options
}: GraphGroupPickerProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphGroupPickerOptions<NodeData>>(
    view,
    options,
    (engine, connected) =>
      attachGraphGroupPicker(element.current!, engine, connected)
  )
  return placed(element, { position, view, className, style })
}

export interface GraphHiddenNoteProps<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphHiddenNoteOptions {
  /**
   * Defaults to `bottom`, the middle of the lower edge. `static` leaves it where
   * you put it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'bottom' | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * Tells how many items `hideItems` and `showOnlyItems` have hidden, with buttons
 * to undo and to show all. Without hidden items, it is not visible. Put it
 * inside `Graph`. Works with every renderer.
 */
export function GraphHiddenNote<NodeData = unknown, EdgeData = unknown>({
  position = 'bottom',
  view,
  className,
  style,
  ...options
}: GraphHiddenNoteProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphHiddenNoteOptions>(
    view,
    options,
    (engine, connected) =>
      attachGraphHiddenNote(element.current!, engine, connected)
  )
  const isCentered = position === 'bottom' && view === undefined
  return placed(element, {
    position: position === 'bottom' ? 'bottom-left' : position,
    view,
    className,
    style: isCentered ? { ...CENTERED, ...style } : style
  })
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

export interface GraphContextMenuRef {
  /**
   * Opens the menu for a node or an edge, or for the background with `null`. With
   * `anchor`, such as a button, the menu opens at this element, and a second call
   * closes it. Returns false when no menu is open afterwards.
   */
  open(item: GraphItemRef | null, anchor?: Element): boolean
  close(): void
}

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
  React.useImperativeHandle(
    ref,
    () => ({
      open: (item, anchor) => handle.current?.open(item, anchor) ?? false,
      close: () => handle.current?.close()
    }),
    []
  )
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

export interface GraphNeighborhoodProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphNeighborhoodOptions, 'onViewportChange' | 'onError'> {
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

/**
 * Shows only what is within a number of steps of a node, and hides or fades the
 * rest. Nodes keep their places, and the camera returns when it ends.
 * Put it inside `Graph`. Works with every renderer.
 */
export function GraphNeighborhood<NodeData = unknown, EdgeData = unknown>({
  view,
  ...options
}: GraphNeighborhoodProps<NodeData, EdgeData>): null {
  useControl<NodeData, EdgeData, GraphNeighborhoodOptions>(
    view,
    options,
    attachGraphNeighborhood
  )
  return null
}

export interface GraphExpandProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphExpandOptions<NodeData, EdgeData>,
  'onViewportChange' | 'onError'
> {
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

export interface GraphExpandRef {
  /** Shows neighbors of a node, or the next part of them. */
  open(nodeId: GraphId): void
  /** Hides the neighbors that no other opened node needs. */
  close(nodeId: GraphId): void
  getOpened(): readonly GraphId[]
}

export type GraphExpandComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphExpandProps<NodeData, EdgeData> &
    React.RefAttributes<GraphExpandRef>
) => React.ReactElement | null

function GraphExpandInner<NodeData, EdgeData>(
  { view, ...options }: GraphExpandProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphExpandRef>
): null {
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphExpandOptions<NodeData, EdgeData>,
    GraphExpandHandle<NodeData, EdgeData>
  >(view, options, attachGraphExpand)
  React.useImperativeHandle(
    ref,
    () => ({
      open: (nodeId) => handle.current?.open(nodeId),
      close: (nodeId) => handle.current?.close(nodeId),
      getOpened: () => handle.current?.getOpened() ?? []
    }),
    []
  )
  return null
}

/**
 * Lets people grow the graph: a button on a node, or a double click, loads its
 * neighbors, shows them beside it and closes them again. Everything else keeps
 * its place. Put it inside `Graph`. The buttons need the Canvas or WebGL renderer.
 */
export const GraphExpand = /* @__PURE__ */ React.forwardRef(
  GraphExpandInner
) as GraphExpandComponent

export interface GraphGridProps<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphGridOptions {
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

/**
 * A grid of dots or lines behind the graph. It moves and scales with the camera
 * and stays calm while people zoom. Exports leave it out unless they get
 * `backdrop: true`. Put it inside `Graph`. Works with Canvas and WebGL.
 */
export function GraphGrid<NodeData = unknown, EdgeData = unknown>({
  view,
  ...options
}: GraphGridProps<NodeData, EdgeData>): null {
  useControl<NodeData, EdgeData, GraphGridOptions>(
    view,
    options,
    attachGraphGrid
  )
  return null
}

export interface GraphMergedEdgesProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphMergedEdgesOptions<EdgeData>, 'onError'> {
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

export interface GraphMergedEdgesRef {
  /** Shows each edge of a line. Takes the id of the line or of an edge in it. */
  open(edgeId: GraphId): void
  /** Draws the edges as one line again. Without an id, all of them. */
  close(edgeId?: GraphId): void
  getOpened(): readonly GraphId[]
}

export type GraphMergedEdgesComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphMergedEdgesProps<NodeData, EdgeData> &
    React.RefAttributes<GraphMergedEdgesRef>
) => React.ReactElement | null

function GraphMergedEdgesInner<NodeData, EdgeData>(
  { view, ...options }: GraphMergedEdgesProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphMergedEdgesRef>
): null {
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphMergedEdgesOptions<EdgeData>,
    GraphMergedEdgesHandle<EdgeData>
  >(view, options, attachGraphMergedEdges)
  React.useImperativeHandle(
    ref,
    () => ({
      open: (edgeId) => handle.current?.open(edgeId),
      close: (edgeId) => handle.current?.close(edgeId),
      getOpened: () => handle.current?.getOpened() ?? []
    }),
    []
  )
  return null
}

/**
 * Draws all edges in one direction between the same two nodes as one line that
 * gets wider with their number. A double click shows each of them. Your graph
 * stays as it is. Put it inside `Graph`. Works with every renderer.
 */
export const GraphMergedEdges = /* @__PURE__ */ React.forwardRef(
  GraphMergedEdgesInner
) as GraphMergedEdgesComponent

export interface GraphPathFinderProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphPathFinderOptions<EdgeData>,
  keyof GraphItemControlOptions | 'onError'
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphPathFinderRef {
  /** Opens the panel, for example from a menu entry. */
  open(ends?: {
    readonly sourceId?: GraphId | null
    readonly targetId?: GraphId | null
    readonly moreIds?: readonly GraphId[]
  }): void
  close(): void
}

export type GraphPathFinderComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphPathFinderProps<NodeData, EdgeData> &
    React.RefAttributes<GraphPathFinderRef>
) => React.ReactElement | null

function GraphPathFinderInner<NodeData, EdgeData>(
  {
    position = 'top-left',
    view,
    className,
    style,
    ...options
  }: GraphPathFinderProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphPathFinderRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphPathFinderOptions<EdgeData>,
    GraphPathFinderHandle<EdgeData>
  >(view, options, (engine, connected) =>
    attachGraphPathFinder(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      open: (ends) => handle.current?.open(ends),
      close: () => handle.current?.close()
    }),
    []
  )
  return placed(element, { position, view, className, style })
}

/**
 * A button that finds the paths between two nodes. People choose both by a click
 * in the graph or by name, and go through the alternatives. The graph fades
 * everything else. Put it inside `Graph`. Works with every renderer.
 */
export const GraphPathFinder = /* @__PURE__ */ React.forwardRef(
  GraphPathFinderInner
) as GraphPathFinderComponent

export interface GraphChangesProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphChangesOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions | 'onError'
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphChangesRef {
  /** Goes to the next change, and from the last one to the first. */
  next(): void
  previous(): void
  setVersion(version: GraphChangesVersion): void
}

export type GraphChangesComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphChangesProps<NodeData, EdgeData> &
    React.RefAttributes<GraphChangesRef>
) => React.ReactElement | null

function GraphChangesInner<NodeData, EdgeData>(
  {
    position = 'top-left',
    view,
    className,
    style,
    ...options
  }: GraphChangesProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphChangesRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphChangesOptions<NodeData, EdgeData>,
    GraphChangesHandle<NodeData, EdgeData>
  >(view, options, (engine, connected) =>
    attachGraphChanges(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      next: () => handle.current?.next(),
      previous: () => handle.current?.previous(),
      setVersion: (version) => handle.current?.setVersion(version)
    }),
    []
  )
  return placed(element, { position, view, className, style })
}

/**
 * Shows what differs between an earlier version and the graph. New, removed and
 * changed items get a color and a sign, and removed ones appear pale at their old
 * place, without entering the data. A list names the old and the new values, and
 * a switch goes back to either version. Put it inside `Graph`. Works with every
 * renderer.
 */
export const GraphChanges = /* @__PURE__ */ React.forwardRef(
  GraphChangesInner
) as GraphChangesComponent

export interface GraphNotesProps extends Omit<
  GraphNotesOptions,
  keyof GraphItemControlOptions | 'onError'
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly view?: GraphRef<any, any> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphNotesRef {
  /** Selects a note and moves the camera to its place. */
  goTo(id: string): void
  /**
   * Opens the form for a new note, for example from a context menu. Without an
   * anchor, the note goes to the selected node or edge.
   */
  add(anchor?: GraphAnnotationAnchor): void
}

/**
 * Notes on the graph, and a list of all of them. People filter the notes by type
 * and state, sort them, go to their place, write new ones and mark them as done.
 * A press on a note in the graph shrinks it to a badge with its number. Put it
 * inside `Graph`. Works with every renderer.
 */
export const GraphNotes = /* @__PURE__ */ React.forwardRef<
  GraphNotesRef,
  GraphNotesProps
>(function GraphNotes(
  { position = 'top-left', view, className, style, ...options },
  ref
) {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    unknown,
    unknown,
    GraphNotesOptions,
    GraphNotesHandle
  >(view, options, (engine, connected) =>
    attachGraphNotes(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      goTo: (id) => handle.current?.goTo(id),
      add: (anchor) => handle.current?.add(anchor)
    }),
    []
  )
  return placed(element, { position, view, className, style })
})

export interface GraphLayoutPickerProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphLayoutPickerOptions<NodeData, EdgeData>, 'onError'> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphLayoutPickerRef {
  /** The ID of the chosen layout, or null for the one of the graph itself. */
  getChoice(): string | null
  /**
   * Arranges the graph with this layout. Null goes back to how the graph looked
   * before. The current choice arranges the graph again. Resolves once the nodes
   * have their new places.
   */
  setChoice(choice: string | null): Promise<void>
}

type GraphLayoutPickerComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphLayoutPickerProps<NodeData, EdgeData> &
    React.RefAttributes<GraphLayoutPickerRef>
) => React.ReactElement | null

function GraphLayoutPickerInner<NodeData, EdgeData>(
  {
    position = 'top-left',
    view,
    className,
    style,
    ...options
  }: GraphLayoutPickerProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphLayoutPickerRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphLayoutPickerOptions<NodeData, EdgeData>,
    GraphLayoutPickerHandle<NodeData, EdgeData>
  >(view, options, (engine, connected) =>
    attachGraphLayoutPicker(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      getChoice: () => handle.current?.getChoice() ?? null,
      setChoice: (choice) =>
        handle.current?.setChoice(choice) ?? Promise.resolve()
    }),
    []
  )
  return placed(element, { position, view, className, style })
}

/**
 * A list of layouts from which people choose how the graph is arranged, such as
 * from top to bottom or in rings around the selected node. Nodes move to their
 * new places, and `Original` brings back how the graph looked before. New data
 * keeps the chosen layout. Each layout only loads when someone chooses it. Put it
 * inside `Graph`. Works with every renderer.
 */
export const GraphLayoutPicker = /* @__PURE__ */ React.forwardRef(
  GraphLayoutPickerInner
) as GraphLayoutPickerComponent

export interface GraphSavedViewsProps extends Omit<
  GraphSavedViewsOptions,
  keyof GraphItemControlOptions | 'onError'
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly view?: GraphRef<any, any> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphSavedViewsRef {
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
 * Your app stores them in `onViewsChange`. Put it inside `Graph`. Works with
 * every renderer.
 */
export const GraphSavedViews = /* @__PURE__ */ React.forwardRef<
  GraphSavedViewsRef,
  GraphSavedViewsProps
>(function GraphSavedViews(
  { position = 'top-left', view, className, style, ...options },
  ref
) {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    unknown,
    unknown,
    GraphSavedViewsOptions,
    GraphSavedViewsHandle
  >(view, options, (engine, connected) =>
    attachGraphSavedViews(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      save: (name) => handle.current?.save(name) ?? null,
      open: (id) => handle.current?.open(id) ?? false,
      getViews: () => handle.current?.getViews() ?? [],
      setViews: (views) => handle.current?.setViews(views)
    }),
    []
  )
  return placed(element, { position, view, className, style })
})

export interface GraphHistoryProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphHistoryOptions, keyof GraphItemControlOptions | 'onError'> {
  /**
   * Defaults to `top`, the middle of the upper edge. `static` leaves it where you
   * put it, for example in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'top' | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphHistoryRef {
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

export type GraphHistoryComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphHistoryProps<NodeData, EdgeData> &
    React.RefAttributes<GraphHistoryRef>
) => React.ReactElement | null

function GraphHistoryInner<NodeData, EdgeData>(
  {
    position = 'top',
    view,
    className,
    style,
    ...options
  }: GraphHistoryProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphHistoryRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphHistoryOptions,
    GraphHistoryHandle
  >(view, options, (engine, connected) =>
    attachGraphHistory(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      back: () => handle.current?.back() ?? false,
      forward: () => handle.current?.forward() ?? false,
      goTo: (index) => handle.current?.goTo(index) ?? false,
      getState: () => handle.current?.getState() ?? null,
      setState: (state) => handle.current?.setState(state),
      clear: () => handle.current?.clear()
    }),
    []
  )
  return placed(element, {
    position: position === 'top' ? 'top-left' : position,
    view,
    className,
    style: position === 'top' ? { ...CENTERED, ...style } : style
  })
}

/**
 * Buttons that go back and forward through what a person did with the graph:
 * opened groups, filters, a neighborhood, a path, hidden items, selections and
 * moves of the camera. A list names every step. It is independent of the undo of
 * an editor. Put it inside `Graph`. Works with every renderer.
 */
export const GraphHistory = /* @__PURE__ */ React.forwardRef(
  GraphHistoryInner
) as GraphHistoryComponent

export interface GraphDescriptionProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphDescriptionOptions, 'onError'> {
  /**
   * Corner of the graph. Defaults to `bottom-left`. `static` leaves it where you
   * put it.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`, for example to show the text below it: the view
   * passed to `onReady`. It then stays where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

/**
 * Shows the description of the graph in words to everyone. Without it, `Graph`
 * gives the same text to screen readers only. It follows filters and groups. Put
 * it inside `Graph`, or below it with `view`. Works with every renderer.
 */
export function GraphDescription<NodeData = unknown, EdgeData = unknown>({
  position = 'bottom-left',
  view,
  className,
  style,
  ...options
}: GraphDescriptionProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphDescriptionOptions>(
    view,
    options,
    (engine, connected) =>
      attachGraphDescription(element.current!, engine, connected)
  )
  return placed(element, {
    position,
    view,
    className,
    style: { zIndex: 100, ...style }
  })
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
> extends Omit<
  GraphTableOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions | 'onError'
> {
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
export function GraphTable<NodeData = unknown, EdgeData = unknown>({
  view,
  className,
  style,
  ...options
}: GraphTableProps<NodeData, EdgeData>): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  useControl<NodeData, EdgeData, GraphTableOptions<NodeData, EdgeData>>(
    view,
    options,
    (engine, connected) => attachGraphTable(element.current!, engine, connected)
  )
  return React.createElement(
    'div',
    { className, style: { height: '100%', ...style } },
    React.createElement('div', { ref: element })
  )
}

export interface GraphAnalysisProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphAnalysisOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions | 'onError'
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphAnalysisRef {
  /** Asks the question with this ID. Null takes the answer away. */
  ask(questionId: string | null): void
  /** The question that has an answer or is being answered. */
  getQuestion(): string | null
}

export type GraphAnalysisComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphAnalysisProps<NodeData, EdgeData> &
    React.RefAttributes<GraphAnalysisRef>
) => React.ReactElement | null

function GraphAnalysisInner<NodeData, EdgeData>(
  {
    position = 'top-left',
    view,
    className,
    style,
    ...options
  }: GraphAnalysisProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphAnalysisRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphAnalysisOptions<NodeData, EdgeData>,
    GraphAnalysisHandle<NodeData, EdgeData>
  >(view, options, (engine, connected) =>
    attachGraphAnalysis(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      ask: (questionId) => handle.current?.ask(questionId),
      getQuestion: () => handle.current?.getQuestion() ?? null
    }),
    []
  )
  // A long answer scrolls. The buttons in the other corners stay free.
  const inside = position !== 'static' && view === undefined
  return placed(element, {
    position,
    view,
    className,
    style: inside
      ? {
          zIndex: 100,
          display: 'flex',
          maxHeight: 'max(50%, 100% - 160px)',
          maxWidth: 'calc(100% - 108px)',
          ...style
        }
      : style
  })
}

/**
 * A menu of questions about the graph, such as which nodes connect the others.
 * The answer colors or sizes the graph, with a legend, one sentence that explains
 * it, and a list that leads to the first ten. It counts only what filters leave
 * visible. Put it inside `Graph`. Works with every renderer.
 */
export const GraphAnalysis = /* @__PURE__ */ React.forwardRef(
  GraphAnalysisInner
) as GraphAnalysisComponent

export interface GraphPatternFinderProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphPatternFinderOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions | 'onError'
> {
  /**
   * Corner of the graph. Defaults to `top-left`. `static` leaves it where you put
   * it, for example next to another control in a `GraphPanel`.
   */
  readonly position?: GraphPanelPosition | 'static'
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. It then stays
   * where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphPatternFinderRef {
  /** Opens the panel, and searches when there is something to search for. */
  open(target?: GraphPatternFinderTarget): void
  close(): void
}

export type GraphPatternFinderComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphPatternFinderProps<NodeData, EdgeData> &
    React.RefAttributes<GraphPatternFinderRef>
) => React.ReactElement | null

function GraphPatternFinderInner<NodeData, EdgeData>(
  {
    position = 'top-left',
    view,
    className,
    style,
    ...options
  }: GraphPatternFinderProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphPatternFinderRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphPatternFinderOptions<NodeData, EdgeData>,
    GraphPatternFinderHandle<NodeData, EdgeData>
  >(view, options, (engine, connected) =>
    attachGraphPatternFinder(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      open: (target) => handle.current?.open(target),
      close: () => handle.current?.close()
    }),
    []
  )
  return placed(element, { position, view, className, style })
}

/**
 * A button that finds all places with the same structure. People select a few
 * nodes, choose what has to be equal, and go through the places. They can also
 * search for shapes such as triangles. Put it inside `Graph`. Works with every
 * renderer.
 */
export const GraphPatternFinder = /* @__PURE__ */ React.forwardRef(
  GraphPatternFinderInner
) as GraphPatternFinderComponent
