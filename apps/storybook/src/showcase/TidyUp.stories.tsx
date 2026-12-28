import { Example } from '../Example'
import { TidyUp } from './TidyUp'
import source from './TidyUp?raw'

export default { title: 'Layouts/Tidy up', id: 'tidy-up' }

export const QuietMoments = {
  name: 'Tidy up in quiet moments',
  render: () => (
    <Example
      title="Tidy up in quiet moments"
      lead="A picture that keeps its order collects crossings when the data changes. It can improve in small steps while nobody uses it."
      hint="Plan the next day a few times. Then turn the option on and leave the graph alone for a moment."
      source={source}
    >
      <TidyUp />
    </Example>
  )
}
