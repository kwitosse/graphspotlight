import { Example } from '../Example'
import { LineJumps } from './LineJumps'
import source from './LineJumps?raw'

export default { title: 'Nodes and edges/Edge routing', id: 'line-jumps' }

export const UntangleCables = {
  name: 'Make crossing lines easy to follow',
  render: () => (
    <Example
      title="Make crossing lines easy to follow"
      lead="Small bridges show that two lines cross without touching."
      hint="Turn off the jumps and try to follow the Vocals cable."
      source={source}
    >
      <LineJumps />
    </Example>
  )
}
