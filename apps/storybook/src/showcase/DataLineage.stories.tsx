import { Example } from '../Example'
import { DataLineage as Graph } from './DataLineage'
import source from './DataLineage?raw'

export default { title: 'Layouts/Lanes', id: 'lineage-layout' }

export const TraceATable = {
  name: 'Trace where data comes from and goes',
  render: () => (
    <Example
      title="Trace where data comes from and goes"
      lead="Sources stand before the chosen table, everything that uses it after it."
      hint="Click orders to put it in the middle."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
