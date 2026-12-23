import { Example } from '../Example'
import { SelectArea } from './SelectArea'
import source from './SelectArea?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'select-area'
}

export const SelectManyNodes = {
  name: 'Select many nodes at once',
  render: () => (
    <Example
      title="Select many nodes at once"
      lead="Draw around nodes to collect them, instead of clicking them one by one."
      hint="Draw a loop around the stops near Lake Drive."
      source={source}
    >
      <SelectArea />
    </Example>
  )
}
