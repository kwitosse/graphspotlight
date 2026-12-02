import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  csvDiagnosticPresets,
  inspectCsvImport,
  type CsvDiagnosticPreset
} from './recipes/csv-diagnostics'
import source from './recipes/csv-diagnostics?raw'
import {
  csvTablePresets,
  inspectCsvTableOptions,
  type CsvTablePreset
} from './recipes/csv-table-options'
import tableSource from './recipes/csv-table-options?raw'

export default {
  title: 'Import, export and integrate/Import data',
  id: 'csv-diagnostics'
}

export const InspectImport = {
  name: 'Inspect CSV edge import and diagnostics',
  render: function CsvDiagnostics() {
    const [preset, setPreset] = useState<CsvDiagnosticPreset>(
      'Valid undirected edge'
    )
    const result = inspectCsvImport(preset)
    return (
      <Chrome>
        <h1>Inspect CSV edge import and diagnostics</h1>
        <p>
          Change the edge record to compare successful import, row syntax and
          graph validation.
        </p>
        <label>
          Sample edge{' '}
          <select
            value={preset}
            onChange={(event) =>
              setPreset(event.target.value as CsvDiagnosticPreset)
            }
          >
            {csvDiagnosticPresets.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}

export const TableOptions = {
  name: 'Compare CSV delimiter and parser limits',
  render: function CsvTableOptions() {
    const [preset, setPreset] = useState<CsvTablePreset>('Delimiter')
    const result = inspectCsvTableOptions(preset)
    return (
      <Chrome>
        <h1>Compare CSV delimiter and parser limits</h1>
        <p>
          Switch options to compare a semicolon-delimited record with row,
          column, input and diagnostic budgets.
        </p>
        <label>
          Table case{' '}
          <select
            value={preset}
            onChange={(event) =>
              setPreset(event.target.value as CsvTablePreset)
            }
          >
            {csvTablePresets.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={tableSource} />
      </Chrome>
    )
  }
}
