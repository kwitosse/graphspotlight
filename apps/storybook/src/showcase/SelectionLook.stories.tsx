import { Example } from '../Example'
import { SelectionLook } from './SelectionLook'
import source from './SelectionLook?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'selection-look'
}

export const StyleSelection = {
  name: 'Choose how selected nodes look',
  render: () => (
    <Example
      title="Choose how selected nodes look"
      lead="Match hover and selection to your product, from a subtle ring to a solid color."
      hint="Switch between the styles, then click another hut."
      source={source}
    >
      <SelectionLook />
    </Example>
  )
}
