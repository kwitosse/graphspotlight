import { Example } from '../Example'
import { BusiestAirports } from './PackedCircles'
import source from './PackedCircles?raw'

export default {
  title: 'Groups/Clustering and packing',
  id: 'busiest-airports'
}

export const ShowPackedCircles = {
  name: 'Pack nested groups into circles',
  render: () => (
    <Example
      title="Pack nested groups into circles"
      lead="See three levels at once. The size of a circle shows how much is inside."
      hint="Click Asia, then Japan. Click the background to see everything again."
      source={source}
    >
      <BusiestAirports />
    </Example>
  )
}
