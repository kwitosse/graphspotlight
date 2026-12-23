import { useEffect, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { runElkArrangement } from './recipes/elk-arrangement'
import source from './recipes/elk-arrangement?raw'
import worker from './recipes/elk-arrangement-worker?raw'

export default {
  title: 'Layouts/ELK',
  id: 'elk-arrangement',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const InspectExchange = {
  name: 'See what ELK receives and returns',
  render: function ElkArrangement() {
    const [horizontal, setHorizontal] = useState(false)
    const [unsupported, setUnsupported] = useState(false)
    const [result, setResult] = useState('')
    useEffect(() => {
      const controller = new AbortController()
      const { signal } = controller
      setResult('Starting measured layout…')
      void runElkArrangement(horizontal, unsupported, signal).then(
        (value) => {
          if (!signal.aborted) setResult(JSON.stringify(value, null, 2))
        },
        (error: unknown) => {
          if (!signal.aborted) setResult(String(error))
        }
      )
      return () => controller.abort()
    }, [horizontal, unsupported])
    return (
      <Chrome>
        <h1>See what ELK receives and returns</h1>
        <p>
          Compare the graph sent to ELK, its reply and the edges GraphSpotlight
          draws. Request an unsupported feature to see the check that runs
          first.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={horizontal}
              onChange={(event) => setHorizontal(event.target.checked)}
            />{' '}
            Horizontal polyline routes
          </label>
          <label>
            <input
              type="checkbox"
              checked={unsupported}
              onChange={(event) => setUnsupported(event.target.checked)}
            />{' '}
            Request exact pins, ports and compound nodes
          </label>
        </div>
        <pre role="status" tabIndex={0}>
          {result}
        </pre>
        <p>
          <a href="./third-party/elkjs-0.12.1/SOURCE.txt">
            ELK source and licenses
          </a>
        </p>
        <Source source={source} />
        <Source source={worker} label="ELK module Worker source" />
      </Chrome>
    )
  }
}
