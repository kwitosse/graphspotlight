import { Chrome, Source } from './Chrome'
import { InspectSpatialSelection } from './recipes/spatial-react'
import source from './recipes/spatial-react?raw'

export default {
  title: 'Arrange and present/Spatial React',
  id: 'spatial-react'
}

export const ControlledSelection = {
  name: 'Control selection in a spatial React graph',
  render: () => (
    <Chrome>
      <h1>Control selection in a spatial React graph</h1>
      <p>
        Select Gateway, then read back the selection from the renderer. The app
        supplies all three coordinates.
      </p>
      <a href="../docs/concepts/spatial-graphs.html">
        Spatial view requirements
      </a>
      <InspectSpatialSelection />
      <Source source={source} />
    </Chrome>
  )
}
