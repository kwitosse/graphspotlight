import { Example } from '../Example'
import { MoonsOnDemand } from './LoadOnOpen'
import source from './LoadOnOpen?raw'

export default { title: 'Groups/Expand and collapse', id: 'moons-on-demand' }

export const LoadWhenOpened = {
  name: 'Load a group only when it opens',
  render: () => (
    <Example
      title="Load a group only when it opens"
      lead="Start small and fetch the details of a node when somebody asks for them."
      hint="Click Jupiter to load its moons. Click it again to put them away."
      source={source}
    >
      <MoonsOnDemand />
    </Example>
  )
}
