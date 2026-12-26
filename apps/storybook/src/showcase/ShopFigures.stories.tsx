import { Example } from '../Example'
import { ShopFigures } from './ShopFigures'
import source from './ShopFigures?raw'

export default {
  title: 'Nodes and edges/Badges and charts',
  id: 'metric-cards'
}

export const FollowShoppers = {
  name: 'Show key figures on cards',
  render: () => (
    <Example
      title="Show key figures on cards"
      lead="Each card shows today's number, its change and the last seven days."
      hint="Find the one red arrow, then drag its card."
      source={source}
    >
      <ShopFigures />
    </Example>
  )
}
