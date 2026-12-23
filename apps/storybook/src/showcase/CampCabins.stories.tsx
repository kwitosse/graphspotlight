import { Example } from '../Example'
import { CampCabins } from './CampCabins'
import source from './CampCabins?raw'

export default { title: 'Groups/Membership', id: 'camp-cabins' }

export const DragToGroup = {
  name: 'Drag a node into another group',
  render: () => (
    <Example
      title="Drag a node into another group"
      lead="Rearrange groups by hand. The dropped node takes a place there and its links follow."
      hint="Drag Tom to Birch, where his friend Lea sleeps."
      source={source}
    >
      <CampCabins />
    </Example>
  )
}
