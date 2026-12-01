import { useEffect, useRef, useState } from 'react'
import type { SpatialProjection } from '@graphspotlight/spatial'
import { Chrome, Source } from './Chrome'
import { mountSpatialSurvey } from './recipes/spatial-survey'
import source from './recipes/spatial-survey?raw'

export default {
  title: 'Arrange and present/Equipment floor survey',
  id: 'spatial-survey'
}

export const InspectDepthAndExport = {
  name: 'Compare measured spatial coordinates and named floors',
  render: function SpatialSurvey() {
    const host = useRef<HTMLDivElement>(null)
    const controls = useRef<ReturnType<typeof mountSpatialSurvey>>()
    const [report, setReport] = useState<unknown>()
    const [savedCamera, setSavedCamera] = useState(false)
    const [released, setReleased] = useState(false)
    const [projection, setProjection] =
      useState<SpatialProjection>('orthographic')
    useEffect(() => {
      if (!host.current) return
      const spatial = mountSpatialSurvey(host.current, setReport)
      controls.current = spatial
      return () => {
        controls.current = undefined
        spatial.destroy()
      }
    }, [])
    return (
      <Chrome>
        <h1>Compare measured spatial coordinates and named floors</h1>
        <p>
          Change the source binding and compare exclusions, depth order and
          picking. Read export capabilities for the current projection.
        </p>
        <fieldset className="catalog-controls" disabled={released}>
          <legend>Interactive projection</legend>
          <label>
            Coordinates{' '}
            <select
              onChange={(event) =>
                void controls.current?.chooseBinding(
                  event.target.value === 'layers' ? 'layers' : 'xyz'
                )
              }
            >
              <option value="xyz">Survey coordinates</option>
              <option value="layers">Named floors</option>
            </select>
          </label>
          <label>
            Projection{' '}
            <select
              value={projection}
              onChange={(event) => {
                const next =
                  event.target.value === 'perspective'
                    ? 'perspective'
                    : 'orthographic'
                controls.current?.changeProjection(next)
                setProjection(next)
              }}
            >
              <option value="orthographic">Orthographic</option>
              <option value="perspective">Perspective</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => controls.current?.viewFromAbove()}
          >
            View from above
          </button>
          <button type="button" onClick={() => controls.current?.focusBackup()}>
            Focus upper backup
          </button>
          <button type="button" onClick={() => controls.current?.nextTarget()}>
            Select next item
          </button>
          <button
            type="button"
            onClick={() => void controls.current?.exportCurrent()}
          >
            Capture spatial PNG
          </button>
          <button
            type="button"
            onClick={() => {
              controls.current?.saveCamera()
              setSavedCamera(true)
            }}
          >
            Save camera bookmark
          </button>
          <button
            type="button"
            disabled={!savedCamera}
            onClick={() => {
              const restored = controls.current?.restoreCamera()
              if (restored) setProjection(restored)
            }}
          >
            Restore camera bookmark
          </button>
          <button
            type="button"
            onClick={() => controls.current?.tryBrokenBookmark()}
          >
            Read malformed bookmark
          </button>
          <button
            type="button"
            onClick={() => {
              controls.current?.releaseResources()
              setReleased(true)
            }}
          >
            Release projection
          </button>
        </fieldset>
        <div ref={host} className="catalog-preview catalog-canvas" />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
