import {
  createGraphStore,
  GraphError,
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
  for (const node of nodes) {
    if (!String(node.id).trim()) {
      issues.add({
        code: 'INVALID_NODE',
        message: 'CSV node ID must not be empty or whitespace-only.',
        table: 'nodes',
        itemType: 'node',
        itemId: node.id,
        field: 'id'
      })
    }
  }
  for (const edge of edges) {
    if (!String(edge.id).trim()) {
      issues.add({
        code: 'INVALID_EDGE',
        message: 'CSV edge ID must not be empty or whitespace-only.',
        table: 'edges',
        itemType: 'edge',
        itemId: edge.id,
        field: 'id'
      })
    }
  }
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
          ...nodes.map((node) => row([String(node.id), node.label ?? '']))
        ].join('\r\n') + '\r\n'
    },
    edges: {
      columns: edgeColumns,
      text:
        [
          row(Object.values(edgeColumns)),
          ...edges.map((edge) =>
            row([
              String(edge.id),
              String(edge.source),
              String(edge.target),
              String(edge.directed),
              edge.label ?? ''
            ])
          )
        ].join('\r\n') + '\r\n'
    }
  }
}

function encodeCell(
  value: string,
  delimiter: string,
  spreadsheetSafe: boolean
): string {
  // Quoting protects the CSV structure. The apostrophe protects text cells
  // from spreadsheet formula interpretation when the caller opts in.
  const cell =
    spreadsheetSafe && /^(?:[\t\r\n]|\s*[=+@\-＝＋＠－])/u.test(value)
      ? "'" + value
      : value
  return cell.includes(delimiter) || /["\r\n]/.test(cell)
    ? '"' + cell.replaceAll('"', '""') + '"'
    : cell
}
