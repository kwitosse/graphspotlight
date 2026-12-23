import { Example } from '../Example'
import { IngredientGroups } from './Communities'
import source from './Communities?raw'

export default { title: 'Analysis/Communities and ranking', id: 'communities' }

export const FindCommunities = {
  name: 'Find the groups in a network',
  render: () => (
    <Example
      title="Find the groups in a network"
      lead="Three cuisines appear just from which ingredients share a dish."
      hint="Click Chili, then Rice, to see which kitchen each one belongs to."
      source={source}
    >
      <IngredientGroups />
    </Example>
  )
}
