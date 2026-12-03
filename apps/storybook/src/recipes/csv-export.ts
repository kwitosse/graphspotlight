import {
  parseCsvGraph,
  serializeCsvGraph,
  type CsvGraphExportOptions,
  type CsvGraphExportResult
} from '@graphspotlight/adapter-csv'
import type { RawGraph } from '@graphspotlight/core'

const source: RawGraph = {
  nodes: [
    { id: '001', label: 'Gateway' },
    { id: '002', label: '=Orders' },
    { id: '003', label: 'Archive' }
  ],
  edges: [
    { id: 'request', source: '001', target: '002' },
    { id: 'backup', source: '002', target: '003', directed: false }
  ]
}

export function visibleCsvGraph(hideArchive: boolean): RawGraph {
  const nodes = source.nodes.filter(({ id }) => !hideArchive || id !== '003')
  const ids = new Set(nodes.map(({ id }) => id))
  return {
    nodes,
    edges: source.edges?.filter(
      (edge) => ids.has(edge.source) && ids.has(edge.target)
    )
  }
}

export function exportCsvSelection(
  scope: 'source' | 'visible',
  hideArchive: boolean,
  options: CsvGraphExportOptions = {}
) {
  const graph = scope === 'source' ? source : visibleCsvGraph(hideArchive)
  const { delimiter, spreadsheetSafe } = options
  const tables: CsvGraphExportResult = serializeCsvGraph(graph, {
    delimiter,
    spreadsheetSafe
  })
  if (!tables.ok) return tables
  const { ok, nodes, edges } = tables
  const imported = parseCsvGraph({ nodes, edges }, { delimiter })
  if (!imported.ok) return imported
  return { ok, nodes, edges, graph: imported.graph }
}
