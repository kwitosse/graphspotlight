import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountSourceBridge } from './recipes/host-source-bridge'
import source from './recipes/host-source-bridge?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'host-source-bridge',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const PublishLatestSource = {
  name: 'Delay data updates during a custom drag',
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
        <h1>Delay data updates during a custom drag</h1>
        <p>
          Hold a drag on Edge and press U to queue an update. Press X to discard
          it, I to withdraw it before release, or E to make it fail.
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
            Stop data updates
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
