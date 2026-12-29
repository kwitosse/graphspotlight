import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import {
  createCategoricalStyleScale,
  createColorStyleScale,
  createFjordTheme,
  createNumericStyleScale,
  createRadiusStyleScale,
  renderColorScheme
} from '@graphspotlight/renderer'

import { setControlRules } from './control-rules.js'
import { foundAnswer, tellListeners } from './found-answer.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  keepAttributes,
  paintPanel,
  PANEL_STYLE,
  rowHeight
} from './graph-items.js'
import {
  attachLegend,
  type GraphLegendOptions,
  type GraphLegendScale,
  type LegendHandle
} from './graph-legend.js'
import { createTimeFormat } from './timeline-times.js'
import { extentOf, toNumber } from './value-range.js'

/** Nothing stands for an item without a value. */
export type GraphStyleValue =
  string | number | boolean | Date | null | undefined

/** Something in your data that colors or sizes can show. */
export interface GraphStyleField<NodeData = unknown, EdgeData = unknown> {
  /** Name in the menus, such as `Team`. */
  readonly label: string
  /** Names the field in the choice. Defaults to the label. */
  readonly id?: string
  /**
   * The value of a node. Numbers and dates get a scale from one color to
   * another and can also set the size. Everything else gets a color for each
   * value, so return a text for the number of a group.
   */
  readonly nodeValue?: (node: GraphNode<NodeData>) => GraphStyleValue
  /** The value of an edge. The field then colors edges. Give one of the two. */
  readonly edgeValue?: (edge: GraphEdge<EdgeData>) => GraphStyleValue
  /** `log` spreads amounts that range from small to very large. */
  readonly transform?: 'linear' | 'log'
  /** Text in the legend. Null stands for other values or none. */
  readonly formatValue?: (value: string | number | null) => string
}

/** IDs of the fields, or null for the look that the graph has on its own. */
export interface GraphStyleChoice {
  readonly colorBy: string | null
  readonly sizeBy: string | null
}

export interface GraphStylePickerTexts {
  /** Name that screen readers announce. Defaults to `Appearance`. */
  readonly group?: string
  /** Defaults to `Color`. */
  readonly color?: string
  /** Defaults to `Size`. */
  readonly size?: string
  /** Leaves the look as it is. Defaults to `None`. */
  readonly none?: string
  /** Name of the field for the number of edges. Defaults to `Connections`. */
  readonly connections?: string
  /** Name of the first handle at a range of colors. Defaults to `From`. */
  readonly from?: string
  /** Name of the second handle. Defaults to `To`. */
  readonly to?: string
}

export interface GraphStylePickerOptions<
  NodeData = unknown,
  EdgeData = unknown
> {
  readonly fields: readonly GraphStyleField<NodeData, EdgeData>[]
  /** Also offers the number of edges at a node, with the ID `connections`. */
  readonly connections?: boolean
  /** ID of the field that colors show at first. */
  readonly defaultColorBy?: string | null
  /** ID of the field that sizes show at first. */
  readonly defaultSizeBy?: string | null
  /**
   * Colors for the most common values, for example those of a color theme. All
   * other values share a gray. Defaults to six colors that fit the theme.
   */
  readonly colors?: readonly string[]
  /** Colors of the lowest and the highest number, as `#rrggbb`. */
  readonly gradient?: readonly [string, string]
  /** Translate the texts. */
  readonly labels?: GraphStylePickerTexts
  /** A person or `setChoice` chose another field. */
  readonly onChoiceChange?: (choice: GraphStyleChoice) => void
  /** Receives an error of a value function. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphStylePickerHandle<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Removes the control and gives the graph its own look back. */
  (): void
  update(options: GraphStylePickerOptions<NodeData, EdgeData>): void
  getChoice(): GraphStyleChoice
  setChoice(choice: Partial<GraphStyleChoice>): void
}

type Format = (value: string | number | null) => string
/** The middle of two years is a year too, not 2016.5. */
const formatWhole = (format: Format | undefined, numbers: readonly number[]) =>
  format && numbers.length > 0 && numbers.every(Number.isInteger)
    ? (value: string | number | null) =>
        format(typeof value === 'number' ? Math.round(value) : value)
    : format

type Values = ReadonlyMap<string, string | number>
/** A field that is chosen, with its values by the key of the item. */
interface Reading<NodeData, EdgeData> {
  readonly field: GraphStyleField<NodeData, EdgeData>
  readonly isEdge: boolean
  readonly values: Values
  /** The lowest and highest number. Null for categories. */
  readonly domain: readonly [number, number] | null
  readonly format: ((value: string | number | null) => string) | undefined
}
interface Scale extends GraphLegendScale {
  readonly map: (input: unknown) => string | number
}

const CONNECTIONS = 'connections'
const GRADIENTS = {
  light: ['#5595ab', '#00264d'],
  dark: ['#3f7688', '#d2fbff']
} as const
const fieldId = (field: { id?: string; label: string }) =>
  field.id ?? field.label

/**
 * Turns an element into two menus with which people choose what the colors and
 * sizes in the graph show, each with its legend. The rules come after your
 * `styleRules` and only set colors and sizes. Works with every renderer.
 */
export function attachGraphStylePicker<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphStylePickerOptions<NodeData, EdgeData>
): GraphStylePickerHandle<NodeData, EdgeData> {
  return attachPicker(element, engine, initialOptions)
}

/** Whether a style picker of the app shows what an analysis found. */
export const hasStylePicker = (state: object): boolean =>
  pickers.get(state)?.isEmbedded === false

/**
 * An embedded picker has no menus. It shows the answer of an analysis in the
 * panel around it, and makes room for a picker of the app.
 */
export function attachPicker<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphStylePickerOptions<NodeData, EdgeData>,
  isEmbedded = false
): GraphStylePickerHandle<NodeData, EdgeData> {
  const state = engine['state']
  const other = pickers.get(state)
  if (other && !other.isEmbedded)
    throw new Error('This graph already has a style picker.')
  other?.remove()
  type Field = GraphStyleField<NodeData, EdgeData>
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  let options = initialOptions
  let active = true
  let choice: GraphStyleChoice = {
    colorBy: options.defaultColorBy ?? null,
    sizeBy: options.defaultSizeBy ?? null
  }
  const answer = foundAnswer<NodeData, EdgeData>(state)
  /** The answer in the menus, and what people had chosen before it. */
  let answerId: string | null = null
  let before = choice
  /** Values keep their color while the data changes. */
  let assigned = new Map<string, string>()

  const createPart = (choose: (id: string | null) => void) => {
    const row = create(document, 'label')
    const name = create(document, 'span', 'flex:none;min-width:40px;')
    const menu = create(document, 'select')
    row.append(name, menu)
    const legend = create(document, 'div')
    menu.addEventListener('change', () => choose(menu.value || null))
    return {
      row,
      name,
      menu,
      legend,
      offered: '',
      shown: '',
      handle: null as LegendHandle<NodeData, EdgeData> | null
    }
  }
  type Part = ReturnType<typeof createPart>
  const color = createPart((colorBy) => choose({ ...choice, colorBy }))
  const size = createPart((sizeBy) => choose({ ...choice, sizeBy }))
  element.append(color.row, color.legend, size.row, size.legend)

  function report(error: unknown): void {
    if (options.onError) options.onError(error)
    else throw error
  }

  function listFields(): readonly Field[] {
    const own = listOwnFields()
    return answer.field ? [...own, answer.field] : own
  }
  function listOwnFields(): readonly Field[] {
    if (!options.connections) return options.fields
    const counts = new Map<string, number>()
    let isCounted = false
    const count = () => {
      isCounted = true
      for (const { sourceKey, targetKey } of engine.snapshot().edges)
        for (const key of new Set([sourceKey, targetKey]))
          counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return [
      ...options.fields,
      {
        id: CONNECTIONS,
        label: options.labels?.connections ?? 'Connections',
        nodeValue({ key }) {
          if (!isCounted) count()
          return counts.get(key) ?? 0
        }
      }
    ]
  }

  function* valuesOf({ nodeValue, edgeValue }: Field) {
    const { nodes, edges } = engine.snapshot()
    if (nodeValue)
      for (const node of nodes) yield [node.key, nodeValue(node)] as const
    else if (edgeValue)
      for (const edge of edges) yield [edge.key, edgeValue(edge)] as const
  }
  const isPresent = (value: GraphStyleValue) =>
    value !== null && value !== undefined && value !== ''
  /** The first value tells what kind of field it is. */
  function kindOf(field: Field): 'number' | 'category' | null {
    for (const [, value] of valuesOf(field))
      if (isPresent(value))
        return toNumber(value) === null ? 'category' : 'number'
    return null
  }

  function read(field: Field): Reading<NodeData, EdgeData> {
    const isNumeric = kindOf(field) === 'number'
    const isLog = field.transform === 'log'
    const values = new Map<string, string | number>()
    let isDate = false
    for (const [key, value] of valuesOf(field)) {
      if (!isPresent(value)) continue
      if (!isNumeric) {
        values.set(key, String(value))
        continue
      }
      isDate ||= value instanceof Date
      const number = toNumber(value)
      if (number !== null && (!isLog || number > 0)) values.set(key, number)
    }
    const numbers = isNumeric ? ([...values.values()] as number[]) : []
    const domain = extentOf(numbers)
    const formatDate =
      isDate && domain
        ? createTimeFormat(
            {
              moments: numbers,
              dates: true,
              nodes: new Map(),
              edges: new Map(),
              dated: new Set()
            },
            domain
          )
        : null
    return {
      field,
      isEdge: !field.nodeValue && field.edgeValue !== undefined,
      values,
      domain,
      format:
        formatWhole(field.formatValue, numbers) ??
        (formatDate
          ? (value) => (value === null ? 'No value' : formatDate(Number(value)))
          : undefined)
    }
  }

  /** The most common values get a color. Those that have one keep it. */
  function assignColors(values: Values, colors: readonly string[]) {
    const counts = new Map<string, number>()
    for (const value of values.values())
      counts.set(String(value), (counts.get(String(value)) ?? 0) + 1)
    const byName = (a: string, b: string) =>
      a.localeCompare(b, undefined, { numeric: true })
    const free = colors.length - assigned.size
    const added = [...counts.keys()]
      .filter((value) => !assigned.has(value))
      .sort((a, b) => counts.get(b)! - counts.get(a)! || byName(a, b))
      .slice(0, Math.max(0, free))
      .sort(byName)
    for (const value of added)
      assigned.set(value, colors[assigned.size % colors.length])
    return [...assigned.keys()]
      .filter((value) => counts.has(value))
      .sort(byName)
  }

  function createColorScale({
    field,
    values,
    domain
  }: Reading<NodeData, EdgeData>): Scale {
    const theme = engine.getTheme()
    const mode = renderColorScheme(theme)
    const missing = theme.edge.stroke
    if (domain && domain[0] < domain[1])
      return createColorStyleScale({
        domain,
        range: options.gradient ?? GRADIENTS[mode],
        missing,
        transform: field.transform
      })
    const colors = options.colors?.length
      ? options.colors
      : createFjordTheme(mode).colors
    const categories = assignColors(values, colors)
    return createCategoricalStyleScale({
      categories,
      colors: categories.map((value) => assigned.get(value)!),
      missing
    })
  }

  function createSizeScale({
    field,
    isEdge,
    domain
  }: Reading<NodeData, EdgeData>): Scale | null {
    if (!domain || domain[0] === domain[1]) return null
    const { transform } = field
    if (isEdge)
      return createNumericStyleScale({
        domain,
        range: [1, 7],
        missing: 1,
        transform
      })
    const { radius } = engine.getTheme().node
    const smallest = radius * 0.6
    return createRadiusStyleScale({
      domain,
      range: [smallest, radius * 1.8],
      missing: smallest,
      transform
    })
  }

  /** The rules in use, to leave the graph alone when nothing changes. */
  let applied: readonly unknown[] = [0, 0]
  function applyRules(
    parts: readonly {
      readonly reading: Reading<NodeData, EdgeData>
      readonly scale: Scale
      readonly token: 'color' | 'size'
    }[]
  ): void {
    const looks = { nodes: new Map(), edges: new Map() } as Record<
      'nodes' | 'edges',
      Map<string, Record<string, string | number>>
    >
    const { nodes, edges } = engine.snapshot()
    for (const { reading, scale, token } of parts) {
      const { isEdge, values } = reading
      const name = {
        color: isEdge ? 'stroke' : 'fill',
        size: isEdge ? 'strokeWidth' : 'radius'
      }[token]
      const target = looks[isEdge ? 'edges' : 'nodes']
      for (const { key } of isEdge ? edges : nodes)
        target.set(key, {
          ...target.get(key),
          [name]: scale.map(mapped(reading, values.get(key)))
        })
    }
    const next = [looks.nodes, looks.edges].flatMap((items) => [
      items.size,
      ...[...items].flatMap(([key, look]) => [
        key,
        look.fill,
        look.radius,
        look.stroke,
        look.strokeWidth
      ])
    ])
    if (
      next.length === applied.length &&
      next.every((value, index) => value === applied[index])
    )
      return
    // The elements of groups are not in the data and keep their look.
    setControlRules(
      state,
      'look',
      parts.length === 0
        ? null
        : {
            nodes: [
              {
                id: 'graphspotlight-style-picker',
                appearance: ({ key }) => {
                  const node = looks.nodes.get(key)
                  return node && { node }
                }
              }
            ],
            edges: [
              {
                id: 'graphspotlight-style-picker',
                appearance: ({ key }) => {
                  const edge = looks.edges.get(key)
                  return edge && { edge }
                }
              }
            ]
          }
    )
    applied = next
  }
  /** A field with one number has no scale, and that number is a category. */
  const mapped = (
    { domain }: Reading<NodeData, EdgeData>,
    value: string | number | undefined
  ) => (domain && domain[0] === domain[1] ? value && String(value) : value)

  function drawLegend(
    part: Part,
    reading: Reading<NodeData, EdgeData> | null,
    scale: Scale | null
  ): void {
    const shown = reading && scale ? fieldId(reading.field) : ''
    if (part.shown !== shown) {
      part.handle?.()
      part.handle = null
      part.shown = shown
    }
    part.legend.style.display = shown ? 'block' : 'none'
    if (!reading || !scale) return
    const { field, isEdge, values, format } = reading
    const { labels = {} } = options
    const valueOf = ({ key }: { readonly key: string }) =>
      mapped(reading, values.get(key))
    const legend: GraphLegendOptions<NodeData, EdgeData> = {
      label: `${part.name.textContent}: ${field.label}`,
      labels: { from: labels.from, to: labels.to },
      sections: [
        {
          scale,
          format,
          ...(isEdge ? { edgeValue: valueOf } : { nodeValue: valueOf })
        }
      ],
      onError: report
    }
    if (part.handle) part.handle.update(legend)
    else part.handle = attachLegend(part.legend, engine, legend, false)
  }

  function fillMenu(part: Part, fields: readonly Field[], id: string | null) {
    const none = options.labels?.none ?? 'None'
    const offered = JSON.stringify([
      none,
      fields.map((field) => [fieldId(field), field.label])
    ])
    // New entries would close a menu that is open.
    if (part.offered !== offered) {
      part.offered = offered
      part.menu.replaceChildren(
        ...[
          ['', none] as const,
          ...fields.map((field) => [fieldId(field), field.label] as const)
        ].map(([value, text]) => {
          const entry = create(document, 'option', '', text)
          entry.value = value
          return entry
        })
      )
    }
    const isOffered = fields.some((field) => fieldId(field) === id)
    part.menu.value = isOffered ? id! : ''
    part.row.style.display = fields.length > 0 && !isEmbedded ? 'flex' : 'none'
  }

  let styled: unknown
  function style(): void {
    const theme = engine.getTheme()
    styled = theme
    const { labels = {} } = options
    if (!isEmbedded) {
      element.style.cssText = `${PANEL_STYLE}display:block;width:200px;max-width:100%;min-height:0;padding:6px;overflow:auto;`
      paintPanel(element, theme)
      element.setAttribute('role', 'group')
      element.setAttribute('aria-label', labels.group ?? 'Appearance')
    }
    const height = rowHeight()
    for (const part of [color, size]) {
      const { display } = part.row.style
      part.row.style.cssText = `display:${display};align-items:center;gap:8px;padding:2px 4px;font-weight:600;`
      part.menu.style.cssText = `flex:1;min-width:0;height:${height - 2}px;box-sizing:border-box;margin:0;padding:0 4px;border:1px solid ${theme.edge.stroke};border-radius:4px;background:${theme.backgroundColor};color:inherit;font:inherit;font-weight:400;font-size:${height > 40 ? 16 : 13}px;cursor:pointer;`
    }
    color.name.textContent = labels.color ?? 'Color'
    size.name.textContent = labels.size ?? 'Size'
  }

  function refresh(): void {
    if (!active) return
    try {
      style()
      const fields = listFields()
      const kinds = new Map(fields.map((field) => [field, kindOf(field)]))
      const colorFields = fields.filter((field) => kinds.get(field) !== null)
      const sizeFields = fields.filter((field) => kinds.get(field) === 'number')
      fillMenu(color, colorFields, choice.colorBy)
      fillMenu(size, sizeFields, choice.sizeBy)
      const find = (from: readonly Field[], id: string | null) => {
        const field = from.find((candidate) => fieldId(candidate) === id)
        return field ? read(field) : null
      }
      const colorReading = find(colorFields, choice.colorBy)
      const sizeReading = find(sizeFields, choice.sizeBy)
      const colorScale = colorReading && createColorScale(colorReading)
      const sizeScale = sizeReading && createSizeScale(sizeReading)
      applyRules([
        ...(colorReading && colorScale
          ? [
              {
                reading: colorReading,
                scale: colorScale,
                token: 'color' as const
              }
            ]
          : []),
        ...(sizeReading && sizeScale
          ? [{ reading: sizeReading, scale: sizeScale, token: 'size' as const }]
          : [])
      ])
      drawLegend(color, colorReading, colorScale)
      // The colors already say what an answer means, in less space.
      drawLegend(size, isEmbedded ? null : sizeReading, sizeScale)
    } catch (error) {
      report(error)
    }
  }

  /** Shows a new answer, and what people had chosen when it goes away. */
  function takeAnswer(): void {
    const { field } = answer
    const id = field && fieldId(field)
    if (id === answerId) return refresh()
    const isMine = (chosen: string | null) =>
      answerId !== null && chosen === answerId
    before = {
      colorBy: isMine(choice.colorBy) ? before.colorBy : choice.colorBy,
      sizeBy: isMine(choice.sizeBy) ? before.sizeBy : choice.sizeBy
    }
    answerId = id
    const isNumeric = field !== null && kindOf(field) === 'number'
    choose({
      // Sizes are enough for numbers when colors already show something.
      colorBy:
        id !== null && (!isNumeric || before.colorBy === null)
          ? id
          : before.colorBy,
      sizeBy: isNumeric ? id : before.sizeBy
    })
  }
  answer.listeners.add(takeAnswer)
  answer.hides = (node, edge) =>
    answerId !== null &&
    [color, size].some(
      (part) => part.shown === answerId && part.handle?.hides(node, edge)
    )

  function choose(next: GraphStyleChoice): void {
    if (!active) return
    if (next.colorBy === choice.colorBy && next.sizeBy === choice.sizeBy)
      // The menus can still offer something else.
      return refresh()
    if (next.colorBy !== choice.colorBy) assigned = new Map()
    choice = next
    refresh()
    options.onChoiceChange?.(choice)
  }

  const stopEvents = engine.onAnyLifecycle((event) => {
    if (event.type === 'engine:destroyed') active = false
    else if (event.type === 'render:after' && engine.getTheme() !== styled) {
      // The colors of the other mode replace the old ones.
      assigned = new Map()
      refresh()
    }
  })
  const stopGraph = engine.on('graph:changed', (event) => {
    if (event.reason !== 'position:update') refresh()
  })

  const dispose = () => {
    if (pickers.get(state)?.remove !== dispose) return
    pickers.delete(state)
    answer.listeners.delete(takeAnswer)
    answer.hides = null
    stopEvents()
    stopGraph()
    for (const part of [color, size]) {
      part.handle?.()
      part.row.remove()
      part.legend.remove()
    }
    restore()
    if (!active) return
    active = false
    setControlRules(state, 'look', null)
    // An analysis then shows its answer itself.
    if (!isEmbedded) tellListeners(answer)
  }
  pickers.set(state, { isEmbedded, remove: dispose })
  try {
    if (answer.field) takeAnswer()
    else refresh()
    if (!isEmbedded) tellListeners(answer)
  } catch (error) {
    dispose()
    throw error
  }

  return Object.assign(dispose, {
    update(next: GraphStylePickerOptions<NodeData, EdgeData>) {
      const previous = options
      options = next
      if (
        previous.fields !== next.fields ||
        previous.connections !== next.connections ||
        previous.labels !== next.labels ||
        String(previous.colors) !== String(next.colors) ||
        String(previous.gradient) !== String(next.gradient)
      ) {
        if (String(previous.colors) !== String(next.colors))
          assigned = new Map()
        refresh()
      }
    },
    getChoice: () => choice,
    setChoice: (next: Partial<GraphStyleChoice>) =>
      choose({ ...choice, ...next })
  })
}

/** Two of them would set the same colors. */
const pickers = new WeakMap<
  object,
  { readonly isEmbedded: boolean; remove(): void }
>()
