import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectFlow,
  inspectRoutes,
  inspectSourceChanges
} from './recipes/service-analysis'
import source from './recipes/service-analysis?raw'

export default {
  title: 'Analysis/Paths and routes',
  id: 'service-analysis',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const PathsFlowAndChange = {
  name: 'Compare routes and capacity',
  render: function ServiceAnalysis() {
    const [operation, setOperation] = useState('routes')
    const [alternative, setAlternative] = useState(false)
    const [limited, setLimited] = useState(false)
    const result =
      operation === 'routes'
        ? inspectRoutes(alternative, limited)
        : operation === 'flow'
          ? inspectFlow(alternative, limited)
          : inspectSourceChanges(alternative)
    const label =
      operation === 'routes'
        ? 'Traverse directed edges backwards'
        : operation === 'flow'
          ? 'Treat every edge as undirected'
          : 'Replace node data and rewire an edge'
    return (
      <Chrome>
        <h1>Compare routes and capacity</h1>
        <p>
          Compare the parallel routes from API to DB, find the bottleneck, or
          compare two versions of the data.
        </p>
        <div className="catalog-controls">
          <label>
            Operation{' '}
            <select
              value={operation}
              onChange={(event) => {
                setOperation(event.target.value)
                setAlternative(false)
                setLimited(false)
              }}
            >
              <option value="routes">Weighted routes</option>
              <option value="flow">Maximum flow</option>
              <option value="compare">Compare source snapshots</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={alternative}
              onChange={(event) => setAlternative(event.target.checked)}
            />{' '}
            {label}
          </label>
          {operation !== 'compare' && (
            <label>
              <input
                type="checkbox"
                checked={limited}
                onChange={(event) => setLimited(event.target.checked)}
              />{' '}
              Limit edge visits
            </label>
          )}
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
