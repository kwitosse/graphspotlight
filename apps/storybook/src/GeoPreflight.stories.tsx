import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectGeoPreflight } from './recipes/geo-preflight'
import source from './recipes/geo-preflight?raw'

export default {
  title: 'Import, export and integrate/Geographic preflight',
  id: 'geo-preflight'
}

export const CheckMapConfiguration = {
  name: 'Validate geographic source data before attaching a map',
  render: function GeoPreflight() {
    const [invalid, setInvalid] = useState(false)
    return (
      <Chrome>
        <h1>Validate geographic source data before attaching a map</h1>
        <p>
          Check geographic anchors and adapter options independently of the map.
          A polar coordinate is outside the supported Mercator latitude range.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={invalid}
              onChange={(event) => setInvalid(event.target.checked)}
            />{' '}
            Try a negative cluster radius
          </label>
          <a href="../vanilla/geographic-infrastructure/index.html">
            Open the live geographic example
          </a>
        </div>
        <pre role="status" tabIndex={0}>
          {JSON.stringify(inspectGeoPreflight(invalid), null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
