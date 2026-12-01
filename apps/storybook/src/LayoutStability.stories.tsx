import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectLayoutStability } from './recipes/layout-stability'
import source from './recipes/layout-stability?raw'

export default {
  title: 'Arrange and present/Stable updates and routing',
  id: 'layout-stability'
}

const choices = {
  bounded: 'Bounded incremental placement',
  compare: 'Compare ordinary incremental layout',
  ranks: 'Retain hierarchy ranks',
  routes: 'Route around a measured obstacle'
} as const

export const CheckConstraints = {
  name: 'Retain layout anchors and inspect routed results',
  render: function LayoutStability() {
    const [mode, setMode] = useState<keyof typeof choices>('bounded')
    const [limited, setLimited] = useState(false)
    const [result, setResult] = useState('Choose an operation and run it.')
    const [running, setRunning] = useState(false)
    const run = async () => {
      setRunning(true)
      try {
        setResult(
          JSON.stringify(
            await inspectLayoutStability(mode, limited, document),
            null,
            2
          )
        )
      } catch (error) {
        setResult(error instanceof Error ? error.message : String(error))
      } finally {
        setRunning(false)
      }
    }
    return (
      <Chrome>
        <h1>Retain layout anchors and inspect routed results</h1>
        <p>
          Compare bounded placement, hierarchy baselines and repeat routing on
          measured equipment. Inspect budgets, produced geometry and retained
          positions.
        </p>
        <div className="catalog-controls">
          <label>
            Layout update{' '}
            <select
              value={mode}
              disabled={running}
              onChange={(event) =>
                setMode(event.target.value as keyof typeof choices)
              }
            >
              {Object.entries(choices).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={limited}
              disabled={running}
              onChange={(event) => setLimited(event.target.checked)}
            />{' '}
            Use constrained settings
          </label>
          <button type="button" disabled={running} onClick={() => void run()}>
            Run layout update
          </button>
        </div>
        <pre role="status" tabIndex={0}>
          {result}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
