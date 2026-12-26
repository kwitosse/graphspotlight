import { Example } from '../Example'
import { KeepOrder } from './KeepOrder'
import source from './KeepOrder?raw'

export default { title: 'Layouts/Data changes', id: 'keep-order' }

export const StableHierarchy = {
  name: 'Keep the order when data changes',
  render: () => (
    <Example
      title="Keep the order when data changes"
      lead="The whole hierarchy is arranged again, but nodes side by side stay in the order that people already know."
      hint="Add a few tasks. Then turn the option off and do it again: neighbors change places."
      source={source}
    >
      <KeepOrder />
    </Example>
  )
}
