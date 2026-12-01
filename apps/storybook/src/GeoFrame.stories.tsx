import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGeoFrame } from './recipes/geo-frame'
import source from './recipes/geo-frame?raw'

export default {
  title: 'Import, export and integrate/Geographic frame',
  id: 'geo-frame'
}

export const PickAndCapture = {
  name: 'Pick and export a geographic graph frame',
  render: function GeoFrame() {
    const stage = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountGeoFrame>>()
    const [report, setReport] = useState<unknown>()
    useEffect(() => {
      if (!stage.current) return
      const mounted = mountGeoFrame(stage.current, setReport)
      controls.current = mounted
      return () => {
        controls.current = undefined
        mounted.close()
      }
    }, [])
    return (
      <Chrome>
        <h1>Pick and export a geographic graph frame</h1>
        <p>
          A local Mercator canvas implements the public MapLibre host interface.
          Inspect how the adapter picks and exports it with the graph. The
          gallery also includes a live MapLibre example.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => controls.current?.pick()}>
            Pick gateway
          </button>
          <button type="button" onClick={() => controls.current?.focus()}>
            Focus storage
          </button>
          <button type="button" onClick={() => controls.current?.fit()}>
            Fit survey bounds
          </button>
          <button
            type="button"
            onClick={() => controls.current?.readInputTargets()}
          >
            Read clickable targets
          </button>
          <button type="button" onClick={() => controls.current?.focusInput()}>
            Focus result in the overlay
          </button>
          <button
            type="button"
            onClick={() => controls.current?.inspectResults()}
          >
            Search geographic results
          </button>
          <button type="button" onClick={() => controls.current?.cluster()}>
            Cluster surveyed points
          </button>
          <label>
            <input
              type="checkbox"
              defaultChecked
              onChange={(event) =>
                controls.current?.setEnabled(event.target.checked)
              }
            />{' '}
            Enable map overlay
          </label>
          <button
            type="button"
            onClick={() => void controls.current?.capture(false)}
          >
            Capture geographic PNG
          </button>
          <button
            type="button"
            onClick={() => void controls.current?.capture(false, true)}
          >
            Capture with explicit credit
          </button>
          <button
            type="button"
            onClick={() => void controls.current?.capture(true)}
          >
            Test geographic image budget
          </button>
        </div>
        <div
          ref={stage}
          className="catalog-preview"
          style={{ position: 'relative', height: '270px' }}
          role="region"
          aria-label="Mercator survey and graph overlay"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
