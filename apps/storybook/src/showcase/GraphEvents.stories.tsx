import { Example } from '../Example'
import { Watchlist } from './GraphEvents'
import source from './GraphEvents?raw'

export default { title: 'Frameworks and performance/React', id: 'graph-events' }

export const ReactToClicks = {
  name: 'React to clicks and hovers',
  render: () => (
    <Example
      title="React to clicks and hovers"
      lead="Use what people point at and click in the graph to update the rest of your page."
      hint="Click The Matrix to put it on the watchlist. Click it again to remove it."
      source={source}
    >
      <Watchlist />
    </Example>
  )
}
