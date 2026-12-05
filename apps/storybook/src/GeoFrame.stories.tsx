import { useEffect, useRef, useState } from 'react'
import type { GeoCompositeSourceReadiness } from '@graphspotlight/adapter-maplibre/maplibre'
import { Chrome, Source } from './Chrome'
import { mountGeoFrame } from './recipes/geo-frame'
import source from './recipes/geo-frame?raw'

export default {
  title: 'Import, export and integrate/Maps',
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
          <button
            type="button"
            onClick={() => controls.current?.activateInput()}
          >
            Activate storage result
          </button>
          <button
            type="button"
            onClick={() => controls.current?.activateInput(true)}
          >
            Test selection callback error
          </button>
          <button type="button" onClick={() => controls.current?.fitCluster()}>
            Fit cluster members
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
          <label>
            Host source evidence
            <select
              defaultValue="ready"
              onChange={(event) =>
                controls.current?.setSourceReadiness(
                  event.target.value as GeoCompositeSourceReadiness
                )
              }
            >
              <option value="ready">Ready</option>
              <option value="failed">Earlier source failure</option>
              <option value="unknown">No source evidence</option>
            </select>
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
        <details>
          <summary>Camera bookmarks and graph ownership</summary>
          <div className="catalog-controls">
            <button
              type="button"
              onClick={() => controls.current?.setMode('topology')}
            >
              Switch to topology
            </button>
            <button
              type="button"
              onClick={() => controls.current?.setMode('geo')}
            >
              Switch to geography
            </button>
            <button
              type="button"
              onClick={() => controls.current?.resetCamera()}
            >
              Reset geographic camera
            </button>
            <button
              type="button"
              onClick={() => controls.current?.captureCamera()}
            >
              Read saved camera
            </button>
            <button
              type="button"
              onClick={() => controls.current?.guardAfterChange()}
            >
              Change the source while work is queued
            </button>
            <button
              type="button"
              onClick={() => controls.current?.validateBindings()}
            >
              Try a different anchor binding
            </button>
            <button
              type="button"
              onClick={() => controls.current?.inspectAnchorBudget(false)}
            >
              Inspect admitted anchors
            </button>
            <button
              type="button"
              onClick={() => controls.current?.inspectAnchorBudget(true)}
            >
              Limit to two source anchors
            </button>
            <button
              type="button"
              onClick={() => controls.current?.inspectDamagedCamera()}
            >
              Try an unsupported camera version
            </button>
          </div>
        </details>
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
