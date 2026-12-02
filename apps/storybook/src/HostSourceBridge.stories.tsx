import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountSourceBridge } from './recipes/host-source-bridge'
import source from './recipes/host-source-bridge?raw'

export default {
  title: 'API reference/Playgrounds/Custom input bridge',
  id: 'host-source-bridge'
}

export const PublishLatestSource = {
  name: 'Publish a source refresh through a custom input bridge',
  render: function PublishLatestSource() {
    const surface = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountSourceBridge>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!surface.current) return
      const bridge = mountSourceBridge(surface.current, setReport)
      controls.current = bridge
      return () => {
        controls.current = undefined
        bridge.close()
      }
    }, [])
    return (
      <Chrome>
        <h1>Publish a source refresh through a custom input bridge</h1>
        <p>
          Hold a drag on Edge and press U to queue an updated owner. Press X to
          discard it, I to retire it before release, or E to make the deferred
          preparation reject.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                controls.current?.setFocus(event.target.checked)
              }
            />
            Focus after accepted input
          </label>
          <button type="button" onClick={() => controls.current?.replace()}>
            Replace full source
          </button>
          <button
            type="button"
            onClick={() => controls.current?.disposeBridge()}
          >
            Dispose source updates
          </button>
        </div>
        <div
          ref={surface}
          role="region"
          tabIndex={0}
          aria-label="Custom input graph"
          className="catalog-preview catalog-canvas"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
