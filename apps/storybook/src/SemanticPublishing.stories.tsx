import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectSemanticPublication,
  publicationModes
} from './recipes/semantic-publishing'
import source from './recipes/semantic-publishing?raw'

export default {
  title: 'Groups/Clustering and packing',
  id: 'semantic-publishing',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectProvenance = {
  name: 'Trace a summary edge back to its links',
  render: function SemanticPublishing() {
    const [mode, setMode] =
      useState<(typeof publicationModes)[number]>('projection')
    const [testFailure, setTestFailure] = useState(false)
    const [showGroupLabel, setShowGroupLabel] = useState(true)
    const report = inspectSemanticPublication(mode, testFailure, showGroupLabel)
    return (
      <Chrome>
        <h1>Trace a summary edge back to its links</h1>
        <p>
          Find the original queue route or trace the contributions to combined
          billing traffic.
        </p>
        <div className="catalog-controls">
          <label>
            View edges{' '}
            <select
              value={mode}
              onChange={(event) => {
                const next = publicationModes.find(
                  (value) => value === event.target.value
                )
                if (next) setMode(next)
              }}
            >
              <option value="projection">Shortest authorized witness</option>
              <option value="aggregation">Parallel service traffic</option>
              <option value="grouped">Traffic between collapsed groups</option>
            </select>
          </label>
          {mode === 'grouped' && (
            <label>
              <input
                type="checkbox"
                checked={showGroupLabel}
                onChange={(event) => setShowGroupLabel(event.target.checked)}
              />{' '}
              Show group edge label
            </label>
          )}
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
