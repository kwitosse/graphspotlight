import { Example } from '../Example'
import { WaterSupply } from './Bottleneck'
import source from './Bottleneck?raw'

export default { title: 'Analysis/Paths and routes', id: 'bottleneck' }

export const FindBottleneck = {
  name: 'Find the bottleneck in a network',
  render: () => (
    <Example
      title="Find the bottleneck in a network"
      lead="The red pipes decide how much water reaches the city. Widen them and more arrives."
      hint="Click the red pipe from East station to the city to double its size."
      source={source}
    >
      <WaterSupply />
    </Example>
  )
}
