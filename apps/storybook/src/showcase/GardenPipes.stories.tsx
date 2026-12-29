import { Example } from '../Example'
import { GardenPipes } from './GardenPipes'
import source from './GardenPipes?raw'
import { OneLine } from './OneLine'
import oneLine from './OneLine?raw'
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

export const JoinLines = {
  name: 'Join edges into one line',
  render: () => (
    <Example
      title="Join edges into one line"
      lead="Many services write to one queue. Lead them along one line, or in soft curves around everything in between."
      hint="Pick another kind of line, then click a line next to a service."
      source={oneLine}
    >
      <OneLine />
    </Example>
  )
}
