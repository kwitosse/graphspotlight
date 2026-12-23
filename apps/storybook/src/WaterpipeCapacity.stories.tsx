import { Chrome, Source } from './Chrome'
import { WaterpipeCapacity } from './recipes/waterpipe-capacity'
import source from './recipes/waterpipe-capacity.tsx?raw'

export default {
  title: 'Analysis/Network flow',
  id: 'waterpipe-capacity'
}

export const MoveTheBottleneck = {
  name: 'Find the capacity bottleneck',
  render: () => (
    <Chrome>
      <h1>Find the capacity bottleneck</h1>
      <WaterpipeCapacity />
      <Source source={source} />
    </Chrome>
  )
}
