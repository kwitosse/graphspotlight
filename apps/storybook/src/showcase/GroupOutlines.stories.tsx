import { Example } from '../Example'
import { GroupOutlines } from './GroupOutlines'
import source from './GroupOutlines?raw'

export default { title: 'Groups/Membership', id: 'group-outlines' }

export const DrawOutlines = {
  name: 'Draw an outline around each group',
  render: () => (
    <Example
      title="Draw an outline around each group"
      lead="Show what belongs together. The outline follows when you move a node."
      hint="Drag Fox towards the shore and watch the forest stretch."
      source={source}
    >
      <GroupOutlines />
    </Example>
  )
}
