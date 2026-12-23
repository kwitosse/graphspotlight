import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  arrangeOverBudget,
  arrangeWithinBudget
} from './recipes/force-fallback'
import source from './recipes/force-fallback?raw'

export default {
  title: 'Layouts/Force',
  id: 'force-fallback',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const GpuNodeBudget = {
  name: 'Fall back when the GPU limit is reached',
  render: function ChooseFallback() {
    const [useGpuBudget, setUseGpuBudget] = useState(false)
    const [fallback, setFallback] = useState<'cpu' | 'error'>('cpu')
    const [message, setMessage] = useState('')
    const [running, setRunning] = useState(false)
    const run = async () => {
      setRunning(true)
      try {
        const result = useGpuBudget
          ? await arrangeWithinBudget(document, fallback)
          : await arrangeOverBudget(fallback)
        setMessage(JSON.stringify(result, null, 2))
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error))
      } finally {
        setRunning(false)
      }
    }
    return (
      <Chrome>
        <h1>Fall back when the GPU limit is reached</h1>
        <p>
          The graph has three services, but the GPU limit is set to two. Fall
          back to the CPU, report an error, or raise the limit and compare the
          timings.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={useGpuBudget}
              disabled={running}
              onChange={(event) => setUseGpuBudget(event.target.checked)}
            />{' '}
            Allow all three services
          </label>
          <label>
            Fallback{' '}
            <select
              value={fallback}
              disabled={running}
              onChange={(event) =>
                setFallback(event.target.value as typeof fallback)
              }
            >
              <option value="cpu">CPU layout</option>
              <option value="error">Report an error</option>
            </select>
          </label>
          <button
            type="button"
            disabled={running}
            data-primary
            onClick={() => void run()}
          >
            Arrange services
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => {
              setUseGpuBudget(false)
              setFallback('cpu')
              setMessage('')
            }}
          >
            Reset
          </button>
          <a href="../docs/guides/gpu.html">GPU prerequisites and limits</a>
        </div>
        <pre role="status" tabIndex={0}>
          {message || 'Ready to arrange.'}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
