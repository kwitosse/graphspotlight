import { Example } from '../Example'
import { GardenGrid } from './GardenGrid'
import source from './GardenGrid?raw'

export default {
  title: 'Editing, import and export/Background grid',
  id: 'background-grid'
}

export const PlaceOnAGrid = {
  name: 'Place nodes on a grid',
  render: () => (
    <Example
      title="Place nodes on a grid"
      lead="Dots or lines behind the graph show how far things are apart. They move and scale with it."
      hint="Drag a bed. Its middle lands on the grid. Zoom out, and every second dot fades away."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <GardenGrid />
    </Example>
  )
}
