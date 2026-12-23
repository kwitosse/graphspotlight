import { Example } from '../Example'
import { FlightPlan } from './DataMistake'
import source from './DataMistake?raw'

export default { title: 'Getting started/Your own data', id: 'data-mistake' }

export const FindDataMistake = {
  name: 'Find the mistake in your graph data',
  render: () => (
    <Example
      title="Find the mistake in your graph data"
      lead="Check the data before you draw it and learn exactly which record to fix."
      hint="Switch to Same flight twice and read what is wrong now."
      source={source}
    >
      <FlightPlan />
    </Example>
  )
}
