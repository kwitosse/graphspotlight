import { Chrome, Source } from './Chrome'
import { WaterpipeCapacity } from './recipes/waterpipe-capacity'
import source from './recipes/waterpipe-capacity.tsx?raw'

export default {
  title: 'Explore and filter/Capacity bottlenecks',
  id: 'waterpipe-capacity'
}

export const MoveTheBottleneck = {
  name: 'Change link capacity and see the bottleneck',
  render: () => (
    <Chrome>
      <h1>Change link capacity and see the bottleneck</h1>
      <WaterpipeCapacity />
      <Source source={source} />
    </Chrome>
  )
}
