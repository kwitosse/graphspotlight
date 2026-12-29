import type { GraphId } from '@graphspotlight/core'

import { findClearItems } from './clear-items.js'
import { foundAnswer } from './found-answer.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  keepAttributes,
  moveCamera,
  openItem,
  paintPanel,
  PANEL_STYLE,
  rowHeight,
  showItem,
  type GraphItem,
  type GraphItemControlOptions
} from './graph-items.js'
import {
  cellText,
  columnId,
  columnsOf,
  edgeNames,
  nodeNames,
  sortRows,
  tableText,
  type GraphTableEdgeColumn,
  type GraphTableNodeColumn,
  type GraphTableSort,
  type TableColumn,
  type TableItem,
  type TableRow
} from './graph-table-rows.js'
import type { GraphViewSnapshot } from './view.js'

export interface GraphTableTexts {
  /** Name of the node table. Defaults to `Nodes`. */
  readonly nodes?: string
  /** Name of the edge table. Defaults to `Edges`. */
  readonly edges?: string
  /** How many rows there are. Defaults to `12` or `12 of 120`. */
  readonly count?: (shown: number, total: number) => string
  /** Heading of the first node column. Defaults to `Name`. */
  readonly name?: string
  /** Headings of the first edge columns. Default to `From`, `To` and `Label`. */
  readonly from?: string
  readonly to?: string
  readonly label?: string
  /** Button that moves the camera to the selection. Defaults to `Show in graph`. */
  readonly show?: string
  readonly copy?: string
  /** Defaults to `Save as CSV`. */
  readonly save?: string
  /** Defaults to `12 rows copied`. */
  readonly copied?: (rows: number) => string
  /** Defaults to `The browser did not allow the copy.` */
  readonly notCopied?: string
  /** Name of the box above the rows. Defaults to `Select all`. */
  readonly selectAll?: string
  /** Name of the box in each row. Defaults to `Select`. */
  readonly select?: string
  /** Stands in for the rows when there are none. Defaults to `Nothing to show`. */
  readonly empty?: string
}

export interface GraphTableOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * Columns of the node table. Defaults to the name and the texts, numbers and
   * dates in `data`. `false` leaves the table out. Define them once instead of
   * in every render.
   */
  readonly nodeColumns?: false | readonly GraphTableNodeColumn<NodeData>[]
  /**
   * Columns of the edge table. Defaults to both ends, the label and the texts,
   * numbers and dates in `data`. `false` leaves the table out.
   */
  readonly edgeColumns?:
    false | readonly GraphTableEdgeColumn<NodeData, EdgeData>[]
  /** The table that shows first. Defaults to `nodes`. */
  readonly defaultItems?: 'nodes' | 'edges'
  /** How the first table starts. Defaults to the order of the data. */
  readonly defaultSort?: GraphTableSort
  /** Zooms in to at least this value on the way to a single row. Defaults to 1. */
  readonly zoom?: number
  /**
   * A double click on a node in a closed group opens the group. Off by default:
   * it then leads to the closed group. Needs groups that a `Graph` component or
   * `createGraphStructure` keeps.
   */
  readonly openGroups?: boolean
  /** Name of the saved file. Defaults to `nodes.csv` or `edges.csv`. */
  readonly fileName?: string
  /** Translate the texts. */
  readonly labels?: GraphTableTexts
  /** Receives an error of a column. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphTableHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the table and gives the element back as it was. */
  (): void
  update(options: GraphTableOptions<NodeData, EdgeData>): void
}

type Kind = 'nodes' | 'edges'
/** What the graph shows for a row: itself, or the closed group around it. */
interface Shown {
  readonly type: 'node' | 'edge'
  readonly id: GraphId
}
interface Sort {
  readonly column: string
  readonly descending: boolean
}

/** Moving a node changes the view with every frame. */
const REFRESH_MS = 120
/** Rows above and below the visible ones, for smooth scrolling. */
const SPARE_ROWS = 6
const BOX_WIDTH = 40
const HEADER = -1
const CELL_STYLE =
  'box-sizing:border-box;min-width:0;padding:0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;outline-offset:-2px;'
const shownKey = ({ type, id }: Shown) => `${type} ${id}`
const sameList = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((entry, index) => entry === b[index])

/**
 * Turns an element into a table of the nodes and edges, for a place next to the
 * graph. It lists what the graph shows, so filters, groups and a path narrow the
 * rows as well. Selecting rows selects their items and the other way round, and
 * a double click moves the camera there. People sort by a column, and copy the
 * rows or save them as CSV. Only the rows in sight are in the page, so it stays
 * fast with many. It fills its parent. Works with every renderer.
 */
export function attachGraphTable<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphTableOptions<NodeData, EdgeData> = {}
): GraphTableHandle<NodeData, EdgeData> {
  type Row = TableRow<NodeData, EdgeData>
  type Item = TableItem<NodeData, EdgeData>
  type Column = TableColumn<NodeData, EdgeData>

  validate(initialOptions)
  const state = engine['state']
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style'])
  let options = initialOptions
  let active = true
  let kind: Kind =
    options.nodeColumns === false ||
    (options.defaultItems === 'edges' && options.edgeColumns !== false)
      ? 'edges'
      : 'nodes'
  const sorts: Partial<Record<Kind, Sort>> =
    (options.defaultSort && {
      [kind]: {
        column: options.defaultSort.column,
        descending: options.defaultSort.direction === 'descending'
      }
    }) ||
    {}

  let columns: readonly Column[] = []
  /** The columns without the answer of an analysis. */
  let ownColumns: readonly Column[] = []
  const answer = foundAnswer<NodeData, EdgeData>(state)
  let shownAnswer: typeof answer.field = null
  /** The data behind columns that the table chose itself. */
  let columnData: readonly unknown[] | null = null
  let widths = ''
  /** Columns with numbers, which line up at the right. */
  let numeric = new Set<number>()
  /** Rows in the order of the data, and their places in the order of the table. */
  let rows: readonly Row[] = []
  let order: readonly number[] = []
  let places = new Map<string, number>()
  let known = new WeakMap<object, Row>()
  /** What the graph shows for each row, by the key of its item. */
  let shown = new Map<string, Shown>()
  let selected = new Set<string>()
  /** The selection that this table asked for. The table does not scroll to it. */
  let asked = ''
  let readFrom: readonly unknown[] = []
  let seenSelection: readonly unknown[] = []
  let styled: unknown
  let height = rowHeight()
  /** The cell that the Tab key reaches. A row is known by its key. */
  let current: { key: string | null; column: number } | null = null
  /** Where a selection with Shift starts. */
  let anchor: string | null = null
  const drawn = new Map<
    string,
    { readonly root: HTMLElement; row: Row | null; place: number }
  >()
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopOpening: (() => void) | undefined

  const bar = create(document, 'div')
  const choice = create(document, 'div', 'display:flex;gap:4px;flex:1 1 auto;')
  choice.setAttribute('role', 'group')
  const status = create(document, 'span', 'padding:0 6px;')
  status.setAttribute('role', 'status')
  const createButton = (onPress: () => void) => {
    const button = create(document, 'button')
    button.type = 'button'
    button.addEventListener('click', onPress)
    return button
  }
  const tabs = (['nodes', 'edges'] as const).map((name) => ({
    name,
    button: createButton(() => switchTo(name))
  }))
  choice.append(...tabs.map(({ button }) => button))
  const showButton = createButton(() => showSelection())
  const copyButton = createButton(() => void copy())
  const saveButton = createButton(() => save())
  bar.append(choice, status, showButton, copyButton, saveButton)

  const grid = create(document, 'div')
  grid.setAttribute('role', 'grid')
  grid.setAttribute('aria-multiselectable', 'true')
  const head = create(document, 'div')
  head.setAttribute('role', 'rowgroup')
  const headRow = create(document, 'div')
  headRow.setAttribute('role', 'row')
  headRow.setAttribute('aria-rowindex', '1')
  head.append(headRow)
  const body = create(document, 'div')
  body.setAttribute('role', 'rowgroup')
  const empty = create(document, 'div')
  grid.append(head, body)
  element.append(bar, grid, empty)

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  const rowAt = (place: number): Row | undefined => rows[order[place]!]
  const activeElement = () =>
    (element.getRootNode() as Document | ShadowRoot).activeElement
  const isMarked = (key: string) => {
    const own = shown.get(key)
    return own !== undefined && selected.has(shownKey(own))
  }

  // ---- Data ----

  /** What the graph shows clearly, by the keys of the data. */
  function readShown(view: GraphViewSnapshot<NodeData, EdgeData>) {
    const clear = findClearItems(state, view)
    const clearNodes = clear && new Set(clear.highlightedNodeIds.map(String))
    const clearEdges = clear && new Set(clear.highlightedEdgeIds.map(String))
    const nodes = new Map<string, Shown>()
    const edges = new Map<string, Shown>()
    view.provenance.nodes.forEach((item, index) => {
      if (clearNodes && !clearNodes.has(item.visibleKey)) return
      const own: Shown = { type: 'node', id: view.nodes[index]!.id }
      for (const key of item.sourceNodeKeys) nodes.set(key, own)
      for (const key of item.sourceEdgeKeys) edges.set(key, own)
    })
    view.provenance.edges.forEach((item, index) => {
      if (clearEdges && !clearEdges.has(item.visibleKey)) return
      const own: Shown = { type: 'edge', id: view.edges[index]!.id }
      for (const key of item.sourceEdgeKeys) edges.set(key, own)
    })
    return { nodes, edges }
  }

  function readItems(): {
    readonly keys: readonly string[]
    readonly items: readonly Item[]
  } {
    const { nodes, edges } = engine.snapshot()
    if (kind === 'nodes')
      return {
        keys: nodes.map(({ key }) => key),
        items: nodes.map((node) => [node])
      }
    const byKey = new Map(nodes.map((node) => [node.key, node]))
    return {
      keys: edges.map(({ key }) => key),
      items: edges.map((edge) => [
        edge,
        byKey.get(edge.sourceKey)!,
        byKey.get(edge.targetKey)!
      ])
    }
  }

  /** Returns true when the columns are others than before. */
  function readColumns(items: readonly Item[]): boolean {
    const own = kind === 'nodes' ? options.nodeColumns : options.edgeColumns
    let next: readonly Column[]
    if (own) {
      columnData = null
      next = own as unknown as readonly Column[]
    } else {
      const { labels } = options
      // The names of the ends count too, but only their presence would matter.
      const data = items.flatMap(([record]) => [record.data, record.label])
      const isKnown = columnData && sameList(columnData, data)
      columnData = data
      next = isKnown
        ? ownColumns
        : columnsOf(
            items,
            kind === 'nodes'
              ? nodeNames(labels?.name ?? 'Name')
              : edgeNames(
                  labels?.from ?? 'From',
                  labels?.to ?? 'To',
                  labels?.label ?? 'Label'
                )
          )
    }
    if (next === ownColumns && answer.field === shownAnswer) return false
    ownColumns = next
    shownAnswer = answer.field
    next = [...next, ...answerColumns()]
    const looks = (list: readonly Column[]) =>
      JSON.stringify(
        list.map((column) => [columnId(column), column.label, column.width])
      )
    const isNew = looks(next) !== looks(columns)
    columns = next
    known = new WeakMap()
    return isNew
  }

  /** What an analysis found about the nodes or edges. */
  function answerColumns(): readonly Column[] {
    const field = answer.field
    const value = (kind === 'nodes' ? field?.nodeValue : field?.edgeValue) as
      ((record: Item[0]) => string | number | undefined) | undefined
    if (!field || !value) return []
    return [
      {
        id: field.id,
        label: field.label,
        value,
        text: (record) => {
          const found = value(record)
          return found === undefined
            ? ''
            : (field.formatValue?.(found) ?? String(found))
        }
      }
    ]
  }

  function readRow(key: string, item: Item): Row {
    const before = known.get(item[0])
    if (before && sameList(before.item, item)) return before
    const row = {
      key,
      item,
      values: columns.map(({ value }) => value(...item))
    }
    known.set(item[0], row)
    return row
  }

  /** Sorts only when the rows or their values in the column have changed. */
  function arrange(next: readonly Row[], isNew: boolean): void {
    const sort = sorts[kind]
    const column = sort
      ? columns.findIndex((entry) => columnId(entry) === sort.column)
      : -1
    const keepsOrder =
      !isNew &&
      next.length === rows.length &&
      next.every(
        (row, index) =>
          row === rows[index] ||
          (row.key === rows[index]!.key &&
            (column < 0 || row.values[column] === rows[index]!.values[column]))
      )
    rows = next
    if (keepsOrder) return
    order =
      column < 0
        ? rows.map((_, index) => index)
        : sortRows(rows, column, sort!.descending)
    places = new Map(order.map((index, place) => [rows[index]!.key, place]))
  }

  let sortedBy: unknown
  function read(): void {
    const view = engine.viewSnapshot()
    const { keys, items } = readItems()
    const both = readShown(view)
    const isNew = readColumns(items)
    const next: Row[] = []
    items.forEach((item, index) => {
      if (both[kind].has(keys[index]!)) next.push(readRow(keys[index]!, item))
    })
    readFrom = sourcesOf(view)
    shown = both[kind]
    const place = placeOfCurrent()
    const wasEmpty = rows.length === 0
    arrange(next, isNew || sortedBy !== sorts[kind])
    sortedBy = sorts[kind]
    if (current?.key && !places.has(current.key))
      // The cell under the focus is gone. Its neighbor takes over.
      current = rows.length
        ? {
            ...current,
            key: rowAt(Math.min(Math.max(place, 0), rows.length - 1))!.key
          }
        : { ...current, key: null }
    const { nodes, edges } = engine.snapshot()
    const totals = { nodes: nodes.length, edges: edges.length }
    for (const { name, button } of tabs) {
      const { size } = both[name]
      const total = totals[name]
      const count =
        options.labels?.count?.(size, total) ??
        (size === total ? `${size}` : `${size} of ${total}`)
      button.textContent = `${nameOf(name)} ${count}`
    }
    if (isNew || (wasEmpty && rows.length > 0)) drawHead()
    for (const entry of drawn.values()) entry.row = null
    draw()
  }

  /** The table needs another look when one of these is new. */
  const sourcesOf = (view: unknown) => [view, ...state.clearItems.values()]

  function refresh(): void {
    timer = undefined
    if (!active) return
    if (
      engine.getViewState().status !== 'current' ||
      // Filters step aside for a layout. The rows must not flash meanwhile.
      (state.suspendFilters.size > 0 &&
        engine.getDiagnostics().runtime.activeLayouts > 0)
    )
      return schedule()
    try {
      read()
      readSelection()
    } catch (error) {
      report(error)
    }
  }
  function schedule(): void {
    timer ??= setTimeout(refresh, REFRESH_MS)
  }

  // ---- Selection ----

  function readSelection(): void {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    if (sameList(seenSelection, [selectedNodeIds, selectedEdgeIds])) return
    seenSelection = [selectedNodeIds, selectedEdgeIds]
    selected = new Set([
      ...selectedNodeIds.map((id) => shownKey({ type: 'node', id })),
      ...selectedEdgeIds.map((id) => shownKey({ type: 'edge', id }))
    ])
    const now = [...selected].sort().join('\0')
    if (now !== asked) {
      const place = order.findIndex((index) => isMarked(rows[index]!.key))
      if (place >= 0) {
        // Someone in the table keeps the cell they are in.
        if (!grid.contains(activeElement()))
          current = { key: rowAt(place)!.key, column: current?.column ?? 0 }
        reveal(place)
      }
    }
    asked = now
    draw()
  }

  function select(
    items: Iterable<Shown>,
    mode: 'only' | 'add' | 'remove'
  ): void {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    const next = new Map<string, Shown>()
    if (mode !== 'only') {
      for (const id of selectedNodeIds)
        next.set(shownKey({ type: 'node', id }), { type: 'node', id })
      for (const id of selectedEdgeIds)
        next.set(shownKey({ type: 'edge', id }), { type: 'edge', id })
    }
    for (const item of items)
      if (mode === 'remove') next.delete(shownKey(item))
      else next.set(shownKey(item), item)
    const idsOf = (type: Shown['type']) =>
      [...next.values()]
        .filter((item) => item.type === type)
        .map(({ id }) => id)
    const selection = {
      selectedNodeIds: idsOf('node'),
      selectedEdgeIds: idsOf('edge')
    }
    asked = [...next.keys()].sort().join('\0')
    if (options.onSelectionChange) options.onSelectionChange(selection)
    else
      engine.setInteractionState({
        ...engine.getInteractionState(),
        ...selection
      })
    readSelection()
    // An app that keeps the selection can refuse. The boxes must not lie.
    draw()
  }

  const shownBetween = (from: number, to: number) =>
    order
      .slice(Math.min(from, to), Math.max(from, to) + 1)
      .map((index) => shown.get(rows[index]!.key)!)

  /** What a press on a row does, by mouse or keyboard. */
  function choose(place: number, how: 'only' | 'toggle' | 'range'): void {
    const { key } = rowAt(place)!
    const from = anchor === null ? undefined : places.get(anchor)
    if (how === 'range' && from !== undefined)
      return select(shownBetween(from, place), 'only')
    anchor = key
    select(
      [shown.get(key)!],
      how === 'only' ? 'only' : isMarked(key) ? 'remove' : 'add'
    )
  }

  const allMarked = () =>
    rows.length > 0 && rows.every(({ key }) => isMarked(key))
  const toggleAll = () => select(shown.values(), allMarked() ? 'remove' : 'add')

  /** Moves the camera to a row, and selects it. */
  function open(place: number): void {
    const { key } = rowAt(place)!
    const own = shown.get(key)!
    stopOpening?.()
    stopOpening = undefined
    if (options.openGroups && kind === 'nodes' && String(own.id) !== key) {
      // The first click has selected the group, which goes away when it opens.
      select([], 'only')
      anchor = key
      stopOpening = openItem(engine, key, options, options.zoom ?? 1)
      if (stopOpening) return
    }
    choose(place, 'only')
    show([own])
  }

  function showSelection(): void {
    show(
      new Map(
        [...shown.values()]
          .filter((item) => selected.has(shownKey(item)))
          .map((item) => [shownKey(item), item])
      ).values()
    )
  }

  function show(items: Iterable<Shown>): void {
    const { nodes, edges } = engine.viewSnapshot()
    const byKey = new Map(nodes.map((node) => [node.key, node]))
    const edgesByKey = new Map(edges.map((edge) => [edge.key, edge]))
    const found = [...items].flatMap(
      ({ type, id }): GraphItem<NodeData, EdgeData>[] => {
        const key = String(id)
        if (type === 'node') {
          const node = byKey.get(key)
          return node ? [{ type, node }] : []
        }
        const edge = edgesByKey.get(key)
        if (!edge) return []
        const source = byKey.get(edge.sourceKey)
        return [{ type, edge, source, target: byKey.get(edge.targetKey) }]
      }
    )
    if (found.length === 1)
      return showItem(engine, found[0]!, options, options.zoom ?? 1)
    const nodeIds = found.flatMap((item) =>
      item.type === 'node'
        ? [item.node.id]
        : [item.source, item.target].flatMap((node) => (node ? [node.id] : []))
    )
    if (nodeIds.length > 0)
      void moveCamera(
        engine,
        engine.getFitViewport({ nodeIds: [...new Set(nodeIds)], padding: 32 }),
        options
      )
  }

  // ---- Copies ----

  const textOfRows = (separator: ',' | '\t') =>
    tableText(
      columns,
      order.map((index) => rows[index]!),
      separator
    )

  async function copy(): Promise<void> {
    // Spreadsheets take pasted columns with tabs, not with commas.
    const text = textOfRows('\t')
    const count = rows.length
    let done = true
    try {
      await document.defaultView!.navigator.clipboard.writeText(text)
    } catch {
      done = copyByHand(text)
    }
    if (!active) return
    const { labels } = options
    status.textContent = done
      ? (labels?.copied?.(count) ??
        `${count} ${count === 1 ? 'row' : 'rows'} copied`)
      : (labels?.notCopied ?? 'The browser did not allow the copy.')
  }

  /** For pages without HTTPS, where the clipboard is not available. */
  function copyByHand(text: string): boolean {
    const field = create(document, 'textarea', 'position:fixed;opacity:0;')
    field.value = text
    element.append(field)
    field.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      field.remove()
      copyButton.focus()
    }
  }

  function save(): void {
    const { URL, Blob } = document.defaultView!
    const link = create(document, 'a')
    // Excel needs the mark at the start to read other letters than English ones.
    const blob = new Blob(['\ufeff', textOfRows(',')], {
      type: 'text/csv;charset=utf-8'
    })
    link.href = URL.createObjectURL(blob)
    link.download = options.fileName ?? `${kind}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }

  // ---- Keyboard ----

  const placeOfCurrent = () =>
    current === null
      ? 0
      : current.key === null
        ? HEADER
        : (places.get(current.key) ?? 0)

  /** Scrolls only as far as needed. The heading covers the first row height. */
  function reveal(place: number): void {
    if (place === HEADER) return
    const top = place * height
    const bottom = top + 2 * height - grid.clientHeight
    if (grid.scrollTop > top) grid.scrollTop = top
    else if (grid.clientHeight > 0 && grid.scrollTop < bottom)
      grid.scrollTop = bottom
  }

  function moveTo(place: number, column: number): void {
    const to = Math.min(Math.max(place, HEADER), rows.length - 1)
    current = {
      key: to === HEADER ? null : rowAt(to)!.key,
      column: Math.min(Math.max(column, 0), columns.length)
    }
    reveal(to)
    draw()
    focusCurrent()
  }

  function cellOfCurrent(): HTMLElement | undefined {
    const place = placeOfCurrent()
    const root =
      place === HEADER || rows.length === 0
        ? headRow
        : drawn.get(rowAt(place)!.key)?.root
    return root?.children[current?.column ?? 0] as HTMLElement | undefined
  }

  function focusCurrent(): void {
    const cell = cellOfCurrent()
    if (!cell) return
    focusableOf(cell).focus({ preventScroll: true })
    const left = cell.offsetLeft
    const right = left + cell.offsetWidth - grid.clientWidth
    if (grid.scrollLeft > left) grid.scrollLeft = left
    else if (grid.scrollLeft < right) grid.scrollLeft = right
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.altKey || event.isComposing) return
    const place = placeOfCurrent()
    const column = current?.column ?? 0
    const withControl = event.ctrlKey || event.metaKey
    const page = Math.max(1, Math.floor(grid.clientHeight / height) - 2)
    const last = rows.length - 1
    const steps: Record<string, readonly [number, number]> = {
      ArrowDown: [withControl ? last : place + 1, column],
      ArrowUp: [withControl ? Math.min(place, 0) : place - 1, column],
      ArrowRight: [place, withControl ? columns.length : column + 1],
      ArrowLeft: [place, withControl ? 0 : column - 1],
      PageDown: [place + page, column],
      PageUp: [place === HEADER ? HEADER : Math.max(0, place - page), column],
      Home: [withControl ? 0 : place, 0],
      End: [withControl ? last : place, columns.length]
    }
    const step = steps[event.key]
    if (step) {
      const isVertical = step[0] !== place
      moveTo(...step)
      if (event.shiftKey && isVertical && placeOfCurrent() !== HEADER) {
        anchor ??= rowAt(Math.max(place, 0))!.key
        choose(placeOfCurrent(), 'range')
      }
    } else if (event.key === 'a' && withControl) {
      if (!allMarked()) toggleAll()
    } else if (place === HEADER || withControl)
      // The buttons and the box in the heading know these keys themselves.
      return
    else if (event.key === ' ')
      choose(place, event.shiftKey ? 'range' : 'toggle')
    else if (event.key === 'Enter') open(place)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  // ---- Drawing ----

  const nameOf = (name: Kind) =>
    name === 'nodes'
      ? (options.labels?.nodes ?? 'Nodes')
      : (options.labels?.edges ?? 'Edges')
  const focusableOf = (cell: HTMLElement) =>
    cell.querySelector<HTMLElement>('input,button') ?? cell

  const createBox = (name: string) => {
    const box = create(
      document,
      'input',
      'margin:0;vertical-align:middle;cursor:pointer;'
    )
    box.type = 'checkbox'
    box.tabIndex = -1
    box.style.accentColor = engine.getTheme().node.fill
    box.setAttribute('aria-label', name)
    return box
  }
  const createCell = (role: string, column: number) => {
    const cell = create(document, 'div', CELL_STYLE)
    cell.setAttribute('role', role)
    cell.setAttribute('aria-colindex', String(column + 1))
    if (column === 0) cell.style.textAlign = 'center'
    else if (numeric.has(column - 1)) {
      cell.style.textAlign = 'right'
      cell.style.fontVariantNumeric = 'tabular-nums'
    }
    return cell
  }

  /** Wide enough for the heading and most rows, within limits. */
  function measure(): void {
    // Spread over all rows, because the first ones often have short numbers.
    const every = Math.ceil(rows.length / 200)
    const sample = rows.filter((_, index) => index % every === 0)
    numeric = new Set(
      columns.flatMap((_, index) =>
        sample.some(({ values }) => typeof values[index] === 'number')
          ? [index]
          : []
      )
    )
    const sizes = columns.map((column, index) => {
      if (column.width !== undefined) return [column.width, `${column.width}px`]
      const longest = Math.max(
        column.label.length + 3,
        ...sample.map((row) => cellText(column, row, index).length)
      )
      const width = Math.round(Math.min(Math.max(longest * 7.5 + 24, 72), 280))
      return [width, `minmax(${width}px,${width}fr)`]
    })
    widths = `display:grid;grid-template-columns:${BOX_WIDTH}px ${sizes.map(([, size]) => size).join(' ')};`
    const width = sizes.reduce((sum, [size]) => sum + Number(size), BOX_WIDTH)
    head.style.minWidth = body.style.minWidth = `${width}px`
  }

  function drawHead(): void {
    const hadFocus = grid.contains(activeElement())
    measure()
    const { labels } = options
    const theme = engine.getTheme()
    headRow.style.cssText = `${widths}height:${height}px;line-height:${height - 1}px;border-bottom:1px solid;font-weight:600;`
    headRow.style.borderColor = theme.edge.stroke
    const first = createCell('columnheader', 0)
    const all = createBox(labels?.selectAll ?? 'Select all')
    all.addEventListener('click', toggleAll)
    first.append(all)
    headRow.replaceChildren(
      first,
      ...columns.map((column, index) => {
        const cell = createCell('columnheader', index + 1)
        cell.style.padding = '0'
        const button = createButton(() => sortBy(columnId(column)))
        button.tabIndex = -1
        button.style.cssText = `${CELL_STYLE}display:block;width:100%;height:100%;min-height:0;margin:0;border:0;background:none;color:inherit;font:inherit;line-height:inherit;text-align:inherit;cursor:pointer;`
        button.title = column.label
        const arrow = create(document, 'span')
        arrow.setAttribute('aria-hidden', 'true')
        button.append(column.label, arrow)
        cell.append(button)
        return cell
      })
    )
    grid.setAttribute('aria-colcount', String(columns.length + 1))
    for (const { root } of drawn.values()) root.remove()
    drawn.clear()
    draw()
    if (hadFocus) focusCurrent()
  }

  function createRow(): HTMLElement {
    const root = create(
      document,
      'div',
      `${widths}position:absolute;top:0;left:0;width:100%;height:${height}px;line-height:${height - 1}px;border-bottom:1px solid;cursor:default;`
    )
    root.style.borderColor = 'color-mix(in srgb, currentColor 12%, transparent)'
    root.setAttribute('role', 'row')
    const first = createCell('gridcell', 0)
    first.append(createBox(options.labels?.select ?? 'Select'))
    root.append(
      first,
      ...columns.map((_, index) => {
        const cell = createCell(
          index === 0 ? 'rowheader' : 'gridcell',
          index + 1
        )
        cell.tabIndex = -1
        return cell
      })
    )
    return root
  }

  /** Puts the rows in sight into the page, and the one with the Tab stop. */
  function draw(): void {
    // A table can still be scrolled after its graph is gone.
    if (!active) return
    const seen = grid.clientHeight || 20 * height
    const first = Math.floor(grid.scrollTop / height) - SPARE_ROWS
    const last = first + Math.ceil(seen / height) + 2 * SPARE_ROWS
    const wanted = new Set<number>()
    const currentPlace = Math.min(placeOfCurrent(), rows.length - 1)
    for (
      let place = Math.max(first, 0);
      place <= Math.min(last, rows.length - 1);
      place++
    )
      wanted.add(place)
    if (currentPlace >= 0) wanted.add(currentPlace)

    const focused = grid.contains(activeElement()) ? activeElement() : null
    const keys = new Set([...wanted].map((place) => rowAt(place)!.key))
    for (const [key, { root }] of drawn)
      if (!keys.has(key)) {
        root.remove()
        drawn.delete(key)
      }
    let next = body.firstElementChild
    for (const place of [...wanted].sort((a, b) => a - b)) {
      const row = rowAt(place)!
      let entry = drawn.get(row.key)
      if (!entry) {
        entry = { root: createRow(), row: null, place: -1 }
        drawn.set(row.key, entry)
      }
      const { root } = entry
      // Readers follow the order in the page.
      if (root === next) next = next.nextElementSibling
      else body.insertBefore(root, next)
      if (entry.place !== place) {
        entry.place = place
        root.style.transform = `translateY(${place * height}px)`
        root.setAttribute('aria-rowindex', String(place + 2))
      }
      if (entry.row !== row) {
        entry.row = row
        columns.forEach((column, index) => {
          const cell = root.children[index + 1] as HTMLElement
          const text = cellText(column, row, index)
          if (cell.textContent !== text) cell.textContent = text
          cell.removeAttribute('title')
        })
      }
      const isOn = isMarked(row.key)
      root.setAttribute('aria-selected', String(isOn))
      root.querySelector('input')!.checked = isOn
      root.style.background = isOn
        ? 'color-mix(in srgb, currentColor 12%, transparent)'
        : 'none'
    }

    body.style.height = `${rows.length * height}px`
    grid.setAttribute('aria-rowcount', String(rows.length + 1))
    empty.style.display = rows.length === 0 ? 'block' : 'none'
    const all = headRow.querySelector('input')
    if (all) {
      const isAll = allMarked()
      all.checked = isAll
      all.indeterminate = !isAll && rows.some(({ key }) => isMarked(key))
      showButton.disabled = !isAll && !all.indeterminate
    }
    showButton.style.opacity = showButton.disabled ? '0.5' : '1'
    paintSort()

    for (const stop of Array.from(grid.querySelectorAll('[tabindex="0"]')))
      stop.setAttribute('tabindex', '-1')
    const cell = cellOfCurrent()
    if (cell) focusableOf(cell).tabIndex = 0
    // Moving a row in the page, or removing it, takes the focus away.
    if (focused && activeElement() !== focused) focusCurrent()
  }

  function paintSort(): void {
    const sort = sorts[kind]
    columns.forEach((column, index) => {
      const cell = headRow.children[index + 1] as HTMLElement | undefined
      if (!cell) return
      const isSorted = sort?.column === columnId(column)
      cell.setAttribute(
        'aria-sort',
        !isSorted ? 'none' : sort.descending ? 'descending' : 'ascending'
      )
      cell.querySelector('span')!.textContent = !isSorted
        ? ''
        : sort.descending
          ? ' ▼'
          : ' ▲'
    })
  }

  /** Up, down, and back to the order of the data. */
  function sortBy(column: string): void {
    const sort = sorts[kind]
    sorts[kind] =
      sort?.column !== column
        ? { column, descending: false }
        : sort.descending
          ? undefined
          : { column, descending: true }
    grid.scrollTop = 0
    refresh()
  }

  function switchTo(next: Kind): void {
    if (next === kind) return
    kind = next
    current = anchor = null
    columns = ownColumns = []
    columnData = null
    grid.scrollTop = grid.scrollLeft = 0
    seenSelection = []
    asked = ''
    refresh()
    paint()
  }

  function paint(): void {
    const theme = engine.getTheme()
    const { labels } = options
    styled = theme
    height = rowHeight()
    element.style.cssText = `${PANEL_STYLE}display:flex;flex-direction:column;width:100%;height:100%;min-width:0;overflow:hidden;`
    paintPanel(element, theme)
    bar.style.cssText =
      'display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px;border-bottom:1px solid;'
    bar.style.borderColor = theme.edge.stroke
    // Wide columns scroll. They never push the graph next to the table aside.
    grid.style.cssText =
      'position:relative;flex:1 1 320px;contain:inline-size;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:manipulation;'
    head.style.cssText = `position:sticky;top:0;z-index:1;min-width:${head.style.minWidth};background:${theme.backgroundColor};`
    body.style.position = 'relative'
    empty.style.cssText = 'padding:12px;'
    empty.textContent = labels?.empty ?? 'Nothing to show'
    for (const { name, button } of tabs) {
      const isOn = name === kind
      button.setAttribute('aria-pressed', String(isOn))
      const isOffered =
        (name === 'nodes' ? options.nodeColumns : options.edgeColumns) !== false
      button.style.cssText = buttonStyle(isOffered)
      // A single table has nothing to switch to.
      button.disabled =
        options.nodeColumns === false || options.edgeColumns === false
      if (isOn) {
        button.style.fontWeight = '600'
        button.style.borderColor = theme.edge.stroke
      }
    }
    showButton.textContent = labels?.show ?? 'Show in graph'
    copyButton.textContent = labels?.copy ?? 'Copy'
    saveButton.textContent = labels?.save ?? 'Save as CSV'
    for (const button of [showButton, copyButton, saveButton]) {
      button.style.cssText = buttonStyle(true)
      button.style.borderColor = theme.edge.stroke
    }
    grid.setAttribute('aria-label', nameOf(kind))
    choice.setAttribute('aria-label', `${nameOf('nodes')}, ${nameOf('edges')}`)
    drawHead()
  }
  const buttonStyle = (isShown: boolean) =>
    `${PANEL_STYLE}display:${isShown ? 'block' : 'none'};min-height:${height}px;margin:0;padding:0 10px;border-color:transparent;background:none;color:inherit;cursor:pointer;`

  // ---- Events ----

  const cellAt = (event: Event) => {
    const cell = (event.target as Element).closest?.<HTMLElement>(
      '[aria-colindex]'
    )
    const root = cell?.parentElement
    const place = root
      ? Number(root.getAttribute('aria-rowindex')) - 2
      : undefined
    return cell && place !== undefined
      ? { cell, place, column: Number(cell.getAttribute('aria-colindex')) - 1 }
      : undefined
  }
  grid.addEventListener('scroll', () => draw(), { passive: true })
  grid.addEventListener('keydown', onKeyDown)
  grid.addEventListener('focusin', (event) => {
    const at = cellAt(event)
    if (!at) return
    const key = at.place === HEADER ? null : rowAt(at.place)!.key
    if (current && current.key === key && current.column === at.column) return
    current = { key, column: at.column }
    draw()
  })
  body.addEventListener('mousedown', (event) => {
    // These would mark text instead.
    if (event.shiftKey || event.detail > 1) event.preventDefault()
  })
  body.addEventListener('click', (event) => {
    const at = cellAt(event)
    if (!at) return
    const marked = document.getSelection()
    // Someone marks text in a cell to copy it.
    if (marked?.type === 'Range' && body.contains(marked.anchorNode)) return
    choose(
      at.place,
      event.shiftKey
        ? 'range'
        : at.column === 0 || event.ctrlKey || event.metaKey
          ? 'toggle'
          : 'only'
    )
    if (event.shiftKey) moveTo(at.place, at.column)
  })
  body.addEventListener('dblclick', (event) => {
    const at = cellAt(event)
    if (at && at.column > 0) open(at.place)
  })
  body.addEventListener('pointerover', (event) => {
    const cell = cellAt(event)?.cell
    if (cell && cell.scrollWidth > cell.clientWidth)
      cell.title = cell.textContent ?? ''
  })

  const Observer = document.defaultView?.ResizeObserver
  // Rows can change the size of the grid again. Browsers report an error when
  // that happens inside of the callback.
  const observer =
    Observer &&
    new Observer(() => document.defaultView!.requestAnimationFrame(draw))
  observer?.observe(grid)
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') {
      active = false
      clearTimeout(timer)
      bar.inert = grid.inert = true
    } else if (type === 'render:after') {
      if (engine.getTheme() !== styled) paint()
      if (engine.getViewState().status !== 'current') return
      if (!sameList(readFrom, sourcesOf(engine.viewSnapshot()))) schedule()
      readSelection()
    }
  })
  const stopGraph = engine.on('graph:changed', schedule)
  answer.listeners.add(schedule)

  const dispose = () => {
    active = false
    clearTimeout(timer)
    stopOpening?.()
    observer?.disconnect()
    answer.listeners.delete(schedule)
    stopEvents()
    stopGraph()
    for (const part of [bar, grid, empty]) part.remove()
    restore()
  }
  try {
    paint()
    if (engine.getViewState().status === 'current') {
      read()
      readSelection()
    } else schedule()
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphTableOptions<NodeData, EdgeData>) {
      const before = options
      try {
        validate(next)
      } catch (error) {
        if (!next.onError) throw error
        next.onError(error)
        return
      }
      options = next
      if (!active) return
      const isOff = (name: Kind) =>
        (name === 'nodes' ? next.nodeColumns : next.edgeColumns) === false
      if (isOff(kind)) return switchTo(kind === 'nodes' ? 'edges' : 'nodes')
      if (before.labels !== next.labels) {
        columnData = null
        paint()
      }
      if (
        before.labels !== next.labels ||
        before.nodeColumns !== next.nodeColumns ||
        before.edgeColumns !== next.edgeColumns
      )
        schedule()
    }
  })
}

function validate({
  nodeColumns,
  edgeColumns
}: {
  readonly nodeColumns?: unknown
  readonly edgeColumns?: unknown
}): void {
  if (nodeColumns === false && edgeColumns === false)
    throw new TypeError('A graph table needs nodes, edges or both.')
}
