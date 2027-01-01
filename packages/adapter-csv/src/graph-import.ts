import { createRawGraphFromRecords, GraphError } from '@graphspotlight/core'
import { CsvIssues } from './issues.js'
import { normalizeCsvOptions } from './options.js'
import { parseCsvTable, separatorHint } from './parser.js'
import type {
  CsvGraphInput,
  CsvGraphResult,
  CsvParseOptions,
  CsvRow,
  CsvTable,
  CsvValues
} from './types.js'

type TableName = 'nodes' | 'edges'
type Mapping = Record<string, string | undefined>

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function mapping(
  table: CsvTable,
  columns: unknown,
  required: readonly string[],
  optional: readonly string[],
  kind: TableName,
  issues: CsvIssues
): Mapping {
  const mapped: Mapping = {}
  if (!isObject(columns)) {
    issues.add({
      code: 'CSV_MAPPING',
      message: 'An explicit column mapping is required.',
      table: kind,
      line: table.headerLine,
      field: 'columns'
    })
    return mapped
  }
  const likelyDelimiter =
    table.columns.length === 1
      ? table.columns[0]?.match(/[;\t|]/)?.[0]
      : undefined
  const delimiterHint =
    separatorHint(table.columns) ||
    (likelyDelimiter
      ? ` The header has a single column. If the delimiter is ${JSON.stringify(likelyDelimiter)}, pass { delimiter: ${JSON.stringify(likelyDelimiter)} }.`
      : '')
  for (const field of [...required, ...optional]) {
    const column = columns[field]
    if (column === undefined && optional.includes(field)) continue
    if (typeof column !== 'string' || !column.trim()) {
      issues.add({
        code: 'CSV_MAPPING',
        message: `A nonempty column name is required for ${field}.`,
        table: kind,
        line: table.headerLine,
        field: `columns.${field}`
      })
    } else if (!table.columns.includes(column)) {
      issues.add({
        code: 'CSV_MAPPING',
        message: `Mapped column ${JSON.stringify(column)} is absent from the header.${delimiterHint}`,
        table: kind,
        line: table.headerLine,
        column,
        field: `columns.${field}`
      })
    } else mapped[field] = column
  }
  return mapped
}

function value(row: CsvRow, column: string | undefined): string | undefined {
  return column === undefined ? undefined : row.values[column]
}

/** Spreadsheets append rows that hold separators only. They carry no item. */
function withoutTrailingBlankRows(table: CsvTable): readonly CsvRow[] {
  let end = table.rows.length
  if (table.columns.length > 1)
    while (
      end > 0 &&
      table.columns.every(
        (column) => table.rows[end - 1]!.values[column] === ''
      )
    )
      end -= 1
  return end === table.rows.length ? table.rows : table.rows.slice(0, end)
}

const directions = new Map<string, boolean>([
  ['true', true],
  ['yes', true],
  ['1', true],
  ['directed', true],
  ['false', false],
  ['no', false],
  ['0', false],
  ['undirected', false]
])

/** Blank cells keep core's default; `null` marks an unrecognized value. */
function direction(cell: string | undefined): boolean | undefined | null {
  const text = cell?.trim().toLowerCase()
  if (!text) return undefined
  return directions.get(text) ?? null
}

function optionalId(
  row: CsvRow,
  column: string | undefined
): string | undefined {
  const id = value(row, column)
  return id?.trim() ? id : undefined
}

/** Map explicitly selected columns into one core-validated RawGraph, or return diagnostics without a graph. */
export function parseCsvGraph(
  input: CsvGraphInput,
  options: CsvParseOptions = {}
): CsvGraphResult {
  const normalized = normalizeCsvOptions(options)
  if (!normalized.ok) return normalized
  const issues = new CsvIssues(normalized.options.maxIssues)
  if (!isObject(input) || !isObject(input.nodes)) {
    issues.add({
      code: 'CSV_MAPPING',
      message: 'A node table with text and column mapping is required.',
      field: 'nodes'
    })
    return issues.failure()
  }
  if (input.edges !== undefined && !isObject(input.edges)) {
    issues.add({
      code: 'CSV_MAPPING',
      message: 'Edge input must contain text and column mapping.',
      field: 'edges'
    })
    return issues.failure()
  }
  const nodes = parseCsvTable(input.nodes.text, normalized.options)
  const edges =
    input.edges === undefined
      ? undefined
      : parseCsvTable(input.edges.text, normalized.options)
  if (!nodes.ok) issues.include(nodes, 'nodes')
  if (edges !== undefined && !edges.ok) issues.include(edges, 'edges')
  if (!nodes.ok || (edges !== undefined && !edges.ok)) return issues.failure()
  const nodeMapping = mapping(
    nodes.table,
    input.nodes.columns,
    ['id'],
    ['label'],
    'nodes',
    issues
  )
  const edgeTable = edges?.table
  const edgeMapping =
    edgeTable === undefined
      ? {}
      : mapping(
          edgeTable,
          input.edges?.columns,
          ['source', 'target'],
          ['id', 'label', 'directed'],
          'edges',
          issues
        )
  if (issues.failed) return issues.failure()

  const nodeRows = withoutTrailingBlankRows(nodes.table)
  const edgeRows = edgeTable && withoutTrailingBlankRows(edgeTable)
  const nodeLines = new Map<string, number>()
  for (const row of nodeRows) {
    const id = row.values[nodeMapping.id!]!
    if (!id.trim()) {
      issues.add({
        code: 'INVALID_NODE',
        message: 'Node ID must not be empty or whitespace-only.',
        table: 'nodes',
        line: row.line,
        column: nodeMapping.id,
        field: 'id',
        itemType: 'node',
        itemId: id
      })
      continue
    }
    const firstLine = nodeLines.get(id)
    if (firstLine !== undefined)
      issues.add({
        code: 'DUPLICATE_NODE_ID',
        message: `Node ID ${JSON.stringify(id)} duplicates line ${firstLine}.`,
        table: 'nodes',
        line: row.line,
        column: nodeMapping.id,
        field: 'id',
        itemType: 'node',
        itemId: id
      })
    else nodeLines.set(id, row.line)
  }
  const edgeLines = new Map<string, number>()
  for (const row of edgeRows ?? []) {
    const id = optionalId(row, edgeMapping.id)
    if (id !== undefined) {
      const firstLine = edgeLines.get(id)
      if (firstLine !== undefined)
        issues.add({
          code: 'DUPLICATE_EDGE_ID',
          message: `Edge ID ${JSON.stringify(id)} duplicates line ${firstLine}.`,
          table: 'edges',
          line: row.line,
          column: edgeMapping.id,
          field: 'id',
          itemType: 'edge',
          itemId: id
        })
      else edgeLines.set(id, row.line)
    }
    if (direction(value(row, edgeMapping.directed)) === null)
      issues.add({
        code: 'INVALID_EDGE',
        message: `Direction ${JSON.stringify(value(row, edgeMapping.directed))} is not one of true/false, yes/no, 1/0 or directed/undirected.`,
        table: 'edges',
        line: row.line,
        column: edgeMapping.directed,
        field: 'directed',
        itemType: 'edge',
        ...(id === undefined ? {} : { itemId: id })
      })
    for (const field of ['source', 'target'] as const) {
      const endpoint = row.values[edgeMapping[field]!]!
      if (!endpoint.trim() || !nodeLines.has(endpoint))
        issues.add({
          code:
            field === 'source' ? 'MISSING_EDGE_SOURCE' : 'MISSING_EDGE_TARGET',
          message: endpoint.trim()
            ? `Endpoint ${JSON.stringify(endpoint)} does not identify an imported node.`
            : `Edge ${field} must not be empty or whitespace-only.`,
          table: 'edges',
          line: row.line,
          column: edgeMapping[field],
          field,
          itemType: 'edge',
          ...(id === undefined ? {} : { itemId: id })
        })
    }
  }
  if (issues.failed) return issues.failure()
  try {
    const graph = createRawGraphFromRecords<
      CsvRow,
      CsvRow,
      CsvValues,
      CsvValues
    >({
      nodes: nodeRows,
      node: {
        id: (row) => row.values[nodeMapping.id!]!,
        label: (row) => value(row, nodeMapping.label),
        data: (row) => row.values
      },
      ...(edgeRows === undefined
        ? {}
        : {
            edges: edgeRows,
            edge: {
              id: (row: CsvRow) => optionalId(row, edgeMapping.id),
              source: (row: CsvRow) => row.values[edgeMapping.source!]!,
              target: (row: CsvRow) => row.values[edgeMapping.target!]!,
              label: (row: CsvRow) => value(row, edgeMapping.label),
              directed: (row: CsvRow) =>
                direction(value(row, edgeMapping.directed)) ?? undefined,
              data: (row: CsvRow) => row.values
            }
          })
    })
    return Object.freeze({ ok: true, graph })
  } catch (error) {
    if (!(error instanceof GraphError)) throw error
    for (const issue of error.issues) {
      const kind =
        issue.itemType === 'node'
          ? 'nodes'
          : issue.itemType === 'edge'
            ? 'edges'
            : undefined
      // Generated collision IDs identify a conflict, not an original row to blame.
      const line =
        issue.itemId === undefined ||
        issue.code === 'GENERATED_EDGE_ID_COLLISION'
          ? undefined
          : (kind === 'nodes' ? nodeLines : edgeLines).get(String(issue.itemId))
      const column =
        issue.field === undefined
          ? undefined
          : (kind === 'nodes' ? nodeMapping : edgeMapping)[issue.field]
      issues.add({
        ...issue,
        ...(kind === undefined ? {} : { table: kind }),
        ...(line === undefined ? {} : { line }),
        ...(column === undefined ? {} : { column })
      })
    }
    return issues.failure()
  }
}
