import { Example } from '../Example'
import { LateTrains } from './LateTrains'
import source from './LateTrains?raw'

export default { title: 'Analysis/Communities and ranking', id: 'late-trains' }

export const ShowHeat = {
  name: 'Show where a value is high',
  render: () => (
    <Example
      title="Show where a value is high"
      lead="Red areas mark the part of the city where trains run late. Stations close together add up."
      hint="Switch to the evening and watch the trouble move."
      source={source}
    >
      <LateTrains />
    </Example>
  )
}
