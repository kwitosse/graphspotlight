import type {
  GraphId,
  GraphNode,
  NodePositionUpdate
} from '@graphspotlight/core'
import { isLayoutAbortError, type GraphEngine } from '@graphspotlight/engine'
import type {
  LaneAxis,
  LaneTableLayout,
  LaneTableState,
  PlacedLane,
  TableLane
} from '@graphspotlight/layouts'
import {
  screenToWorld,
  worldToScreen,
  type GraphLayerHandle,
  type HtmlGraphLayer,
  type ScreenPoint
} from '@graphspotlight/renderer'
import type { EditHistory } from './history.js'
import { claimMoves } from './move-claims.js'

type LaneId = TableLane['id']

/** @experimental */
export interface LaneRef {
  readonly axis: LaneAxis
  readonly id: LaneId
}

/** Where a node is. An axis that the table does not have is missing. */
export interface LaneCell {
  readonly row?: LaneId
  readonly column?: LaneId
}

/** `assign` puts nodes into other lanes. @experimental */
export type LaneChangeType =
  'add' | 'remove' | 'move' | 'resize' | 'rename' | 'assign'

/**
 * One finished change. After an undo, `before` and `after` as well as `from` and
 * `to` have changed places, so an app can always save `after` and `to`.
 *
 * @experimental
 */
export interface LaneChange {
  readonly type: LaneChangeType
  /** Missing when only nodes have moved. */
  readonly lane?: LaneRef
  readonly before: Required<LaneTableState>
  readonly after: Required<LaneTableState>
  /** Nodes that are in another lane now. */
  readonly nodes: readonly {
    readonly id: GraphId
    readonly from: LaneCell
    readonly to: LaneCell
  }[]
}

/** Texts, for example to translate them. @experimental */
export interface LaneEditingLabels {
  /** Name of all headers together. Default "Rows and columns". */
  readonly group?: string
  /** Explains the keys to screen readers. An empty text removes it. */
  readonly instructions?: string
  /** Name of a header. `position` starts at 1. */
  readonly lane?: (lane: PlacedLane, position: number, count: number) => string
  /** Says what has changed. An empty text says nothing. */
  readonly change?: (change: LaneChange) => string
  /** Names of the steps in the history. */
  readonly steps?: Partial<Record<LaneChangeType, string>>
  readonly rename?: string
  readonly add?: string
  readonly remove?: string
  /** Title of a new lane. */
  readonly newLane?: (axis: LaneAxis) => string
}

/** @experimental */
export interface LaneEditingOptions<N = unknown, E = unknown> {
  readonly engine: GraphEngine<N, E>
  readonly renderer: {
    addLayer(layer: HtmlGraphLayer<N, E>): GraphLayerHandle
  }
  /** The layout of the engine, from `createLaneTableLayout()`. */
  readonly layout: LaneTableLayout<N, E>
  /** Every change becomes one step of it. */
  readonly history?: Pick<EditHistory<N, E>, 'recordChange'>
  /**
   * Gives a node new data for its new place. By default the fields that the
   * layout reads get the ID of the lane. Required when the layout reads them with
   * functions.
   */
  readonly assign?: (node: GraphNode<N>, cell: LaneCell) => N
  /** A new row or column. Its ID must be new. */
  readonly createLane?: (axis: LaneAxis) => TableLane
  /** Return false to refuse a change before it happens. */
  readonly canChange?: (change: LaneChange) => boolean
  /** Runs once per finished change, also after undo and redo. */
  readonly onCommit?: (change: LaneChange) => void
  /**
   * Arranges the graph after a change. By default it measures the nodes and
   * moves everything smoothly.
   */
  readonly runLayout?: () => unknown
  readonly labels?: LaneEditingLabels
}

/** @experimental */
export interface LaneEditingState {
  /** The lane whose header was clicked or has the focus. */
  readonly selected: LaneRef | null
  /** True while someone drags a header or a border. */
  readonly isDragging: boolean
}

/**
 * Changes to the table, for buttons and menus of the app. Each returns false when
 * nothing has changed.
 *
 * @experimental
 */
export interface LaneEditing {
  getState(): LaneEditingState
  onChange(listener: (state: LaneEditingState) => void): () => void
  select(lane: LaneRef | null): void
  /** Adds a lane after another one, or at the end. Returns null if refused. */
  add(axis: LaneAxis, after?: LaneId): LaneRef | null
  /** Nodes in it move to the lane before it. The last lane stays. */
  remove(lane: LaneRef): boolean
  /** Puts a lane at another place, counted from 0. */
  move(lane: LaneRef, index: number): boolean
  /** Null fits the lane to its nodes again. */
  resize(lane: LaneRef, size: number | null): boolean
  rename(lane: LaneRef, title: string): boolean
  /** Opens a field for the title in the header. */
  editTitle(lane: LaneRef): void
  /** Puts nodes into another row, column or both. */
  assign(nodeIds: readonly GraphId[], cell: LaneCell): boolean
  /** The cell at a point in the graph, or null outside the table. */
  cellAt(point: { readonly x: number; readonly y: number }): LaneCell | null
  dispose(): void
}

interface Gesture {
  readonly kind: 'move' | 'resize'
  readonly lane: LaneRef
  readonly pointerId: number
  readonly start: ScreenPoint
  isMoved: boolean
  /** The new index or the new size. */
  value: number | null
}

const THRESHOLD = 4
const STEP = 10
const BLUE = '#3b82f6'
const SVG = 'http://www.w3.org/2000/svg'
const HIDDEN =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
const INSTRUCTIONS =
  'Arrow keys move it, with Shift they change its size. Enter changes the title, plus adds one after it, Delete removes it.'
const STEPS: Record<LaneChangeType, string> = {
  add: 'Add lane',
  remove: 'Remove lane',
  move: 'Move lane',
  resize: 'Change lane size',
  rename: 'Rename lane',
  assign: 'Move to another lane'
}
/** What a key does along each axis. */
const ARROWS: Record<LaneAxis, Readonly<Record<string, -1 | 1>>> = {
  row: { ArrowUp: -1, ArrowDown: 1 },
  column: { ArrowLeft: -1, ArrowRight: 1 }
}
const ICONS = {
  rename: 'M3 13l1-3 7-7 2 2-7 7zM9 5l2 2',
  add: 'M8 3v10M3 8h10',
  remove: 'M4 4l8 8M12 4l-8 8'
}

const LISTS = { row: 'rows', column: 'columns' } as const
const AXES = ['row', 'column'] as const
const keyOf = ({ axis, id }: LaneRef) => `${axis} ${String(id)}`
const isSame = (a: unknown, b: unknown) => {
  // The list also puts the fields of a lane in one order.
  const fields = [...Object.values(LISTS), 'id', 'title', 'size']
  return JSON.stringify(a, fields) === JSON.stringify(b, fields)
}
const sizeOf = ({ axis, width, height }: PlacedLane) =>
  axis === 'row' ? height : width
const startOf = ({ axis, x, y }: PlacedLane) => (axis === 'row' ? y : x)
const contains = (lane: PlacedLane, at: number) =>
  at >= startOf(lane) && at < startOf(lane) + sizeOf(lane)

let count = 0

/**
 * Lets people change the rows and columns of a lane table: drag a header to move
 * a lane, drag its border to resize it, and click it to rename, add or remove
 * lanes. All of this also works with keys. A node that is dropped in another lane
 * gets its new lane in its data.
 *
 * @experimental
 */
export function attachLaneEditing<N = unknown, E = unknown>(
  options: LaneEditingOptions<N, E>
): LaneEditing {
  const { engine, layout, history, labels = {} } = options
  const { table } = layout
  const { store } = engine
  if (
    !options.assign &&
    AXES.some((axis) => typeof layout[axis] === 'function')
  )
    throw new TypeError(
      'Pass assign to attachLaneEditing(), because the layout reads the lanes with a function.'
    )
  let selected: LaneRef | null = null
  let gesture: Gesture | null = null
  /** A size that arrow keys change until they go up. */
  let sizing: { lane: LaneRef; before: Required<LaneTableState> } | null = null
  let titleToEdit: LaneRef | null = null
  let isDisposed = false
  let isWaiting = false
  let paint = () => {}
  let say: (text: string) => void = () => {}
  const listeners = new Set<(state: LaneEditingState) => void>()

  const getState = (): LaneEditingState =>
    Object.freeze({ selected, isDragging: gesture?.isMoved === true })
  const notify = () => {
    paint()
    const state = getState()
    for (const listener of [...listeners]) listener(state)
  }

  const runLayout =
    options.runLayout ??
    (() => engine.runLayout({ animate: true, measureNodes: { padding: 0 } }))
  /** Several changes in a row need only one layout. */
  const arrange = () => {
    if (isWaiting) return
    isWaiting = true
    queueMicrotask(() => {
      isWaiting = false
      if (isDisposed) return
      void Promise.resolve(runLayout()).then(
        () => paint(),
        (error: unknown) => {
          if (!isLayoutAbortError(error)) throw error
        }
      )
    })
  }

  const placed = ({ axis, id }: LaneRef): PlacedLane | undefined =>
    layout
      .getGeometry()
      ?.[LISTS[axis]].find((lane) => String(lane.id) === String(id))
  /** All lanes that people see. Some may only be in the data so far. */
  const lanesOf = (axis: LaneAxis): readonly TableLane[] => {
    const declared = table.getState()[LISTS[axis]]
    const known = new Set(declared.map(({ id }) => String(id)))
    return [
      ...declared,
      ...(layout.getGeometry()?.[LISTS[axis]] ?? []).flatMap(
        ({ id, isDeclared }) =>
          isDeclared || known.has(String(id)) ? [] : [{ id }]
      )
    ]
  }
  const indexOf = ({ axis, id }: LaneRef) =>
    lanesOf(axis).findIndex((lane) => String(lane.id) === String(id))

  const laneIn = (node: GraphNode<N>, axis: LaneAxis): LaneId => {
    const field = layout[axis]!
    const value =
      typeof field === 'function'
        ? field(node)
        : (
            node.data as Record<string, LaneId | null | undefined> | undefined
          )?.[field]
    return value ?? ''
  }
  const cellOf = (node: GraphNode<N>): LaneCell => ({
    ...(layout.row !== undefined && { row: laneIn(node, 'row') }),
    ...(layout.column !== undefined && { column: laneIn(node, 'column') })
  })
  const isInCell = (now: LaneCell, cell: LaneCell) =>
    AXES.every(
      (axis) =>
        cell[axis] === undefined || String(cell[axis]) === String(now[axis])
    )
  const dataFor = (node: GraphNode<N>, cell: LaneCell): N => {
    if (options.assign) return options.assign(node, cell)
    const data: Record<string, unknown> = { ...node.data }
    for (const axis of AXES)
      if (cell[axis] !== undefined) data[layout[axis] as string] = cell[axis]
    return data as N
  }
  const cellAt = ({ x, y }: { x: number; y: number }): LaneCell | null => {
    const geometry = layout.getGeometry()
    if (!geometry) return null
    const row = geometry.rows.find((lane) => contains(lane, y))
    const column = geometry.columns.find((lane) => contains(lane, x))
    const isInside =
      x >= geometry.x &&
      x < geometry.x + geometry.width &&
      y >= geometry.y &&
      y < geometry.y + geometry.height
    return isInside &&
      (row || layout.row === undefined) &&
      (column || layout.column === undefined)
      ? { ...(row && { row: row.id }), ...(column && { column: column.id }) }
      : null
  }

  /** Without lanes at the end that are only in the data and stay as they are. */
  const withLanes = (
    axis: LaneAxis,
    lanes: readonly TableLane[]
  ): Required<LaneTableState> => {
    const state = table.getState()
    const known = new Set(state[LISTS[axis]].map(({ id }) => String(id)))
    const shown = lanesOf(axis)
    let end = lanes.length
    while (
      end > 0 &&
      !known.has(String(lanes[end - 1]!.id)) &&
      isSame(lanes[end - 1], shown[shown.length - (lanes.length - end) - 1])
    )
      end -= 1
    return { ...state, [LISTS[axis]]: lanes.slice(0, end) }
  }

  /** Makes a change, or records one that is visible already. */
  const commit = (
    type: LaneChangeType,
    lane: LaneRef | undefined,
    after: Required<LaneTableState>,
    targets: readonly { readonly id: GraphId; readonly cell: LaneCell }[] = [],
    before = table.getState()
  ): boolean => {
    const moves = targets.flatMap(({ id, cell }) => {
      const node = store.getNode(id)
      const from = node && cellOf(node)
      return from && !isInCell(from, cell)
        ? [{ node, from, to: { ...from, ...cell } }]
        : []
    })
    if (isSame(before, after) && moves.length === 0) return false
    const change: LaneChange = Object.freeze({
      type,
      ...(lane && { lane }),
      before,
      after,
      nodes: Object.freeze(
        moves.map(({ node, from, to }) => ({ id: node.id, from, to }))
      )
    })
    if (options.canChange?.(change) === false) {
      table.setState(before)
      arrange()
      return false
    }
    const data = moves.map(({ node, to }) => ({
      id: node.id,
      before: node.data as N,
      after: dataFor(node, to)
    }))
    const publish = (to: 'before' | 'after') => {
      const state = to === 'after' ? after : before
      if (!isSame(table.getState(), state)) table.setState(state)
      if (data.length > 0)
        store.applyBatch(
          data.map((item) => ({
            type: 'update-node-data',
            id: item.id,
            data: item[to]
          }))
        )
      const shown: LaneChange =
        to === 'after'
          ? change
          : {
              ...change,
              before: after,
              after: before,
              nodes: change.nodes.map(({ id, from, to }) => ({
                id,
                from: to,
                to: from
              }))
            }
      if (selected && indexOf(selected) < 0) selected = null
      arrange()
      notify()
      say((labels.change ?? describe)(shown))
      options.onCommit?.(shown)
    }
    const step = (from: 'before' | 'after', to: 'before' | 'after') => () => {
      endSizing(false)
      const state = from === 'after' ? after : before
      if (
        isDisposed ||
        !isSame(table.getState(), state) ||
        data.some(
          (item) => !Object.is(store.getNode(item.id)?.data, item[from])
        )
      )
        return false
      publish(to)
      return true
    }
    publish('after')
    history?.recordChange(labels.steps?.[type] ?? STEPS[type], {
      undo: step('after', 'before'),
      redo: step('before', 'after')
    })
    return true
  }

  const describe = ({ type, lane, after, nodes }: LaneChange): string => {
    const nameIn = (axis: LaneAxis, id: LaneId | undefined) =>
      after[LISTS[axis]].find((item) => String(item.id) === String(id))
        ?.title ?? String(id)
    if (!lane) {
      const [first] = nodes
      if (!first) return ''
      const place = AXES.flatMap((axis) =>
        first.to[axis] === undefined ? [] : [nameIn(axis, first.to[axis])]
      ).join(', ')
      return `${nodes.length === 1 ? (store.getNode(first.id)?.label ?? String(first.id)) : `${nodes.length} nodes`} moved to ${place}`
    }
    const lanes = after[LISTS[lane.axis]]
    const at = lanes.findIndex(({ id }) => String(id) === String(lane.id))
    if (at < 0) return `${String(lane.id)} removed`
    const name = nameIn(lane.axis, lane.id)
    const { size } = lanes[at]!
    switch (type) {
      case 'resize':
        return size === undefined
          ? `${name}, fits its nodes`
          : `${name}, size ${Math.round(size)}`
      case 'rename':
        return `Renamed to ${name}`
      case 'move':
        return `${name}, now ${lane.axis} ${at + 1} of ${lanes.length}`
      default:
        return `${name} added`
    }
  }

  const select = (lane: LaneRef | null) => {
    const next = lane && indexOf(lane) >= 0 ? lane : null
    if (
      next === selected ||
      (next && selected && keyOf(next) === keyOf(selected))
    )
      return
    selected = next && Object.freeze({ axis: next.axis, id: next.id })
    notify()
  }
  const add = (axis: LaneAxis, after?: LaneId): LaneRef | null => {
    if (layout[axis] === undefined) return null
    const lanes = [...lanesOf(axis)]
    let lane: TableLane
    if (options.createLane) lane = options.createLane(axis)
    else {
      let number = 1
      while (indexOf({ axis, id: `${axis}-${number}` }) >= 0) number += 1
      lane = {
        id: `${axis}-${number}`,
        title:
          labels.newLane?.(axis) ?? (axis === 'row' ? 'New row' : 'New column')
      }
    }
    const at = after === undefined ? -1 : indexOf({ axis, id: after })
    lanes.splice(at < 0 ? lanes.length : at + 1, 0, lane)
    const ref: LaneRef = Object.freeze({ axis, id: lane.id })
    return commit('add', ref, withLanes(axis, lanes)) ? ref : null
  }
  const remove = (lane: LaneRef): boolean => {
    const { axis, id } = lane
    const lanes = lanesOf(axis)
    const at = indexOf(lane)
    if (at < 0 || lanes.length < 2) return false
    const next = lanes[at === 0 ? 1 : at - 1]!
    const targets = store
      .snapshot()
      .nodes.filter((node) => String(laneIn(node, axis)) === String(id))
      .map((node) => ({ id: node.id, cell: { [axis]: next.id } }))
    const left = lanes.filter((_, index) => index !== at)
    return commit('remove', lane, withLanes(axis, left), targets)
  }
  const move = (lane: LaneRef, index: number): boolean => {
    const lanes = [...lanesOf(lane.axis)]
    const at = indexOf(lane)
    if (at < 0) return false
    const [moved] = lanes.splice(at, 1)
    lanes.splice(Math.min(Math.max(index, 0), lanes.length), 0, moved!)
    return commit('move', lane, withLanes(lane.axis, lanes))
  }
  const edited = (
    lane: LaneRef,
    edit: (lane: TableLane) => TableLane
  ): Required<LaneTableState> => {
    const at = indexOf(lane)
    return withLanes(
      lane.axis,
      lanesOf(lane.axis).map((item, index) =>
        index === at ? edit(item) : item
      )
    )
  }
  const withSize = (lane: LaneRef, size: number | null) =>
    edited(lane, ({ id, title }) => ({
      id,
      ...(title !== undefined && { title }),
      ...(size !== null && {
        size: Math.round(Math.max(size, placed(lane)?.minSize ?? 0))
      })
    }))
  const resize = (lane: LaneRef, size: number | null): boolean => {
    if (size !== null && !Number.isFinite(size))
      throw new TypeError('The size of a lane must be a number.')
    return commit('resize', lane, withSize(lane, size))
  }
  const rename = (lane: LaneRef, title: string): boolean =>
    commit(
      'rename',
      lane,
      edited(lane, (item) => ({ ...item, title }))
    )
  const assign = (nodeIds: readonly GraphId[], cell: LaneCell): boolean => {
    const { row, column } = cell
    const target: LaneCell = {
      ...(layout.row !== undefined && row !== undefined && { row }),
      ...(layout.column !== undefined && column !== undefined && { column })
    }
    return commit(
      'assign',
      undefined,
      table.getState(),
      nodeIds.map((id) => ({ id, cell: target }))
    )
  }

  /** Nodes that a person has moved over a border, by their new cell. */
  const crossings = (from: readonly NodePositionUpdate[]) =>
    from.flatMap(({ id }) => {
      const node = store.getNode(id)
      if (!node?.position) return []
      const cell = cellAt(node.position)
      return cell && isInCell(cellOf(node), cell) ? [] : [{ id, cell }]
    })
  const stopClaim = claimMoves(engine, (from) => crossings(from).length > 0)
  const stopMoves = engine.onLifecycle('nodes:moved', ({ from }) => {
    const all = crossings(from)
    if (all.length === 0) return
    // The drag is still ending. Its data must not change underneath.
    queueMicrotask(() => {
      if (isDisposed) return
      const inside = all.flatMap(({ id, cell }) => (cell ? [{ id, cell }] : []))
      endSizing(true)
      commit('assign', undefined, table.getState(), inside)
      // Outside the table there is no place to stay.
      if (inside.length < all.length) arrange()
    })
  })
  const endSizing = (keeps: boolean) => {
    const current = sizing
    if (!current) return
    sizing = null
    const { lane, before } = current
    if (keeps) commit('resize', lane, table.getState(), [], before)
    else table.setState(before)
  }
  const onKeyDown = (event: KeyboardEvent, lane: LaneRef) => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey)
      return
    const way = Object.hasOwn(ARROWS[lane.axis], event.key)
      ? ARROWS[lane.axis][event.key]!
      : 0
    if (!(way && event.shiftKey)) endSizing(event.key !== 'Escape')
    if (way && event.shiftKey) {
      const now = placed(lane)
      if (!now) return
      sizing ??= { lane, before: table.getState() }
      const size = lanesOf(lane.axis)[indexOf(lane)]?.size ?? sizeOf(now)
      table.setState(withSize(lane, Math.max(size, now.minSize) + way * STEP))
    } else if (way) move(lane, indexOf(lane) + way)
    else if (event.key === 'Enter' || event.key === 'F2') editTitle(lane)
    else if (event.key === ' ') select(lane)
    else if (event.key === '+' || event.key === 'Insert') addAfter(lane)
    else if (event.key === 'Delete' || event.key === 'Backspace')
      removeAndGoOn(lane)
    else if (event.key === 'Escape') {
      if (gesture) endGesture(false)
      else select(null)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  const addAfter = (lane: LaneRef) => {
    const next = add(lane.axis, lane.id)
    if (next) editTitle(next)
  }
  let laneToFocus: LaneRef | null = null
  const removeAndGoOn = (lane: LaneRef) => {
    const at = indexOf(lane)
    if (!remove(lane)) return
    const left = lanesOf(lane.axis).filter(
      ({ id }) => String(id) !== String(lane.id)
    )
    const next = left[Math.max(0, at - 1)]
    if (next) laneToFocus = { axis: lane.axis, id: next.id }
    paint()
  }
  const editTitle = (lane: LaneRef) => {
    if (indexOf(lane) < 0) return
    titleToEdit = lane
    select(lane)
    paint()
  }

  const endGesture = (keeps: boolean) => {
    const current = gesture
    if (!current) return
    gesture = null
    const { kind, lane, isMoved, value } = current
    if (keeps && isMoved && value !== null) {
      if (kind === 'move') move(lane, value)
      else resize(lane, value)
    }
    notify()
  }
  const drag = (at: ScreenPoint) => {
    const { kind, lane, start } = gesture!
    const now = placed(lane)
    if (!now) return endGesture(false)
    const coordinate = lane.axis === 'row' ? 'y' : 'x'
    const viewport = engine.getViewport()
    if (kind === 'resize')
      gesture!.value = Math.max(
        now.minSize,
        sizeOf(now) + (at[coordinate] - start[coordinate]) / viewport.zoom
      )
    else {
      const point = screenToWorld(viewport, at)[coordinate]
      const lanes = layout.getGeometry()![LISTS[lane.axis]]
      gesture!.value = lanes.filter(
        (other) => other !== now && startOf(other) + sizeOf(other) / 2 < point
      ).length
    }
  }

  const overlay = options.renderer.addLayer({
    id: `lane-editing-${(count += 1)}`,
    type: 'html',
    input: 'pass-through',
    wheel: 'graph',
    mount(root) {
      const document = root.ownerDocument
      const container = root.parentElement!
      const isCoarse =
        document.defaultView?.matchMedia?.('(pointer: coarse)').matches === true
      const grip = isCoarse ? 28 : 10
      const make = <Name extends keyof HTMLElementTagNameMap>(
        name: Name,
        style: string,
        parent: HTMLElement = root
      ) => {
        const element = document.createElement(name)
        element.style.cssText = style
        parent.append(element)
        return element
      }
      const target = make('div', 'position:absolute;pointer-events:none')
      target.style.background = 'rgba(59,130,246,0.15)'
      target.style.outline = `2px solid ${BLUE}`
      // Browse mode of a screen reader would keep the arrow keys for itself.
      const group = make('div', 'position:relative;z-index:0')
      group.setAttribute('role', 'application')
      group.setAttribute('aria-label', labels.group ?? 'Rows and columns')
      const line = make(
        'div',
        `position:absolute;pointer-events:none;background:${BLUE}`
      )
      const toolbar = make(
        'div',
        'position:absolute;pointer-events:auto;gap:2px'
      )
      const input = make(
        'input',
        `position:absolute;pointer-events:auto;box-sizing:border-box;max-width:none;padding:0 8px;font:600 ${isCoarse ? 16 : 14}px sans-serif;color:#111827;background:#fff;border:2px solid ${BLUE};border-radius:4px`
      )
      input.type = 'text'
      const status = make('div', HIDDEN)
      status.setAttribute('role', 'status')
      const help = make('div', '')
      help.id = `lane-editing-help-${count}`
      help.hidden = true
      help.textContent = labels.instructions ?? INSTRUCTIONS
      say = (text) => {
        status.textContent = text
      }
      const pointOf = (event: PointerEvent): ScreenPoint => {
        const { left, top } = root.getBoundingClientRect()
        return { x: event.clientX - left, y: event.clientY - top }
      }

      const button = (name: keyof typeof ICONS, action: () => void) => {
        const element = make(
          'button',
          'display:grid;place-items:center;box-sizing:border-box;width:28px;height:28px;min-width:0;min-height:0;padding:0;margin:0;cursor:pointer;color:#111827;background:#fff;border:1px solid #6b7280;border-radius:6px',
          toolbar
        )
        element.type = 'button'
        element.dataset.laneAction = name
        // The keys of the header do the same.
        element.tabIndex = -1
        const icon = document.createElementNS(SVG, 'svg')
        for (const [key, value] of Object.entries({
          viewBox: '0 0 16 16',
          width: 16,
          height: 16,
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 1.6,
          'aria-hidden': true
        }))
          icon.setAttribute(key, String(value))
        const path = document.createElementNS(SVG, 'path')
        path.setAttribute('d', ICONS[name])
        icon.append(path)
        element.append(icon)
        element.addEventListener('click', action)
        return element
      }
      const actions = {
        rename: button('rename', () => selected && editTitle(selected)),
        add: button('add', () => selected && addAfter(selected)),
        remove: button('remove', () => selected && removeAndGoOn(selected))
      }
      for (const [name, element, text] of [
        ['rename', actions.rename, 'Change title'],
        ['add', actions.add, 'Add after it'],
        ['remove', actions.remove, 'Remove']
      ] as const) {
        element.title = labels[name] ?? text
        element.setAttribute('aria-label', element.title)
      }

      const headers = new Map<string, HTMLElement>()
      const createHeader = (lane: LaneRef) => {
        const element = make(
          'div',
          'position:absolute;box-sizing:border-box;pointer-events:auto;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;outline-offset:-2px',
          group
        )
        element.setAttribute('role', 'button')
        element.tabIndex = 0
        if (help.textContent) element.setAttribute('aria-describedby', help.id)
        const edge = make(
          'div',
          `position:absolute;z-index:1;touch-action:none;${
            lane.axis === 'row'
              ? `left:0;right:0;bottom:${-grip / 2}px;height:${grip}px;cursor:row-resize`
              : `top:0;bottom:0;right:${-grip / 2}px;width:${grip}px;cursor:col-resize`
          }`,
          element
        )
        edge.dataset.laneEdge = ''
        element.addEventListener('pointerdown', (event) => {
          if (event.button !== 0 || gesture) return
          select(lane)
          gesture = {
            kind: event.target === edge ? 'resize' : 'move',
            lane,
            pointerId: event.pointerId,
            start: pointOf(event),
            isMoved: false,
            value: null
          }
          try {
            element.setPointerCapture(event.pointerId)
          } catch {
            // Synthetic pointers cannot be captured.
          }
        })
        element.addEventListener('pointermove', (event) => {
          if (gesture?.pointerId !== event.pointerId) return
          const at = pointOf(event)
          const { start, isMoved } = gesture
          if (
            !isMoved &&
            Math.hypot(at.x - start.x, at.y - start.y) < THRESHOLD
          )
            return
          gesture.isMoved = true
          drag(at)
          if (isMoved) paint()
          else notify()
        })
        const end = (keeps: boolean) => (event: PointerEvent) => {
          if (gesture?.pointerId === event.pointerId) endGesture(keeps)
        }
        element.addEventListener('pointerup', end(true))
        element.addEventListener('pointercancel', end(false))
        element.addEventListener('lostpointercapture', end(false))
        element.addEventListener('dblclick', (event) => {
          if (event.target === edge) resize(lane, null)
          else editTitle(lane)
        })
        element.addEventListener('focus', () => select(lane))
        element.addEventListener('blur', () => {
          endSizing(true)
          paint()
        })
        element.addEventListener('keydown', (event) => onKeyDown(event, lane))
        element.addEventListener('keyup', (event) => {
          if (
            event.key === 'Shift' ||
            Object.hasOwn(ARROWS[lane.axis], event.key)
          )
            endSizing(true)
        })
        return element
      }

      let editing: LaneRef | null = null
      const endTitle = (keeps: boolean, returns: boolean) => {
        const lane = editing
        if (!lane) return
        editing = null
        const title = input.value.trim()
        if (keeps && title && title !== placed(lane)?.title) rename(lane, title)
        if (returns) headers.get(keyOf(lane))?.focus({ preventScroll: true })
        paint()
      }
      input.addEventListener('keydown', (event) => {
        // The keys of the graph must not react to a text.
        event.stopPropagation()
        if (event.isComposing) return
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault()
          endTitle(event.key === 'Enter', true)
        }
      })
      input.addEventListener('blur', () => endTitle(true, false))

      const put = (
        element: HTMLElement,
        x: number,
        y: number,
        width: number,
        height: number
      ) => {
        const { style } = element
        style.transform = `translate(${x}px,${y}px)`
        style.width = `${Math.max(0, width)}px`
        style.height = `${Math.max(0, height)}px`
      }
      const toggle = (
        element: HTMLElement,
        isVisible: boolean,
        display = ''
      ) => {
        element.style.display = isVisible ? display : 'none'
      }

      paint = () => {
        const geometry = layout.getGeometry()
        const viewport = engine.getViewport()
        const { zoom } = viewport
        const lanes = geometry ? [...geometry.rows, ...geometry.columns] : []
        const keys = new Set(lanes.map(keyOf))
        const focused = document.activeElement
        for (const [key, element] of headers)
          if (!keys.has(key)) {
            headers.delete(key)
            element.remove()
          }
        lanes.forEach((lane, index) => {
          const key = keyOf(lane)
          let element = headers.get(key)
          if (!element)
            headers.set(
              key,
              (element = createHeader({ axis: lane.axis, id: lane.id }))
            )
          if (group.children[index] !== element)
            group.insertBefore(element, group.children[index] ?? null)
          // The border of a lane reaches over the header after it.
          element.style.zIndex = String(lanes.length - index)
          const others = geometry![LISTS[lane.axis]]
          const position = others.indexOf(lane) + 1
          const name =
            labels.lane?.(lane, position, others.length) ??
            `${lane.title || 'No title'}, ${lane.axis} ${position} of ${others.length}`
          if (element.getAttribute('aria-label') !== name)
            element.setAttribute('aria-label', name)
          const { x, y } = worldToScreen(viewport, lane.header)
          put(
            element,
            x,
            y,
            lane.header.width * zoom,
            lane.header.height * zoom
          )
          const isSelected = selected !== null && keyOf(selected) === key
          element.setAttribute('aria-pressed', String(isSelected))
          element.style.outline =
            element === focused
              ? `3px solid ${BLUE}`
              : isSelected
                ? `2px solid ${BLUE}`
                : 'none'
        })
        // Moving an element in the page takes the focus away from it.
        if (
          focused !== document.activeElement &&
          group.contains(focused) &&
          !editing
        )
          (focused as HTMLElement).focus({ preventScroll: true })

        const current = selected && placed(selected)
        toggle(
          toolbar,
          Boolean(current && !gesture?.isMoved && !editing),
          'flex'
        )
        if (current) {
          const { x, y } = worldToScreen(viewport, current.header)
          const above = y - 32
          toolbar.style.transform = `translate(${Math.min(Math.max(4, x), Math.max(4, viewport.width - 96))}px,${
            above >= 4 ? above : y + current.header.height * zoom + 4
          }px)`
          actions.remove.disabled = lanesOf(current.axis).length < 2
          actions.remove.style.opacity = actions.remove.disabled ? '0.4' : '1'
        }

        const dragged = gesture?.isMoved ? placed(gesture.lane) : undefined
        const value = gesture?.value ?? null
        let at: number | null = null
        if (dragged && value !== null) {
          const all = geometry![LISTS[dragged.axis]]
          const others = all.filter((lane) => lane !== dragged)
          const last = all[all.length - 1]!
          if (gesture!.kind === 'resize') at = startOf(dragged) + value
          else if (value !== all.indexOf(dragged))
            at =
              value < others.length
                ? startOf(others[value]!)
                : startOf(last) + sizeOf(last)
        }
        toggle(line, at !== null)
        if (dragged && at !== null) {
          const isRow = dragged.axis === 'row'
          const { x, y } = worldToScreen(viewport, {
            x: isRow ? geometry!.x : at,
            y: isRow ? at : geometry!.y
          })
          if (isRow) put(line, x, y - 1.5, geometry!.width * zoom, 3)
          else put(line, x - 1.5, y, 3, geometry!.height * zoom)
        }

        // The cell under a node that someone drags.
        const { draggingNodeId } = engine.getInteractionState()
        const position =
          draggingNodeId === null
            ? undefined
            : store.getNode(draggingNodeId)?.position
        const cell = position && cellAt(position)
        toggle(target, Boolean(cell))
        if (cell) {
          const row =
            cell.row === undefined
              ? undefined
              : placed({ axis: 'row', id: cell.row })
          const column =
            cell.column === undefined
              ? undefined
              : placed({ axis: 'column', id: cell.column })
          const left = column?.x ?? row!.x + row!.header.width
          const top = row?.y ?? column!.y + column!.header.height
          const { x, y } = worldToScreen(viewport, { x: left, y: top })
          put(
            target,
            x,
            y,
            (geometry!.x + geometry!.width - left) * zoom,
            (geometry!.y + geometry!.height - top) * zoom
          )
          if (column) target.style.width = `${column.width * zoom}px`
          if (row) target.style.height = `${row.height * zoom}px`
        }

        const next = titleToEdit && placed(titleToEdit)
        if (next) {
          editing = titleToEdit
          titleToEdit = null
          input.value = next.title
          input.setAttribute('aria-label', labels.rename ?? 'Change title')
          toggle(toolbar, false)
        }
        const edited = editing && placed(editing)
        toggle(input, Boolean(edited))
        if (edited) {
          const { x, y } = worldToScreen(viewport, edited.header)
          const height = Math.max(28, Math.min(44, edited.header.height * zoom))
          const width = Math.max(120, edited.header.width * zoom)
          put(
            input,
            // All of the text shows, also at the right end of a small graph.
            Math.min(x, Math.max(0, viewport.width - width)),
            y + (edited.header.height * zoom - height) / 2,
            width,
            height
          )
        } else if (editing) editing = null
        if (next) {
          input.focus({ preventScroll: true })
          input.select()
        }
        const wanted = laneToFocus && headers.get(keyOf(laneToFocus))
        if (wanted) {
          laneToFocus = null
          wanted.focus({ preventScroll: true })
        }
      }
      // A press on the graph ends the work on the lanes.
      const onPress = (event: PointerEvent) => {
        if (!root.contains(event.target as Node)) select(null)
      }
      container.addEventListener('pointerdown', onPress, true)
      paint()
      return () => {
        container.removeEventListener('pointerdown', onPress, true)
        paint = () => {}
        say = () => {}
      }
    },
    update: () => paint()
  })
  const stopTable = table.subscribe(arrange)
  const dispose = () => {
    if (isDisposed) return
    endSizing(true)
    endGesture(false)
    isDisposed = true
    stopTable()
    stopClaim()
    stopMoves()
    stopDestroy()
    overlay.dispose()
    listeners.clear()
  }
  // React removes the engine of a graph before it cleans up effects.
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => {
    sizing = null
    gesture = null
    dispose()
  })
  /** A size that keys still change is a step of its own before the next one. */
  const afterSizing =
    <Args extends unknown[], Result>(change: (...args: Args) => Result) =>
    (...args: Args): Result => {
      endSizing(true)
      return change(...args)
    }

  return Object.freeze({
    getState,
    onChange(listener: (state: LaneEditingState) => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    select,
    add: afterSizing(add),
    remove: afterSizing(remove),
    move: afterSizing(move),
    resize: afterSizing(resize),
    rename: afterSizing(rename),
    editTitle,
    assign: afterSizing(assign),
    cellAt,
    dispose
  })
}
