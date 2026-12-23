import { Example } from '../Example'
import { Portraits } from './Portraits'
import source from './Portraits?raw'

export default { title: 'Nodes and edges/Images and SVG', id: 'photo-nodes' }

export const MeetTheTeam = {
  name: 'Use photos as nodes',
  render: () => (
    <Example
      title="Use photos as nodes"
      lead="People recognize faces faster than names. The frame shows the team."
      hint="Drag Mara and see who she works with."
      source={source}
    >
      <Portraits />
    </Example>
  )
}
