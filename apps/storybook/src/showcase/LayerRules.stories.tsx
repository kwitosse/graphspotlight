import { Example } from '../Example'
import { LayerRules } from './LayerRules'
import source from './LayerRules?raw'

export default { title: 'Layouts/Layers', id: 'layer-rules' }

export const SetRules = {
  name: 'Set rules for layers and order',
  render: () => (
    <Example
      title="Set rules for layers and order"
      lead="Say what matters in your picture, and the layout arranges the rest around it."
      hint="Turn the rules off one by one and watch what the layout does without them."
      source={source}
      guide="../docs/guides/layouts.html#rules-for-layers-and-order"
    >
      <LayerRules />
    </Example>
  )
}
