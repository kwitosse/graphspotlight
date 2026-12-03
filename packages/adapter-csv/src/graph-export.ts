import {
  createGraphStore,
  GraphError,
  type GraphId,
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

  const row = (cells: string[]) =>
    cells
      .map((cell) => encodeCell(cell, delimiter, spreadsheetSafe))
      .join(delimiter)

  return {
    ok: true,
    nodes: {
      columns: nodeColumns,
      text:
        [
          row(Object.values(nodeColumns)),
          ...nodes.map((node) => row([node.key, node.label ?? '']))
        ].join('\r\n') + '\r\n'
    },
    edges: {
      columns: edgeColumns,
      text:
        [
          row(Object.values(edgeColumns)),
          ...edges.map((edge) =>
            row([
              edge.key,
              edge.sourceKey,
              edge.targetKey,
              String(edge.directed),
              edge.label ?? ''
            ])
          )
        ].join('\r\n') + '\r\n'
    }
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
  return /^(?:[\t\r\n]|\s*[=+@\-＝＋＠－])/u.test(value) ? "'" + value : value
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
