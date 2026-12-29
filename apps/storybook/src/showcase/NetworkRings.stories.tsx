import { Example } from '../Example'
import { NetworkRings } from './NetworkRings'
import source from './NetworkRings?raw'

export default { title: 'Layouts/Trees and rings', id: 'network-rings' }

export const CirclePerRing = {
  name: 'Show the rings of a network',
  render: () => (
    <Example
      title="Show the rings of a network"
      lead="Each part that survives the loss of any one node gets a circle of its own."
      hint="Switch to one circle and look for the same rings."
      guide="../docs/guides/layouts.html#one-circle-per-part"
      source={source}
    >
      <NetworkRings />
    </Example>
  )
}
