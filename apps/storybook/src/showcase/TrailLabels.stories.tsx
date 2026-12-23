import { Example } from '../Example'
import { TrailLabels } from './TrailLabels'
import source from './TrailLabels?raw'

export default { title: 'Nodes and edges/Labels', id: 'edge-text-direction' }

export const FollowTrails = {
  name: 'Write labels along the edges',
  render: () => (
    <Example
      title="Write labels along the edges"
      lead="Text that follows its line is easy to match, as on a hiking map."
      hint="Switch to Level and compare how the names relate to the trails."
      source={source}
    >
      <TrailLabels />
    </Example>
  )
}
