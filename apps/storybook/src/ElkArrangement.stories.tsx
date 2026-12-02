import { useEffect, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { runElkArrangement } from './recipes/elk-arrangement'
import source from './recipes/elk-arrangement?raw'
import worker from './recipes/elk-arrangement-worker?raw'

export default {
  title: 'Layout and groups/Layout options',
  id: 'elk-arrangement'
}

export const InspectExchange = {
  name: 'Inspect measured ELK graph and edge-route exchange',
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
        <h1>Inspect measured ELK graph and edge-route exchange</h1>
        <p>
          Compare the measured request with ELK’s reply and GraphSpotlight’s
          routes. Request unsupported features to see the preflight result.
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
