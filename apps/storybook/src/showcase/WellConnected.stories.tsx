import { Example } from '../Example'
import { WellConnected } from './WellConnected'
import source from './WellConnected?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'well-connected'
}

export const FindWellConnected = {
  name: 'See who has important friends',
  render: () => (
    <Example
      title="See who has important friends"
      lead="Olga has the most friends, but the choir on the other side is better connected."
      hint="Click Olga and Ada, then switch the color to see whose friends know each other."
      source={source}
      guide="../docs/guides/analytics.html#find-nodes-with-important-neighbors"
    >
      <WellConnected />
    </Example>
  )
}
