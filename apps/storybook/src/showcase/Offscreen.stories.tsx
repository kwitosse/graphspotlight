import { Example } from '../Example'
import { Offscreen } from './Offscreen'
import source from './Offscreen?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'offscreen-neighbors'
}

export const PointToNeighbors = {
  name: 'Point to neighbors outside the view',
  render: () => (
    <Example
      title="Point to neighbors outside the view"
      lead="Signs at the edge show where connections lead and take you there."
      hint="Click Tokyo, then keep travelling from city to city."
      source={source}
    >
      <Offscreen />
    </Example>
  )
}
