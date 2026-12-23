import { Example } from '../Example'
import { LivePulse } from './LivePulse'
import source from './LivePulse?raw'

export default { title: 'Nodes and edges/Badges and charts', id: 'node-pulse' }

export const ShowActivity = {
  name: 'Make a node pulse when it reports',
  render: () => (
    <Example
      title="Make a node pulse when it reports"
      lead="Catch live events at a glance, right where they happen."
      hint="Click the doorbell to ring it yourself."
      source={source}
    >
      <LivePulse />
    </Example>
  )
}
