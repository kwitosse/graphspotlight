import * as React from 'react'
import type { GraphEdge, GraphId } from '@graphspotlight/core'
import type {
  GraphEdgeAnchorInput,
  GraphEdgeAnchorResolver,
  GraphEdgeAnchors,
  GraphEngine
} from '@graphspotlight/engine'
import type {
  RenderNode,
  ViewportState,
  WorldPoint
} from '@graphspotlight/renderer'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

/** A row inside the card of a node. */
export interface GraphRowTarget {
  readonly nodeId: GraphId
  /** The `id` of the `GraphRow`. */
  readonly rowId: string
}

/** Everything that leads to a row and everything that it leads to. */
export interface GraphRowPath {
  /** Starts with the selected row. */
  readonly rows: readonly GraphRowTarget[]
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
}

/** The props of `Graph` that rows depend on. */
export interface RowProps {
  readonly selectedRow?: GraphRowTarget | null
  readonly onSelectedRowChange?: (
    row: GraphRowTarget | null,
    path: GraphRowPath | null
  ) => void
  readonly highlight?: {
    readonly highlightedNodeIds?: readonly GraphId[]
    readonly highlightedEdgeIds?: readonly GraphId[]
  }
  /** Lines without a route bend like their shape instead of at right angles. */
  readonly isCurved: boolean
  /** Whether people can select something. */
  readonly selectable: boolean
  /** The camera moved to show a row that got the focus. */
  readonly onReveal: (viewport: ViewportState) => void
}

/** What the cards of one graph offer to its rows. */
export interface RowHost {
  engine(): GraphEngine<unknown, unknown> | null
  props(): RowProps
  /** The element of each card by node key. */
  elements(): ReadonlyMap<string, HTMLElement>
}

/** The parts of rows that `Graph` calls. Exists once a row was rendered. */
export interface GraphRows {
  readonly subscribe: (listener: () => void) => () => void
  /** Bits: 1 can be selected, 2 on the path, 4 selected. */
  mark(key: string, rowId: string): number
  /** Reads where the rows are. Runs before the engine gets new card sizes. */
  measure(): void
  /** Measures soon, once for many changes. */
  touch(): void
  /** Follows new props, data or a new engine. */
  update(): void
  select(row: GraphRowTarget | null): void
  /** Clears a row whose node is no longer selected. */
  nodesSelected(ids: readonly GraphId[]): void
  reveal(element: HTMLElement): void
}

const ROW_ATTRIBUTE = 'data-graphspotlight-row'
/** Distance of a line that leads around the side of two cards. */
const DETOUR = 24
/** Lines never end closer to a corner than this. */
const CORNER = 6

type Step = readonly [node: string, row: string]

const rowOf = (edge: Pick<GraphEdge, 'attributes'>, end: 'source' | 'target') =>
  edge.attributes[`${end}Row`]

export function createGraphRows(host: RowHost): GraphRows {
  /** Per node, how far each row is below the middle of its card. */
  let places = new Map<string, ReadonlyMap<string, number>>()
  let anchors: GraphEdgeAnchorResolver | null = null
  let ownSelected: GraphRowTarget | null = null
  let isPending = false
  let isShown = false
  let shown: GraphRowTarget | null = null
  let marks = new Map<string, ReadonlySet<string>>()
  let { selectable, isCurved } = host.props()
  const listeners = new Set<() => void>()

  const selected = () => {
    const { selectedRow } = host.props()
    return selectedRow === undefined ? ownSelected : selectedRow
  }

  const applyAnchors = (isNew: boolean) => {
    const engine = host.engine()
    if (!engine) return
    const current = engine.getEdgeAnchors()
    if (current === anchors && !isNew) return
    // The app can have set or changed a resolver of its own in between.
    const own = current === anchors ? ownAnchors : current
    ownAnchors = own
    // A new function tells the engine that the points have moved.
    anchors = (input) => anchorRows(places, own, host.props().isCurved, input)
    engine.setEdgeAnchors(anchors)
  }
  let ownAnchors: GraphEdgeAnchorResolver | null = null

  const measure = () => {
    isPending = false
    const next = new Map(places)
    let isNew = false
    for (const [key, card] of host.elements()) {
      const rows = readRows(card)
      if (!rows || isSame(rows, places.get(key))) continue
      next.set(key, rows)
      isNew = true
    }
    places = next
    applyAnchors(isNew)
  }

  const update = () => {
    const engine = host.engine()
    if (!engine) return
    const props = host.props()
    applyAnchors(isCurved !== props.isCurved)
    isCurved = props.isCurved
    const row = selected()
    const path = row && traceRow(engine, row)
    const next = new Map<string, Set<string>>()
    for (const { nodeId, rowId } of path?.rows ?? []) {
      const key = String(nodeId)
      next.set(key, (next.get(key) ?? new Set()).add(rowId))
    }
    if (path || isShown) {
      const wanted = path
        ? { highlightedNodeIds: path.nodeIds, highlightedEdgeIds: path.edgeIds }
        : {
            highlightedNodeIds: props.highlight?.highlightedNodeIds ?? [],
            highlightedEdgeIds: props.highlight?.highlightedEdgeIds ?? []
          }
      const state = engine.getInteractionState()
      if (
        !isSameList(state.highlightedNodeIds, wanted.highlightedNodeIds) ||
        !isSameList(state.highlightedEdgeIds, wanted.highlightedEdgeIds)
      )
        engine.setInteractionState({ ...state, ...wanted })
    }
    isShown = path !== null
    if (
      selectable === props.selectable &&
      isSameRow(shown, row) &&
      isSameMarks(marks, next)
    )
      return
    selectable = props.selectable
    shown = row
    marks = next
    for (const listener of [...listeners]) listener()
  }

  const select = (row: GraphRowTarget | null) => {
    const engine = host.engine()
    if (!engine || isSameRow(row, selected())) return
    const { selectedRow, onSelectedRowChange } = host.props()
    if (selectedRow === undefined) {
      ownSelected = row
      update()
    }
    onSelectedRowChange?.(row, row && traceRow(engine, row))
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    mark: (key, rowId) =>
      Number(selectable) +
      (marks.get(key)?.has(rowId) ? 2 : 0) +
      (shown?.rowId === rowId && String(shown.nodeId) === key ? 4 : 0),
    measure,
    touch() {
      if (isPending) return
      isPending = true
      queueMicrotask(() => {
        // The card itself was measured in the meantime.
        if (isPending) measure()
      })
    },
    update,
    select,
    nodesSelected(ids) {
      const row = selected()
      if (row && !ids.some((id) => String(id) === String(row.nodeId)))
        select(null)
    },
    reveal(element) {
      const engine = host.engine()
      const view = engine?.getViewport()
      const surface = element.closest(`[${CARD_ATTRIBUTE}]`)?.parentElement
        ?.parentElement
      if (!engine || !view || !surface) return
      const row = element.getBoundingClientRect()
      const area = surface.getBoundingClientRect()
      const x = outside(row.left, row.right, area.left, area.right)
      const y = outside(row.top, row.bottom, area.top, area.bottom)
      if (x === 0 && y === 0) return
      const scale = area.width > 0 ? view.width / area.width : 1
      host.props().onReveal(
        engine.setViewport({
          center: {
            x: view.center.x + (x * scale) / view.zoom,
            y: view.center.y + (y * scale) / view.zoom
          }
        })
      )
    }
  }
}

/** How far to move so that a span is inside an area with some space. */
function outside(from: number, to: number, start: number, end: number): number {
  if (from < start) return from - start - DETOUR
  return to > end ? to - end + DETOUR : 0
}

/** Undefined while the page does not show the card. */
function readRows(card: HTMLElement): ReadonlyMap<string, number> | undefined {
  const box = card.getBoundingClientRect()
  if (!(box.height > 0)) return undefined
  // Without the zoom of the camera.
  const scale = card.offsetHeight / box.height
  const half = card.offsetHeight / 2
  const limit = Math.max(0, half - CORNER)
  const rows = new Map<string, number>()
  card.querySelectorAll(`[${ROW_ATTRIBUTE}]`).forEach((element) => {
    const { top, height } = element.getBoundingClientRect()
    // A row that is not displayed counts as missing.
    if (!(height > 0)) return
    const y = (top + height / 2 - box.top) * scale - half
    rows.set(
      element.getAttribute(ROW_ATTRIBUTE)!,
      // A row can be scrolled out of its card.
      Math.max(-limit, Math.min(limit, Math.round(y * 100) / 100))
    )
  })
  return rows
}

function anchorRows(
  places: ReadonlyMap<string, ReadonlyMap<string, number>>,
  own: GraphEdgeAnchorResolver | null,
  isCurved: boolean,
  input: GraphEdgeAnchorInput
): GraphEdgeAnchors | null | undefined {
  const chosen = own?.(input)
  if (chosen?.source || chosen?.target || chosen?.waypoints) return chosen
  const { edge, source, target } = input
  const heightOf = (node: RenderNode, row: unknown) => {
    const offset =
      row === undefined ? undefined : places.get(node.key)?.get(String(row))
    return offset === undefined ? undefined : node.position.y + offset
  }
  const from = heightOf(source, rowOf(edge, 'source'))
  const to = heightOf(target, rowOf(edge, 'target'))
  if (from === undefined && to === undefined) return undefined
  const side = (node: RenderNode, sign: number) =>
    node.position.x + (sign * node.size.width) / 2
  const isRight = side(target, -1) > side(source, 1)
  const isLeft = side(target, 1) < side(source, -1)
  const start = {
    x: side(source, isLeft ? -1 : 1),
    y: from ?? source.position.y
  }
  const end = { x: side(target, isRight ? -1 : 1), y: to ?? target.position.y }
  const waypoints =
    source === target && from === to
      ? undefined
      : waysBetween(start, end, isRight || isLeft, isCurved, input)
  return {
    ...(from === undefined ? {} : { source: start }),
    ...(to === undefined ? {} : { target: end }),
    ...(waypoints && { waypoints })
  }
}

/** Bends between two rows. Undefined leaves the way to the edge shape. */
function waysBetween(
  start: WorldPoint,
  end: WorldPoint,
  isBeside: boolean,
  isCurved: boolean,
  { source, target, route = [] }: GraphEdgeAnchorInput
): readonly WorldPoint[] | undefined {
  const step = (x: number) => [
    { x, y: start.y },
    { x, y: end.y }
  ]
  // Cards above each other: both ends leave on the right and meet beside them.
  if (!isBeside) return step(Math.max(start.x, end.x) + DETOUR)
  // A route leads from center to center. Its first and last part move to the
  // rows, and the bends below the cards are left out.
  const bends = route.slice(1, -1)
  const first = levelBends(bends, source, start.y)
  const last = levelBends(bends.reverse(), target, end.y)
  if (bends.length > 0 && first && last) return bends.reverse()
  return isCurved || start.y === end.y ? undefined : step((start.x + end.x) / 2)
}

/** False when the route leaves the card at its top or bottom. */
function levelBends(
  bends: WorldPoint[],
  { position, size }: RenderNode,
  y: number
): boolean {
  let level = position.y
  while (
    bends.length > 0 &&
    Math.abs(bends[0].x - position.x) < 0.01 &&
    Math.abs(bends[0].y - position.y) < size.height / 2
  )
    level = bends.shift()!.y
  for (
    let i = 0;
    i < bends.length && Math.abs(bends[i].y - level) < 0.01;
    i += 1
  )
    bends[i] = { x: bends[i].x, y }
  return bends.length === 0 || Math.abs(bends[0].x - position.x) >= 0.01
}

/** Follows edges from row to row, once with and once against their direction. */
function traceRow(
  engine: GraphEngine<unknown, unknown>,
  start: GraphRowTarget
): GraphRowPath | null {
  const { nodes, edges } = engine.viewSnapshot()
  const ids = new Map(nodes.map(({ key, id }) => [key, id]))
  // A hidden or removed node must not dim all others.
  if (!ids.has(String(start.nodeId))) return null
  const place = ([node, row]: Step) => JSON.stringify([node, row])
  const first: Step = [String(start.nodeId), start.rowId]
  const rows = new Map([[place(first), first]])
  const nodeKeys = new Set([first[0]])
  const edgeIds = new Set<GraphId>()
  for (const forward of [true, false]) {
    const links = new Map<string, (readonly [GraphEdge, string, unknown])[]>()
    const link = (edge: GraphEdge, end: 'source' | 'target') => {
      const row = rowOf(edge, end)
      if (row === undefined) return
      const other = end === 'source' ? 'target' : 'source'
      const from = place([edge[`${end}Key`], String(row)])
      const list = links.get(from) ?? []
      links.set(from, list)
      list.push([edge, edge[`${other}Key`], rowOf(edge, other)])
    }
    for (const edge of edges) {
      if (forward || !edge.directed) link(edge, 'source')
      if (!forward || !edge.directed) link(edge, 'target')
    }
    const seen = new Set([place(first)])
    const queue: Step[] = [first]
    for (const step of queue)
      for (const [edge, node, row] of links.get(place(step)) ?? []) {
        edgeIds.add(edge.id)
        nodeKeys.add(node)
        // The edge belongs to the whole node, so the path ends here.
        if (row === undefined) continue
        const next: Step = [node, String(row)]
        if (seen.has(place(next))) continue
        seen.add(place(next))
        rows.set(place(next), next)
        queue.push(next)
      }
  }
  return {
    rows: [...rows.values()].map(([node, rowId]) => ({
      nodeId: ids.get(node) ?? node,
      rowId
    })),
    nodeIds: [...nodeKeys].map((key) => ids.get(key) ?? key),
    edgeIds: [...edgeIds]
  }
}

function isSame(
  a: ReadonlyMap<string, number>,
  b: ReadonlyMap<string, number> | undefined
): boolean {
  return (
    a.size === (b?.size ?? 0) && [...a].every(([id, y]) => b!.get(id) === y)
  )
}

function isSameList(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i])
}

function isSameRow(
  a: GraphRowTarget | null,
  b: GraphRowTarget | null
): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.rowId === b.rowId &&
      String(a.nodeId) === String(b.nodeId))
  )
}

function isSameMarks(
  a: ReadonlyMap<string, ReadonlySet<string>>,
  b: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
  return (
    a.size === b.size &&
    [...a].every(
      ([key, rows]) =>
        rows.size === b.get(key)?.size &&
        [...rows].every((row) => b.get(key)!.has(row))
    )
  )
}

/** The card around a row. Null outside `renderNode`. */
export const CardContext = React.createContext<{
  readonly id: GraphId
  readonly nodeSelected: boolean
  readonly rows: (create: typeof createGraphRows) => GraphRows
} | null>(null)

export interface GraphRowProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'id'
> {
  /** Names the row for `sourceRow` and `targetRow`. Unique within its node. */
  readonly id: string
  /** `false` leaves clicks and keys to the card. Defaults to true. */
  readonly selectable?: boolean
  readonly children?: React.ReactNode
}

const nothing = () => () => {}

/**
 * A row of a card in `renderNode` that edges can connect to. An edge names it
 * in its attributes `sourceRow` and `targetRow`. The line ends beside the row
 * and follows when the card changes.
 *
 * A click on a row highlights everything that leads to it and everything that
 * it leads to. Style the rows with `[data-selected]` and `[data-on-path]`. In a
 * selected node, the Tab key reaches the rows, and Enter selects one.
 */
export function GraphRow({
  id,
  selectable = true,
  children,
  onKeyDown,
  onFocus,
  ...props
}: GraphRowProps): React.ReactElement {
  const card = React.useContext(CardContext)
  const rows = card?.rows(createGraphRows)
  const key = String(card?.id)
  const read = () => rows?.mark(key, id) ?? 0
  const mark = React.useSyncExternalStore(
    rows?.subscribe ?? nothing,
    read,
    read
  )
  const useMeasureEffect =
    typeof document === 'undefined' ? React.useEffect : React.useLayoutEffect
  // Any render can move the row within its card.
  useMeasureEffect(() => {
    rows?.touch()
    return () => rows?.touch()
  })
  const isSelected = (mark & 4) > 0
  const isButton = selectable && (mark & 1) > 0
  const row = card && { nodeId: card.id, rowId: id }
  return React.createElement(
    'div',
    {
      ...props,
      [ROW_ATTRIBUTE]: id,
      'data-selected': isSelected || undefined,
      'data-on-path': (mark & 2) > 0 || undefined,
      ...(isButton && {
        'data-selectable': true,
        role: 'button',
        'aria-pressed': isSelected,
        // Hundreds of rows would be too many stops for the Tab key.
        tabIndex: card!.nodeSelected || isSelected ? 0 : -1
      }),
      onFocus: (event: React.FocusEvent<HTMLDivElement>) => {
        onFocus?.(event)
        if (isButton && event.target === event.currentTarget)
          rows!.reveal(event.currentTarget)
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(event)
        if (
          !isButton ||
          event.defaultPrevented ||
          event.target !== event.currentTarget
        )
          return
        const isToggle = event.key === 'Enter' || event.key === ' '
        if (!isToggle && !(event.key === 'Escape' && isSelected)) return
        event.preventDefault()
        event.stopPropagation()
        rows!.select(isToggle && !isSelected ? row : null)
      }
    },
    children
  )
}

/** The row below a pressed element, if a click selects it. */
export function rowIdAt(target: EventTarget | null): string | null {
  const element = (target as Element | null)?.closest?.(`[${ROW_ATTRIBUTE}]`)
  return element?.hasAttribute('data-selectable')
    ? element.getAttribute(ROW_ATTRIBUTE)
    : null
}
