import { useEffect, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  readWireExchange,
  readWorkerOwnership,
  readUnreadableWorkerReply,
  runOwnedLayout,
  runAdditionalWorkers
} from './recipes/worker-protocol-demo'
import source from './recipes/worker-protocol-demo?raw'
import wireSource from './recipes/layout-wire-worker?raw'
import forceSource from './recipes/layout-force-wire-worker?raw'

export default {
  title: 'API reference/Layout worker',
  id: 'worker-protocol',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const OwnershipAndWire = {
  name: 'See what a layout worker receives',
  render: function WorkerProtocol() {
    const [mode, setMode] = useState('wire')
    const [option, setOption] = useState(false)
    const [requireRoutes, setRequireRoutes] = useState(false)
    const [result, setResult] = useState('')
    useEffect(() => {
      const controller = new AbortController()
      const { signal } = controller
      setResult('Starting a module Worker…')
      const work =
        mode === 'wire'
          ? readWireExchange(option, signal, requireRoutes)
          : mode === 'transport'
            ? readWorkerOwnership(option, signal)
            : mode === 'owned'
              ? runOwnedLayout(signal)
              : mode === 'message-error'
                ? readUnreadableWorkerReply(signal)
                : runAdditionalWorkers(option, signal)
      void work.then(
        (value) => {
          if (!signal.aborted) setResult(JSON.stringify(value, null, 2))
        },
        (error: unknown) => {
          if (!signal.aborted) setResult(String(error))
        }
      )
      return () => {
        controller.abort()
      }
    }, [mode, option, requireRoutes])
    return (
      <Chrome>
        <h1>See what a layout worker receives</h1>
        <p>
          See the data sent to the worker and its reply. Then cancel a run, or
          share one worker between runs.
        </p>
        <label>
          Worker route{' '}
          <select
            value={mode}
            onChange={(event) => {
              setMode(event.target.value)
              setOption(false)
              setRequireRoutes(false)
            }}
          >
            <option value="wire">Versioned protocol</option>
            <option value="transport">Transport ownership</option>
            <option value="layouts">Layout adapters</option>
            <option value="owned">Application-owned layout</option>
            <option value="message-error">Unreadable Worker message</option>
          </select>
        </label>
        {mode !== 'owned' && mode !== 'message-error' && (
          <label>
            <input
              type="checkbox"
              checked={option}
              onChange={(event) => setOption(event.target.checked)}
            />{' '}
            {mode === 'wire'
              ? 'Cancel before layout'
              : mode === 'transport'
                ? 'Use shared Worker'
                : 'Use custom force Worker'}
          </label>
        )}
        {mode === 'wire' && (
          <label>
            <input
              type="checkbox"
              checked={requireRoutes}
              disabled={option}
              onChange={(event) => setRequireRoutes(event.target.checked)}
            />{' '}
            Request unsupported edge routes
          </label>
        )}
        <pre role="status" tabIndex={0}>
          {result}
        </pre>
        <Source source={source} />
        <Source source={wireSource} label="Generic Worker source" />
        <Source source={forceSource} label="Force Worker source" />
      </Chrome>
    )
  }
}
