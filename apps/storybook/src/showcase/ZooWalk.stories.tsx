import { Example } from '../Example'
import { ZooWalk } from './ZooWalk'
import source from './ZooWalk?raw'

export default {
  title: 'Editing, import and export/Draw on a graph',
  id: 'zoo-walk'
}

export const DrawAndMeasure = {
  name: 'Draw and measure on a graph',
  render: () => (
    <Example
      title="Draw and measure on a graph"
      lead="Plan a walk through the zoo with a pen, areas, arrows and distances."
      hint="Draw a line from the entrance to the lions. Then choose Distance and drag from one animal to another."
      source={source}
      guide="../docs/concepts/annotations.html"
    >
      <ZooWalk />
    </Example>
  )
}
