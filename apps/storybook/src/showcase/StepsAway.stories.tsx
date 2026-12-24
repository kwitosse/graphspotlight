import { Example } from '../Example'
import { FriendRings } from './StepsAway'
import source from './StepsAway?raw'

export default { title: 'Analysis/Dependencies', id: 'steps-away' }

export const MeasureSteps = {
  name: 'See how many steps apart people are',
  render: () => (
    <Example
      title="See how many steps apart people are"
      lead="Put one person in the middle. Every ring is one more introduction away."
      hint="Click Jo to move the whole network around them."
      source={source}
    >
      <FriendRings />
    </Example>
  )
}
