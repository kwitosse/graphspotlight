import { Example } from '../Example'
import { ScreenReader } from './ScreenReader'
import source from './ScreenReader?raw'

export default {
  title: 'Interaction and filtering/Keyboard access',
  id: 'screen-reader'
}

export const ReadGraphAloud = {
  name: 'Make a graph work with a screen reader',
  render: () => (
    <Example
      title="Make a graph work with a screen reader"
      lead="Every node and connection can be reached with the keyboard and is read aloud."
      hint="Click the empty background, press Tab, then the Down key several times."
      source={source}
    >
      <ScreenReader />
    </Example>
  )
}
