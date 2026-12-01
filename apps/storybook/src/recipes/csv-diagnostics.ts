import {
  parseCsvGraph,
  parseCsvTable,
  type CsvFailure,
  type CsvGraphInput,
  type CsvGraphResult,
  type CsvIssueCode,
  type CsvValues
} from '@graphspotlight/adapter-csv'

const nodes = {
  text: 'service,label\ngateway,Gateway\norders,Orders',
  columns: { id: 'service', label: 'label' }
}
const columns = {
  id: 'id',
  label: 'name',
  source: 'from',
  target: 'to',
  directed: 'direction'
}

const edgeRecords = {
  'Valid undirected edge': 'request,Order lookup,gateway,orders,no',
  'Invalid direction': 'request,Order lookup,gateway,orders,sometimes',
  'Missing target node': 'request,Order lookup,gateway,missing,yes',
  'Unclosed quotation': 'request,"Order lookup,gateway,orders,yes'
}

export type CsvDiagnosticPreset = keyof typeof edgeRecords
export const csvDiagnosticPresets = Object.keys(
  edgeRecords
) as CsvDiagnosticPreset[]

function diagnostics({ issues, issuesTruncated }: CsvFailure) {
  return {
    issuesTruncated,
    issues: issues.map(
      ({
        code,
        message,
        table,
        line,
        column,
        columnIndex,
        field,
        itemType,
        itemId
      }) => {
        const diagnostic: CsvIssueCode = code
        return {
          diagnostic,
          message,
          table,
          line,
          column,
          columnIndex,
          field,
          itemType,
          itemId
        }
      }
    )
  }
}

export function inspectCsvImport(preset: CsvDiagnosticPreset) {
  const input: CsvGraphInput = {
    nodes,
    edges: {
      text: 'id,name,from,to,direction\n' + edgeRecords[preset],
      columns
    }
  }
  const table = parseCsvTable(input.edges!.text)
  const imported: CsvGraphResult = parseCsvGraph(input)
  if (!imported.ok) return diagnostics(imported)
  return {
    headerLine: table.ok ? table.table.headerLine : undefined,
    edges: imported.graph.edges?.map(
      ({ id, source, target, directed, data }) => {
        const originalColumns: CsvValues | undefined = data
        return { id, source, target, directed, originalColumns }
      }
    )
  }
}
