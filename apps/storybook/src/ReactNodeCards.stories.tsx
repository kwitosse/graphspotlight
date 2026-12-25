import { Chrome, Source } from './Chrome'
import { ServiceCards } from './recipes/react-node-cards'
import source from './recipes/react-node-cards?raw'

export default {
  title: 'Nodes and edges/HTML cards',
  id: 'react-node-cards'
}

export const OwnComponents = {
  name: 'Draw nodes as your own React components',
  render: () => (
    <Chrome>
      <h1>Draw nodes as your own React components</h1>
      <p>
        Pass <code>renderNode</code> and return any React content. Drag a card,
        press its button, switch the layout, and click the box to close the
        group.
      </p>
      <ServiceCards />
      <Source source={source} />
    </Chrome>
  )
}
