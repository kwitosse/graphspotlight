import { Example } from '../Example'
import { StatusBadges } from './StatusBadges'
import source from './StatusBadges?raw'

export default {
  title: 'Nodes and edges/Badges and charts',
  id: 'status-badges'
}

export const OpenProblems = {
  name: 'Put status badges on nodes',
  render: () => (
    <Example
      title="Put status badges on nodes"
      lead="Count the problems on each node and open the details with one click."
      hint="Click the yellow badge on Shipping."
      source={source}
    >
      <StatusBadges />
    </Example>
  )
}
