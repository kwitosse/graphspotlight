import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'
import type { ResolvedTheme } from '@graphspotlight/renderer'
import { renderColorScheme } from '@graphspotlight/renderer/internal'

import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import { createPanelFold } from './panel-fold.js'
import { createSpanSlider, INSET, keySteps } from './timeline-span.js'
import type { GraphViewFilter } from './view.js'
import { setViewPart } from './view-parts.js'

/** Every scale of `@graphspotlight/renderer` fits, such as `createColorStyleScale`. */
export interface GraphLegendScale {
  readonly legend: readonly {
    readonly kind: 'value' | 'missing'
    readonly input: string | number | null
    /** A color, or a radius or line width. */
    readonly output: string | number
  }[]
}

export interface GraphLegendItem<NodeData = unknown, EdgeData = unknown> {
  readonly label: string
  readonly color?: string
  /** Radius of a node or width of an edge. */
  readonly size?: number
  /** Draws a dashed line. Only for edges. */
  readonly dashed?: boolean
  /**
   * Tells which nodes belong to the entry. Pointing at the entry highlights
   * them, and a click hides them. Without `node` or `edge`, it only explains.
   */
  readonly node?: (node: GraphNode<NodeData>) => boolean
  /** The same for edges. The entry shows a line. */
  readonly edge?: (edge: GraphEdge<EdgeData>) => boolean
}

export interface GraphLegendSection<NodeData = unknown, EdgeData = unknown> {
  readonly title?: string
  /** Makes the entries from a style scale. */
  readonly scale?: GraphLegendScale
  /**
   * The value that you pass to `scale.map` for a node. It connects the entries
   * of a categorical scale with their nodes. A scale from one color to another
   * gets two handles that hide the nodes outside of a range, and pointing at a
   * color highlights the nodes that have about this value.
   */
  readonly nodeValue?: (node: GraphNode<NodeData>) => unknown
  /** The same for a scale of edges. The entries show lines. */
  readonly edgeValue?: (edge: GraphEdge<EdgeData>) => unknown
  /**
   * Text for a value of the scale. Null stands for every other value. Defaults
   * to the value itself, "Other" and "No value".
   */
  readonly format?: (value: string | number | null) => string
  /** Your own entries, after those of the scale. */
  readonly items?: readonly GraphLegendItem<NodeData, EdgeData>[]
}

export interface GraphLegendTexts {
  /** Name of the first handle at a range of colors. Defaults to `From`. */
  readonly from?: string
  /** Name of the second handle. Defaults to `To`. */
  readonly to?: string
}

export interface GraphLegendOptions<NodeData = unknown, EdgeData = unknown> {
  readonly sections: readonly GraphLegendSection<NodeData, EdgeData>[]
  /** Name that screen readers announce. Defaults to `Legend`. */
  readonly label?: string
  /** Translate the names that screen readers announce. */
  readonly labels?: GraphLegendTexts
  /** Receives an error of your functions. Without it, attaching throws. */
  readonly onError?: (error: unknown) => void
}

export interface GraphLegendHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the legend and shows everything it has hidden. */
  (): void
  update(options: GraphLegendOptions<NodeData, EdgeData>): void
}

/** What the controls around a legend also use. */
export interface LegendHandle<NodeData, EdgeData> extends GraphLegendHandle<
  NodeData,
  EdgeData
> {
  hides(
    node: GraphNode<NodeData> | null,
    edge: GraphEdge<EdgeData> | null
  ): boolean
}

interface Entry<NodeData, EdgeData> extends GraphLegendItem<
  NodeData,
  EdgeData
> {
  readonly id: string
  readonly isEdge: boolean
  /** Large sizes shrink to fit and keep their proportions. */
  readonly drawnSize: number
}

interface Section<NodeData, EdgeData> {
  readonly title: string | undefined
  /** Colors from the lowest to the highest value, with their labels. */
  readonly gradient?: readonly {
    readonly color: string
    readonly label: string
  }[]
  /** Set when the colors belong to nodes or edges. */
  readonly range?: LegendRange<NodeData, EdgeData>
  readonly entries: readonly Entry<NodeData, EdgeData>[]
}

type Limits = readonly [from: number | null, to: number | null]

interface LegendRange<NodeData, EdgeData> {
  readonly id: string
  readonly domain: readonly [number, number]
  readonly isLog: boolean
  readonly format: (value: number) => string
  /** The items whose value passes the test. */
  readonly matching: (
    test: (value: unknown) => boolean
  ) => Pick<GraphLegendItem<NodeData, EdgeData>, 'node' | 'edge'>
}

const SVG = 'http://www.w3.org/2000/svg'
const MAX_RADIUS = 12
const MAX_WIDTH = 10
const DEFAULT_RADIUS = 6
const DEFAULT_WIDTH = 2

/**
 * Turns an element into a legend. Entries that know their nodes or edges are
 * buttons: pointing at one highlights its items, and a click hides them or
 * shows them again. Nodes keep their places, because layouts always arrange
 * every item, also the hidden ones. It replaces the inline style of the element,
 * so put margins on a wrapper. Works with every renderer.
 */
export function attachGraphLegend<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphLegendOptions<NodeData, EdgeData>
): GraphLegendHandle<NodeData, EdgeData> {
  return attachLegend(element, engine, initialOptions)
}

/** Without a frame, the legend is a part of another panel. */
export function attachLegend<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphLegendOptions<NodeData, EdgeData>,
  hasFrame = true
): LegendHandle<NodeData, EdgeData> {
  const state = engine['state']
  const document = element.ownerDocument
  const window = document.defaultView!
  const attributes = ['style', 'role', 'aria-label'].map(
    (name) => [name, element.getAttribute(name)] as const
  )

  let options = initialOptions
  let active = true
  let sections: readonly Section<NodeData, EdgeData>[] = []
  /** What the elements were made from. */
  let drawn = ''
  const hidden = new Set<string>()
  /** The part of a range of colors that shows. */
  const limits = new Map<string, Limits>()
  /** The hidden entries and items behind the filters of the engine. */
  let applied = ''
  let suspended = engine.getDiagnostics().runtime.activeLayouts > 0
  const owner = {}
  const fold = hasFrame ? createPanelFold(element, engine) : null
  const body = fold?.body ?? element

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  const entries = () => sections.flatMap((section) => section.entries)
  const hiddenEntries = (): Pick<
    GraphLegendItem<NodeData, EdgeData>,
    'node' | 'edge'
  >[] => [
    ...entries().filter(({ id }) => hidden.has(id)),
    ...sections.flatMap(({ range }) => {
      const limit = range && limits.get(range.id)
      if (!limit) return []
      const [from, to] = limit
      return range.matching(
        (value) =>
          Number.isFinite(value) &&
          ((from !== null && (value as number) < from) ||
            (to !== null && (value as number) > to))
      )
    })
  ]

  /** Reads the options and the graph again. */
  function refresh(viewIsNew = false): void {
    try {
      const graph = engine.snapshot()
      sections = options.sections.map((section, index) =>
        readSection(section, index, graph)
      )
      draw()
      applyFilters(viewIsNew)
    } catch (error) {
      report(error)
    }
  }

  /** A view that is new already went through the filters. */
  function applyFilters(viewIsNew = false): void {
    if (suspended) return
    const off = hiddenEntries()
    // New functions with the same result, as an app writes them inline, must
    // not evaluate the view again.
    const { nodes, edges } = engine.snapshot()
    const next =
      off.length === 0
        ? ''
        : JSON.stringify([
            nodes.flatMap((node) =>
              off.some((entry) => entry.node?.(node)) ? node.key : []
            ),
            edges.flatMap((edge) =>
              off.some((entry) => entry.edge?.(edge)) ? edge.key : []
            )
          ])
    if (viewIsNew) applied = next
    if (next === applied) return
    // The functions of an entry can be newer than the filter.
    let seen: unknown
    let latest = off
    const current = (context: unknown) => {
      if (context !== seen) latest = hiddenEntries()
      seen = context
      return latest
    }
    const filters: GraphViewFilter<NodeData, EdgeData>[] =
      off.length === 0
        ? []
        : [
            {
              id: 'graphspotlight-legend-nodes',
              kind: 'node-filter',
              predicate: (node, context) =>
                !current(context).some((entry) => entry.node?.(node))
            },
            {
              id: 'graphspotlight-legend-edges',
              kind: 'edge-filter',
              predicate: (edge, context) =>
                !current(context).some((entry) => entry.edge?.(edge))
            }
          ]
    const result = setControlFilters(state, owner, filters)
    if (!result.ok) throw result.error
    applied = next
  }

  let highlight: {
    readonly before: Highlight
    readonly written: Highlight
  } | null = null
  /** Highlights the items of an entry, or removes that highlight. */
  function point(
    entry: Pick<
      Entry<NodeData, EdgeData>,
      'id' | 'node' | 'edge' | 'isEdge'
    > | null
  ): void {
    if (!active) return
    const current = engine.getInteractionState()
    // A highlight that something else set in the meantime stays.
    const owned =
      highlight !== null && sameHighlight(highlight.written, current)
    const before = owned ? highlight!.before : current
    if (entry === null || hidden.has(entry.id)) {
      highlight = null
      if (owned) setHighlight(before)
      return
    }
    try {
      const next = itemsOf(entry)
      setHighlight(next)
      highlight = { before, written: next }
    } catch (error) {
      report(error)
    }
  }
  function setHighlight(next: Highlight): void {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: next.highlightedNodeIds,
      highlightedEdgeIds: next.highlightedEdgeIds
    })
  }
  function itemsOf({
    node,
    edge
  }: Pick<Entry<NodeData, EdgeData>, 'node' | 'edge'>): Highlight {
    const { nodes, edges } = engine.snapshot()
    const matches = node ? nodes.filter((item) => node(item)) : []
    const keys = new Set(matches.map(({ key }) => key))
    const lines = edges.filter((item) =>
      edge ? edge(item) : keys.has(item.sourceKey) && keys.has(item.targetKey)
    )
    return {
      highlightedNodeIds: [
        ...matches.map(({ id }) => id),
        // A line without its ends says little.
        ...(edge ? lines.flatMap(({ source, target }) => [source, target]) : [])
      ],
      highlightedEdgeIds: lines.map(({ id }) => id)
    }
  }

  function toggle(entry: Entry<NodeData, EdgeData>): void {
    if (!active) return
    const wasHidden = hidden.has(entry.id)
    if (wasHidden) hidden.delete(entry.id)
    else hidden.add(entry.id)
    try {
      applyFilters()
    } catch (error) {
      if (wasHidden) hidden.add(entry.id)
      else hidden.delete(entry.id)
      report(error)
    }
    paintButtons()
  }

  const buttons = new Map<string, HTMLButtonElement>()
  function draw(): void {
    const theme = engine.getTheme()
    const next = JSON.stringify([
      options.label,
      options.labels,
      theme.backgroundColor,
      theme.edge.stroke,
      theme.label.fill,
      theme.node.fill,
      sections.map((section) => ({
        ...section,
        entries: section.entries.map((entry) => [entry, isActive(entry)])
      }))
    ])
    if (next === drawn) return
    drawn = next
    const focused = [...buttons].find(
      ([, button]) => button === document.activeElement
    )?.[0]
    buttons.clear()
    style(theme)
    body.replaceChildren(
      ...sections.map((section, index) => {
        const group = drawSection(section, theme)
        if (index > 0) group.style.marginTop = '8px'
        return group
      })
    )
    element.style.display = body.childElementCount > 0 ? 'block' : 'none'
    paintButtons()
    fold?.update(options.label ?? 'Legend')
    if (focused !== undefined) buttons.get(focused)?.focus()
  }

  function style(theme: ResolvedTheme): void {
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', options.label ?? 'Legend')
    element.style.cssText =
      'min-height:0;box-sizing:border-box;font:13px/1.3 system-ui,sans-serif;'
    if (hasFrame)
      element.style.cssText +=
        'max-width:240px;overflow:auto;padding:6px;border:1px solid;border-radius:6px;'
    element.style.borderColor = theme.edge.stroke
    element.style.background = theme.backgroundColor
    element.style.color = theme.label.fill
    element.style.colorScheme = renderColorScheme(theme)
  }

  function drawSection(
    section: Section<NodeData, EdgeData>,
    theme: ResolvedTheme
  ): HTMLElement {
    const group = document.createElement('div')
    if (section.title !== undefined) {
      const title = document.createElement('div')
      title.textContent = section.title
      title.style.cssText = 'padding:2px 4px;font-weight:600;'
      group.setAttribute('role', 'group')
      group.setAttribute('aria-label', section.title)
      group.append(title)
    }
    if (section.gradient)
      group.append(drawGradient(section.gradient, section.range, theme))
    for (const entry of section.entries) {
      const row = document.createElement(isActive(entry) ? 'button' : 'div')
      row.style.cssText =
        'display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:24px;margin:0;padding:2px 4px;border:0;border-radius:4px;background:none;color:inherit;font:inherit;text-align:start;'
      const label = document.createElement('span')
      label.textContent = entry.label
      label.style.cssText = 'min-width:0;overflow-wrap:anywhere;'
      row.append(drawSymbol(entry, theme), label)
      if (row instanceof window.HTMLButtonElement) connect(row, entry)
      group.append(row)
    }
    return group
  }

  function connect(
    button: HTMLButtonElement,
    { id }: Entry<NodeData, EdgeData>
  ): void {
    button.type = 'button'
    button.style.cursor = 'pointer'
    buttons.set(id, button)
    // The functions of the entry can be newer than its button.
    const current = () => entries().find((entry) => entry.id === id) ?? null
    let hovered = false
    button.addEventListener('pointerenter', (event) => {
      // A finger has no hover, so nothing would remove the highlight.
      if (event.pointerType === 'touch') return
      hovered = true
      point(current())
    })
    button.addEventListener('pointerleave', () => {
      hovered = false
      point(null)
    })
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) point(current())
    })
    button.addEventListener('blur', () => point(null))
    button.addEventListener('click', () => {
      const entry = current()
      if (!entry) return
      toggle(entry)
      point(hovered || button.matches(':focus-visible') ? entry : null)
    })
  }

  function paintButtons(): void {
    for (const [id, button] of buttons) {
      const isHidden = hidden.has(id)
      button.setAttribute('aria-pressed', String(!isHidden))
      const [symbol, label] = button.children as unknown as [
        SVGElement,
        HTMLElement
      ]
      symbol.style.opacity = isHidden ? '0.35' : '1'
      label.style.textDecoration = isHidden ? 'line-through' : 'none'
    }
  }

  function drawGradient(
    stops: NonNullable<Section<NodeData, EdgeData>['gradient']>,
    range: LegendRange<NodeData, EdgeData> | undefined,
    theme: ResolvedTheme
  ): HTMLElement {
    const box = document.createElement('div')
    box.style.cssText = 'padding:2px 4px;'
    const bar = document.createElement('div')
    bar.style.cssText = 'height:10px;min-width:120px;border-radius:3px;'
    bar.style.background = `linear-gradient(to right, ${stops.map(({ color }) => color).join(', ')})`
    const labels = document.createElement('div')
    labels.style.cssText =
      'display:flex;justify-content:space-between;gap:12px;font-variant-numeric:tabular-nums;'
    const write = (texts: readonly string[]) =>
      labels.replaceChildren(
        ...texts.map((label) => {
          const text = document.createElement('span')
          text.textContent = label
          return text
        })
      )
    const names = stops.map(({ label }) => label)
    write(names)
    if (range)
      box.append(
        drawRange(range, bar, theme, (texts) => write(texts ?? names)),
        labels
      )
    else box.append(bar, labels)
    return box
  }

  /** Handles on the colors. What lies outside of them is hidden. */
  function drawRange(
    range: LegendRange<NodeData, EdgeData>,
    bar: HTMLElement,
    theme: ResolvedTheme,
    write: (limits: readonly string[] | null) => void
  ): HTMLElement {
    const { id, domain, isLog, format } = range
    const [start, end] = domain
    const toValue = (progress: number) =>
      isLog
        ? start * (end / start) ** progress
        : start + progress * (end - start)
    const toProgress = (value: number) =>
      isLog
        ? Math.log(value / start) / Math.log(end / start)
        : (value - start) / (end - start)
    const places = (): [number, number] => {
      const [from, to] = limits.get(id) ?? [null, null]
      return [
        from === null ? 0 : toProgress(from),
        to === null ? 1 : toProgress(to)
      ]
    }
    const move = (from: number, to: number) => {
      point(null)
      const before = limits.get(id)
      if (from <= 0 && to >= 1) limits.delete(id)
      else
        limits.set(id, [
          from <= 0 ? null : toValue(from),
          to >= 1 ? null : toValue(to)
        ])
      try {
        applyFilters()
      } catch (error) {
        if (before) limits.set(id, before)
        else limits.delete(id)
        report(error)
      }
      paint()
    }
    const inside = (progress: number) => Math.min(1, Math.max(0, progress))
    const slider = createSpanSlider(
      document,
      {
        moveFrom: (progress) => {
          const [, to] = places()
          move(Math.min(progress, to), to)
        },
        moveTo: (progress) => {
          const [from] = places()
          move(from, Math.max(from, progress))
        },
        shift: (progress, length) => {
          const from = Math.min(1 - length, inside(progress))
          move(from, from + length)
        }
      },
      false
    )
    for (const [index, input] of [slider.from, slider.to].entries())
      input.addEventListener('keydown', (event) => {
        const steps = keySteps(event)
        if (steps === 0) return
        event.preventDefault()
        const [from, to] = places()
        if (index === 0) move(Math.min(to, inside(from + steps / 100)), to)
        else move(from, Math.max(from, inside(to + steps / 100)))
      })

    // Near the pointer, a twentieth of the colors to each side.
    slider.root.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || slider.isHeld()) return
      const { left, width } = slider.root.getBoundingClientRect()
      const at = (event.clientX - left - INSET) / Math.max(1, width - 2 * INSET)
      const near = Math.round(inside(at) * 40) / 40
      point({
        id: '',
        isEdge: false,
        ...range.matching((value) => {
          if (!Number.isFinite(value)) return false
          // A scale gives values beyond its ends the last color.
          const place = inside(toProgress(value as number))
          return Math.abs(place - near) <= 0.05
        })
      })
    })
    slider.root.addEventListener('pointerleave', () => point(null))

    const root = document.createElement('div')
    root.style.cssText =
      'position:relative;padding-top:13px;margin:-14px 0 -4px;'
    const line = document.createElement('div')
    line.style.cssText = `position:absolute;top:20px;left:${INSET}px;right:${INSET}px;opacity:0.25;`
    line.append(bar)
    const shown = line.cloneNode(true) as HTMLElement
    shown.style.opacity = '1'
    root.append(line, shown, slider.root)
    slider.style(
      true,
      theme.label.fill,
      theme.backgroundColor,
      options.labels?.from ?? 'From',
      options.labels?.to ?? 'To'
    )
    function paint(): void {
      const [from, to] = places()
      const texts = [toValue(from), toValue(to)].map(format)
      slider.paint(from, to, texts[0], texts[1])
      shown.style.clipPath = `inset(0 ${(1 - to) * 100}% 0 ${from * 100}%)`
      write(limits.has(id) ? texts : null)
    }
    paint()
    return root
  }

  function drawSymbol(
    entry: Entry<NodeData, EdgeData>,
    theme: ResolvedTheme
  ): SVGElement {
    const picture = document.createElementNS(SVG, 'svg')
    picture.setAttribute('width', '24')
    picture.setAttribute('height', '24')
    picture.setAttribute('viewBox', '-12 -12 24 24')
    picture.setAttribute('aria-hidden', 'true')
    picture.style.cssText = 'flex:none;'
    if (entry.isEdge) {
      const line = document.createElementNS(SVG, 'path')
      line.setAttribute('d', 'M-11 0H11')
      line.setAttribute('stroke', entry.color ?? theme.edge.stroke)
      line.setAttribute('stroke-width', String(entry.drawnSize))
      if (entry.dashed) line.setAttribute('stroke-dasharray', '5 3')
      picture.append(line)
    } else {
      const circle = document.createElementNS(SVG, 'circle')
      circle.setAttribute('r', String(entry.drawnSize))
      circle.setAttribute('fill', entry.color ?? theme.node.fill)
      picture.append(circle)
    }
    return picture
  }

  /** Layouts must place the hidden items too, or they would jump later. */
  function suspend(): void {
    if (!suspended) {
      suspended = true
      if (applied !== '') setControlFilters(state, owner, [])
      applied = ''
    }
    window.queueMicrotask(resume)
  }
  function resume(): void {
    if (!active || !suspended) return
    if (engine.getDiagnostics().runtime.activeLayouts > 0) return
    suspended = false
    try {
      applyFilters()
    } catch (error) {
      report(error)
    }
  }

  let theme = engine.getTheme()
  const stopEvents = engine.onAnyLifecycle((event) => {
    if (
      event.type === 'layout:completed' ||
      event.type === 'layout:stale' ||
      event.type === 'layout:cancelled' ||
      event.type === 'layout:error'
    )
      window.queueMicrotask(resume)
    else if (event.type === 'engine:destroyed') active = false
    else if (event.type === 'render:after' && engine.getTheme() !== theme) {
      theme = engine.getTheme()
      draw()
    }
  })
  const stopGraph = engine.on('graph:changed', (event) => {
    if (active && event.reason !== 'position:update') refresh(true)
  })

  const removePart = setViewPart(engine, 'legend', {
    read: () => ({ hidden: [...hidden], ranges: Object.fromEntries(limits) }),
    write(next) {
      if (!active) return
      hidden.clear()
      for (const id of next.hidden) hidden.add(id)
      limits.clear()
      for (const [id, range] of Object.entries(next.ranges))
        limits.set(id, range)
      // The handles of a range only read their places when they are made.
      drawn = ''
      refresh()
    }
  })

  const dispose = () => {
    removePart()
    state.suspendFilters.delete(owner)
    stopEvents()
    stopGraph()
    point(null)
    fold?.dispose()
    element.replaceChildren()
    for (const [name, value] of attributes)
      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
    if (!active) return
    active = false
    if (applied !== '') setControlFilters(state, owner, [])
  }
  state.suspendFilters.set(owner, suspend)
  try {
    refresh()
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphLegendOptions<NodeData, EdgeData>) {
      options = next
      if (active) refresh()
    },
    hides: (
      node: GraphNode<NodeData> | null,
      edge: GraphEdge<EdgeData> | null
    ) =>
      active &&
      hiddenEntries().some(
        (entry) =>
          (node !== null && entry.node?.(node)) ||
          (edge !== null && entry.edge?.(edge))
      )
  })
}

/** What the history of the graph keeps of a legend. */
export interface LegendPart {
  readonly hidden: readonly string[]
  readonly ranges: Readonly<Record<string, Limits>>
}

interface Highlight {
  readonly highlightedNodeIds: readonly GraphId[]
  readonly highlightedEdgeIds: readonly GraphId[]
}

function sameHighlight(a: Highlight, b: Highlight): boolean {
  const same = (one: readonly GraphId[], other: readonly GraphId[]) =>
    one.length === other.length && one.every((id, i) => id === other[i])
  return (
    same(a.highlightedNodeIds, b.highlightedNodeIds) &&
    same(a.highlightedEdgeIds, b.highlightedEdgeIds)
  )
}

const isActive = (entry: GraphLegendItem<never, never>) =>
  entry.node !== undefined || entry.edge !== undefined

function readSection<NodeData, EdgeData>(
  section: GraphLegendSection<NodeData, EdgeData>,
  index: number,
  graph: {
    readonly nodes: readonly GraphNode<NodeData>[]
    readonly edges: readonly GraphEdge<EdgeData>[]
  }
): Section<NodeData, EdgeData> {
  const { nodeValue, edgeValue, items = [] } = section
  const legend = section.scale?.legend ?? []
  const values = legend.filter(({ kind }) => kind === 'value')
  const isEdge = edgeValue !== undefined
  const isNumeric = values.some(({ input }) => typeof input === 'number')
  const format =
    section.format ??
    ((value) =>
      value === null
        ? isNumeric
          ? 'No value'
          : 'Other'
        : typeof value === 'number'
          ? value.toLocaleString(undefined, { maximumSignificantDigits: 3 })
          : value)

  const categories = new Set(values.map(({ input }) => input))
  const isMissing = (value: unknown) =>
    isNumeric ? !Number.isFinite(value) : !categories.has(value as string)
  const matching = (test: (value: unknown) => boolean) =>
    edgeValue
      ? { edge: (edge: GraphEdge<EdgeData>) => test(edgeValue(edge)) }
      : nodeValue
        ? { node: (node: GraphNode<NodeData>) => test(nodeValue(node)) }
        : {}
  // Only when something in the graph looks like this.
  const hasMissing = edgeValue
    ? graph.edges.some((edge) => isMissing(edgeValue(edge)))
    : nodeValue
      ? graph.nodes.some((node) => isMissing(nodeValue(node)))
      : false

  const isGradient =
    isNumeric && values.every(({ output }) => typeof output === 'string')
  const shown = legend.filter(({ kind }) =>
    kind === 'missing' ? hasMissing : !isGradient
  )
  const fromScale: Omit<Entry<NodeData, EdgeData>, 'id' | 'drawnSize'>[] =
    shown.map(({ kind, input, output }) => ({
      label: format(input),
      ...(typeof output === 'string' ? { color: output } : { size: output }),
      isEdge,
      ...(kind === 'missing'
        ? matching(isMissing)
        : isNumeric
          ? {}
          : matching((value) => value === input))
    }))
  const all = [
    ...fromScale,
    ...items.map((item) => ({ ...item, isEdge: item.edge !== undefined }))
  ]
  const largest = (edges: boolean) =>
    Math.max(
      0,
      ...all.map((entry) => (entry.isEdge === edges ? (entry.size ?? 0) : 0))
    )
  const nodeZoom = Math.min(1, MAX_RADIUS / largest(false))
  const edgeZoom = Math.min(1, MAX_WIDTH / largest(true))
  const labels = new Map<string, number>()
  return {
    title: section.title,
    ...(isGradient && {
      gradient: values.map(({ input, output }) => ({
        color: String(output),
        label: format(input)
      })),
      ...((nodeValue || edgeValue) &&
        Number(values[0].input) < Number(values.at(-1)!.input) && {
          range: {
            id: `${index}`,
            domain: [Number(values[0].input), Number(values.at(-1)!.input)],
            isLog: isLogScale(values.map(({ input }) => Number(input))),
            format,
            matching
          }
        })
    }),
    entries: all.map((entry) => {
      const count = labels.get(entry.label) ?? 0
      labels.set(entry.label, count + 1)
      return {
        ...entry,
        id: `${index}/${entry.label}/${count}`,
        drawnSize: entry.isEdge
          ? (entry.size ?? DEFAULT_WIDTH) * edgeZoom
          : (entry.size ?? DEFAULT_RADIUS) * nodeZoom
      }
    })
  }
}

/** The entry in the middle tells how a scale spreads its values. */
function isLogScale(inputs: readonly number[]): boolean {
  const [start, middle, end] = inputs
  if (inputs.length !== 3 || !(start > 0)) return false
  const [linear, log] = [(start + end) / 2, Math.sqrt(start * end)]
  return Math.abs(middle - log) < Math.abs(middle - linear)
}
