import { Example } from '../Example'
import { VeronaArcs as Graph } from './VeronaArcs'
import source from './VeronaArcs?raw'

export default { title: 'Layouts/Lines and grids', id: 'arc-layout' }

export const RomeoAndJuliet = {
  name: 'Draw links as arcs over a line',
  render: () => (
    <Example
      title="Draw links as arcs over a line"
      lead="The people of “Romeo and Juliet” in a row, with an arc for everyone who talks."
      hint="Hover over the nurse, who talks to both families."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
