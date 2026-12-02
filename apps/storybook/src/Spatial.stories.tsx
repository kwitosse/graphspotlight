import { Chrome, Source } from './Chrome'
import { InspectSpatialSelection } from './recipes/spatial-react'
import source from './recipes/spatial-react?raw'
import { InspectSpatialCamera } from './recipes/spatial-camera'
import cameraSource from './recipes/spatial-camera?raw'

export default {
  title: 'Navigation and minimap/Spatial view',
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

export const ControlledCamera = {
  name: 'Inspect spatial camera, styling and wheel policy',
  render: () => (
    <Chrome>
      <h1>Inspect spatial camera, styling and wheel policy</h1>
      <p>
        Read the initial yaw, set a controlled camera, then hold Control or
        Command while wheeling over the canvas.
      </p>
      <InspectSpatialCamera />
      <Source source={cameraSource} />
    </Chrome>
  )
}
