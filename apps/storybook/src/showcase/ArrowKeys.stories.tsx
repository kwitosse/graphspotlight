import { Example } from '../Example'
import { ArrowKeys } from './ArrowKeys'
import source from './ArrowKeys?raw'

export default {
  title: 'Interaction and filtering/Keyboard access',
  id: 'arrow-keys'
}

export const MoveBetweenNodes = {
  name: 'Move between nodes with arrow keys',
  render: () => (
    <Example
      title="Move between nodes with arrow keys"
      lead="Each arrow key goes to the closest node in that direction."
      hint="Click Zeus, then press the arrow keys to walk through the family."
      source={source}
    >
      <ArrowKeys />
    </Example>
  )
}
