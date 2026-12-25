import { Example } from '../Example'
import { TripMindMap as Graph } from './TripMindMap'
import source from './TripMindMap?raw'

export default { title: 'Layouts/Trees and rings', id: 'mind-map-layout' }

export const PlanATrip = {
  name: 'Draw a mind map',
  render: () => (
    <Example
      title="Draw a mind map"
      lead="Branches spread to both sides of the topic and make room for new ideas."
      hint="Add the concert and watch the map rearrange itself."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
