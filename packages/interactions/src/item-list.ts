import type { GraphEdge, GraphId, GraphNode, Point } from '@graphspotlight/core'
import type {
  InteractionRenderState,
  ViewportState
} from '@graphspotlight/renderer'
import {
  worldToScreen,
  CARD_ATTRIBUTE
} from '@graphspotlight/renderer/internal'
import type { ExplorationHost } from './exploration.js'
import {
  DEFAULT_INPUT_POLICY,
  type GraphInputHost,
  type GraphInputPolicy
} from './pointer-controller.js'
import type { FollowKey, ListPlace } from './item-list-paths.js'
import { createSelectionState, type SelectionState } from './selection.js'

export type GraphListItem<NodeData = unknown, EdgeData = unknown> =
  | { readonly type: 'node'; readonly node: GraphNode<NodeData> }
  | {
      readonly type: 'edge'
      readonly edge: GraphEdge<EdgeData>
      readonly source: GraphNode<NodeData> | undefined
      readonly target: GraphNode<NodeData> | undefined
    }

/** The group of a node in the item list. */
export interface GraphListGroup {
  readonly label: string
  /** True when the node stands for the whole closed group. */
  readonly isClosed: boolean
  readonly nodeCount: number
}

/**
 * The order of the nodes in the item list. `rows` reads the picture from top to
 * bottom and each row from left to right. `columns` reads it from left to right
 * and each column from top to bottom.
 */
export type GraphItemOrder<NodeData = unknown> =
  | 'data'
  | 'rows'
  | 'columns'
  | ((a: GraphNode<NodeData>, b: GraphNode<NodeData>) => number)

/** Order and texts of the item list. The default texts are English. */
export interface GraphItemListOptions<NodeData = unknown, EdgeData = unknown> {
  /**
   * Order of the nodes. Edges follow their first node, then their second one.
   * The focused item stays the same when the order changes. Defaults to `data`,
   * the order of the graph data, also for edges.
   */
  readonly order?: GraphItemOrder<NodeData>
  /** Name of the list. Defaults to "Nodes and edges". */
  readonly label?: string
  readonly nodesLabel?: string
  readonly edgesLabel?: string
  /** Replaces the keyboard help. An empty string removes it. */
  readonly instructions?: string
  /** Defaults to the node label, or the edge label with both end nodes. */
  readonly itemLabel?: (item: GraphListItem<NodeData, EdgeData>) => string
  /**
   * Describes the innermost group of a node, after its name. Defaults to "In
   * group Checkout" or "Closed group, 4 nodes", and to nothing when you supply
   * `itemLabel`. An empty string removes it.
   */
  readonly groupDescription?: (group: GraphListGroup) => string
  /**
   * Describes the connections of the focused node, and the place of an edge that
   * a person reached from a node. Defaults to "3 connections", "Connection 2 of
   * 3 of Orders" or "Orders has no outgoing connections", and to nothing when
   * you supply `itemLabel`. An empty string removes it.
   */
  readonly connectionDescription?: (connection: GraphListConnection) => string
  /**
   * Announces a node that moved with the keyboard. `offset` is its total
   * distance in graph units since the list reached it. Positive `x` is right
   * and positive `y` is down. Defaults to "Orders moved 20 right, 10 up".
   */
  readonly movedLabel?: (
    item: GraphListItem<NodeData, EdgeData>,
    offset: Point
  ) => string
}

/** The connections of a node, while a person follows them in the item list. */
export interface GraphListConnection {
  /** Name of the node. */
  readonly label: string
  /**
   * The place of the focused edge among the connections of the node, from 1. 0
   * when the node itself has the focus.
   */
  readonly position: number
  readonly count: number
  /**
   * Only when `count` is 0 because the node has no connection that leaves it
   * (`out`) or arrives at it (`in`).
   */
  readonly missing?: 'out' | 'in'
}

/** GraphEngine satisfies this. */
export type GraphItemListHost<
  NodeData = unknown,
  EdgeData = unknown
> = GraphInputHost<NodeData, EdgeData> &
  ExplorationHost<NodeData, EdgeData> & {
    onAnyLifecycle(
      handler: (event: {
        readonly type: string
        readonly reasons?: readonly string[]
      }) => void
    ): () => void
  }

export interface GraphItemListBindings {
  /** Selection, drag and pan switches shared with pointer input. */
  readonly policy?: () => GraphInputPolicy
  /** Applies or proposes the next selection, like a click on the graph. */
  readonly onSelectionChange: (selection: SelectionState) => void
  readonly onViewportChange?: (viewport: ViewportState) => void
}

export interface GraphItemListHandle<NodeData = unknown, EdgeData = unknown> {
  /** Remove the list. Destroying the engine also removes it. */
  (): void
  /** Replace the texts. Graph and selection changes need no call. */
  update(options?: boolean | GraphItemListOptions<NodeData, EdgeData>): void
}

export const LIST_ATTRIBUTE = 'data-graphspotlight-item-list'
/** Rows in the document at once, so that large graphs stay cheap. */
const MAX_ROWS = 100
const REFRESH_MS = 100
const PAGE_STEP = 10
const MOVE_STEP_PX = 10
const REVEAL_MARGIN_PX = 24
/** Nodes this close to the first one of a row, in graph units, belong to it. */
const ROW_TOLERANCE = 20
// Stays in the accessibility tree without taking space or pointer input.
const HIDDEN_STYLE =
  'position:absolute;width:1px;height:1px;margin:0;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none'

type Paths = typeof import('./item-list-paths.js')

// Loads with the first focus. Kept, so that other lists have it at once.
let paths: Paths | undefined

let nextListId = 0

/**
 * True when a key press belongs to the graph: its surface or its item list.
 *
 * @internal
 */
export function isGraphKeyTarget(
  surface: HTMLElement,
  target: EventTarget | null
): boolean {
  if (target === surface) return true
  const element = target as Element | null
  return (
    element?.parentElement === surface && element.hasAttribute(LIST_ATTRIBUTE)
  )
}

/**
 * True when buttons, a minimap or a panel of the page lie over this part of the
 * graph. HTML nodes and tooltips are layers and belong to the drawing.
 */
function isCovered(surface: HTMLElement, x: number, y: number): boolean {
  const root = surface.getRootNode() as Partial<DocumentOrShadowRoot>
  const box = surface.getBoundingClientRect()
  const top = root.elementFromPoint?.(
    box.left + x * box.width,
    box.top + y * box.height
  )
  return (
    !!top &&
    !top.contains(surface) &&
    !top.closest(
      `[data-graphora-renderer], [data-graphora-layer], [${CARD_ATTRIBUTE}]`
    )
  )
}

/**
 * Adds a visually hidden list box with the nodes and edges in view to a graph
 * surface. It is one tab stop. Arrow keys focus items on the Canvas, Space and
 * Enter select them, and Shift with an arrow key moves a node.
 */
export function attachGraphItemList<NodeData, EdgeData>(
  surface: HTMLElement,
  host: GraphItemListHost<NodeData, EdgeData>,
  bindings: GraphItemListBindings,
  options?: boolean | GraphItemListOptions<NodeData, EdgeData>
): GraphItemListHandle<NodeData, EdgeData> {
  const document = surface.ownerDocument
  const id = `graphspotlight-items-${++nextListId}`
  const create = (role: string) => {
    const element = document.createElement('div')
    element.setAttribute('role', role)
    return element
  }
  const list = create('listbox')
  list.setAttribute(LIST_ATTRIBUTE, '')
  list.style.cssText = HIDDEN_STYLE
  const help = document.createElement('div')
  help.id = `${id}-help`
  help.hidden = true
  const status = document.createElement('div')
  status.setAttribute('aria-live', 'polite')
  status.style.cssText = HIDDEN_STYLE
  const groups = { node: create('group'), edge: create('group') }
  list.append(groups.node, groups.edge)

  let texts = resolveTexts(options)
  let source = host.snapshot()
  source = readSnapshot()
  let order = texts.order
  let snapshot = arrange(source, order)
  let interaction: InteractionRenderState | undefined
  let renderedTexts: unknown
  let renderedHelp: string | undefined
  let renderedSelectable: boolean | undefined
  let active = 0
  let activeKey: string | undefined
  let first = 0
  let focused = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let moved: { readonly key: string; readonly from: Point } | undefined
  let nodesByKey: Map<string, GraphNode<NodeData>> | undefined
  let groupsByKey: Map<string, GraphListGroup> | undefined
  /** Set while the active item was reached along the edges. */
  let place: ListPlace | undefined
  /** Where Shift with Space starts to select. */
  let anchor: string | undefined
  let typeAhead: ReturnType<Paths['createTypeAhead']> | undefined

  function readSnapshot() {
    const view = host.getViewState()
    // Keep the last rows while the app resolves a filter error.
    return view.status === 'current' ? view.snapshot : source
  }
  const count = () => snapshot.nodes.length + snapshot.edges.length
  const policy = () => bindings.policy?.() ?? {}
  const isSelectable = () => policy().selection !== false

  function itemAt(
    index: number
  ): GraphListItem<NodeData, EdgeData> | undefined {
    const node = snapshot.nodes[index]
    if (node) return { type: 'node', node }
    const edge = snapshot.edges[index - snapshot.nodes.length]
    if (!edge) return undefined
    nodesByKey ??= new Map(snapshot.nodes.map((entry) => [entry.key, entry]))
    return {
      type: 'edge',
      edge,
      source: nodesByKey.get(edge.sourceKey),
      target: nodesByKey.get(edge.targetKey)
    }
  }
  const keyAt = (index: number) => {
    const node = snapshot.nodes[index]
    const edge = snapshot.edges[index - snapshot.nodes.length]
    return node ? `node:${node.key}` : edge && `edge:${edge.key}`
  }
  const indexOf = (
    type: 'node' | 'edge',
    itemId: GraphId | null | undefined
  ) => {
    if (itemId === null || itemId === undefined) return -1
    const items: readonly { readonly key: string }[] =
      type === 'node' ? snapshot.nodes : snapshot.edges
    const index = items.findIndex(({ key }) => key === String(itemId))
    return index < 0 || type === 'node' ? index : index + snapshot.nodes.length
  }

  function labelOf(item: GraphListItem<NodeData, EdgeData>): string {
    if (texts.itemLabel) return texts.itemLabel(item)
    if (item.type === 'node') return item.node.label || String(item.node.id)
    const { edge, source, target } = item
    const ends = `${source?.label || edge.source} ${edge.directed ? '→' : '—'} ${target?.label || edge.target}`
    return edge.label ? `${edge.label}, ${ends}` : ends
  }

  /** Only views of the engine have groups. */
  function groupOf(key: string): GraphListGroup | undefined {
    if (!groupsByKey) {
      groupsByKey = new Map()
      const { groups = [] } = snapshot as {
        readonly groups?: readonly {
          readonly label: string
          readonly collapsed: boolean
          readonly sourceNodeKeys: readonly string[]
          readonly visibleNodeKeys: readonly string[]
        }[]
      }
      // An inner group has fewer nodes and comes last, so it wins.
      const outerFirst = [...groups].sort(
        (a, b) => b.sourceNodeKeys.length - a.sourceNodeKeys.length
      )
      for (const group of outerFirst)
        for (const member of group.visibleNodeKeys)
          groupsByKey.set(member, {
            label: group.label,
            isClosed: group.collapsed,
            nodeCount: group.sourceNodeKeys.length
          })
    }
    return groupsByKey.get(key)
  }

  function groupText(key: string): string | null {
    const group = groupOf(key)
    if (!group) return null
    if (texts.groupDescription) return texts.groupDescription(group) || null
    // English would not fit next to names in another language.
    if (texts.itemLabel) return null
    const { label, isClosed, nodeCount } = group
    if (!isClosed) return `In group ${label}`
    return `Closed group, ${nodeCount} ${nodeCount === 1 ? 'node' : 'nodes'}`
  }

  function connectionText(connection: GraphListConnection): string | undefined {
    if (texts.connectionDescription)
      return texts.connectionDescription(connection)
    if (texts.itemLabel) return undefined
    const { label, position, count, missing } = connection
    if (position > 0) return `Connection ${position} of ${count} of ${label}`
    if (missing)
      return `${label} has no ${missing === 'out' ? 'outgoing' : 'incoming'} connections`
    return count === 0
      ? 'No connections'
      : `${count} ${count === 1 ? 'connection' : 'connections'}`
  }

  /** Only for the focused item, because it takes a pass over all edges. */
  function activeText(): string | undefined {
    if (!focused || !paths) return undefined
    const node = snapshot.nodes[active]
    if (node)
      return connectionText({
        label: labelOf({ type: 'node', node }),
        position: 0,
        count: paths.connectionsOf(snapshot, node.key).length
      })
    const pivot =
      place?.pivot !== undefined
        ? itemAt(indexOf('node', place.pivot))
        : undefined
    if (!pivot) return undefined
    return connectionText({
      label: labelOf(pivot),
      position: place!.position,
      count: place!.total
    })
  }

  function movedText(
    item: GraphListItem<NodeData, EdgeData>,
    offset: Point,
    others: number
  ) {
    if (texts.movedLabel) return texts.movedLabel(item, offset)
    const name = labelOf(item) + (others > 0 ? ` and ${others} more` : '')
    const parts = [
      offset.x && `${Math.abs(offset.x)} ${offset.x > 0 ? 'right' : 'left'}`,
      offset.y && `${Math.abs(offset.y)} ${offset.y > 0 ? 'down' : 'up'}`
    ].filter(Boolean)
    return parts.length > 0
      ? `${name} moved ${parts.join(', ')}`
      : `${name} ${others > 0 ? 'are' : 'is'} back where ${others > 0 ? 'they were' : 'it was'}`
  }

  function helpText(): string {
    if (texts.instructions !== undefined) return texts.instructions
    return [
      'Use the arrow keys to move through nodes and edges.',
      'Alt with an arrow key follows the connections of a node.',
      'Type the start of a name to find a node.',
      isSelectable() && 'Space or Enter selects.',
      policy().drag !== false && 'Shift with an arrow key moves a node.'
    ]
      .filter(Boolean)
      .join(' ')
  }

  /** Reuses rows, so unchanged items cause no document changes. */
  function renderGroup(type: 'node' | 'edge', from: number, to: number) {
    const group = groups[type]
    const selected = new Set(
      (type === 'node'
        ? interaction!.selectedNodeIds
        : interaction!.selectedEdgeIds
      ).map(String)
    )
    for (let index = from; index < to; index++) {
      let row = group.children[index - from] as HTMLElement | undefined
      if (!row) {
        row = create('option')
        group.append(row)
      }
      const item = itemAt(index)!
      const text = labelOf(item)
      if (row.textContent !== text) row.textContent = text
      setAttribute(row, 'id', `${id}-${index}`)
      setAttribute(row, 'aria-posinset', String(index + 1))
      setAttribute(row, 'aria-setsize', String(count()))
      const { key } = item.type === 'node' ? item.node : item.edge
      const description = [
        item.type === 'node' && groupText(key),
        index === active && activeText()
      ]
        .filter(Boolean)
        .join('. ')
      setAttribute(row, 'aria-description', description || null)
      setAttribute(
        row,
        'aria-selected',
        renderedSelectable ? String(selected.has(key)) : null
      )
    }
    while (group.children.length > Math.max(0, to - from))
      group.lastElementChild!.remove()
    group.hidden = to <= from
  }

  function render() {
    const total = count()
    const nodes = snapshot.nodes.length
    renderedTexts = texts
    renderedHelp = helpText()
    renderedSelectable = isSelectable()
    if (active < first || active >= first + MAX_ROWS)
      first = active - MAX_ROWS / 2
    first = Math.max(0, Math.min(first, total - MAX_ROWS))
    const end = Math.min(first + MAX_ROWS, total)
    setAttribute(list, 'aria-label', texts.label ?? 'Nodes and edges')
    setAttribute(
      list,
      'aria-multiselectable',
      renderedSelectable ? 'true' : null
    )
    setAttribute(groups.node, 'aria-label', texts.nodesLabel ?? 'Nodes')
    setAttribute(groups.edge, 'aria-label', texts.edgesLabel ?? 'Edges')
    if (help.textContent !== renderedHelp) help.textContent = renderedHelp
    setAttribute(list, 'aria-describedby', renderedHelp ? help.id : null)
    renderGroup('node', first, Math.min(end, nodes))
    renderGroup('edge', Math.max(first, nodes), end)
    setAttribute(list, 'tabindex', total > 0 ? '0' : '-1')
    list.hidden = total === 0 && !focused
    setAttribute(
      list,
      'aria-activedescendant',
      focused && total > 0 ? `${id}-${active}` : null
    )
  }

  function sync() {
    clearTimeout(timer)
    timer = undefined
    const next = readSnapshot()
    const state = host.getInteractionState()
    if (next !== source || texts.order !== order) {
      source = next
      order = texts.order
      snapshot = arrange(source, order)
      nodesByKey = undefined
      groupsByKey = undefined
      place = undefined
      if (activeKey !== undefined && keyAt(active) !== activeKey) {
        const [type, ...key] = activeKey.split(':')
        const index = indexOf(type as 'node' | 'edge', key.join(':'))
        active = Math.max(0, Math.min(index < 0 ? active : index, count() - 1))
        activeKey = keyAt(active)
        if (index < 0 && focused) showFocus()
      }
    } else if (
      renderedTexts === texts &&
      renderedHelp === helpText() &&
      renderedSelectable === isSelectable() &&
      interaction?.selectedNodeIds === state.selectedNodeIds &&
      interaction.selectedEdgeIds === state.selectedEdgeIds
    )
      return
    interaction = host.getInteractionState()
    render()
  }

  function setFocus(item: GraphListItem<NodeData, EdgeData> | undefined) {
    const current = host.getInteractionState()
    const focusedNodeId = item?.type === 'node' ? item.node.id : null
    const focusedEdgeId = item?.type === 'edge' ? item.edge.id : null
    if (
      current.focusedNodeId !== focusedNodeId ||
      current.focusedEdgeId !== focusedEdgeId
    )
      host.setInteractionState({ ...current, focusedNodeId, focusedEdgeId })
  }

  /** Draws the focus and pans when the item is off screen or under a panel. */
  function showFocus() {
    const item = itemAt(active)
    setFocus(item)
    if (!item || policy().pan === false) return
    const ends = item.type === 'node' ? [item.node] : [item.source, item.target]
    const [from, to = from] = ends.map((node) => node?.position)
    if (!from || !to) return
    const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
    const viewport = host.getViewport()
    const { x, y } = worldToScreen(viewport, center)
    const { width, height } = viewport
    const marginX = Math.min(REVEAL_MARGIN_PX, width / 4)
    const marginY = Math.min(REVEAL_MARGIN_PX, height / 4)
    if (
      x < marginX ||
      y < marginY ||
      x > width - marginX ||
      y > height - marginY ||
      (isCovered(surface, x / width, y / height) &&
        !isCovered(surface, 0.5, 0.5))
    ) {
      host.setViewport({ ...viewport, center })
      bindings.onViewportChange?.(host.getViewport())
    }
  }

  function moveTo(index: number, next?: ListPlace) {
    moved = undefined
    place = next
    active = Math.max(0, Math.min(index, count() - 1))
    activeKey = keyAt(active)
    showFocus()
    interaction = host.getInteractionState()
    render()
  }

  function select(additive: boolean) {
    const item = itemAt(active)
    if (!item || !isSelectable()) return
    const { selectedNodeIds, selectedEdgeIds } = host.getInteractionState()
    const isNode = item.type === 'node'
    const { id: itemId, key } = isNode ? item.node : item.edge
    const ids = isNode ? selectedNodeIds : selectedEdgeIds
    const others = ids.filter((entry) => String(entry) !== key)
    const remove = others.length < ids.length
    const keep = additive || remove
    const next = remove ? others : [...(keep ? others : []), itemId]
    anchor = activeKey
    bindings.onSelectionChange(
      createSelectionState({
        selectedNodeIds: isNode ? next : keep ? selectedNodeIds : [],
        selectedEdgeIds: isNode ? (keep ? selectedEdgeIds : []) : next
      })
    )
    sync()
  }

  /** Selects from the last selected item to this one. */
  function selectRange() {
    if (!isSelectable() || count() === 0) return
    const [type, ...key] = (anchor ?? '').split(':')
    const from = indexOf(type as 'node' | 'edge', key.join(':'))
    if (from < 0) return select(true)
    const start = Math.min(from, active)
    const end = Math.max(from, active) + 1
    const nodes = snapshot.nodes.length
    bindings.onSelectionChange(
      createSelectionState({
        selectedNodeIds: snapshot.nodes.slice(start, end).map(({ id }) => id),
        selectedEdgeIds: snapshot.edges
          .slice(Math.max(0, start - nodes), Math.max(0, end - nodes))
          .map(({ id }) => id)
      })
    )
    sync()
  }

  async function loadPaths(): Promise<Paths | undefined> {
    try {
      paths ??= await import('./item-list-paths.js')
    } catch {
      // Tried again with the next focus or key.
    }
    return paths
  }

  function follow(key: FollowKey) {
    if (!paths) {
      const start = activeKey
      void loadPaths().then((loaded) => {
        if (loaded && !signal.aborted && focused && start === activeKey)
          follow(key)
      })
      return
    }
    const next = paths.followConnection(
      snapshot,
      { index: active, pivot: place?.pivot },
      key
    )
    if (next) {
      status.textContent = ''
      moveTo(next.index, next)
      return
    }
    const item = itemAt(active)
    if (item?.type !== 'node') return
    const isSideways = key === 'ArrowRight' || key === 'ArrowLeft'
    status.textContent =
      connectionText({
        label: labelOf(item),
        position: 0,
        count: 0,
        ...(isSideways && { missing: key === 'ArrowRight' ? 'out' : 'in' })
      }) ?? ''
  }

  function moveNode(dx: number, dy: number) {
    const item = itemAt(active)
    if (
      item?.type !== 'node' ||
      !item.node.position ||
      policy().drag === false ||
      host.canDragNode?.(item.node.id) === false ||
      // A collapsed group is in view, but it has no position of its own.
      !host.snapshot().nodes.some(({ key }) => key === item.node.key)
    )
      return
    // About the same distance on screen at every zoom, on whole coordinates.
    const step = Math.max(1, Math.round(MOVE_STEP_PX / host.getViewport().zoom))
    const from = {
      x: Math.round(item.node.position.x),
      y: Math.round(item.node.position.y)
    }
    const { snapDrag } = policy()
    const grid = typeof snapDrag === 'object' && snapDrag.grid
    const size = typeof grid === 'number' ? { x: grid, y: grid } : grid
    /** One step, or as far as the next line of the grid. */
    const next = (axis: 'x' | 'y', by: number): number =>
      by === 0 || !size
        ? from[axis] + by * step
        : 0 + by * (Math.floor((by * from[axis]) / size[axis]) + 1) * size[axis]
    const x = next('x', dx)
    const y = next('y', dy)
    const place = item.node.position
    const together = moveSelection(item.node, {
      x: x - place.x,
      y: y - place.y
    })
    if (together === 0) return
    if (moved?.key !== item.node.key) moved = { key: item.node.key, from }
    if (together === undefined) {
      if (host.updateNodePosition)
        host.updateNodePosition(item.node.id, { x, y })
      else host.store.updateNodePosition(item.node.id, { x, y })
      host.reportMove?.([{ id: item.node.id, position: place }])
      host.nodesMoved?.([item.node.id])
    }
    sync()
    showFocus()
    status.textContent = movedText(
      item,
      {
        x: x - moved.from.x,
        y: y - moved.from.y
      },
      (together ?? 1) - 1
    )
  }

  /**
   * Moves the whole selection, like a drag of one of its nodes. Returns how many
   * nodes have moved, or undefined when only the focused node should.
   */
  function moveSelection(
    node: GraphNode<NodeData>,
    delta: Point
  ): number | undefined {
    const input = policy()
    const { selectedNodeIds } = host.getInteractionState()
    if (
      !input.dragSelectedNodes ||
      !host.startNodeDragGroup ||
      selectedNodeIds.length < 2 ||
      !selectedNodeIds.some((id) => String(id) === node.key)
    )
      return undefined
    const { maxDragNodes, maxDragSelectionIds, maxDragViewNodes } = input
    const started = host.startNodeDragGroup({
      anchorId: node.id,
      selectedNodeIds,
      maxDragNodes: maxDragNodes ?? DEFAULT_INPUT_POLICY.maxDragNodes,
      maxDragSelectionIds:
        maxDragSelectionIds ?? DEFAULT_INPUT_POLICY.maxDragSelectionIds,
      maxDragViewNodes:
        maxDragViewNodes ?? DEFAULT_INPUT_POLICY.maxDragViewNodes
    })
    if (!started.ok) return 0
    const { session } = started
    session.move(delta)
    const { members } = session.getState()
    session.end()
    host.reportMove?.(
      members.map(({ id, initialPosition }) => ({
        id,
        position: initialPosition
      }))
    )
    host.nodesMoved?.(members.map(({ id }) => id))
    return members.length
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    const { key, shiftKey, altKey } = event
    // A space inside of a name that a person types.
    if (key === ' ' && !shiftKey && typeAhead?.isTyping(Date.now())) return
    if (altKey) {
      if (shiftKey || !/^Arrow(Up|Down|Left|Right)$/.test(key)) return
      sync()
      follow(key as FollowKey)
      event.preventDefault()
      event.stopPropagation()
      return
    }
    sync()
    const dx = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
    const dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
    if (dx || dy) {
      if (shiftKey) moveNode(dx, dy)
      else moveTo(active + dx + dy)
    } else if (shiftKey && key === ' ') selectRange()
    else if (shiftKey) return
    else if (key === 'Home') moveTo(0)
    else if (key === 'End') moveTo(count() - 1)
    else if (key === 'PageDown') moveTo(active + PAGE_STEP)
    else if (key === 'PageUp') moveTo(active - PAGE_STEP)
    else if (key === ' ') select(true)
    else if (key === 'Enter') select(false)
    else if (key === 'Escape') {
      const state = host.getInteractionState()
      // Without a selection, Escape stays with the page, such as a dialog.
      if (
        !isSelectable() ||
        state.selectedNodeIds.length + state.selectedEdgeIds.length === 0
      )
        return
      bindings.onSelectionChange(createSelectionState())
      sync()
    } else return
    // A page that pans with the same keys must not act on them as well.
    event.preventDefault()
    event.stopPropagation()
  }
  /** Goes to the next node whose name starts with the typed letters. */
  function jump(letter: string): boolean {
    typeAhead ??= paths!.createTypeAhead()
    sync()
    const index = typeAhead.find(
      letter,
      Date.now(),
      snapshot.nodes,
      active,
      (at) => labelOf(itemAt(at)!)
    )
    if (index >= 0) moveTo(index)
    return index >= 0
  }

  /**
   * Letters that no handler of the page used, so shortcuts of the app win. This
   * is why it listens on the document.
   */
  const onType = (event: KeyboardEvent) => {
    const { key } = event
    if (
      !focused ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !/^[\p{L}\p{N} ]$/u.test(key) ||
      event.composedPath()[0] !== list
    )
      return
    if (!paths) {
      // Someone types as soon as the graph has the focus.
      void loadPaths().then((loaded) => {
        if (loaded && !signal.aborted && focused && key !== ' ') jump(key)
      })
      return
    }
    if (key === ' ' && !typeAhead?.isTyping(Date.now())) return
    if (!jump(key)) {
      if (key !== ' ') return
      select(true)
    }
    event.preventDefault()
  }
  const onFocus = () => {
    focused = true
    if (!paths)
      void loadPaths().then((loaded) => {
        if (loaded && !signal.aborted && focused) render()
      })
    // The browser only scrolled to the hidden list at the top of the graph.
    surface.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    sync()
    const state = host.getInteractionState()
    const start = [
      indexOf('node', state.focusedNodeId),
      indexOf('edge', state.focusedEdgeId),
      indexOf('node', state.selectedNodeIds.at(-1)),
      indexOf('edge', state.selectedEdgeIds.at(-1))
    ].find((index) => index >= 0)
    moveTo(start ?? active)
  }
  const onBlur = () => {
    focused = false
    status.textContent = ''
    const state = host.getInteractionState()
    if (
      (state.focusedNodeId !== null &&
        `node:${state.focusedNodeId}` === activeKey) ||
      (state.focusedEdgeId !== null &&
        `edge:${state.focusedEdgeId}` === activeKey)
    )
      setFocus(undefined)
    render()
  }
  // Screen readers activate a row with a click, without moving DOM focus.
  const onClick = (event: MouseEvent) => {
    const row = (event.target as Element).closest('[role="option"]')
    if (!row) return
    active = Number(row.getAttribute('aria-posinset')) - 1
    activeKey = keyAt(active)
    sync()
    select(false)
    if (focused) moveTo(active)
  }
  // Removing a focused list must not reach a destroyed engine through blur.
  const listeners = new AbortController()
  const { signal } = listeners
  list.addEventListener('keydown', onKeyDown, { signal })
  document.addEventListener('keydown', onType, { signal })
  list.addEventListener('focus', onFocus, { signal })
  list.addEventListener('blur', onBlur, { signal })
  list.addEventListener('click', onClick, { signal })
  const unsubscribe = host.onAnyLifecycle(({ type, reasons }) => {
    if (type === 'engine:destroyed') detach()
    // Camera frames never change the list.
    else if (
      type === 'render:after' &&
      timer === undefined &&
      reasons?.some(
        (reason) =>
          reason !== 'viewport' &&
          reason !== 'resize' &&
          reason !== 'renderer-frame'
      )
    )
      timer = setTimeout(sync, REFRESH_MS)
  })
  interaction = host.getInteractionState()
  render()
  surface.prepend(list, help, status)

  function detach() {
    clearTimeout(timer)
    unsubscribe()
    listeners.abort()
    list.remove()
    help.remove()
    status.remove()
  }
  return Object.assign(detach, {
    update(next?: boolean | GraphItemListOptions<NodeData, EdgeData>) {
      texts = resolveTexts(next)
      typeAhead?.reset()
      sync()
    }
  })
}

/** Sorts nodes as people read the picture, and edges by the nodes they join. */
function arrange<
  NodeData,
  EdgeData,
  Graph extends {
    readonly nodes: readonly GraphNode<NodeData>[]
    readonly edges: readonly GraphEdge<EdgeData>[]
  }
>(graph: Graph, order: GraphItemOrder<NodeData> = 'data'): Graph {
  if (order === 'data') return graph
  const nodes =
    typeof order === 'function'
      ? [...graph.nodes].sort(order)
      : inLines(graph.nodes, order === 'rows' ? 'y' : 'x')
  const places = new Map(nodes.map(({ key }, index) => [key, index]))
  const place = (key: string) => places.get(key) ?? nodes.length
  const edges = [...graph.edges].sort(
    (a, b) =>
      place(a.sourceKey) - place(b.sourceKey) ||
      place(a.targetKey) - place(b.targetKey)
  )
  return { ...graph, nodes, edges }
}

function inLines<Node extends { readonly position: Point | null }>(
  nodes: readonly Node[],
  across: 'x' | 'y'
): Node[] {
  const along = across === 'y' ? 'x' : 'y'
  const at = (node: Node, axis: 'x' | 'y') => node.position?.[axis] ?? Infinity
  // Without a position there is no place in the picture, so these come last.
  const compare = (axis: 'x' | 'y') => (a: Node, b: Node) =>
    at(a, axis) === at(b, axis) ? 0 : at(a, axis) - at(b, axis)
  const sorted = [...nodes].sort(compare(across))
  const lines: Node[][] = []
  let start = -Infinity
  for (const node of sorted) {
    const value = at(node, across)
    if (lines.length === 0 || value - start > ROW_TOLERANCE) {
      lines.push([])
      start = value
    }
    lines.at(-1)!.push(node)
  }
  return lines.flatMap((line) => line.sort(compare(along)))
}

// One object, so that an unchanged default causes no work.
const DEFAULT_TEXTS = {}

/** Bindings pass their `itemList` prop, which can also be a switch. */
function resolveTexts<NodeData, EdgeData>(
  options: boolean | GraphItemListOptions<NodeData, EdgeData> | undefined
): GraphItemListOptions<NodeData, EdgeData> {
  return typeof options === 'object' ? options : DEFAULT_TEXTS
}

function setAttribute(element: Element, name: string, value: string | null) {
  if (element.getAttribute(name) === value) return
  if (value === null) element.removeAttribute(name)
  else element.setAttribute(name, value)
}
