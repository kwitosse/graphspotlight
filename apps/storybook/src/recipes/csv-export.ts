import {
  parseCsvGraph,
  serializeCsvGraph,
  type CsvGraphExportOptions,
  type CsvGraphExportResult
} from '@graphspotlight/adapter-csv'
import {
  createGraphStore,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'

const source = createGraphStore({
  nodes: [
    { id: 42, label: 'Gateway' },
    { id: '001', label: '=Orders' },
    { id: '003', label: 'Archive' }
  ],
  edges: [
    { id: 'backup', source: '003', target: 42, directed: false },
    { source: '42', target: '001' },
    { source: 42, target: '001', directed: false }
  ]
}).snapshot()

export function visibleCsvGraph(hideArchive: boolean): RawGraph {
  const nodes = source.nodes.filter(({ key }) => !hideArchive || key !== '003')
  const keys = new Set(nodes.map(({ key }) => key))
  const edges = source.edges.filter(
    ({ sourceKey, targetKey }) => keys.has(sourceKey) && keys.has(targetKey)
  )
  return snapshotToRawGraph({ ...source, nodes, edges })
}

export function exportCsvSelection(
  scope: 'source' | 'visible',
  hideArchive: boolean,
  options: CsvGraphExportOptions = {}
) {
  const graph =
    scope === 'source'
      ? snapshotToRawGraph(source)
      : visibleCsvGraph(hideArchive)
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
