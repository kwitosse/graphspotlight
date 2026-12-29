import { Example } from '../Example'
import { FestivalGround } from './FestivalGround'
import source from './FestivalGround?raw'

export default { title: 'Nodes and edges/Areas and distances', id: 'festival' }

export const MarkAndMeasure = {
  name: 'Mark areas and measure distances',
  render: () => (
    <Example
      title="Mark areas and measure distances"
      lead="Plan a festival: circle the mud, outline the loud part and see how far it is to first aid."
      hint="Drag the stage. Its area comes along, and the distance to first aid changes."
      source={source}
      guide="../docs/concepts/annotations.html"
    >
      <FestivalGround />
    </Example>
  )
}
