import { Example } from '../Example'
import { DataStyles } from './DataStyles'
import source from './DataStyles?raw'

export default { title: 'Nodes and edges/Shapes and styles', id: 'data-styles' }

export const CompareCountries = {
  name: 'Color and size nodes by their data',
  render: () => (
    <Example
      title="Color and size nodes by their data"
      lead="Let size show the amount and color show the group, straight from your records."
      hint="Switch the size to Land area and watch the Nordic countries grow."
      source={source}
    >
      <DataStyles />
    </Example>
  )
}
