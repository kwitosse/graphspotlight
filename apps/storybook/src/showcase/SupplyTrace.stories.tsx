import { Example } from '../Example'
import { RecallTrace } from './SupplyTrace'
import source from './SupplyTrace?raw'

export default { title: 'Analysis/Dependencies', id: 'supply-trace' }

export const TraceSupply = {
  name: 'Trace a recall to its source',
  render: () => (
    <Example
      title="Trace a recall to its source"
      lead="Follow a product back to every farm behind it, or on to every shop that sold it."
      hint="Choose To the shops, then click River farm to see who must be warned."
      source={source}
    >
      <RecallTrace />
    </Example>
  )
}
