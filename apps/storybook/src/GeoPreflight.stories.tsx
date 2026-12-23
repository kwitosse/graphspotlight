import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectGeoPreflight } from './recipes/geo-preflight'
import source from './recipes/geo-preflight?raw'

export default {
  title: 'Maps and 3D/Maps',
  id: 'geo-preflight',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CheckMapConfiguration = {
  name: 'Check which locations a map can show',
  render: function GeoPreflight() {
    const [invalid, setInvalid] = useState(false)
    return (
      <Chrome>
        <h1>Check which locations a map can show</h1>
        <p>
          Check coordinates before you put them on a map. Locations close to the
          poles are outside the area a Mercator map can show.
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
