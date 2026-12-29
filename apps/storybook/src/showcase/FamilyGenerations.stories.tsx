import { Example } from '../Example'
import { FamilyGenerations as Graph } from './FamilyGenerations'
import source from './FamilyGenerations?raw'

export default { title: 'Layouts/Trees and rings', id: 'family-tree-layout' }

export const TwoMarriages = {
  name: 'Draw a family tree',
  render: () => (
    <Example
      title="Draw a family tree"
      lead="Partners stand side by side, with the children of each marriage below, the oldest first."
      hint="Click Rosa to see her parents, both husbands and her children."
      guide="../docs/concepts/structural-layouts.html#family-trees"
      source={source}
    >
      <Graph />
    </Example>
  )
}
