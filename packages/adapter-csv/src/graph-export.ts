import {
  createGraphStore,
  GraphError,
  type GraphEdge,
  type GraphId,
  type GraphNode,
  type RawGraph
} from '@graphspotlight/core'
import { CsvIssues } from './issues.js'
import { normalizeCsvOptions } from './options.js'
import type { CsvGraphExportOptions, CsvGraphExportResult } from './types.js'

const nodeColumns = Object.freeze({ id: 'id', label: 'label' })
const edgeColumns = Object.freeze({
  id: 'id',
  source: 'source',
  target: 'target',
  directed: 'directed',
  label: 'label'
})

/** Serialize the caller's chosen graph as separate, ordered node and edge tables. */
export function serializeCsvGraph(
  graph: RawGraph,
  options: CsvGraphExportOptions = {}
): CsvGraphExportResult {
  const normalized = normalizeCsvOptions(options)
  if (!normalized.ok) return normalized
  const { delimiter, maxIssues } = normalized.options
  const issues = new CsvIssues(maxIssues)
  const { spreadsheetSafe = false } = options
  if (typeof spreadsheetSafe !== 'boolean') {
    issues.add({
      code: 'CSV_OPTIONS',
      message: 'spreadsheetSafe must be a boolean.',
      field: 'spreadsheetSafe'
    })
    return issues.failure()
  }
  for (const name of ['nodeFields', 'edgeFields'] as const) {
    const fields: unknown = options[name]
    if (
      fields !== undefined &&
      fields !== 'all' &&
      !(
        Array.isArray(fields) &&
        fields.every((field) => typeof field === 'string')
      )
    )
      issues.add({
        code: 'CSV_OPTIONS',
        message: `${name} must be 'all' or a list of field names.`,
        field: name
      })
  }
  if (issues.failed) return issues.failure()

  const store = createGraphStore()
  try {
    store.loadGraph(graph)
  } catch (error) {
    if (!(error instanceof GraphError)) throw error
    for (const issue of error.issues) {
      const table =
        issue.itemType === 'node'
          ? 'nodes'
          : issue.itemType === 'edge'
            ? 'edges'
            : undefined
      issues.add({ ...issue, ...(table === undefined ? {} : { table }) })
    }
    return issues.failure()
  }

  const nodes = store.getNodes()
  const edges = store.getEdges()
  validateExportIds(nodes, 'node', spreadsheetSafe, issues)
  validateExportIds(edges, 'edge', spreadsheetSafe, issues)
  if (issues.failed) return issues.failure()

  const encode = (cell: string, protect = spreadsheetSafe) =>
    encodeCell(cell, delimiter, protect)
  const nodeTable = writeTable('node', nodeColumns, nodes, options.nodeFields)
  const edgeTable = writeTable('edge', edgeColumns, edges, options.edgeFields)
  if (issues.failed) return issues.failure()
  return {
    ok: true,
    nodes: { columns: nodeColumns, text: nodeTable.text },
    edges: { columns: edgeColumns, text: edgeTable.text },
    omittedFields: { nodes: nodeTable.omitted, edges: edgeTable.omitted }
  }

  function writeTable<Item extends GraphNode | GraphEdge>(
    itemType: 'node' | 'edge',
    columns: Readonly<Record<string, string>>,
    items: readonly Item[],
    wanted: CsvGraphExportOptions['nodeFields'] = []
  ) {
    const records = items.map(({ data }) => fieldsOf(data))
    const names = new Set(records.flatMap((record) => Object.keys(record)))
    // A column of the table keeps its name, also after spreadsheet protection.
    const headers = new Set(Object.values(columns))
    const fields = [...new Set(wanted === 'all' ? names : wanted)].filter(
      (name) => {
        const header = spreadsheetSafe ? protectSpreadsheetCell(name) : name
        if (!name.trim() || headers.has(header)) return false
        headers.add(header)
        return true
      }
    )
    const written = new Set(fields)
    const omitted = [...names].filter(
      (name) =>
        !written.has(name) &&
        items.some((item, index) => {
          const value = fieldOf(records[index]!, name)
          return (
            value !== undefined &&
            !(
              Object.hasOwn(columns, name) &&
              textOf(value) === cellOf(item, name)
            )
          )
        })
    )
    if (items.some(({ data }) => data != null && !isRecord(data)))
      omitted.push('data')

    const lines = [
      [...Object.keys(columns), ...fields].map((name) => encode(name))
    ]
    items.forEach((item, index) => {
      const cells = Object.keys(columns).map((name) =>
        encode(cellOf(item, name))
      )
      for (const field of fields) {
        const value = fieldOf(records[index]!, field)
        const cell = textOf(value)
        if (cell === undefined)
          issues.add({
            code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
            message: `CSV has no text for the field ${JSON.stringify(field)} of ${itemType} ${JSON.stringify(item.id)}. Leave the field out or convert it.`,
            table: itemType === 'node' ? 'nodes' : 'edges',
            itemType,
            itemId: item.id,
            field
          })
        // A number is never a formula. An apostrophe would make it a text.
        else
          cells.push(
            encode(
              cell,
              spreadsheetSafe && !/^(number|bigint)$/.test(typeof value)
            )
          )
      }
      lines.push(cells)
    })
    return {
      text: lines.map((cells) => cells.join(delimiter) + '\r\n').join(''),
      omitted
    }
  }
}

/** The text of a built-in column. */
function cellOf(item: GraphNode | GraphEdge, column: string): string {
  if (column === 'id') return item.key
  if (column === 'label') return item.label ?? ''
  const edge = item as GraphEdge
  if (column === 'directed') return String(edge.directed)
  return column === 'source' ? edge.sourceKey : edge.targetKey
}

function isRecord(data: unknown): data is Readonly<Record<string, unknown>> {
  return (
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data) &&
    !(data instanceof Date)
  )
}
const fieldsOf = (data: unknown) => (isRecord(data) ? data : {})
const fieldOf = (record: Readonly<Record<string, unknown>>, name: string) =>
  Object.hasOwn(record, name) ? record[name] : undefined

/** Undefined for a value that has no text, such as a function. */
function textOf(value: unknown): string | undefined {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'function' || typeof value === 'symbol') return undefined
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? '' : value.toISOString()
  if (typeof value !== 'object') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return undefined
  }
}

function validateExportIds(
  records: readonly { id: GraphId; key: string }[],
  itemType: 'node' | 'edge',
  spreadsheetSafe: boolean,
  issues: CsvIssues
): void {
  const table = itemType === 'node' ? 'nodes' : 'edges'
  const transformedIds = spreadsheetSafe
    ? new Map<string, GraphId>()
    : undefined
  for (const { id, key } of records) {
    if (!key.trim()) {
      issues.add({
        code: itemType === 'node' ? 'INVALID_NODE' : 'INVALID_EDGE',
        message: `CSV ${itemType} ID must not be empty or whitespace-only.`,
        table,
        itemType,
        itemId: id,
        field: 'id'
      })
      continue
    }
    if (!transformedIds) continue
    const transformed = protectSpreadsheetCell(key)
    const previous = transformedIds.get(transformed)
    if (previous === undefined) {
      transformedIds.set(transformed, id)
      continue
    }
    issues.add({
      code: itemType === 'node' ? 'DUPLICATE_NODE_ID' : 'DUPLICATE_EDGE_ID',
      message: `Spreadsheet protection gives ${itemType} IDs ${JSON.stringify(previous)} and ${JSON.stringify(id)} the same CSV value ${JSON.stringify(transformed)}.`,
      table,
      itemType,
      itemId: id,
      field: 'id'
    })
  }
}

function protectSpreadsheetCell(value: string): string {
  return /^(?:[\t\r\n]|\s*[=+@\-\uFF1D\uFF0B\uFF20\uFF0D])/u.test(value)
    ? "'" + value
    : value
}

function encodeCell(
  value: string,
  delimiter: string,
  spreadsheetSafe: boolean
): string {
  // Quoting protects the CSV structure. The apostrophe protects text cells
  // from spreadsheet formula interpretation when the caller opts in.
  const cell = spreadsheetSafe ? protectSpreadsheetCell(value) : value
  return cell.includes(delimiter) || /["\r\n]/.test(cell)
    ? '"' + cell.replaceAll('"', '""') + '"'
    : cell
}
