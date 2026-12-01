import { useEffect, useRef, useState } from 'react'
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
        <div className="catalog-controls">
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
              onChange={(event) =>
                controls.current?.changeProjection(
                  event.target.value === 'perspective'
                    ? 'perspective'
                    : 'orthographic'
                )
              }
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
        </div>
        <div ref={host} className="catalog-preview catalog-canvas" />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(report, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
