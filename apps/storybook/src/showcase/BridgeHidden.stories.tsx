import { Example } from '../Example'
import { BridgeHidden } from './BridgeHidden'
import source from './BridgeHidden?raw'

export default {
  title: 'Interaction and filtering/Filters',
  id: 'bridge-hidden-nodes'
}

export const KeepConnections = {
  name: 'Keep connections when you hide nodes',
  render: () => (
    <Example
      title="Keep connections when you hide nodes"
      lead="See who really owns a business, even while the companies in between are hidden."
      hint="Clear the checkbox to see the companies behind each dashed line."
      source={source}
    >
      <BridgeHidden />
    </Example>
  )
}
