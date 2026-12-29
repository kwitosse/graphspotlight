import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountOwnMap } from './recipes/own-map'
import source from './recipes/own-map?raw'

export default { title: 'Maps and 3D/Maps', id: 'own-map' }

export const ConnectAnyMap = {
  name: 'Connect any map library',
  render: function OwnMap() {
    const stage = useRef<HTMLDivElement>(null)
    const groups = useRef<HTMLDivElement>(null)
    const mounted = useRef<ReturnType<typeof mountOwnMap>>()
    const [status, setStatus] = useState('Select a station or drag the map.')
    useEffect(() => {
      const map = mountOwnMap(stage.current!, groups.current!, setStatus)
      mounted.current = map
      return () => map.remove()
    }, [])
    return (
      <Chrome>
        <h1>Connect any map library</h1>
        <p>
          This map has no library behind it. Drag it and the graph goes along.
          Mapbox and deck.gl connect the same way.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => mounted.current?.showNorth()}>
            Show the north
          </button>
        </div>
        <div
          ref={stage}
          className="catalog-preview"
          style={{ position: 'relative', height: '360px', overflow: 'hidden' }}
          role="region"
          aria-label="Map of stations"
        />
        <p role="status">{status}</p>
        <div ref={groups} />
        <Source source={source} />
      </Chrome>
    )
  }
}
