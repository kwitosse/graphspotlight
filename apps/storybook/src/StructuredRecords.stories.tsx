import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectStructuredRecords,
  StructuredRecordError
} from './recipes/structured-records'
import source from './recipes/structured-records?raw'

export default {
  title: 'Editing, import and export/JSON and Graphology',
  id: 'structured-records',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const presets = {
  tree: 'Tree with nested groups',
  adjacency: 'Adjacency list with a cycle',
  'missing-port': 'Missing target port'
} as const

export const InspectInputs = {
  name: 'Convert trees and lists into a graph',
  render: function StructuredRecordInspector() {
    const [preset, setPreset] = useState<keyof typeof presets>('tree')
    const [result, setResult] = useState<
      | { readonly output: ReturnType<typeof inspectStructuredRecords> }
      | { readonly error: StructuredRecordError }
    >()
    function convert() {
      try {
        setResult({ output: inspectStructuredRecords(preset) })
      } catch (error) {
        if (!(error instanceof StructuredRecordError)) throw error
        setResult({ error })
      }
    }
    return (
      <Chrome>
        <h1>Convert trees and lists into a graph</h1>
        <p>
          Compare a tree with an adjacency list for the same services. See the
          generated IDs, nested groups and ports. The missing-port example shows
          which field is rejected.
        </p>
        <div className="catalog-controls">
          <label>
            Input{' '}
            <select
              value={preset}
              onChange={(event) => {
                setPreset(event.target.value as keyof typeof presets)
                setResult(undefined)
              }}
            >
              {Object.entries(presets).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" data-primary onClick={convert}>
            Convert records
          </button>
        </div>
        {result && 'error' in result && (
          <p role="alert">
            {result.error.code} · {result.error.message}
          </p>
        )}
        {result && 'output' in result && (
          <>
            <p role="status">
              {result.output.nodes.length} nodes, {result.output.edges.length}{' '}
              edges and {result.output.groups.length} groups
            </p>
            <pre aria-label="Converted graph records" tabIndex={0}>
              {JSON.stringify(result.output, null, 2)}
            </pre>
          </>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
