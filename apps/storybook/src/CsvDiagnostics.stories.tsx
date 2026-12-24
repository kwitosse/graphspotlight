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
  title: 'Editing, import and export/CSV',
  id: 'csv-diagnostics',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectImport = {
  name: 'Import edges from CSV',
  render: function CsvDiagnostics() {
    const [preset, setPreset] = useState<CsvDiagnosticPreset>(
      'Valid undirected edge'
    )
    const result = inspectCsvImport(preset)
    return (
      <Chrome>
        <h1>Import edges from CSV</h1>
        <p>
          Edit the CSV to compare a successful import with a syntax error and an
          invalid connection.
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
  name: 'Set CSV separators and limits',
  render: function CsvTableOptions() {
    const [preset, setPreset] = useState<CsvTablePreset>('Delimiter')
    const result = inspectCsvTableOptions(preset)
    return (
      <Chrome>
        <h1>Set CSV separators and limits</h1>
        <p>
          Switch between options to read a file separated by semicolons, or to
          limit its rows, columns, size and number of error messages.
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
