import { Example } from '../Example'
import { GardenPipes } from './GardenPipes'
import source from './GardenPipes?raw'

export default { title: 'Nodes and edges/Edge routing', id: 'pipe-routing' }

export const KeepClear = {
  name: 'Route edges around obstacles',
  render: () => (
    <Example
      title="Route edges around obstacles"
      lead="Lines find their way around everything that stands in between."
      hint="Drag the pond onto a pipe and let go."
      source={source}
    >
      <GardenPipes />
    </Example>
  )
}
