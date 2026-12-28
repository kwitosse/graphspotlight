import { Example } from '../Example'
import { ArrangePart } from './ArrangePart'
import source from './ArrangePart?raw'

export default { title: 'Layouts/Data changes', id: 'arrange-part' }

export const ArrangeSelectedNodesOnly = {
  name: 'Arrange only the nodes you select',
  render: () => (
    <Example
      title="Arrange only the nodes you select"
      lead="Tidy up one corner of the graph and leave everything else in place."
      hint="Draw a loop around some people, then press Circle, Grid or Layers."
      source={source}
    >
      <ArrangePart />
    </Example>
  )
}
