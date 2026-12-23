import { Example } from '../Example'
import { InnerCircle } from './KCore'
import source from './KCore?raw'

export default { title: 'Analysis/Communities and ranking', id: 'inner-circle' }

export const FindInnerCircle = {
  name: 'Find the inner circle of a network',
  render: () => (
    <Example
      title="Find the inner circle of a network"
      lead="Peel away loosely connected people until only the tight core of the group is left."
      hint="Drag the slider to 4 and see who remains."
      source={source}
    >
      <InnerCircle />
    </Example>
  )
}
