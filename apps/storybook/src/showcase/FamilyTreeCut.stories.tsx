import { Example } from '../Example'
import { AnimalGroups } from './FamilyTreeCut'
import source from './FamilyTreeCut?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'similarity-groups'
}

export const GroupBySimilarity = {
  name: 'Group similar items with one cut',
  render: () => (
    <Example
      title="Group similar items with one cut"
      lead="Move a line across the tree and everything still joined below it becomes a group."
      hint="Drag the slider down to 60 and watch the mammals split into families."
      source={source}
    >
      <AnimalGroups />
    </Example>
  )
}
