import { Example } from '../Example'
import { UnionHistory } from './GrowthOverTime'
import source from './GrowthOverTime?raw'

export default { title: 'Analysis/Version comparison', id: 'growth-over-time' }

export const ReplayGrowth = {
  name: 'Replay how a network grew',
  render: () => (
    <Example
      title="Replay how a network grew"
      lead="Play through the years and see who joined, who left and who became neighbors."
      hint="Press Play to watch the European Union grow from 6 to 28 countries."
      source={source}
    >
      <UnionHistory />
    </Example>
  )
}
