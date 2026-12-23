import { Example } from '../Example'
import { MetroMap } from './OwnPositions'
import source from './OwnPositions?raw'

export default { title: 'Getting started/First graph', id: 'own-positions' }

export const UseYourOwnPositions = {
  name: 'Place nodes at your own positions',
  render: () => (
    <Example
      title="Place nodes at your own positions"
      lead="Give each node its coordinates and the graph keeps them. People can still move a node."
      hint="Drag Central Station and read its new position below the map."
      source={source}
    >
      <MetroMap />
    </Example>
  )
}
