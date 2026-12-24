import { Example } from '../Example'
import { GrowFlow } from './GrowFlow'
import source from './GrowFlow?raw'

export default { title: 'Layouts/Data changes', id: 'grow-flow' }

export const FollowTheArrows = {
  name: 'Add nodes along the arrows',
  render: () => (
    <Example
      title="Add nodes along the arrows"
      lead="A picture that reads in one direction keeps doing so while it grows, and nothing that was there moves."
      hint="Add a few services. Callers land before a service, dependencies after it."
      source={source}
    >
      <GrowFlow />
    </Example>
  )
}
