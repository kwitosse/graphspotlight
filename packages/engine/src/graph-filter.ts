import type { GraphEdge, GraphNode } from '@graphspotlight/core'

import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  graphSurface,
  keepAttributes,
  paintPanel,
  PANEL_STYLE,
  placeList,
  ROW_STYLE,
  rowHeight
} from './graph-items.js'
import type { GraphViewFilter } from './view.js'

type FilterValue = string | number | boolean
/** One value, several values, or nothing for an item that always shows. */
export type GraphFilterValue =
  FilterValue | readonly FilterValue[] | null | undefined

/** One list of values that people can switch on and off. */
export interface GraphFilterFacet<NodeData = unknown, EdgeData = unknown> {
  /** Heading of the list, such as `Team`. */
  readonly label: string
  /** Names the list in `onHiddenChange`. Defaults to the label. */
  readonly id?: string
  /** The value of a node. An item with several shows while one is on. */
  readonly nodeValue?: (node: GraphNode<NodeData>) => GraphFilterValue
  /** The value of an edge. One list can cover both nodes and edges. */
  readonly edgeValue?: (edge: GraphEdge<EdgeData>) => GraphFilterValue
  /** Text for a value. Defaults to the value itself. */
  readonly formatValue?: (value: string) => string
}

/** The values that are switched off, by the ID of their list. */
export type GraphFilterHidden = Readonly<Record<string, readonly string[]>>

export interface GraphFilterTexts {
  /** Text of the button. Defaults to `Filter`. */
  readonly filter?: string
  /** Added to the button while values are off. Defaults to `2 off`. */
  readonly hidden?: (count: number) => string
}

export interface GraphFilterOptions<NodeData = unknown, EdgeData = unknown> {
  readonly facets: readonly GraphFilterFacet<NodeData, EdgeData>[]
  /** Values that start switched off. */
  readonly defaultHidden?: GraphFilterHidden
  /** Shows the lists from the start. */
  readonly defaultOpen?: boolean
  /** Translate the texts. */
  readonly labels?: GraphFilterTexts
  readonly onHiddenChange?: (hidden: GraphFilterHidden) => void
  /** Receives an error of a value function. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphFilterHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the control and shows the whole graph again. */
  (): void
  update(options: GraphFilterOptions<NodeData, EdgeData>): void
  getHidden(): GraphFilterHidden
  setHidden(hidden: GraphFilterHidden): void
}

const SVG = 'http://www.w3.org/2000/svg'
const facetId = (facet: { id?: string; label: string }) =>
  facet.id ?? facet.label
const toValues = (value: GraphFilterValue): readonly string[] =>
  value === null || value === undefined
    ? []
    : (Array.isArray(value) ? value : [value]).map(String)

/**
 * Turns an element into a button that opens lists of the values in the data.
 * Switching a value off hides its nodes or edges, and the others keep their
 * places. Layouts always arrange every item. Works together with `viewFilters`,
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
  let isOpen = options.defaultOpen === true
  let hidden = new Map<string, Set<string>>()
  let timer: ReturnType<typeof setTimeout> | undefined
  /** The values of every item, to notice when an update changes them. */
  let values: readonly (readonly (readonly string[])[])[] = []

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
    return options.facets.map(({ nodeValue, edgeValue }) => [
      ...(nodeValue ? nodes.map((node) => toValues(nodeValue(node))) : []),
      ...(edgeValue ? edges.map((edge) => toValues(edgeValue(edge))) : [])
    ])
  }

  function createFilters(): readonly GraphViewFilter<NodeData, EdgeData>[] {
    return options.facets.flatMap(
      (facet, index): GraphViewFilter<NodeData, EdgeData>[] => {
        const off = new Set(hiddenOf(facet))
        if (off.size === 0) return []
        const id = `graphspotlight-filter-${index}`
        const shows = (value: GraphFilterValue) => {
          const own = toValues(value)
          return own.length === 0 || own.some((entry) => !off.has(entry))
        }
        const filters: GraphViewFilter<NodeData, EdgeData>[] = []
        const { nodeValue, edgeValue } = facet
        if (nodeValue)
          filters.push({
            id: `${id}-nodes`,
            kind: 'node-filter',
            predicate: (node) => shows(nodeValue(node))
          })
        if (edgeValue)
          filters.push({
            id: `${id}-edges`,
            kind: 'edge-filter',
            predicate: (edge) => shows(edgeValue(edge))
          })
        return filters
      }
    )
  }

  function apply(): void {
    if (suspended) return
    const filters = createFilters()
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

  /** Every list gets a box for all of its values. */
  function drawLists(): void {
    const focused = Array.from(panel.querySelectorAll('input')).indexOf(
      (panel.getRootNode() as Document | ShadowRoot)
        .activeElement as HTMLInputElement
    )
    panel.replaceChildren(
      ...options.facets.map((facet, index) => {
        const id = facetId(facet)
        const counts = new Map<string, number>()
        for (const own of values[index] ?? [])
          for (const value of own)
            counts.set(value, (counts.get(value) ?? 0) + 1)
        const names = [...counts.keys()].sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true })
        )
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
    const off = options.facets.reduce(
      (count, facet) => count + hiddenOf(facet).size,
      0
    )
    const { labels } = options
    const text = labels?.filter ?? 'Filter'
    caption.textContent =
      off > 0 ? `${text}, ${labels?.hidden?.(off) ?? `${off} off`}` : text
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
            (own, index) => own.join('\0') === values[facet][index].join('\0')
          )
      )
    values = next
    return !same
  }

  /** Runs with the lists open. Closed, the filter alone reads the data. */
  function refresh(): void {
    timer = undefined
    if (!active || !isOpen) return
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

  const dispose = () => {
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
      if (filtered) setControlFilters(state, 'list', [])
    }
  }
  state.suspendFilters.set('list', suspend)
  suspended = engine.getDiagnostics().runtime.activeLayouts > 0
  hidden = toHidden(options.defaultHidden)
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
      if (previous.facets === next.facets && previous.labels === next.labels)
        return
      const names = (from: typeof options) =>
        JSON.stringify([
          from.labels,
          from.facets.map((facet) => [facetId(facet), facet.label])
        ])
      try {
        // Functions that an app writes inline are new on every render.
        const changed = (isOpen || filtered) && readAgain()
        if (changed) apply()
        if (changed || names(previous) !== names(next)) draw()
      } catch (error) {
        report(error)
      }
    },
    getHidden,
    setHidden(next: GraphFilterHidden) {
      if (!active) return
      change(toHidden(next))
      draw()
    }
  })
}
