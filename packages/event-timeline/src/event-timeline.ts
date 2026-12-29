import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'
import type {
  GraphEngine,
  GraphItemSelection,
  GraphTime,
  GraphViewSnapshot
} from '@graphspotlight/engine'
import {
  create,
  createClearItems,
  createSpanSlider,
  findClearItems,
  keepAttributes,
  matches,
  moveCamera,
  nodeName,
  paintPanel,
  PANEL_STYLE,
  readItemColors,
  rowHeight,
  setClearItems,
  showItem
} from '@graphspotlight/engine/internal'

import {
  AXIS_HEIGHT,
  BUTTON_TEXTS,
  countText,
  createElements,
  createIcon,
  HIDDEN,
  OVERVIEW_HEIGHT,
  PIN_ICON,
  prepareCanvas,
  SORTS
} from './elements.js'
import {
  readEvents,
  readTimes,
  sameTimes,
  type Events,
  type EventTimes
} from './events.js'
import {
  bubbleRadius,
  DOT,
  countBars,
  paintAxis,
  paintChart,
  paintOverview
} from './paint.js'
import {
  bucketSize,
  layOutMarks,
  marksOfRow,
  mostSingles,
  type Marks,
  type TimeRange
} from './marks.js'
import type {
  GraphEventTimelineHandle,
  GraphEventTimelineOptions
} from './options.js'
import { arrangeRows, countEvents, type Row, type RowNode } from './rows.js'
import {
  createTicks,
  createTimeText,
  rangeText,
  type TimeText
} from './ticks.js'

/** Moving a node changes the view with every frame. */
const REFRESH_MS = 120
/** The graph fades after the time in sight has come to rest. */
const FADE_MS = 150
const ZOOM_MS = 220
const ZOOM_STEP = 2
/** Pixels between two labels of the axis. */
const TICK_WIDTH = 84
const SPARE_ROWS = 3
/** Room at both ends, as a part of the time of all events. */
const MARGIN = 0.03
const DRAG_START = 4
const DOUBLE_CLICK_MS = 400

const sameList = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((entry, index) => entry === b[index])

/**
 * Turns an element into a timeline of the edges that have a time, for a place
 * next to the graph. Each node has a row, and each event is a line between the
 * two rows that it connects. Many events close together become one mark with a
 * number, which opens when people zoom in. It shows what the graph shows, with
 * the same colors and the same selection. It fills its parent. Works with every
 * renderer.
 */
export function attachGraphEventTimeline<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphEventTimelineOptions<NodeData, EdgeData> = {}
): GraphEventTimelineHandle<NodeData, EdgeData> {
  const state = engine['state']
  const document = element.ownerDocument
  const window = document.defaultView!
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  /** Names this timeline among the controls that fade parts of the graph. */
  const control = {}
  const parts = createElements(document)
  const { stage, scroller, chart, names, tip } = parts

  let options = initialOptions
  let active = true
  let height = rowHeight()
  let namesWidth = 0
  let width = 0
  let stageHeight = 0

  let edges: readonly GraphEdge<EdgeData>[] = []
  let times: EventTimes | null = null
  let timedBy: unknown = null
  let view: GraphViewSnapshot<NodeData, EdgeData> | null = null
  let events: Events<EdgeData> | null = null
  let nodes: readonly RowNode[] = []
  let groupNames = new Map<string, string>()
  let totals: ReturnType<typeof countEvents> | null = null
  let colors: ReturnType<typeof readItemColors> = { nodes: [], edges: [] }
  let timeText: TimeText = createTimeText([], false, false)

  let sort = initialOptions.defaultSort ?? 'first'
  const pinned = new Set((initialOptions.defaultPinned ?? []).map(String))
  const closed = new Set<string>()
  let rows: readonly Row[] = []
  /** Rows that stay on top. */
  let stuck = 0
  /** Row of each node of the view, or -1. */
  let rowOf = new Int32Array(0)

  /** The time of all events, and the part of it in sight. */
  let all: TimeRange = { start: 0, end: 1 }
  let range: TimeRange = all
  let wantsRange = initialOptions.defaultRange
  let reported = ''
  let marks: Marks = { singles: [], bubbles: [], links: [] }

  /** The events under the pointer or the keyboard. */
  let hot: readonly number[] | null = null
  /** The keyboard in the events: a row, and one of the marks in it. */
  let cursor: { readonly rowKey: string; readonly index: number } | null = null
  let cursorHasFocus = false
  /** The row that the Tab key reaches among the names. */
  let nameKey: string | null = null
  let nameColumn = 0
  const drawn = new Map<string, HTMLElement>()

  let timer: ReturnType<typeof setTimeout> | undefined
  let fadeTimer: ReturnType<typeof setTimeout> | undefined
  let statusTimer: ReturnType<typeof setTimeout> | undefined
  let frame: number | null = null
  let zoomFrame: number | null = null
  let seenInteraction: unknown
  let seenView: readonly unknown[] = []
  let styled: unknown
  let asked = ''

  const slider = createSpanSlider(
    document,
    {
      moveFrom: (progress) =>
        moveTo({
          start: Math.min(fromProgress(progress), range.end - leastSpan()),
          end: range.end
        }),
      moveTo: (progress) =>
        moveTo({
          start: range.start,
          end: Math.max(fromProgress(progress), range.start + leastSpan())
        }),
      shift: (progress, length) => {
        const span = length * (all.end - all.start)
        const start = Math.min(fromProgress(progress), all.end - span)
        moveTo({ start, end: start + span })
      }
    },
    true
  )
  parts.bottom.append(slider.root)
  element.append(parts.root)

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  // ---- Data ----

  const otherClearItems = () =>
    [...state.clearItems].flatMap(([key, find]) =>
      key === control ? [] : [find]
    )
  const sourcesOf = (next: unknown) => [
    next,
    engine.getTheme(),
    state.styleRules,
    ...otherClearItems()
  ]

  /** Returns true when the events are others than before. */
  function readData(next: GraphViewSnapshot<NodeData, EdgeData>): boolean {
    const source = engine.snapshot()
    const sameEdges = sameList(source.edges, edges)
    let isNew = !sameEdges || times === null
    if (isNew || timedBy !== options.edgeTime) {
      const read = readTimes(source.edges, options.edgeTime)
      // Apps often write the function inline, so it is new with every render.
      isNew ||= !sameTimes(read, times!)
      times = read
      timedBy = options.edgeTime
      edges = source.edges
    }
    const before = view
    const isSameView =
      before !== null &&
      sameList(next.edges, before.edges) &&
      next.groups === before.groups &&
      next.nodes.length === before.nodes.length &&
      next.nodes.every(({ key }, place) => key === before.nodes[place]!.key) &&
      sameList(seenView.slice(3), otherClearItems())
    view = next
    if (!isNew && isSameView) return false

    const clear = findClearItems(state, next, control)
    const clearNodes = clear && new Set(clear.highlightedNodeIds.map(String))
    const clearEdges = clear && new Set(clear.highlightedEdgeIds.map(String))
    events = readEvents(
      edges,
      times!,
      next,
      (type, key) =>
        (type === 'node' ? clearNodes : clearEdges)?.has(key) ?? true
    )
    totals = countEvents(events, next.nodes.length)
    hot = null
    timeText = createTimeText(
      [events.starts, events.ends],
      events.dates,
      events.days,
      options.formatTime
    )
    return true
  }

  function readNodes(next: GraphViewSnapshot<NodeData, EdgeData>): void {
    const groups = new Map<string, string>()
    groupNames = new Map()
    if (options.groupBy === undefined)
      // Inner groups come later and win.
      for (const { id, label, collapsed, visibleNodeKeys } of next.groups ?? [])
        if (!collapsed) {
          groupNames.set(id, label || id)
          for (const key of visibleNodeKeys) groups.set(key, id)
        }
    const { groupBy } = options
    nodes = next.nodes.map((node, place) => ({
      place,
      key: node.key,
      id: node.id,
      name: nodeName(node),
      group: groupBy
        ? (groupBy(node as GraphNode<NodeData>) ?? null)
        : (groups.get(node.key) ?? null)
    }))
    colors = readItemColors(state, next)
  }

  function readExtent(): void {
    const { dates, days } = events!
    const { values } = times!
    const wasAll = range === all
    const wasAtEnd = range.end >= all.end
    if (values.length > 0) {
      // Also the events that a filter hides, so that the others keep their place.
      let first = Infinity
      let last = -Infinity
      for (let at = 0; at < values.length; at += 3) {
        first = Math.min(first, values[at + 1]!)
        last = Math.max(last, values[at + 2]!)
      }
      const room =
        (last - first) * MARGIN || (days ? 86_400_000 : dates ? 1_800_000 : 0.5)
      all = { start: first - room, end: last + room }
    }
    const [from, to] = wantsRange ?? []
    if (wantsRange && values.length > 0) {
      wantsRange = undefined
      range = fitRange({ start: Number(from), end: Number(to) })
    } else if (wasAll) range = all
    else {
      // Someone who watches live data at the end wants to stay there.
      const span = range.end - range.start
      range = fitRange(
        wasAtEnd ? { start: all.end - span, end: all.end } : range
      )
    }
  }

  function arrange(): void {
    rows = totals
      ? arrangeRows(events!, nodes, totals, sort, pinned, closed, groupNames)
      : []
    rowOf = new Int32Array(nodes.length).fill(-1)
    rows.forEach((row, index) => {
      if (!row.open) for (const { place } of row.members) rowOf[place] = index
    })
    measure()
  }

  function read(): void {
    const next = engine.viewSnapshot()
    const before = nodes
    const isNew = readData(next)
    seenView = sourcesOf(next)
    readNodes(next)
    if (isNew) readExtent()
    const showsSame =
      !isNew &&
      nodes.every(
        ({ name, group }, place) =>
          name === before[place]?.name && group === before[place]?.group
      )
    if (!showsSame) arrange()
    draw()
  }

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
      readInteraction()
    } catch (error) {
      report(error)
    }
  }
  function schedule(): void {
    timer ??= setTimeout(refresh, REFRESH_MS)
  }

  // ---- Time ----

  const fromProgress = (progress: number) =>
    all.start + progress * (all.end - all.start)
  const toTime = (x: number) =>
    range.start + (x / Math.max(1, width)) * (range.end - range.start)

  function leastSpan(): number {
    const span = all.end - all.start
    if (!events?.dates) return Math.min(span, span / 1e6)
    return Math.min(span, events.days ? 2 * 86_400_000 : 1000)
  }

  /** Keeps the time within that of the events, and long enough to see. */
  function fitRange({ start, end }: TimeRange): TimeRange {
    const most = all.end - all.start
    const least = leastSpan()
    let span = Math.abs(end - start)
    let first = Math.min(start, end)
    if (!(span >= least)) {
      first -= (least - span) / 2
      span = least
    }
    if (!(span < most * 0.9999)) return all
    first = Math.min(Math.max(first, all.start), all.end - span)
    return Number.isFinite(first) ? { start: first, end: first + span } : all
  }

  function stopZoom(): void {
    if (zoomFrame !== null) window.cancelAnimationFrame(zoomFrame)
    zoomFrame = null
  }

  function moveTo(next: TimeRange): void {
    stopZoom()
    setRange(fitRange(next))
  }

  function setRange(next: TimeRange): void {
    if (!events?.count) return
    range = next
    hideTip()
    scheduleDraw()
    const text = `${range.start} ${range.end}`
    if (text === reported) return
    reported = text
    options.onRangeChange?.([range.start, range.end])
    clearTimeout(fadeTimer)
    fadeTimer = setTimeout(fadeGraph, FADE_MS)
  }

  /** Moves there in small steps, so that people see where they go. */
  function glideTo(target: TimeRange): void {
    stopZoom()
    const to = fitRange(target)
    if (matches('(prefers-reduced-motion: reduce)')) return setRange(to)
    const from = range
    const began = window.performance.now()
    const step = (now: number) => {
      zoomFrame = null
      if (!active) return
      const progress = Math.min(1, Math.max(0, (now - began) / ZOOM_MS))
      const eased = 1 - (1 - progress) ** 3
      if (progress >= 1) return setRange(to)
      setRange({
        start: from.start + (to.start - from.start) * eased,
        end: from.end + (to.end - from.end) * eased
      })
      zoomFrame = window.requestAnimationFrame(step)
    }
    zoomFrame = window.requestAnimationFrame(step)
  }

  const zoomed = (factor: number, time: number): TimeRange => ({
    start: time - (time - range.start) / factor,
    end: time + (range.end - time) / factor
  })
  const zoomBy = (factor: number) =>
    glideTo(zoomed(factor, (range.start + range.end) / 2))

  /** Fades what does not happen in the time in sight, if the app wants it. */
  function fadeGraph(): void {
    if (!active) return
    if (!options.fadeOutside || !events?.count || range === all)
      return setClearItems(state, control, null)
    const { start, end } = range
    const { starts, ends, records } = events
    const nodeKeys = new Set<string>()
    const edgeKeys = new Set<string>()
    records.forEach(({ key, sourceKey, targetKey }, index) => {
      if (starts[index]! > end || ends[index]! < start) return
      edgeKeys.add(key)
      nodeKeys.add(sourceKey).add(targetKey)
    })
    setClearItems(
      state,
      control,
      createClearItems(engine, () => ({ nodes: nodeKeys, edges: edgeKeys }))
    )
  }

  // ---- Rows ----

  /** The middle of a row. A row out of sight has the edge that it lies behind. */
  function placeOf(row: number): { y: number; side: number } {
    if (row < stuck) return { y: (row + 0.5) * height, side: 0 }
    const y = (row + 0.5) * height - scroller.scrollTop
    const top = stuck * height
    if (y < top + (stuck > 0 ? height / 3 : -height / 2))
      return { y: top, side: -1 }
    if (y > stageHeight + height / 2) return { y: stageHeight, side: 1 }
    return { y, side: 0 }
  }

  function measure(): void {
    const box = element.getBoundingClientRect()
    const inner = scroller.clientWidth || box.width
    namesWidth = Math.round(Math.min(190, Math.max(96, inner * 0.34)))
    width = Math.max(0, inner - namesWidth)
    const pins = rows.filter((row) => row.pinned).length
    stageHeight = scroller.clientHeight || 10 * height
    // Too many pinned rows would leave no room for the others.
    stuck = pins * height <= stageHeight - 2 * height ? pins : 0
    parts.spacer.style.height = `${rows.length * height}px`
    stage.style.height = `${stageHeight}px`
    names.style.width = `${namesWidth}px`
    // On a phone, the buttons need a line of their own.
    parts.range.style.flexBasis = inner < 480 ? '100%' : '150px'
    chart.style.width = `${width}px`
    parts.axis.style.marginLeft =
      parts.bottom.style.marginLeft = `${namesWidth}px`
  }

  const rowIndex = (key: string | null) =>
    key === null ? -1 : rows.findIndex((row) => row.key === key)

  /** Scrolls only as far as needed. */
  function reveal(row: number): void {
    if (row < stuck) return
    const top = (row - stuck) * height
    const bottom = (row + 1) * height - stageHeight
    if (scroller.scrollTop > top) scroller.scrollTop = top
    else if (scroller.scrollTop < bottom) scroller.scrollTop = bottom
  }

  function toggleGroup(id: string): void {
    if (!closed.delete(id)) closed.add(id)
    arrange()
    draw()
  }

  function togglePin(row: Row): void {
    if (!row.node) return
    const { key } = row.node
    if (!pinned.delete(key)) pinned.add(key)
    arrange()
    draw()
    if (names.contains(activeElement())) focusName()
    const ids = new Map(engine.snapshot().nodes.map(({ key, id }) => [key, id]))
    options.onPinnedChange?.([...pinned].map((pin) => ids.get(pin) ?? pin))
  }

  const activeElement = () =>
    (element.getRootNode() as Document | ShadowRoot).activeElement

  function createRow(row: Row): HTMLElement {
    const root = create(document, 'div')
    root.setAttribute('role', 'row')
    root.dataset['row'] = row.key
    const cell = create(document, 'div', 'flex:1;min-width:0;height:100%;')
    cell.setAttribute('role', 'rowheader')
    const button = create(document, 'button')
    button.type = 'button'
    button.style.cssText =
      'display:flex;align-items:center;gap:7px;width:100%;height:100%;min-height:0;margin:0;padding:0 4px 0 10px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;outline-offset:-2px;'
    const sign = create(document, 'span', 'flex:none;')
    sign.setAttribute('aria-hidden', 'true')
    const name = create(
      document,
      'span',
      'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
    )
    const count = create(
      document,
      'span',
      'flex:none;font-size:11px;opacity:0.75;font-variant-numeric:tabular-nums;'
    )
    count.setAttribute('aria-hidden', 'true')
    button.append(sign, name, count, create(document, 'span', HIDDEN))
    cell.append(button)
    root.append(cell)
    if (row.node) {
      const pinCell = create(document, 'div', 'flex:none;height:100%;')
      pinCell.setAttribute('role', 'gridcell')
      const pin = create(document, 'button')
      pin.type = 'button'
      pin.style.cssText = `width:${Math.max(26, height - 8)}px;min-width:0;height:100%;min-height:0;margin:0;padding:0;border:0;background:none;color:inherit;cursor:pointer;outline-offset:-2px;`
      pin.append(createIcon(document, PIN_ICON))
      pinCell.append(pin)
      root.append(pinCell)
    }
    return root
  }

  const buttonsOf = (root: HTMLElement | undefined) =>
    root ? Array.from(root.querySelectorAll('button')) : []

  function drawNames(): void {
    const focused = names.contains(activeElement()) ? activeElement() : null
    if (rowIndex(nameKey) < 0) nameKey = rows[0]?.key ?? null
    const top = Math.floor(scroller.scrollTop / height)
    const first = Math.max(stuck, top - SPARE_ROWS)
    const last = top + Math.ceil(stageHeight / height) + SPARE_ROWS
    const wanted = new Map<string, number>()
    for (let index = 0; index < stuck; index++)
      wanted.set(rows[index]!.key, index)
    for (let index = first; index <= last && index < rows.length; index++)
      wanted.set(rows[index]!.key, index)
    if (nameKey !== null) wanted.set(nameKey, rowIndex(nameKey))

    for (const [key, root] of drawn)
      if (!wanted.has(key)) {
        root.remove()
        drawn.delete(key)
      }
    const { selectedNodeIds } = engine.getInteractionState()
    const selected = new Set(selectedNodeIds.map(String))
    let next = names.firstElementChild
    for (const [key, index] of [...wanted].sort((a, b) => a[1] - b[1])) {
      const row = rows[index]!
      let root = drawn.get(key)
      if (!root) {
        root = createRow(row)
        drawn.set(key, root)
      }
      // Screen readers follow the order in the page.
      if (root === next) next = next.nextElementSibling
      else names.insertBefore(root, next)
      const isOn = row.members.some(({ id }) => selected.has(String(id)))
      const isStuck = index < stuck
      const y = isStuck ? index * height : index * height - scroller.scrollTop
      root.style.cssText = `position:absolute;top:0;left:0;display:flex;box-sizing:border-box;width:100%;height:${height}px;transform:translateY(${y}px);z-index:${isStuck ? 1 : 0};${row.inGroup ? 'padding-left:14px;' : ''}`
      const { backgroundColor, label } = engine.getTheme()
      root.style.background =
        isOn && !row.open
          ? `color-mix(in srgb, ${label.fill} 12%, ${backgroundColor})`
          : backgroundColor
      if (isStuck && index === stuck - 1)
        root.style.borderBottom = `1px solid color-mix(in srgb, ${label.fill} 50%, ${backgroundColor})`
      root.setAttribute('aria-rowindex', String(index + 1))
      root.setAttribute('aria-selected', String(isOn))
      const [button, pin] = buttonsOf(root)
      const [sign, name, count, spoken] = button!
        .children as unknown as HTMLElement[]
      name!.textContent = row.name
      button!.title = row.name
      count!.textContent = row.count.toLocaleString()
      spoken!.textContent = countText(row.count, options.labels)
      if (row.node) {
        sign!.textContent = ''
        sign!.style.cssText = `flex:none;width:9px;height:9px;border-radius:50%;background:${colors.nodes[row.node.place]};`
      } else {
        sign!.textContent = row.open ? '▾' : '▸'
        button!.style.fontWeight = '600'
        button!.setAttribute('aria-expanded', String(row.open))
      }
      if (pin) {
        const text = options.labels?.pin?.(row.name) ?? `Pin ${row.name}`
        pin.title = text
        pin.setAttribute('aria-label', text)
        pin.setAttribute('aria-pressed', String(row.pinned))
        pin.style.opacity = row.pinned ? '1' : '0.45'
        pin.querySelector('path')!.style.fill = row.pinned
          ? 'currentColor'
          : 'none'
      }
      buttonsOf(root).forEach((entry, column) => {
        entry.tabIndex =
          key === nameKey &&
          column === Math.min(nameColumn, buttonsOf(root).length - 1)
            ? 0
            : -1
      })
    }
    names.setAttribute('aria-rowcount', String(rows.length))
    // Moving a row in the page, or removing it, takes the focus away.
    if (focused && activeElement() !== focused) focusName()
  }

  function focusName(): void {
    const list = buttonsOf(drawn.get(nameKey ?? ''))
    list[Math.min(nameColumn, list.length - 1)]?.focus({ preventScroll: true })
  }

  // ---- Drawing ----

  /** Which events the selection and the pointer bring out, or null for all. */
  function findActive(): ((index: number) => boolean) | null {
    if (hot) {
      const own = new Set(hot)
      return (index) => own.has(index)
    }
    const interaction = engine.getInteractionState()
    const nodeKeys = new Set(
      [...interaction.selectedNodeIds, interaction.hoveredNodeId].map(String)
    )
    const edgeKeys = new Set(
      [
        ...interaction.selectedEdgeIds,
        ...interaction.highlightedEdgeIds,
        interaction.hoveredEdgeId
      ].map(String)
    )
    const highlighted = new Set(interaction.highlightedNodeIds.map(String))
    const inNodes = nodes.map(({ key }) => nodeKeys.has(key))
    const inLines = view!.edges.map(({ key }) => edgeKeys.has(key))
    const isLit = nodes.map(({ key }) => highlighted.has(key))
    if (![...inNodes, ...inLines, ...isLit].includes(true)) return null
    const { sources, targets, lines } = events!
    return (index) => {
      const source = sources[index]!
      const target = targets[index]!
      return (
        inNodes[source]! ||
        inNodes[target]! ||
        (lines[index]! >= 0 && inLines[lines[index]!]!) ||
        (isLit[source]! && isLit[target]!)
      )
    }
  }
  let bringsOut: ReturnType<typeof findActive> = null

  /** The bars below, and what they were counted from. */
  let bars: Uint32Array = new Uint32Array(0)
  let barsOf: readonly unknown[] = []

  function draw(): void {
    if (frame !== null) window.cancelAnimationFrame(frame)
    frame = null
    if (!active || !events || !view) return
    const theme = engine.getTheme()
    const hasEvents = events.count > 0
    for (const part of [parts.axis, scroller, parts.bottom])
      part.style.display = hasEvents ? 'block' : 'none'
    parts.empty.style.display = hasEvents ? 'none' : 'block'
    for (const { name, button } of parts.buttons) {
      button.disabled =
        !hasEvents ||
        (name === 'zoomIn'
          ? range.end - range.start <= leastSpan() * 1.001
          : range === all)
      button.style.opacity = button.disabled ? '0.4' : '1'
    }
    const utc = events.days
    const text = hasEvents
      ? options.formatTime
        ? timeText.span(range.start, range.end)
        : rangeText(range.start, range.end, events.dates, utc, timeText)
      : ''
    if (parts.range.textContent !== text) {
      parts.range.textContent = text
      clearTimeout(statusTimer)
      statusTimer = setTimeout(() => {
        parts.status.textContent = text
      }, 600)
    }
    if (!hasEvents) return
    // The parts have their size only now, when they were hidden before.
    if (scroller.clientHeight !== stageHeight && scroller.clientHeight > 0)
      measure()
    drawNames()
    if (width <= 0) return

    marks = layOutMarks(
      events,
      rowOf,
      rows.length,
      (row) => placeOf(row).side === 0,
      range,
      width,
      bringsOut
    )
    const span = range.end - range.start
    const ticks = createTicks(
      range.start,
      range.end,
      (TICK_WIDTH / width) * span,
      events.dates,
      utc,
      events.dates ? undefined : options.formatTime
    )
    const { selectedNodeIds } = engine.getInteractionState()
    const selected = new Set(selectedNodeIds.map(String))
    const context = prepareCanvas(parts.canvas, width, stageHeight)
    if (context)
      paintChart(context, {
        theme,
        width,
        height: stageHeight,
        rowHeight: height,
        rows,
        placeOf,
        range,
        ticks,
        events,
        marks,
        nodeColors: colors.nodes,
        edgeColors: colors.edges,
        fades: bringsOut !== null,
        marked: new Set(
          nodes.flatMap(({ key, place }) =>
            selected.has(key) && rowOf[place]! >= 0 ? [rowOf[place]!] : []
          )
        ),
        pinnedHeight: stuck * height,
        focus: cursorHasFocus ? findCursor() : null
      })
    const axis = prepareCanvas(parts.axis, width, AXIS_HEIGHT)
    if (axis) paintAxis(axis, { theme, width, range, ticks }, AXIS_HEIGHT)
    const overviewWidth = Math.max(0, width - 24)
    const overview = prepareCanvas(
      parts.overview,
      overviewWidth,
      OVERVIEW_HEIGHT
    )
    if (overview) {
      const count = Math.max(1, Math.floor(overviewWidth / 4))
      if (!sameList(barsOf, [events, all, count])) {
        barsOf = [events, all, count]
        bars = countBars(events.starts, all, count)
      }
      paintOverview(
        overview,
        bars,
        all,
        range,
        overviewWidth,
        OVERVIEW_HEIGHT,
        theme.node.fill
      )
    }
    const toProgress = (time: number) =>
      (time - all.start) / (all.end - all.start)
    slider.paint(
      toProgress(range.start),
      toProgress(range.end),
      timeText.at(range.start),
      timeText.at(range.end)
    )
  }
  function scheduleDraw(): void {
    frame ??= window.requestAnimationFrame(() => {
      frame = null
      draw()
    })
  }

  function paint(): void {
    const theme = engine.getTheme()
    const { labels } = options
    styled = theme
    height = rowHeight()
    element.style.cssText = `${PANEL_STYLE}position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-width:0;overflow:hidden;`
    paintPanel(element, theme)
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', labels?.timeline ?? 'Event timeline')
    parts.empty.textContent = labels?.empty ?? 'No events to show'
    parts.sort.setAttribute('aria-label', labels?.sort ?? 'Sort rows')
    SORTS.forEach(([, name, text], index) => {
      parts.sort.options[index]!.textContent = labels?.[name] ?? text
    })
    parts.sort.value = sort
    const box = `box-sizing:border-box;min-height:${height}px;margin:0;border:1px solid;border-radius:6px;background:${theme.backgroundColor};color:inherit;font:inherit;cursor:pointer;`
    parts.sort.style.cssText = `${box}max-width:150px;padding:0 6px;`
    // iOS zooms into fields with smaller text.
    if (height > 40) parts.sort.style.fontSize = '16px'
    for (const { name, button } of parts.buttons) {
      const text = labels?.[name] ?? BUTTON_TEXTS[name]
      button.style.cssText = `${box}width:${height}px;padding:0;`
      button.title = text
      button.setAttribute('aria-label', text)
    }
    for (const part of [
      parts.sort,
      ...parts.buttons.map(({ button }) => button)
    ])
      part.style.borderColor = theme.edge.stroke
    tip.style.background = theme.backgroundColor
    tip.style.borderColor = theme.edge.stroke
    names.setAttribute('aria-label', labels?.rows ?? 'Rows')
    chart.setAttribute('aria-label', labels?.events ?? 'Events')
    slider.style(
      true,
      theme.label.fill,
      theme.backgroundColor,
      labels?.start ?? 'Start',
      labels?.end ?? 'End'
    )
    measure()
  }

  // ---- Texts ----

  function eventText(index: number): string {
    const { records, starts, ends, sources, targets } = events!
    const edge = records[index]!
    const source = nodes[sources[index]!]!.name
    const target = nodes[targets[index]!]!.name
    return [
      `${source} ${edge.directed ? '→' : '—'} ${target}`,
      edge.label,
      timeText.span(starts[index]!, ends[index]!)
    ]
      .filter(Boolean)
      .join('\n')
  }

  function textOf(list: readonly number[]): string {
    if (list.length === 1) return eventText(list[0]!)
    const { starts } = events!
    return [
      countText(list.length, options.labels),
      timeText.span(starts[list[0]!]!, starts[list.at(-1)!]!)
    ].join('\n')
  }

  // ---- Selection ----

  function readInteraction(): void {
    const interaction = engine.getInteractionState()
    if (interaction === seenInteraction) return
    seenInteraction = interaction
    bringsOut = events ? findActive() : null
    const { selectedNodeIds, selectedEdgeIds } = interaction
    const now = JSON.stringify([selectedNodeIds, selectedEdgeIds])
    if (now !== asked) {
      asked = now
      if (selectedNodeIds.length + selectedEdgeIds.length > 0)
        showSelected(selectedNodeIds, selectedEdgeIds)
    }
    scheduleDraw()
  }

  /** Leads to what someone selected elsewhere, if it is out of sight. */
  function showSelected(
    nodeIds: readonly GraphId[],
    edgeIds: readonly GraphId[]
  ): void {
    if (!events || !view || element.contains(activeElement())) return
    const keys = new Set(nodeIds.map(String))
    const chosen = nodes.flatMap(({ key, place }) =>
      keys.has(key) && rowOf[place]! >= 0 ? [rowOf[place]!] : []
    )
    const isSeen = (row: number) => placeOf(row).side === 0
    if (chosen.length > 0) {
      if (!chosen.some(isSeen)) reveal(Math.min(...chosen))
      return
    }
    const lineKeys = new Set(edgeIds.map(String))
    const own: number[] = []
    for (let index = 0; index < events.count; index++) {
      const line = events.lines[index]!
      if (line >= 0 && lineKeys.has(view.edges[line]!.key)) own.push(index)
    }
    if (own.length === 0) return
    const { starts, ends, sources, targets } = events
    const inTime = own.filter(
      (index) => starts[index]! <= range.end && ends[index]! >= range.start
    )
    if (inTime.length === 0) centerOn(starts[own[0]!]!)
    const [first] = inTime.length > 0 ? inTime : own
    const source = rowOf[sources[first!]!]!
    const target = rowOf[targets[first!]!]!
    if (!isSeen(source) && !isSeen(target)) reveal(Math.min(source, target))
  }

  const centerOn = (time: number) => {
    const half = (range.end - range.start) / 2
    glideTo({ start: time - half, end: time + half })
  }

  function select(
    { selectedNodeIds, selectedEdgeIds }: GraphItemSelection,
    toggles: boolean
  ): void {
    const interaction = engine.getInteractionState()
    const merge = (before: readonly GraphId[], next: readonly GraphId[]) => {
      if (!toggles) return next
      const had = new Set(before.map(String))
      const isRemoved = next.every((id) => had.has(String(id)))
      const keys = new Set(next.map(String))
      return isRemoved
        ? before.filter((id) => !keys.has(String(id)))
        : [...before, ...next.filter((id) => !had.has(String(id)))]
    }
    const selection = {
      selectedNodeIds: merge(interaction.selectedNodeIds, selectedNodeIds),
      selectedEdgeIds: merge(interaction.selectedEdgeIds, selectedEdgeIds)
    }
    asked = JSON.stringify([
      selection.selectedNodeIds,
      selection.selectedEdgeIds
    ])
    if (options.onSelectionChange) options.onSelectionChange(selection)
    else engine.setInteractionState({ ...interaction, ...selection })
    readInteraction()
  }

  /** Events inside a closed group select the group. */
  function selectEvents(list: readonly number[], toggles: boolean): void {
    const nodeIds = new Set<GraphId>()
    const edgeIds = new Set<GraphId>()
    for (const index of list) {
      const line = events!.lines[index]!
      if (line >= 0) edgeIds.add(view!.edges[line]!.id)
      else nodeIds.add(nodes[events!.sources[index]!]!.id)
    }
    select(
      { selectedNodeIds: [...nodeIds], selectedEdgeIds: [...edgeIds] },
      toggles
    )
  }

  const selectRow = (row: Row, toggles: boolean) =>
    select(
      { selectedNodeIds: row.members.map(({ id }) => id), selectedEdgeIds: [] },
      toggles
    )

  function moveGraphTo(nodeIds: readonly GraphId[]): void {
    void moveCamera(
      engine,
      engine.getFitViewport({ nodeIds: [...new Set(nodeIds)], padding: 32 }),
      options
    )
  }

  /** Zooms into several events. A single one is shown in the graph. */
  function open(list: readonly number[]): void {
    const { starts, lines, sources, targets } = events!
    const first = starts[list[0]!]!
    const last = starts[list.at(-1)!]!
    if (last > first && range.end - range.start > leastSpan() * 1.001) {
      const room = (last - first) * 0.15
      glideTo({ start: first - room, end: last + room })
      return
    }
    selectEvents(list, false)
    const line = lines[list[0]!]!
    if (list.length === 1 && line >= 0) {
      const current = engine.viewSnapshot()
      const edge = current.edges.find(
        ({ key }) => key === view!.edges[line]!.key
      )
      const byKey = (key: string) =>
        current.nodes.find((node) => node.key === key)
      if (edge)
        showItem(
          engine,
          {
            type: 'edge',
            edge,
            source: byKey(edge.sourceKey),
            target: byKey(edge.targetKey)
          },
          options,
          1
        )
      return
    }
    moveGraphTo(
      list.flatMap((index) =>
        [sources[index]!, targets[index]!].map((place) => nodes[place]!.id)
      )
    )
  }

  // ---- Pointer ----

  const inBucket = (row: number, from: number, to: number) => {
    const { sources, targets } = events!
    const found: number[] = []
    for (let index = from; index < to; index++)
      if (rowOf[sources[index]!] === row || rowOf[targets[index]!] === row)
        found.push(index)
    return found
  }

  /** The events under a place in the chart. */
  function eventsAt(x: number, y: number, reach: number) {
    for (const { x: center, row, count, from, to } of marks.bubbles) {
      const place = placeOf(row)
      const radius = bubbleRadius(count, height) + reach / 3
      if (Math.hypot(x - center, y - place.y) <= radius)
        return { key: `${row} ${from}`, list: () => inBucket(row, from, to) }
    }
    let best: number | null = null
    let distance = reach
    const scale = width / (range.end - range.start)
    for (const { x: center, index, source, target } of marks.singles) {
      const [a, b] = [placeOf(source).y, placeOf(target).y]
      const length = (events!.ends[index]! - events!.starts[index]!) * scale
      const isBeside =
        y < Math.min(a, b) - DOT - 2 || y > Math.max(a, b) + DOT + 2
      const onBar =
        length > 0 &&
        x >= center &&
        x <= center + length &&
        Math.min(Math.abs(y - a), Math.abs(y - b)) <= 6
      const away = onBar ? 0 : isBeside ? Infinity : Math.abs(x - center)
      if (away >= distance) continue
      distance = away
      best = index
    }
    const found = best
    return found === null
      ? null
      : { key: `event ${found}`, list: () => [found] }
  }

  let hotKey: string | null = null
  function setHot(
    next: { readonly key: string; list(): readonly number[] } | null
  ): void {
    if (hotKey === (next?.key ?? null)) return
    hotKey = next?.key ?? null
    hot = next ? next.list() : null
    const line = hot?.length === 1 ? events!.lines[hot[0]!]! : -1
    setHover(null, line >= 0 ? view!.edges[line]!.id : null)
    bringsOut = events ? findActive() : null
    scheduleDraw()
  }

  function setHover(node: GraphId | null, edge: GraphId | null): void {
    const interaction = engine.getInteractionState()
    if (
      interaction.hoveredNodeId === node &&
      interaction.hoveredEdgeId === edge
    )
      return
    engine.setInteractionState({
      ...interaction,
      hoveredNodeId: node,
      hoveredEdgeId: edge
    })
  }

  function showTip(text: string, x: number, y: number): void {
    tip.textContent = text
    tip.style.display = 'block'
    // Beside the pointer, on the side with more room.
    const left = namesWidth + x
    const { offsetWidth, offsetHeight } = tip
    const isRight = left + 14 + offsetWidth <= namesWidth + width
    tip.style.left = `${Math.max(4, isRight ? left + 14 : left - 14 - offsetWidth)}px`
    tip.style.top = `${Math.max(4, Math.min(y + 14, stageHeight - offsetHeight - 4))}px`
  }
  function hideTip(): void {
    tip.style.display = 'none'
  }

  interface Held {
    x: number
    y: number
  }
  const held = new Map<number, Held>()
  let moved = false
  let lastClick = { time: -Infinity, key: '' }
  const toPlace = (event: MouseEvent) => {
    const box = chart.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !active || !events?.count) return
    if (held.size === 0) moved = false
    held.set(event.pointerId, toPlace(event))
    // A second finger zooms, which is never a click.
    if (held.size > 1) moved = true
    stopZoom()
  }
  function onPointerMove(event: PointerEvent): void {
    if (!active || !events?.count) return
    const place = toPlace(event)
    const before = held.get(event.pointerId)
    if (!before) {
      if (event.pointerType === 'touch' || event.currentTarget !== chart) return
      const found = eventsAt(place.x, place.y, 8)
      setHot(found)
      chart.style.cursor = found ? 'pointer' : 'grab'
      if (hot) showTip(textOf(hot), place.x, place.y)
      else hideTip()
      return
    }
    if (
      !moved &&
      Math.hypot(place.x - before.x, place.y - before.y) < DRAG_START
    )
      return
    if (!moved) {
      moved = true
      setHot(null)
      hideTip()
      ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
    }
    const other = [...held].find(([id]) => id !== event.pointerId)?.[1]
    if (other) {
      const [was, is] = [before.x - other.x, place.x - other.x].map((length) =>
        Math.max(20, Math.abs(length))
      )
      const time = toTime((before.x + other.x) / 2)
      const next = zoomed(is! / was!, time)
      const shift = ((before.x - place.x) / 2 / width) * (next.end - next.start)
      moveTo({ start: next.start + shift, end: next.end + shift })
    } else {
      chart.style.cursor = parts.axis.style.cursor = 'grabbing'
      const shift = toTime(before.x) - toTime(place.x)
      moveTo(shiftBy(shift))
      // Fingers scroll the rows by themselves.
      if (event.pointerType !== 'touch' && event.currentTarget === chart)
        scroller.scrollTop += before.y - place.y
    }
    held.set(event.pointerId, place)
  }
  /** The same length of time, up to the first or the last event. */
  function shiftBy(time: number): TimeRange {
    const shift = Math.max(
      all.start - range.start,
      Math.min(time, all.end - range.end)
    )
    return { start: range.start + shift, end: range.end + shift }
  }
  function onPointerEnd(event: PointerEvent): void {
    held.delete(event.pointerId)
    if (held.size === 0) chart.style.cursor = parts.axis.style.cursor = 'grab'
  }
  function onClick(event: MouseEvent): void {
    if (!active || moved || !events?.count) return
    const { x, y } = toPlace(event)
    const isTouch = (event as PointerEvent).pointerType === 'touch'
    const found = eventsAt(x, y, isTouch ? 22 : 8)
    if (!found) {
      lastClick.time = -Infinity
      select({ selectedNodeIds: [], selectedEdgeIds: [] }, false)
      return
    }
    // The first click can move the marks a little, but not to other events.
    const isSecond =
      event.timeStamp - lastClick.time < DOUBLE_CLICK_MS &&
      found.key === lastClick.key
    lastClick = {
      time: isSecond ? -Infinity : event.timeStamp,
      key: found.key
    }
    const list = found.list()
    if (isSecond) {
      setHot(null)
      hideTip()
      open(list)
      return
    }
    selectEvents(list, event.shiftKey || event.ctrlKey || event.metaKey)
    if (isTouch) showTip(textOf(list), x, y)
  }
  function onWheel(event: WheelEvent): void {
    if (!active || !events?.count) return
    const unit = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : height
    const [byX, byY] = [event.deltaX * unit, event.deltaY * unit]
    if (event.ctrlKey || event.metaKey || event.currentTarget === parts.axis) {
      event.preventDefault()
      const factor = Math.exp(-Math.max(-60, Math.min(60, byY || byX)) / 120)
      moveTo(zoomed(factor, toTime(toPlace(event).x)))
      return
    }
    const sideways = event.shiftKey ? byX || byY : byX
    if (Math.abs(sideways) <= (event.shiftKey ? 0 : Math.abs(byY))) return
    // At an end, the browser may go back to the last page. Never by accident.
    event.preventDefault()
    moveTo(shiftBy((sideways / width) * (range.end - range.start)))
  }

  // ---- Keyboard ----

  const marksIn = (row: number) => {
    const size = bucketSize(range, width)
    return marksOfRow(
      events!,
      rowOf,
      row,
      size,
      mostSingles(size, range, width)
    )
  }

  /** The marks in the row of the keyboard, and the one it has reached. */
  function readCursor() {
    let row = rowIndex(cursor?.rowKey ?? null)
    if (row < 0 || rows[row]!.open) row = rows.findIndex((entry) => !entry.open)
    if (row < 0) return null
    const list = marksIn(row)
    let at = cursor
      ? list.findIndex((mark) => mark.includes(cursor!.index))
      : -1
    if (at < 0) {
      const { starts } = events!
      const wanted = cursor
        ? (starts[cursor.index] ?? range.start)
        : range.start
      at = list.findIndex((mark) => starts[mark[0]!]! >= wanted)
      if (at < 0) at = list.length - 1
    }
    return { row, list, at }
  }

  function findCursor(): { x: number; row: number } | null {
    if (!cursor || !events) return null
    const row = rowIndex(cursor.rowKey)
    if (row < 0) return null
    const { index } = cursor
    const single = marks.singles.find((mark) => mark.index === index)
    if (single) return { x: single.x, row }
    const bubble = marks.bubbles.find(
      (mark) => mark.row === row && mark.from <= index && index < mark.to
    )
    return bubble ? { x: bubble.x, row } : null
  }

  let optionTurn = 0
  function announce(
    list: readonly (readonly number[])[],
    at: number,
    row: Row,
    namesRow: boolean
  ): void {
    const mark = list[at]
    if (!mark) return
    optionTurn = 1 - optionTurn
    const option = parts.options[optionTurn]!
    option.hidden = false
    parts.options[1 - optionTurn]!.hidden = true
    parts.options[1 - optionTurn]!.textContent = ''
    parts.options[1 - optionTurn]!.removeAttribute('id')
    option.id = `${idBase}-${optionTurn}`
    option.textContent = `${namesRow ? `${row.name}: ` : ''}${textOf(mark).split('\n').join(', ')}`
    option.setAttribute('aria-posinset', String(at + 1))
    option.setAttribute('aria-setsize', String(list.length))
    option.setAttribute('aria-selected', String(isSelected(mark)))
    chart.setAttribute('aria-activedescendant', option.id)
  }
  const idBase = `graphspotlight-events-${Math.random().toString(36).slice(2)}`

  function isSelected(mark: readonly number[]): boolean {
    const { selectedEdgeIds, selectedNodeIds } = engine.getInteractionState()
    const lines = new Set(selectedEdgeIds.map(String))
    const chosen = new Set(selectedNodeIds.map(String))
    return mark.every((index) => {
      const line = events!.lines[index]!
      return line >= 0
        ? lines.has(view!.edges[line]!.key)
        : chosen.has(nodes[events!.sources[index]!]!.key)
    })
  }

  function moveCursor(row: number, at: number, isNewRow: boolean): void {
    if (row < 0) return
    const { starts } = events!
    const list = marksIn(row)
    const mark = list[at]
    if (!mark) return
    cursor = { rowKey: rows[row]!.key, index: mark[0]! }
    reveal(row)
    const time = starts[mark[0]!]!
    if (time < range.start || time > range.end) centerOn(time)
    hotKey = `cursor ${mark[0]}`
    hot = mark
    bringsOut = findActive()
    announce(list, at, rows[row]!, isNewRow)
    draw()
    const place = findCursor()
    if (place) showTip(textOf(mark), place.x, placeOf(row).y)
    else hideTip()
  }

  /** The next row with events of its own in a direction, or -1. */
  function nextRow(from: number, step: number): number {
    let row = from + step
    while (rows[row]?.open) row += step
    return rows[row] ? row : -1
  }

  function onChartKey(event: KeyboardEvent): void {
    if (!active || !events?.count || event.altKey || event.isComposing) return
    const { key } = event
    if (event.ctrlKey || event.metaKey) return
    if (key === 'Escape') {
      if (tip.style.display === 'none') return
      hideTip()
    } else if (key === '+' || key === '=') zoomBy(ZOOM_STEP)
    else if (key === '-') zoomBy(1 / ZOOM_STEP)
    else if (key === '0') glideTo(all)
    else {
      const now = readCursor()
      if (!now) return
      const { row, list, at } = now
      if (key === 'ArrowRight') moveCursor(row, at + 1, false)
      else if (key === 'ArrowLeft') moveCursor(row, at - 1, false)
      else if (key === 'Home') moveCursor(row, 0, false)
      else if (key === 'End') moveCursor(row, list.length - 1, false)
      else if (key === 'ArrowDown' || key === 'ArrowUp') {
        const next = nextRow(row, key === 'ArrowDown' ? 1 : -1)
        if (next >= 0) {
          // Stays at the same time, so that people can compare rows.
          const time = events.starts[list[at]![0]!]!
          const others = marksIn(next)
          let best = 0
          const away = (mark: readonly number[]) =>
            Math.abs(events!.starts[mark[0]!]! - time)
          others.forEach((mark, index) => {
            if (away(mark) < away(others[best]!)) best = index
          })
          moveCursor(next, best, true)
        }
      } else if (key === ' ') {
        selectEvents(list[at]!, true)
        announce(list, at, rows[row]!, false)
      } else if (key === 'Enter') open(list[at]!)
      else return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  function onNamesKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const row = Math.max(0, rowIndex(nameKey))
    const page = Math.max(1, Math.floor(stageHeight / height) - 1)
    const steps: Record<string, readonly [number, number]> = {
      ArrowDown: [row + 1, nameColumn],
      ArrowUp: [row - 1, nameColumn],
      PageDown: [row + page, nameColumn],
      PageUp: [row - page, nameColumn],
      Home: [0, nameColumn],
      End: [rows.length - 1, nameColumn],
      ArrowRight: [row, 1],
      ArrowLeft: [row, 0]
    }
    const step = steps[event.key]
    if (!step || rows.length === 0) return
    event.preventDefault()
    event.stopPropagation()
    const next = Math.min(Math.max(step[0], 0), rows.length - 1)
    nameKey = rows[next]!.key
    nameColumn = step[1]
    reveal(next)
    draw()
    focusName()
  }

  // ---- Events ----

  const rowAt = (event: Event): Row | undefined => {
    const root = (event.target as Element).closest?.<HTMLElement>('[data-row]')
    return root ? rows[rowIndex(root.dataset['row']!)] : undefined
  }
  names.addEventListener('click', (event) => {
    const row = rowAt(event)
    const button = (event.target as Element).closest('button')
    if (!active || !row || !button) return
    nameKey = row.key
    nameColumn = button.hasAttribute('aria-pressed') ? 1 : 0
    if (row.group !== null) toggleGroup(row.group)
    else if (nameColumn === 1) togglePin(row)
    else selectRow(row, event.shiftKey || event.ctrlKey || event.metaKey)
  })
  names.addEventListener('dblclick', (event) => {
    const row = rowAt(event)
    const isPin = (event.target as Element).closest('[aria-pressed]')
    if (!active || !row?.node || isPin) return
    selectRow(row, false)
    const node = engine
      .viewSnapshot()
      .nodes.find(({ key }) => key === row.node!.key)
    if (node) showItem(engine, { type: 'node', node }, options, 1)
  })
  names.addEventListener('keydown', onNamesKey)
  names.addEventListener('focusin', (event) => {
    const row = rowAt(event)
    if (row) nameKey = row.key
  })
  names.addEventListener('pointerover', (event) => {
    if (!active || event.pointerType === 'touch') return
    setHover(rowAt(event)?.node?.id ?? null, null)
  })
  names.addEventListener('pointerleave', () => {
    if (active) setHover(null, null)
  })
  for (const part of [chart, parts.axis] as readonly HTMLElement[]) {
    part.addEventListener('pointerdown', onPointerDown)
    part.addEventListener('pointermove', onPointerMove)
    part.addEventListener('pointerup', onPointerEnd)
    part.addEventListener('pointercancel', onPointerEnd)
    part.addEventListener('wheel', onWheel, { passive: false })
  }
  chart.addEventListener('click', onClick)
  chart.addEventListener('pointerleave', () => {
    if (!active || held.size > 0) return
    setHot(null)
    hideTip()
  })
  chart.addEventListener('keydown', onChartKey)
  chart.addEventListener('focus', () => {
    // The ring is for the keyboard. A click must not move anything.
    cursorHasFocus = chart.matches(':focus-visible')
    const now = active && cursorHasFocus && events?.count ? readCursor() : null
    if (now) moveCursor(now.row, now.at, true)
  })
  chart.addEventListener('blur', () => {
    cursorHasFocus = false
    if (!active) return
    setHot(null)
    hideTip()
    scheduleDraw()
  })
  scroller.addEventListener(
    'scroll',
    () => {
      if (!cursorHasFocus) hideTip()
      draw()
    },
    { passive: true }
  )
  parts.sort.addEventListener('change', () => {
    if (!active) return
    sort = SORTS[parts.sort.selectedIndex]![0]
    arrange()
    draw()
  })
  for (const { name, button } of parts.buttons)
    button.addEventListener('click', () => {
      if (!active) return
      if (name === 'showAll') glideTo(all)
      else zoomBy(name === 'zoomIn' ? ZOOM_STEP : 1 / ZOOM_STEP)
    })

  const Observer = window.ResizeObserver
  const observer =
    Observer &&
    new Observer(() =>
      window.requestAnimationFrame(() => {
        if (!active) return
        measure()
        draw()
      })
    )
  observer?.observe(element)
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') {
      active = false
      stopWork()
      for (const part of [parts.bar, parts.axis, scroller, parts.bottom])
        part.inert = true
    } else if (type === 'render:after') {
      if (engine.getTheme() !== styled) paint()
      if (engine.getViewState().status !== 'current') return
      if (!sameList(seenView, sourcesOf(engine.viewSnapshot()))) schedule()
      try {
        readInteraction()
      } catch (error) {
        report(error)
      }
    }
  })
  const stopGraph = engine.on('graph:changed', schedule)

  function stopWork(): void {
    for (const waiting of [timer, fadeTimer, statusTimer]) clearTimeout(waiting)
    if (frame !== null) window.cancelAnimationFrame(frame)
    frame = null
    stopZoom()
  }
  const dispose = () => {
    const wasActive = active
    active = false
    stopWork()
    observer?.disconnect()
    stopEvents()
    stopGraph()
    if (wasActive) {
      setHover(null, null)
      setClearItems(state, control, null)
    }
    parts.remove()
    slider.root.remove()
    restore()
  }
  try {
    paint()
    if (engine.getViewState().status === 'current') {
      read()
      readInteraction()
      fadeGraph()
    } else schedule()
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphEventTimelineOptions<NodeData, EdgeData>) {
      const before = options
      options = next
      if (!active) return
      if (before.labels !== next.labels) {
        paint()
        scheduleDraw()
      }
      if (before.fadeOutside !== next.fadeOutside) fadeGraph()
      if (
        before.edgeTime !== next.edgeTime ||
        before.groupBy !== next.groupBy ||
        before.formatTime !== next.formatTime
      )
        schedule()
    },
    getRange: () =>
      events?.count ? ([range.start, range.end] as const) : null,
    setRange([start, end]: readonly [GraphTime, GraphTime]) {
      const next = { start: Number(start), end: Number(end) }
      if (!Number.isFinite(next.start) || !Number.isFinite(next.end))
        throw new RangeError('A range needs two valid numbers or dates.')
      if (!active) return
      if (events?.count) moveTo(next)
      else wantsRange = [start, end]
    },
    showAll() {
      if (active) moveTo(all)
    }
  })
}
