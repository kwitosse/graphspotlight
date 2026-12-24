import { Example } from '../Example'
import { FlyToGroup } from './FlyToGroup'
import source from './FlyToGroup?raw'

export default {
  title: 'Interaction and filtering/Pan and zoom',
  id: 'fly-to-group'
}

export const ZoomToGroup = {
  name: 'Zoom to one group of nodes',
  render: () => (
    <Example
      title="Zoom to one group of nodes"
      lead="Move the camera smoothly to the part that matters and back to the whole graph."
      hint="Choose Sales, then All."
      source={source}
    >
      <FlyToGroup />
    </Example>
  )
}
