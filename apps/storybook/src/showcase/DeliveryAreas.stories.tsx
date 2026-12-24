import { Example } from '../Example'
import { DeliveryAreas } from './DeliveryAreas'
import source from './DeliveryAreas?raw'

export default { title: 'Layouts/Data changes', id: 'fixed-nodes' }

export const ArrangeAroundFixed = {
  name: 'Arrange nodes around fixed ones',
  render: () => (
    <Example
      title="Arrange nodes around fixed ones"
      lead="The four warehouses keep the place you give them. The shops find free space next to their warehouse."
      hint="Drag Berlin to another place and let go. Its shops follow."
      source={source}
    >
      <DeliveryAreas />
    </Example>
  )
}
