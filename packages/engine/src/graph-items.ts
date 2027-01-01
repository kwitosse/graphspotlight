import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot,
  Point
} from '@graphspotlight/core'
import type {
  ResolvedTheme,
  ViewportPartial,
  ViewportState
} from '@graphspotlight/renderer'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'
import { getViewParts, type ViewPart } from './view-parts.js'

/** A node, or an edge with its two nodes. */
export type GraphItem<NodeData = unknown, EdgeData = unknown> =
  | { readonly type: 'node'; readonly node: GraphNode<NodeData> }
  | {
      readonly type: 'edge'
      readonly edge: GraphEdge<EdgeData>
      readonly source: GraphNode<NodeData> | undefined
      readonly target: GraphNode<NodeData> | undefined
    }

export interface GraphItemSelection {
  readonly selectedNodeIds: readonly GraphId[]
  readonly selectedEdgeIds: readonly GraphId[]
}

/** How a control that moves through the graph reports to the app. */
export interface GraphItemControlOptions {
  /**
   * Applies the selection that a person made in the control. Defaults to
   * selecting on the engine.
   */
  readonly onSelectionChange?: (selection: GraphItemSelection) => void
  /** Called after the control has moved the camera. */
  readonly onViewportChange?: (viewport: ViewportState) => void
}

export const nodeName = (node: GraphNode): string =>
  node.label || String(node.id)

/** The label. An edge without one is named by its nodes. */
export function itemName(item: GraphItem): string {
  return (item.type === 'edge' && item.edge.label) || endsName(item)
}

function endsName(item: GraphItem): string {
  if (item.type === 'node') return nodeName(item.node)
  const { edge, source, target } = item
  return `${source ? nodeName(source) : edge.source} ${edge.directed ? '→' : '—'} ${target ? nodeName(target) : edge.target}`
}

/** For lists: several edges often have the same label, so it names the nodes, too. */
export function listName(item: GraphItem): string {
  const label = item.type === 'edge' && item.edge.label
  return endsName(item) + (label ? ` (${label})` : '')
}

export function edgeItem<N, E>(
  edge: GraphEdge<E>,
  { nodes }: Pick<GraphSnapshot<N, E>, 'nodes'>
): GraphItem<N, E> {
  return {
    type: 'edge',
    edge,
    source: nodes.find(({ key }) => key === edge.sourceKey),
    target: nodes.find(({ key }) => key === edge.targetKey)
  }
}

export function findItem<N, E>(
  snapshot: GraphSnapshot<N, E>,
  type: 'node' | 'edge',
  id: GraphId
): GraphItem<N, E> | undefined {
  if (type === 'node') {
    const node = snapshot.nodes.find(({ key }) => key === String(id))
    return node && { type, node }
  }
  const edge = snapshot.edges.find(({ key }) => key === String(id))
  return edge && edgeItem(edge, snapshot)
}

/** The items with these IDs, in the order of the graph and nodes first. */
export function findItems<N, E>(
  snapshot: GraphSnapshot<N, E>,
  nodeIds: readonly GraphId[],
  edgeIds: readonly GraphId[]
): readonly GraphItem<N, E>[] {
  const nodeKeys = new Set(nodeIds.map(String))
  const edgeKeys = new Set(edgeIds.map(String))
  const nodes = nodeKeys.size
    ? snapshot.nodes.filter(({ key }) => nodeKeys.has(key))
    : []
  const edges = edgeKeys.size
    ? snapshot.edges.filter(({ key }) => edgeKeys.has(key))
    : []
  const ends = new Set(
    edges.flatMap(({ sourceKey, targetKey }) => [sourceKey, targetKey])
  )
  const nodeByKey = new Map(
    ends.size
      ? snapshot.nodes
          .filter(({ key }) => ends.has(key))
          .map((node) => [node.key, node] as const)
      : []
  )
  return [
    ...nodes.map((node): GraphItem<N, E> => ({ type: 'node', node })),
    ...edges.map((edge): GraphItem<N, E> => ({
      type: 'edge',
      edge,
      source: nodeByKey.get(edge.sourceKey),
      target: nodeByKey.get(edge.targetKey)
    }))
  ]
}

export function selectItem<N, E>(
  engine: GraphEngine<N, E>,
  item: GraphItem<N, E> | null,
  { onSelectionChange }: GraphItemControlOptions
): void {
  const selection: GraphItemSelection = {
    selectedNodeIds: item?.type === 'node' ? [item.node.id] : [],
    selectedEdgeIds: item?.type === 'edge' ? [item.edge.id] : []
  }
  if (onSelectionChange) onSelectionChange(selection)
  else
    engine.setInteractionState({
      ...engine.getInteractionState(),
      ...selection
    })
}

/**
 * How the graph around a menu or a toolbar takes over a selection. Their entries
 * are plain functions, so they find it here.
 */
export const selectionReports = new WeakMap<
  object,
  NonNullable<GraphItemControlOptions['onSelectionChange']>
>()

/** The components pass their report on with the options. */
export function keepSelectionReport(
  engine: object,
  { onSelectionChange }: GraphItemControlOptions
): void {
  if (onSelectionChange) selectionReports.set(engine, onSelectionChange)
}

/** Moves the camera to an item and zooms in to at least `zoom`. */
export function showItem<N, E>(
  engine: GraphEngine<N, E>,
  item: GraphItem<N, E>,
  { onViewportChange }: GraphItemControlOptions,
  zoom = 0
): void {
  const ends = item.type === 'node' ? [item.node] : [item.source, item.target]
  const [from, to = from] = ends.flatMap((node): Point[] =>
    node?.position ? [node.position] : []
  )
  if (!from || !to) return
  const current = engine.getViewport()
  const target = {
    center: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
    zoom: Math.max(current.zoom, Math.min(zoom, current.maxZoom))
  }
  void moveCamera(engine, target, { onViewportChange })
}

/** Longer than any layout takes. An app can also refuse to open a group. */
const OPENING_MS = 10_000
/** What moves the camera, selects or opens something. */
const BY_HAND = ['pointerdown', 'wheel', 'keydown'] as const

/** Asks to open the groups around a node. False when nobody can open them. */
function openGroupsAround<N, E>(
  engine: GraphEngine<N, E>,
  nodeKey: string
): boolean {
  const keeper = getViewParts(engine).get('groups') as
    ViewPart<readonly string[]> | undefined
  const around = new Set(
    (engine.viewSnapshot().groups ?? [])
      .filter(
        ({ collapsed, sourceNodeKeys }) =>
          collapsed && sourceNodeKeys.includes(nodeKey)
      )
      .map(({ id }) => id)
  )
  if (!keeper || around.size === 0) return false
  keeper.write(keeper.read().filter((id) => !around.has(id)))
  return true
}

/**
 * Opens the closed groups around a node. Once the node has its place, selects
 * it and moves the camera there. Gives up when the person does something else
 * in the meantime. Returns how to stop waiting, or undefined when no group can
 * be opened.
 */
export function openItem<N, E>(
  engine: GraphEngine<N, E>,
  key: string,
  options: GraphItemControlOptions,
  zoom?: number
): (() => void) | undefined {
  const selection = () => {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    return JSON.stringify([selectedNodeIds, selectedEdgeIds])
  }
  const before = selection()
  if (!openGroupsAround(engine, key)) return undefined
  const until = performance.now() + OPENING_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  const check = () => {
    timer = undefined
    if (performance.now() > until || selection() !== before) return stop()
    const view = engine.getViewState()
    if (
      view.status !== 'current' ||
      engine.getDiagnostics().runtime.activeLayouts > 0
    )
      return
    const node = view.snapshot.nodes.find((node) => node.key === key)
    if (!node || node.needsLayout) return
    stop()
    const item: GraphItem<N, E> = { type: 'node', node }
    selectItem(engine, item, options)
    showItem(engine, item, options, zoom)
  }
  const listening = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') stop()
    // The layout ends after its event, and one frame can bring several.
    else timer ??= setTimeout(check)
  })
  const surface = graphSurface(engine)
  const stop = () => {
    for (const type of BY_HAND) surface?.removeEventListener(type, stop, true)
    listening()
    clearTimeout(timer)
  }
  // The layout moves the camera as well, so its events cannot tell who did it.
  for (const type of BY_HAND) surface?.addEventListener(type, stop, true)
  return stop
}

/** Moves the camera, at once for people who want less motion. */
export async function moveCamera<N, E>(
  engine: GraphEngine<N, E>,
  target: Pick<ViewportPartial, 'center' | 'zoom' | 'minZoom' | 'maxZoom'>,
  { onViewportChange }: GraphItemControlOptions
): Promise<void> {
  if (matches('(prefers-reduced-motion: reduce)')) {
    const viewport = engine.setViewport(target)
    onViewportChange?.(viewport)
    return
  }
  const { status } = await engine.animateViewport(target, {
    durationMs: 350,
    // A timeline that plays or a new filter does not stop it halfway.
    graphUpdates: 'continue',
    useTargetZoomLimits: target.minZoom !== undefined
  }).finished
  if (status === 'completed') onViewportChange?.(engine.getViewport())
}

export const matches = (query: string) =>
  globalThis.matchMedia?.(query).matches === true

/** Rows are taller for fingers than for a mouse. */
export const rowHeight = () => (matches('(pointer: coarse)') ? 44 : 30)

export const PANEL_STYLE =
  'box-sizing:border-box;border:1px solid;border-radius:6px;font:13px/1.4 system-ui,sans-serif;text-align:left;'
export const ROW_STYLE =
  'display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;margin:0;padding:4px 10px;border:0;border-radius:4px;background:none;color:inherit;font:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer;'

export function paintPanel(element: HTMLElement, theme: ResolvedTheme): void {
  element.style.borderColor = theme.edge.stroke
  element.style.background = theme.backgroundColor
  element.style.color = theme.label.fill
  element.style.colorScheme = renderColorScheme(theme)
}

/** A panel with a list that folds. On the graph, it leaves some of it free. */
export function paintFoldingPanel<N, E>(
  element: HTMLElement,
  engine: GraphEngine<N, E>,
  widest: number,
  title: string
): void {
  const { width, height } = engine.getViewport()
  const inside = graphSurface(engine)?.contains(element) === true
  element.style.cssText = `${PANEL_STYLE}display:flex;flex-direction:column;width:${inside && width > 24 ? `${Math.min(widest, width - 24)}px` : '100%'};${inside && height > 24 ? `max-height:${Math.max(160, height - 24)}px;` : ''}padding:4px;overflow:hidden;`
  paintPanel(element, engine.getTheme())
  element.setAttribute('role', 'group')
  element.setAttribute('aria-label', title)
}

/** Shows whether a list is open. Screen readers learn it from the button. */
export function createFoldArrow(
  document: Document,
  isOpen: boolean
): HTMLElement {
  const arrow = create(document, 'span', '', isOpen ? '▴' : '▾')
  arrow.setAttribute('aria-hidden', 'true')
  return arrow
}

/** Whether an open panel of this width would hide the graph, as on a phone. */
export const hidesGraph = <N, E>(
  engine: GraphEngine<N, E>,
  element: HTMLElement,
  width: number
): boolean =>
  graphSurface(engine)?.contains(element) === true &&
  engine.getViewport().width < width * 2

/** Marks the row under the pointer or the one that the keyboard reached. */
export function markRow(row: HTMLElement, active: boolean): void {
  row.style.background = active
    ? 'color-mix(in srgb, currentColor 12%, transparent)'
    : 'none'
}

/** Creates an element with its style and text. */
export function create<Name extends keyof HTMLElementTagNameMap>(
  document: Document,
  name: Name,
  style = '',
  text = ''
): HTMLElementTagNameMap[Name] {
  const element = document.createElement(name)
  // Without a type, it would send a form around the graph.
  if (name === 'button') element.setAttribute('type', 'button')
  element.style.cssText = style
  if (text) element.textContent = text
  return element
}

/** Returns a function that gives an element back as it was. */
export function keepAttributes(
  element: HTMLElement,
  names: readonly string[]
): () => void {
  const before = names.map(
    (name) => [name, element.getAttribute(name)] as const
  )
  return () => {
    for (const [name, value] of before)
      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
  }
}

/** Moves a text out of sight. Screen readers still read it. */
export const UNSEEN_STYLE =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'

/** The keyboard goes on in the list of items when its button is gone. */
export function focusGraph(surface: HTMLElement | null | undefined): void {
  const list = surface?.querySelector<HTMLElement>(
    '[data-graphspotlight-item-list]'
  )
  ;(list ?? surface)?.focus({ preventScroll: true })
}

/** The element that shows the graph, or null while it is not mounted. */
export const graphSurface = <N, E>(
  engine: GraphEngine<N, E>
): HTMLElement | null => engine['state'].mountOwner?.container ?? null

/** On a narrower graph, a list inside of it would cover too much. */
const WIDE = 480

/** Whether the element lies on a graph that is as narrow as a phone. */
export function isOnNarrowGraph<N, E>(
  engine: GraphEngine<N, E>,
  element: HTMLElement
): boolean {
  const surface = graphSurface(engine)
  const width = surface?.contains(element) ? surface.clientWidth : 0
  return width > 0 && width < WIDE
}

/** Keys arrive at the surface or at the hidden list of its items. */
export const isGraphKey = (
  surface: HTMLElement,
  target: EventTarget | null
): boolean =>
  target === surface ||
  ((target as Element).parentElement === surface &&
    (target as Element).hasAttribute('data-graphspotlight-item-list'))

/**
 * Opens a list next to its anchor, towards the side with more room. It stays
 * inside the graph, or inside the window when the anchor is elsewhere.
 */
export function placeList(
  list: HTMLElement,
  anchor: HTMLElement,
  surface: HTMLElement | null
): void {
  const window = anchor.ownerDocument.defaultView!
  const at = anchor.getBoundingClientRect()
  const area = surface?.contains(anchor)
    ? surface.getBoundingClientRect()
    : { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth }
  const above = at.top - area.top
  const below = area.bottom - at.bottom
  const opensUp = above > below
  const alignsRight = at.left - area.left > area.right - at.right
  const { style } = list
  style.position = 'absolute'
  style.top = opensUp ? 'auto' : 'calc(100% + 4px)'
  style.bottom = opensUp ? 'calc(100% + 4px)' : 'auto'
  style.left = alignsRight ? 'auto' : '0'
  style.right = alignsRight ? '0' : 'auto'
  style.maxHeight = `${Math.max(96, (opensUp ? above : below) - 16)}px`
}

/** Texts and numbers in the data of an item, one entry per field. */
export function dataFields(
  data: unknown
): readonly (readonly [string, string])[] {
  if (typeof data !== 'object' || data === null) return []
  return Object.entries(data).flatMap(([name, value]) => {
    const values: unknown[] = Array.isArray(value) ? value : [value]
    const text = values
      .filter((entry) => /^(string|number|boolean)$/.test(typeof entry))
      .join(', ')
    return text ? [[name, text] as const] : []
  })
}

export const recordOf = <N, E>(
  item: GraphItem<N, E>
): GraphNode<N> | GraphEdge<E> => (item.type === 'node' ? item.node : item.edge)

/** Moving a node makes a new record, but shows nothing new. */
export const showsSameItem = (
  a: GraphItem | null,
  b: GraphItem | null
): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.type === b.type &&
    recordOf(a).key === recordOf(b).key &&
    recordOf(a).data === recordOf(b).data &&
    itemName(a) === itemName(b))

/** The name of an item and a button that closes its panel. */
export function createItemHeader(document: Document) {
  const header = create(
    document,
    'div',
    'display:flex;align-items:flex-start;gap:8px;'
  )
  const heading = create(
    document,
    'div',
    'flex:1;padding:6px 0;font-size:15px;font-weight:600;overflow-wrap:anywhere;'
  )
  heading.setAttribute('role', 'heading')
  heading.setAttribute('aria-level', '2')
  const closeButton = create(document, 'button')
  closeButton.textContent = '×'
  header.append(heading, closeButton)
  return { header, heading, closeButton }
}

export function nameCloseButton(
  button: HTMLButtonElement,
  name = 'Close'
): void {
  button.title = name
  button.setAttribute('aria-label', name)
}

export function sizeCloseButton(button: HTMLButtonElement): void {
  const size = rowHeight()
  button.style.cssText = `${ROW_STYLE}flex:none;justify-content:center;width:${size}px;height:${size}px;margin-right:-6px;padding:0;font-size:20px;`
}

/** `createdAt` and `created_at` become `Created at`. */
export function fieldName(name: string): string {
  const words = name
    .replace(/([a-z\d])([A-Z][a-z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
  const text = words.replace(/ [A-Z][a-z]/g, (part) => part.toLowerCase())
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function drawFields(
  list: HTMLElement,
  fields: ReturnType<typeof dataFields>
): void {
  const document = list.ownerDocument
  list.style.cssText =
    fields.length > 0
      ? 'display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:4px 0;'
      : 'display:none'
  list.replaceChildren(
    ...fields.flatMap(([field, value]) => [
      create(document, 'dt', 'opacity:0.75;', fieldName(field)),
      create(document, 'dd', 'margin:0;overflow-wrap:anywhere;', value)
    ])
  )
}
