import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGeoClusters } from './recipes/geo-clusters'
import source from './recipes/geo-clusters?raw'

export default {
  title: 'Maps and 3D/Map clusters',
  id: 'geo-clusters',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

function GeoClusters({ benchmark = false }: { benchmark?: boolean }) {
  const stage = useRef<HTMLDivElement>(null),
    groups = useRef<HTMLDivElement>(null),
    controls = useRef<ReturnType<typeof mountGeoClusters>>(),
    [report, setReport] = useState<unknown>()
  useEffect(() => {
    if (!stage.current || !groups.current) return
    const mounted = mountGeoClusters(
      stage.current,
      groups.current,
      setReport,
      benchmark
    )
    controls.current = mounted
    return () => {
      controls.current = undefined
      mounted.dispose()
    }
  }, [benchmark])
  return (
    <Chrome>
      <h1>
        {benchmark
          ? 'Measure map clustering speed'
          : 'Open overlapping map locations'}
      </h1>
      <p>
        {benchmark
          ? 'Move the map 25 times with 1,024 locations in 64 groups and measure how long each update takes.'
          : 'Click a map marker or open its group below. Choose a source location to inspect its coordinates and connections.'}
      </p>
      <div className="catalog-controls">
        {!benchmark && (
          <>
            <label>
              Camera
              <select
                defaultValue="3"
                onChange={(event) => {
                  const { value } = event.target
                  controls.current?.camera(
                    value === 'greenwich' ? 0 : 180,
                    value === 'greenwich' ? 3 : Number(value)
                  )
                }}
              >
                <option value="3">Dateline at zoom 3</option>
                <option value="3.24">Dateline at zoom 3.24</option>
                <option value="3.26">Dateline at zoom 3.26</option>
                <option value="3.34">Dateline at zoom 3.34</option>
                <option value="3.36">Dateline at zoom 3.36</option>
                <option value="3.14">Dateline at zoom 3.14</option>
                <option value="greenwich">Greenwich at zoom 3</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                onChange={(event) =>
                  controls.current?.filter(event.target.checked)
                }
              />{' '}
              Hide dock-14
            </label>
          </>
        )}
        {benchmark && (
          <button type="button" onClick={() => controls.current?.measure()}>
            Measure 1,024 locations
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            controls.current?.dispose()
            controls.current = undefined
          }}
        >
          Remove map
        </button>
      </div>
      <div
        ref={stage}
        style={{
          position: 'relative',
          width: 720,
          maxWidth: '100%',
          height: 360
        }}
      />
      <div ref={groups} />
      <details open>
        <summary>Inspect source IDs and map state</summary>
        <pre aria-label="Location group evidence">
          {JSON.stringify(report, null, 2)}
        </pre>
      </details>
      <Source source={source} />
    </Chrome>
  )
}

export const OpenLocations = {
  name: 'Open overlapping map locations',
  render: () => <GeoClusters />
}

export const MeasureFixture = {
  name: 'Measure map clustering speed',
  render: () => <GeoClusters benchmark />
}
