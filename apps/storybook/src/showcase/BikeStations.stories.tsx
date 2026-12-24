import { Example } from '../Example'
import { BikeStations } from './BikeStations'
import source from './BikeStations?raw'

export default { title: 'Nodes and edges/Badges and charts', id: 'node-charts' }

export const CompareStations = {
  name: 'Show charts inside nodes',
  render: () => (
    <Example
      title="Show charts inside nodes"
      lead="Read the numbers of every place right where it sits in the network."
      hint="Switch from rings to bars."
      source={source}
    >
      <BikeStations />
    </Example>
  )
}
