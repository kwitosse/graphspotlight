import { Example } from '../Example'
import { TimeAxis } from './TimeAxis'
import source from './TimeAxis?raw'

export default { title: 'Layouts/Lanes', id: 'time-axis' }

export const PlaceOnTimeline = {
  name: 'Place tasks on a timeline',
  render: () => (
    <Example
      title="Place tasks on a timeline"
      lead="Write a small layout of your own: the date sets the column, the team sets the row."
      hint="Click Cover ideas to see which tasks wait for it."
      source={source}
    >
      <TimeAxis />
    </Example>
  )
}
