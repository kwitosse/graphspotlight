import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  inspectAnalysisFreshness,
  type AnalysisCase
} from './recipes/analysis-freshness'
import source from './recipes/analysis-freshness?raw'

export default {
  title: 'API reference/Playgrounds/Analysis freshness',
  id: 'analysis-freshness'
}

export const InvestigateDependencies = {
  name: 'Track analysis results across filtering and edits',
  render: function InvestigateDependencies() {
    const [mode, setMode] = useState<AnalysisCase>('visible')
    const [result, setResult] =
      useState<ReturnType<typeof inspectAnalysisFreshness>>()
    return (
      <Chrome>
        <h1>Track analysis results across filtering and edits</h1>
        <p>
          Find a weighted path and query storage services. Compare visible and
          source scope after hiding a relay, and see which results become stale
          after editing the topology. Inspect exact closed routes with a
          per-component limit.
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
