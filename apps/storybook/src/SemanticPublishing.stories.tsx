import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectSemanticPublication } from './recipes/semantic-publishing'
import source from './recipes/semantic-publishing?raw'

export default {
  title: 'API reference/Playgrounds/View provenance',
  id: 'semantic-publishing'
}

export const InspectProvenance = {
  name: 'Verify projected and aggregated edge provenance',
  render: function SemanticPublishing() {
    const [mode, setMode] = useState<'projection' | 'aggregation'>('projection')
    const [testFailure, setTestFailure] = useState(false)
    const report = inspectSemanticPublication(mode, testFailure)
    return (
      <Chrome>
        <h1>Verify projected and aggregated edge provenance</h1>
        <p>
          Find the original queue route or trace the contributions to combined
          billing traffic.
        </p>
        <div className="catalog-controls">
          <label>
            View edges{' '}
            <select
              value={mode}
              onChange={(event) =>
                setMode(
                  event.target.value === 'aggregation'
                    ? 'aggregation'
                    : 'projection'
                )
              }
            >
              <option value="projection">Shortest authorized witness</option>
              <option value="aggregation">Parallel service traffic</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={testFailure}
              onChange={(event) => setTestFailure(event.target.checked)}
            />{' '}
            Try an invalid replacement
          </label>
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
