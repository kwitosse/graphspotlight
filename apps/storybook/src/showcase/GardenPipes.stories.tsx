import { Example } from '../Example'
import { GardenPipes } from './GardenPipes'
import source from './GardenPipes?raw'
import { OwnLines } from './OwnLines'
import ownLines from './OwnLines?raw'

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

export const TellLinesApart = {
  name: 'Give each edge its own line',
  render: () => (
    <Example
      title="Give each edge its own line"
      lead="Let edges share a line near a node, or follow every single one from end to end."
      hint="Who delivers to the hotel? Compare both pictures."
      source={ownLines}
    >
      <OwnLines />
    </Example>
  )
}
