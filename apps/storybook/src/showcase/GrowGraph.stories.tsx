import { Example } from '../Example'
import { GrowGraph } from './GrowGraph'
import source from './GrowGraph?raw'

export default { title: 'Layouts/Data changes', id: 'grow-graph' }

export const AddWithoutMoving = {
  name: 'Add nodes without moving the others',
  render: () => (
    <Example
      title="Add nodes without moving the others"
      lead="New data arrives and your readers keep their bearings, because known nodes stay where they are."
      hint="Drag a room somewhere else, then add a few devices."
      source={source}
    >
      <GrowGraph />
    </Example>
  )
}
