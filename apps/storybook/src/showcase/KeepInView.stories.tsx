import { Example } from '../Example'
import { KeepInView } from './KeepInView'
import source from './KeepInView?raw'

export default {
  title: 'Interaction and filtering/Pan and zoom',
  id: 'camera-limits'
}

export const KeepGraphInView = {
  name: 'Keep the graph inside the view',
  render: () => (
    <Example
      title="Keep the graph inside the view"
      lead="Nobody gets lost: the camera stops where your content ends."
      hint="Drag the map far to one side. Then clear the checkbox and drag it again."
      source={source}
    >
      <KeepInView />
    </Example>
  )
}
