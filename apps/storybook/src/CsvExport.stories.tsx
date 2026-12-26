import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  describeOmitted,
  exportCsvSelection,
  visibleCsvGraph
} from './recipes/csv-export'
import source from './recipes/csv-export?raw'

export default {
  title: 'Editing, import and export/CSV',
  id: 'csv-export',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ExportTables = {
  name: 'Export a graph to CSV',
  render: function CsvExport() {
    const [hideArchive, setHideArchive] = useState(false)
    const [result, setResult] =
      useState<ReturnType<typeof exportCsvSelection>>()
    const edgeCount = result?.ok ? (result.graph.edges?.length ?? 0) : 0
    return (
      <Chrome>
        <h1>Export a graph to CSV</h1>
        <form
          onChange={() => setResult(undefined)}
          onSubmit={(event) => {
            event.preventDefault()
            const fields = new FormData(event.currentTarget)
            const scope = fields.get('scope')
            if (scope !== 'source' && scope !== 'visible') return
            setResult(
              exportCsvSelection(scope, hideArchive, {
                delimiter: fields.get('separator') === ';' ? ';' : ',',
                spreadsheetSafe: fields.has('spreadsheetSafe'),
                ...(fields.get('fields') === 'all' && {
                  nodeFields: 'all',
                  edgeFields: 'all'
                }),
                ...(fields.get('fields') === 'team' && {
                  nodeFields: ['team']
                })
              })
            )
          }}
        >
          <label>
            <input
              type="checkbox"
              checked={hideArchive}
              onChange={(event) => setHideArchive(event.target.checked)}
            />{' '}
            Hide Archive
          </label>
          <p>
            Visible services:{' '}
            {visibleCsvGraph(hideArchive)
              .nodes.map(({ label }) => label)
              .join(', ')}
          </p>
          <label>
            Export scope{' '}
            <select name="scope" required defaultValue="">
              <option value="" disabled>
                Choose a graph
              </option>
              <option value="source">Source graph</option>
              <option value="visible">Visible graph</option>
            </select>
          </label>
          <label>
            Delimiter{' '}
            <select name="separator">
              <option value=",">Comma</option>
              <option value=";">Semicolon</option>
            </select>
          </label>
          <label>
            Data columns{' '}
            <select name="fields">
              <option value="">None</option>
              <option value="team">Only the team</option>
              <option value="all">All fields</option>
            </select>
          </label>
          <label>
            <input type="checkbox" name="spreadsheetSafe" /> Prefix formula-like
            cells for spreadsheets
          </label>
          <p>
            Spreadsheet mode changes cell text. Leave it off to preserve text
            for reimport.
          </p>
          <button type="submit">Export and check both tables</button>
        </form>
        {result?.ok && (
          <>
            <p role="status">
              Reimported {result.graph.nodes.length} nodes and {edgeCount}{' '}
              {edgeCount === 1 ? 'edge' : 'edges'}.{' '}
              {describeOmitted(result.omittedFields)}
            </p>
            <ul>
              {(['nodes', 'edges'] as const).map((table) => {
                const filename = `${table}.csv`
                return (
                  <li key={table}>
                    <a
                      href={`data:text/csv;charset=utf-8,${encodeURIComponent(result[table].text)}`}
                      download={filename}
                    >
                      Download {filename}
                    </a>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        {result?.ok === false && (
          <p role="status">
            {result.issues.map(({ message }) => message).join(' ')}
          </p>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
