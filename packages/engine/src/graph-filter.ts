import type { GraphEdge, GraphNode } from '@graphspotlight/core'

import { createClearItems, setClearItems } from './clear-items.js'
import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  isOnNarrowGraph,
  keepAttributes,
  paintPanel,
  PANEL_STYLE,
  placeList,
  ROW_STYLE,
  rowHeight
} from './graph-items.js'
import { createRangeView } from './range-view.js'
import { toNumber } from './value-range.js'
import { setViewPart } from './view-parts.js'
import type { GraphViewFilter } from './view.js'

type FilterValue = string | number | boolean | Date
/** One value, several values, or nothing for an item that always shows. */
export type GraphFilterValue =
  FilterValue | readonly FilterValue[] | null | undefined

/** One list of values that people can switch on and off, or one range. */
export interface GraphFilterFacet<NodeData = unknown, EdgeData = unknown> {
  /** Heading of the list, such as `Team`. */
  readonly label: string
  /** Names the list in `onHiddenChange`. Defaults to the label. */
  readonly id?: string
  /** The value of a node. An item with several shows while one is on. */
  readonly nodeValue?: (node: GraphNode<NodeData>) => GraphFilterValue
  /** The value of an edge. One list can cover both nodes and edges. */
  readonly edgeValue?: (edge: GraphEdge<EdgeData>) => GraphFilterValue
  /**
   * Shows bars and two handles instead of a list, for amounts and dates. Values
   * that are not a number or a date count as missing.
   */
  readonly range?: boolean
  /**
   * Text for a value. Defaults to the value itself. With `range`, it gets the
   * number, or the milliseconds of a date, as a text.
   */
  readonly formatValue?: (value: string) => string
}

/** The values that are switched off, by the ID of their list. */
export type GraphFilterHidden = Readonly<Record<string, readonly string[]>>

/** The lowest and the highest value that show. Null leaves an end open. */
export type GraphFilterRange = readonly [from: number | null, to: number | null]

/** The ranges that people have limited, by the ID of their facet. */
export type GraphFilterRanges = Readonly<Record<string, GraphFilterRange>>

export interface GraphFilterTexts {
  /** Text of the button. Defaults to `Filter`. */
  readonly filter?: string
  /** Added to the button while values are off. Defaults to `2 off`. */
  readonly hidden?: (count: number) => string
  /** Added while ranges are limited. Defaults to `1 range`. */
  readonly ranges?: (count: number) => string
  /** Name of the first handle of a range. Defaults to `From`. */
  readonly from?: string
  /** Name of the second handle of a range. Defaults to `To`. */
  readonly to?: string
}

export interface GraphFilterOptions<NodeData = unknown, EdgeData = unknown> {
  readonly facets: readonly GraphFilterFacet<NodeData, EdgeData>[]
  /** Values that start switched off. */
  readonly defaultHidden?: GraphFilterHidden
  /** Ranges that start limited, such as `{ Amount: [100, null] }`. */
  readonly defaultRanges?: GraphFilterRanges
  /** What happens to filtered items. Defaults to `hide`. */
  readonly others?: 'hide' | 'fade'
  /**
   * Also filters nodes that lose all of their edges through the filter. Nodes
   * that had none before stay.
   */
  readonly hideUnconnected?: boolean
  /** Shows the lists from the start, unless it would cover a graph on a phone. */
  readonly defaultOpen?: boolean
  /** Translate the texts. */
  readonly labels?: GraphFilterTexts
  readonly onHiddenChange?: (hidden: GraphFilterHidden) => void
  /** Reports the limited ranges. Save them to restore them. */
  readonly onRangesChange?: (ranges: GraphFilterRanges) => void
  /** Receives an error of a value function. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphFilterHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the control and shows the whole graph again. */
  (): void
  update(options: GraphFilterOptions<NodeData, EdgeData>): void
  getHidden(): GraphFilterHidden
  setHidden(hidden: GraphFilterHidden): void
  getRanges(): GraphFilterRanges
  setRanges(ranges: GraphFilterRanges): void
}

/** What the history of the graph keeps of a filter. */
export interface FilterPart {
  readonly hidden: GraphFilterHidden
  readonly ranges: GraphFilterRanges
}

const SVG = 'http://www.w3.org/2000/svg'
const facetId = (facet: { id?: string; label: string }) =>
  facet.id ?? facet.label
const toList = (value: GraphFilterValue): readonly FilterValue[] =>
  value === null || value === undefined
    ? []
    : Array.isArray(value)
      ? (value as readonly FilterValue[])
      : [value as FilterValue]
const toValues = (value: GraphFilterValue): readonly string[] =>
  toList(value).map((entry) =>
    entry instanceof Date ? toDateText(entry) : String(entry)
  )
const toDateText = (date: Date) =>
  Number.isNaN(date.getTime()) ? String(date) : date.toISOString()
const toNumbers = (value: GraphFilterValue): readonly number[] =>
  toList(value).flatMap((entry) => toNumber(entry) ?? [])

/**
 * Turns an element into a button that opens lists of the values in the data.
 * Switching a value off hides its nodes or edges, and the others keep their
 * places. A facet with `range` shows two handles instead. Layouts always arrange every item. Works together with `viewFilters`,
 * a timeline and every renderer.
 */
export function attachGraphFilter<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphFilterOptions<NodeData, EdgeData>
): GraphFilterHandle<NodeData, EdgeData> {
  const state = engine['state']
  if (state.suspendFilters.has('list'))
    throw new Error('This graph already has a filter.')
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style'])
  let options = initialOptions
  let active = true
  let suspended = false
  let filtered = false
  let isOpen = options.defaultOpen === true && !isOnNarrowGraph(engine, element)
  let hidden = new Map<string, Set<string>>()
  let ranges = new Map<string, GraphFilterRange>()
  const rangeViews = new Map<string, ReturnType<typeof createRangeView>>()
  let timer: ReturnType<typeof setTimeout> | undefined
  /** The values of every item, to notice when an update changes them. */
  let values: readonly (readonly (readonly (string | number)[])[])[] = []
  /** Facets whose values are dates. */
  let dated = new Set<GraphFilterFacet<NodeData, EdgeData>>()

  const button = create(document, 'button')
  button.type = 'button'
  const icon = document.createElementNS(SVG, 'svg')
  for (const [name, value] of Object.entries({
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.5,
    'stroke-linecap': 'round',
    'aria-hidden': true
  }))
    icon.setAttribute(name, String(value))
  const lines = document.createElementNS(SVG, 'path')
  lines.setAttribute('d', 'M2 4h12M4.5 8h7M7 12h2')
  icon.append(lines)
  const caption = create(document, 'span')
  button.append(icon, caption)
  const panel = create(document, 'div')

  const hiddenOf = (facet: { id?: string; label: string }) =>
    hidden.get(facetId(facet)) ?? new Set<string>()
  const getHidden = (): GraphFilterHidden =>
    Object.fromEntries(
      [...hidden]
        .filter(([, off]) => off.size > 0)
        .map(([id, off]) => [id, [...off]])
    )
  const toHidden = (next: GraphFilterHidden = {}) =>
    new Map(Object.entries(next).map(([id, off]) => [id, new Set(off)]))

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  function readValues(): typeof values {
    const { nodes, edges } = engine.snapshot()
    dated = new Set()
    return options.facets.map((facet) => {
      const { nodeValue, edgeValue, range } = facet
      const read = (value: GraphFilterValue) => {
        if (!range) return toValues(value)
        if (toList(value).some((entry) => entry instanceof Date))
          dated.add(facet)
        return toNumbers(value)
      }
      return [
        ...(nodeValue ? nodes.map((node) => read(nodeValue(node))) : []),
        ...(edgeValue ? edges.map((edge) => read(edgeValue(edge))) : [])
      ]
    })
  }

  /** Tells whether a value shows, or null while the facet shows everything. */
  function createTest(
    facet: GraphFilterFacet<NodeData, EdgeData>
  ): ((value: GraphFilterValue) => boolean) | null {
    if (!facet.range) {
      const off = new Set(hiddenOf(facet))
      if (off.size === 0) return null
      return (value) => {
        const own = toValues(value)
        return own.length === 0 || own.some((entry) => !off.has(entry))
      }
    }
    const range = ranges.get(facetId(facet))
    if (!range) return null
    const from = range[0] ?? -Infinity
    const to = range[1] ?? Infinity
    return (value) => {
      const own = toNumbers(value)
      return (
        own.length === 0 || own.some((entry) => entry >= from && entry <= to)
      )
    }
  }

  /** Finds the nodes and edges that show, or null when all of them do. */
  function createMatch() {
    const { hideUnconnected } = options
    const tests = options.facets.flatMap((facet) => {
      const shows = createTest(facet)
      return shows ? [{ ...facet, shows }] : []
    })
    if (tests.length === 0) return null
    return (
      nodes: readonly GraphNode<NodeData>[],
      edges: readonly GraphEdge<EdgeData>[]
    ) => {
      const nodeKeys = new Set<string>()
      for (const node of nodes)
        if (
          tests.every(
            ({ nodeValue, shows }) => !nodeValue || shows(nodeValue(node))
          )
        )
          nodeKeys.add(node.key)
      const edgeKeys = new Set<string>()
      const connected = new Set<string>()
      for (const edge of edges)
        if (
          nodeKeys.has(edge.sourceKey) &&
          nodeKeys.has(edge.targetKey) &&
          tests.every(
            ({ edgeValue, shows }) => !edgeValue || shows(edgeValue(edge))
          )
        ) {
          edgeKeys.add(edge.key)
          connected.add(edge.sourceKey).add(edge.targetKey)
        }
      if (hideUnconnected)
        for (const { sourceKey, targetKey } of edges)
          for (const key of [sourceKey, targetKey])
            if (!connected.has(key)) nodeKeys.delete(key)
      return { nodes: nodeKeys, edges: edgeKeys }
    }
  }
  type Match = NonNullable<ReturnType<typeof createMatch>>

  function createFilters(
    match: Match
  ): readonly GraphViewFilter<NodeData, EdgeData>[] {
    let seen: unknown
    let shown: ReturnType<Match>
    return [
      {
        id: 'graphspotlight-filter-nodes',
        kind: 'node-filter',
        predicate(node, context) {
          if (context !== seen) shown = match(context.nodes, context.edges)
          seen = context
          return shown.nodes.has(node.key)
        }
      },
      {
        id: 'graphspotlight-filter-edges',
        kind: 'edge-filter',
        // Without a node, there is no edge either.
        predicate: (edge) => shown.edges.has(edge.key)
      }
    ]
  }

  /** Fades what the filter does not match. */
  function fade(match: Match | null): void {
    let applying = true
    const items =
      match &&
      createClearItems(engine, (nodes, edges) => {
        try {
          return match(nodes, edges)
        } catch (error) {
          if (applying) throw error
          // Later it runs while the graph is drawn, which must go on.
          globalThis.queueMicrotask(() => report(error))
          return null
        }
      })
    if (engine.getViewState().status === 'current')
      items?.(engine.viewSnapshot())
    applying = false
    setClearItems(state, 'list', items)
  }

  function apply(): void {
    const match = createMatch()
    const fades = options.others === 'fade'
    try {
      fade(fades ? match : null)
    } catch (error) {
      report(error)
    }
    if (suspended) return
    const filters = match && !fades ? createFilters(match) : []
    if (filters.length === 0 && !filtered) return
    const result = setControlFilters(state, 'list', filters, true)
    if (result.ok) filtered = filters.length > 0
    else report(result.error)
  }

  function change(next: Map<string, Set<string>>): void {
    hidden = next
    apply()
    paintButton()
    options.onHiddenChange?.(getHidden())
  }

  const getRanges = (): GraphFilterRanges => Object.fromEntries(ranges)
  function changeRanges(next: Map<string, GraphFilterRange>): void {
    ranges = next
    apply()
    paintButton()
    options.onRangesChange?.(getRanges())
  }
  function setRange(id: string, range: GraphFilterRange): void {
    const before = ranges.get(id) ?? [null, null]
    if (before[0] === range[0] && before[1] === range[1]) return
    const next = new Map(ranges)
    if (range[0] === null && range[1] === null) next.delete(id)
    else next.set(id, range)
    changeRanges(next)
  }

  function toggle(id: string, entries: Iterable<string>, on: boolean): void {
    const off = new Set(hidden.get(id))
    for (const value of entries)
      if (on) off.delete(value)
      else off.add(value)
    change(new Map(hidden).set(id, off))
  }

  function createRow(text: string, count?: number) {
    const row = create(document, 'label', ROW_STYLE)
    row.style.minHeight = `${rowHeight()}px`
    const box = create(document, 'input', 'flex:none;margin:0;')
    box.type = 'checkbox'
    box.style.accentColor = engine.getTheme().node.fill
    row.append(box, create(document, 'span', 'flex:1;', text))
    if (count !== undefined)
      row.append(
        create(
          document,
          'span',
          'opacity:0.75;font-variant-numeric:tabular-nums;',
          String(count)
        )
      )
    return { row, box }
  }

  function drawRange(
    facet: GraphFilterFacet<NodeData, EdgeData>,
    numbers: readonly number[]
  ): readonly HTMLElement[] {
    const { from = 'From', to = 'To' } = options.labels ?? {}
    const { formatValue } = facet
    const id = facetId(facet)
    const view = createRangeView(document, engine.getTheme(), {
      title: facet.label,
      from,
      to,
      numbers,
      isDate: dated.has(facet),
      format: formatValue && ((value) => formatValue(String(value))),
      getRange: () => ranges.get(id),
      setRange: (range) => setRange(id, range)
    })
    rangeViews.set(id, view)
    return view.elements
  }

  /** Every list gets a box for all of its values. */
  function drawLists(): void {
    const focused = Array.from(panel.querySelectorAll('input')).indexOf(
      (panel.getRootNode() as Document | ShadowRoot)
        .activeElement as HTMLInputElement
    )
    rangeViews.clear()
    panel.replaceChildren(
      ...options.facets.map((facet, index) => {
        const id = facetId(facet)
        const group = create(
          document,
          'div',
          index > 0
            ? 'margin-top:4px;border-top:1px solid;padding-top:4px;'
            : ''
        )
        group.style.borderColor = engine.getTheme().edge.stroke
        group.setAttribute('role', 'group')
        group.setAttribute('aria-label', facet.label)
        const own = (values[index] ?? []).flat()
        if (facet.range) {
          group.append(...drawRange(facet, own as readonly number[]))
          return group
        }
        const counts = new Map<string, number>()
        for (const value of own as readonly string[])
          counts.set(value, (counts.get(value) ?? 0) + 1)
        const names = [...counts.keys()].sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true })
        )
        const all = createRow(facet.label)
        all.row.style.fontWeight = '600'
        const rows = names.map((value) => ({
          value,
          ...createRow(facet.formatValue?.(value) ?? value, counts.get(value))
        }))
        const sync = () => {
          const off = hiddenOf(facet)
          for (const { value, box } of rows) box.checked = !off.has(value)
          const on = rows.filter(({ box }) => box.checked).length
          all.box.checked = on === rows.length
          all.box.indeterminate = on > 0 && on < rows.length
        }
        all.box.addEventListener('change', () => {
          toggle(id, names, all.box.checked)
          sync()
        })
        for (const { value, box } of rows)
          box.addEventListener('change', () => {
            toggle(id, [value], box.checked)
            sync()
          })
        sync()
        group.append(all.row, ...rows.map(({ row }) => row))
        return group
      })
    )
    panel.querySelectorAll('input')[focused]?.focus({ preventScroll: true })
  }

  function paintButton(): void {
    const { labels, facets } = options
    let off = 0
    let limited = 0
    for (const facet of facets)
      if (!facet.range) off += hiddenOf(facet).size
      else if (ranges.has(facetId(facet))) limited++
    const parts = [labels?.filter ?? 'Filter']
    if (off > 0) parts.push(labels?.hidden?.(off) ?? `${off} off`)
    if (limited > 0)
      parts.push(
        labels?.ranges?.(limited) ??
          (limited === 1 ? '1 range' : `${limited} ranges`)
      )
    caption.textContent = parts.join(', ')
    button.setAttribute('aria-expanded', String(isOpen))
  }

  let styled: unknown
  function draw(): void {
    const theme = engine.getTheme()
    styled = theme
    element.style.cssText = 'position:relative;width:max-content;'
    button.style.cssText = `${PANEL_STYLE}display:flex;align-items:center;gap:6px;height:${rowHeight() + 2}px;min-height:0;margin:0;padding:0 10px;cursor:pointer;`
    paintPanel(button, theme)
    const width = Math.min(240, engine.getViewport().width - 24)
    panel.style.cssText = `${PANEL_STYLE}display:${isOpen ? 'block' : 'none'};position:absolute;z-index:1;width:${width > 0 ? width : 240}px;padding:4px;overflow:auto;`
    paintPanel(panel, theme)
    paintButton()
    if (!isOpen) return
    drawLists()
    placeList(panel, element, graphSurface(engine))
  }

  /** Reads the data again. Returns true when an item has another value. */
  function readAgain(): boolean {
    const next = readValues()
    const same =
      next.length === values.length &&
      next.every(
        (items, facet) =>
          items.length === values[facet].length &&
          items.every(
            (own, index) => own.join('\0') === values[facet]![index]!.join('\0')
          )
      )
    values = next
    return !same
  }

  /** Runs with the lists open. Closed, the filter alone reads the data. */
  function refresh(): void {
    timer = undefined
    if (!active || !isOpen) return
    // New elements would take the handle out of the hand.
    if ([...rangeViews.values()].some((view) => view.isHeld())) {
      timer = setTimeout(refresh, 100)
      return
    }
    try {
      if (readAgain()) draw()
    } catch (error) {
      report(error)
    }
  }

  const setOpen = (open: boolean) => {
    isOpen = open
    try {
      if (open) readAgain()
      draw()
    } catch (error) {
      report(error)
    }
  }
  button.addEventListener('click', () => {
    if (active) setOpen(!isOpen)
  })
  element.addEventListener('keydown', onKeyDown)
  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !isOpen) return
    // Escape must not also close a dialog around the graph.
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    button.focus()
  }

  /** Layouts must place the hidden items too, or they would appear anywhere. */
  function suspend(): void {
    if (!suspended) {
      suspended = true
      if (filtered) setControlFilters(state, 'list', [])
      filtered = false
    }
    globalThis.queueMicrotask(resume)
  }
  function resume(): void {
    if (!active || !suspended) return
    if (engine.getDiagnostics().runtime.activeLayouts > 0) return
    suspended = false
    apply()
  }

  const stopEvents = engine.onAnyLifecycle((event) => {
    if (
      event.type === 'layout:completed' ||
      event.type === 'layout:stale' ||
      event.type === 'layout:cancelled' ||
      event.type === 'layout:error'
    )
      globalThis.queueMicrotask(resume)
    else if (event.type === 'engine:destroyed') active = false
    else if (event.type === 'render:after' && engine.getTheme() !== styled)
      draw()
  })
  const stopGraph = engine.on('graph:changed', () => {
    // Moving a node changes the graph with every frame.
    if (isOpen) timer ??= setTimeout(refresh, 100)
  })

  const setHidden = (next: GraphFilterHidden) => {
    if (!active) return
    change(toHidden(next))
    draw()
  }
  const setRanges = (next: GraphFilterRanges) => {
    if (!active) return
    changeRanges(toRanges(next))
    draw()
  }
  const removePart = setViewPart(engine, 'filter', {
    read: () => ({ hidden: getHidden(), ranges: getRanges() }),
    write(next) {
      const isNew = (a: unknown, b: unknown) =>
        JSON.stringify(a) !== JSON.stringify(b)
      if (isNew(next.hidden, getHidden())) setHidden(next.hidden)
      if (isNew(next.ranges, getRanges())) setRanges(next.ranges)
    }
  })

  const dispose = () => {
    removePart()
    clearTimeout(timer)
    state.suspendFilters.delete('list')
    stopEvents()
    stopGraph()
    element.removeEventListener('keydown', onKeyDown)
    button.remove()
    panel.remove()
    restore()
    if (active) {
      active = false
      setClearItems(state, 'list', null)
      if (filtered) setControlFilters(state, 'list', [])
    }
  }
  state.suspendFilters.set('list', suspend)
  suspended = engine.getDiagnostics().runtime.activeLayouts > 0
  hidden = toHidden(options.defaultHidden)
  ranges = toRanges(options.defaultRanges)
  button.setAttribute('data-graphspotlight-bar', '')
  element.append(button, panel)
  try {
    if (isOpen) readAgain()
    apply()
    draw()
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphFilterOptions<NodeData, EdgeData>) {
      const previous = options
      options = next
      if (!active) return
      const looksSame =
        previous.others === next.others &&
        previous.hideUnconnected === next.hideUnconnected
      if (
        looksSame &&
        previous.facets === next.facets &&
        previous.labels === next.labels
      )
        return
      const names = (from: typeof options) =>
        JSON.stringify([
          from.labels,
          from.facets.map((facet) => [
            facetId(facet),
            facet.label,
            facet.range === true
          ])
        ])
      try {
        // Functions that an app writes inline are new on every render.
        const reads = isOpen || filtered || state.clearItems.has('list')
        const changed = reads && readAgain()
        const renamed = names(previous) !== names(next)
        if (changed || renamed || !looksSame) apply()
        if (changed || renamed) draw()
      } catch (error) {
        report(error)
      }
    },
    getHidden,
    setHidden,
    getRanges,
    setRanges
  })
}

function toRanges(ranges: GraphFilterRanges = {}) {
  const result = new Map<string, GraphFilterRange>()
  for (const [id, [from, to]] of Object.entries(ranges)) {
    for (const limit of [from, to])
      if (limit !== null && !Number.isFinite(limit))
        throw new TypeError(
          'A range needs two numbers. Null leaves an end open.'
        )
    if (from !== null || to !== null) result.set(id, [from, to])
  }
  return result
}
