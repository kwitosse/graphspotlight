import { Example } from '../Example'
import { FlightBundles } from './FlightBundles'
import source from './FlightBundles?raw'

export default { title: 'Nodes and edges/Edge bundling', id: 'edge-bundles' }

export const CalmMap = {
  name: 'Bundle edges that go the same way',
  render: () => (
    <Example
      title="Bundle edges that go the same way"
      lead="Many lines between the same places join into a few calm streams."
      hint="Turn off the bundles to see every flight on its own."
      source={source}
    >
      <FlightBundles />
    </Example>
  )
}
