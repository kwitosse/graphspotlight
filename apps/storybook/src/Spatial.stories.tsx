import { Chrome, Source } from './Chrome'
import { InspectSpatialSelection } from './recipes/spatial-react'
import source from './recipes/spatial-react?raw'
import { InspectSpatialCamera } from './recipes/spatial-camera'
import cameraSource from './recipes/spatial-camera?raw'

export default {
  title: 'Maps and 3D/3D view',
  id: 'spatial-react',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ControlledSelection = {
  name: 'Select nodes in a 3D view with React',
  render: () => (
    <Chrome>
      <h1>Select nodes in a 3D view with React</h1>
      <p>
        Select Gateway and see the 3D view report the selection. Your app sets
        all three coordinates of every node.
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
  name: 'Control the 3D camera',
  render: () => (
    <Chrome>
      <h1>Control the 3D camera</h1>
      <p>
        Read the starting angle, set a new camera position, then hold Ctrl or
        Command and scroll over the graph to zoom.
      </p>
      <InspectSpatialCamera />
      <Source source={cameraSource} />
    </Chrome>
  )
}
