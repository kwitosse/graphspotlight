import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectAnalysisFreshness,
  type AnalysisCase
} from './recipes/analysis-freshness'
import source from './recipes/analysis-freshness?raw'

export default {
  title: 'Analysis/Dependencies',
  id: 'analysis-freshness',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InvestigateDependencies = {
  name: 'See when analysis results are out of date',
  render: function InvestigateDependencies() {
    const [mode, setMode] = useState<AnalysisCase>('visible')
    const [result, setResult] =
      useState<ReturnType<typeof inspectAnalysisFreshness>>()
    return (
      <Chrome>
        <h1>See when analysis results are out of date</h1>
        <p>
          Find a weighted path and the storage services. Hide a relay to compare
          results for the visible and the full graph. Then edit a connection and
          see which results are out of date. You can also list the closed
          routes.
        </p>
        <div className="catalog-controls">
          <label>
            Scenario{' '}
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value as AnalysisCase)}
            >
              <option value="visible">
                Filter a visible-scope investigation
              </option>
              <option value="source">
                Filter a source-scope investigation
              </option>
              <option value="limited">Limit query to one result</option>
              <option value="cycles">Limit cycle evidence to one route</option>
              <option value="cycle-budget">
                Stop cycle evidence at the visit budget
              </option>
              <option value="stale">Edit the topology after analysis</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setResult(inspectAnalysisFreshness(mode))}
          >
            Run dependency analysis
          </button>
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
