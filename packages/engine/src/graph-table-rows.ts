import type { GraphEdge, GraphNode } from '@graphspotlight/core'

import { fieldName, nodeName } from './graph-items.js'

type SingleValue = string | number | boolean | Date
/** What a column reads from an item. Nothing leaves the cell empty. */
export type GraphTableValue =
  SingleValue | readonly SingleValue[] | null | undefined

interface GraphTableColumnBase {
  /** Heading of the column, such as `Team`. */
  readonly label: string
  /** Names the column in `defaultSort`. Defaults to the label. */
  readonly id?: string
  /** Width in pixels. Defaults to a width that fits most rows. */
  readonly width?: number
}

export interface GraphTableNodeColumn<
  NodeData = unknown
> extends GraphTableColumnBase {
  /** Sorts the rows and goes into copies. */
  readonly value: (node: GraphNode<NodeData>) => GraphTableValue
  /** What the cell shows, such as `12 ms`. Defaults to the value. */
  readonly text?: (node: GraphNode<NodeData>) => string
}

export interface GraphTableEdgeColumn<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphTableColumnBase {
  /** Sorts the rows and goes into copies. */
  readonly value: (
    edge: GraphEdge<EdgeData>,
    source: GraphNode<NodeData>,
    target: GraphNode<NodeData>
  ) => GraphTableValue
  /** What the cell shows, such as `12 ms`. Defaults to the value. */
  readonly text?: (
    edge: GraphEdge<EdgeData>,
    source: GraphNode<NodeData>,
    target: GraphNode<NodeData>
  ) => string
}

export interface GraphTableSort {
  /** ID of the column, or its label. */
  readonly column: string
  /** Defaults to `ascending`. Empty cells are last either way. */
  readonly direction?: 'ascending' | 'descending'
}

/** One table reads nodes, the other edges with both ends. */
export type TableItem<N, E> = [
  record: GraphNode<N> | GraphEdge<E>,
  source?: GraphNode<N>,
  target?: GraphNode<N>
]

export interface TableColumn<N, E> extends GraphTableColumnBase {
  readonly value: (...item: TableItem<N, E>) => GraphTableValue
  readonly text?: (...item: TableItem<N, E>) => string
}

export interface TableRow<N, E> {
  readonly key: string
  readonly item: TableItem<N, E>
  readonly values: readonly GraphTableValue[]
}

export const columnId = ({ id, label }: GraphTableColumnBase) => id ?? label

const isEmpty = (value: GraphTableValue) =>
  value === null ||
  value === undefined ||
  value === '' ||
  Number.isNaN(value instanceof Date ? value.getTime() : value) ||
  (Array.isArray(value) && value.length === 0)

/** Dates read the same everywhere, and sort as text. */
export function valueText(value: GraphTableValue): string {
  if (isEmpty(value)) return ''
  if (Array.isArray(value)) return value.map(valueText).join(', ')
  if (!(value instanceof Date)) return String(value)
  const text = value.toISOString()
  return text.endsWith('T00:00:00.000Z')
    ? text.slice(0, 10)
    : text.replace('T', ' ').replace(/(:00)?\.000Z$/, '')
}

export const cellText = <N, E>(
  { text }: TableColumn<N, E>,
  { item, values }: TableRow<N, E>,
  index: number
): string => (text ? text(...item) : valueText(values[index]))

const isSingle = (value: unknown): value is SingleValue =>
  value instanceof Date || /^(string|number|boolean)$/.test(typeof value)

/** The texts, numbers and dates in `data`, after the name of the item. */
export function columnsOf<N, E>(
  items: readonly TableItem<N, E>[],
  names: readonly TableColumn<N, E>[]
): readonly TableColumn<N, E>[] {
  /** Fields by whether they say more than the name of the item. */
  const fields = new Map<string, boolean>()
  const own = names[0]!
  for (const item of items) {
    const { data } = item[0]
    if (typeof data !== 'object' || data === null) continue
    const name = own.value(...item)
    for (const [field, value] of Object.entries(data)) {
      if (fields.get(field)) continue
      if (Array.isArray(value) ? value.some(isSingle) : isSingle(value))
        fields.set(field, value !== name)
    }
  }
  return [
    ...names.filter(
      ({ value }, index) =>
        index === 0 || items.some((item) => !isEmpty(value(...item)))
    ),
    ...[...fields]
      .filter(([, saysMore]) => saysMore)
      .map(([field]) => ({
        id: field,
        label: fieldName(field),
        value: ({ data }: GraphNode<N> | GraphEdge<E>) => {
          const value = (data as Record<string, unknown> | null | undefined)?.[
            field
          ]
          if (Array.isArray(value)) return value.filter(isSingle)
          return isSingle(value) ? value : null
        }
      }))
  ]
}

export const nodeNames = <N, E>(name: string): readonly TableColumn<N, E>[] => [
  { id: 'name', label: name, value: (node) => nodeName(node as GraphNode) }
]
export const edgeNames = <N, E>(
  from: string,
  to: string,
  label: string
): readonly TableColumn<N, E>[] => [
  { id: 'from', label: from, value: (_edge, source) => nodeName(source!) },
  { id: 'to', label: to, value: (_edge, _source, target) => nodeName(target!) },
  { id: 'label', label, value: (edge) => edge.label }
]

/** Numbers come first, then dates, then text. */
const rank = (value: GraphTableValue) =>
  typeof value === 'number' ? 0 : value instanceof Date ? 1 : 2

/** The places of the rows in the order of one column. Equal rows keep theirs. */
export function sortRows<N, E>(
  rows: readonly TableRow<N, E>[],
  column: number,
  descending: boolean
): readonly number[] {
  const order: number[] = []
  const empty: number[] = []
  const keys = rows.map(({ values }, index) => {
    const value = values[column]
    ;(isEmpty(value) ? empty : order).push(index)
    const kind = rank(value)
    return kind < 2 ? Number(value) : valueText(value)
  })
  const kinds = rows.map(({ values }) => rank(values[column]))
  const { compare } = new Intl.Collator(undefined, { numeric: true })
  const sign = descending ? -1 : 1
  order.sort(
    (a, b) =>
      sign *
        (kinds[a]! - kinds[b]! ||
          (kinds[a]! < 2
            ? (keys[a] as number) - (keys[b] as number)
            : compare(keys[a] as string, keys[b] as string))) || a - b
  )
  return order.concat(empty)
}

/**
 * The rows as text for a file or a spreadsheet. A text that a spreadsheet would
 * run as a formula gets an apostrophe in front.
 */
export function tableText<N, E>(
  columns: readonly TableColumn<N, E>[],
  rows: readonly TableRow<N, E>[],
  separator: ',' | '\t'
): string {
  const encode = (value: GraphTableValue) => {
    let text = valueText(value)
    if (
      typeof value !== 'number' &&
      /^\s*[=+@\-\uFF1D\uFF0B\uFF20\uFF0D]|^[\t\r\n]/.test(text)
    )
      text = `'${text}`
    return text.includes(separator) || /["\r\n]/.test(text)
      ? `"${text.replaceAll('"', '""')}"`
      : text
  }
  return [columns.map(({ label }) => label), ...rows.map((row) => row.values)]
    .map((cells) => `${cells.map(encode).join(separator)}\r\n`)
    .join('')
}
