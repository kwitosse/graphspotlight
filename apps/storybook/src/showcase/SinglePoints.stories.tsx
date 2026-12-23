import { Example } from '../Example'
import { OfficeNetwork } from './SinglePoints'
import source from './SinglePoints?raw'

export default { title: 'Analysis/What-if', id: 'single-points-of-failure' }

export const FindSinglePoints = {
  name: 'Find single points of failure',
  render: () => (
    <Example
      title="Find single points of failure"
      lead="Spot the devices that would cut others off if they fail."
      hint="Click the red Floor 2 switch to turn it off."
      source={source}
    >
      <OfficeNetwork />
    </Example>
  )
}
